import { pgnHeader } from '../../lib/pgn-display'
import { translate } from '../../i18n/locale'
import { accountStats, playerSide } from '../../analysis/account-stats'
import { openGameReview } from '../../lib/open-review'
import { reviewText } from '../../i18n/review-th'
import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { classifyReview } from '../../analysis/classify'
import { analyzeGame } from '../../analysis/review'
import { StockfishEngine } from '../../engine'
import { cloud, cloudReview, saveCloudReview } from '../../lib/cloud'
import { localReviews } from '../../store/review-cache'
import type { GameReview, ReviewDepth } from '../../types/review'
import { ReviewBoard } from '../Review/ReviewBoard'
import { Training, type Card } from './Training'

type Row = {
  id: string
  pgn: string
  result: string
  opening: string | null
  saved_at: string
  played_at: string | null
  reviews: { depth: ReviewDepth; payload: unknown }[]
}

async function pages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const all: T[] = []
  const batch = 100
  for (let from = 0; ; from += batch) {
    const { data, error } = await fetchPage(from, from + batch - 1)
    if (error || !data) throw error ?? new Error('Missing data')
    all.push(...data)
    if (data.length < batch) return all
  }
}

function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Library({ session }: { session: Session }) {
  const [rows, setRows] = useState<Row[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [query, setQuery] = useState('')
  const [result, setResult] = useState('')
  const [mistakes, setMistakes] = useState(false)
  const [name, setName] = useState('')
  const [shareName, setShareName] = useState<boolean>()
  const [ready, setReady] = useState(false)
  const [version, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState<GameReview>()
  const [pendingAnalysis, setPendingAnalysis] = useState<{
    id: string
    depth: ReviewDepth
  }>()
  const [local] = useState(localReviews)
  const [imported, setImported] = useState(false)

  useEffect(() => {
    if (!cloud) return
    const controller = new AbortController()
    const client = cloud
    void Promise.all([
      pages<Row>((from, to) =>
        client
          .from('games')
          .select('*,reviews(depth,payload)')
          .order('saved_at', { ascending: false })
          .order('id')
          .range(from, to)
          .abortSignal(controller.signal),
      ),
      pages<Card>((from, to) =>
        client
          .from('mistake_positions')
          .select('*')
          .order('due_at')
          .order('game_id')
          .order('ply')
          .range(from, to)
          .abortSignal(controller.signal),
      ),
      (async () => {
        const settings = await client
          .from('settings')
          .select('display_name,share_chess_name')
          .abortSignal(controller.signal)
          .maybeSingle()
        if (settings.error?.code !== '42703') return settings
        // A local preview can be running before the optional profile migration.
        const legacy = await client
          .from('settings')
          .select('display_name')
          .abortSignal(controller.signal)
          .maybeSingle()
        return {
          ...legacy,
          data: {
            display_name: legacy.data?.display_name,
            share_chess_name: undefined,
          },
        }
      })(),
    ])
      .then(([games, positions, settings]) => {
        if (controller.signal.aborted) return
        if (settings.error) throw settings.error
        setRows(games)
        setCards(positions)
        setName(settings.data?.display_name ?? '')
        setShareName(settings.data ? settings.data.share_chess_name : false)
        setReady(true)
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(
            translate('โหลดคลังเกมไม่สำเร็จ', 'Could not load the game library'),
          )
      })
    return () => controller.abort()
  }, [version])

  async function run(
    action: () => Promise<unknown>,
    success: string,
    reload = true,
  ) {
    if (busy) return
    setBusy(true)
    try {
      await action()
      setMessage(success)
      if (reload) refresh((value) => value + 1)
    } catch {
      setMessage(
        translate(
          'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง',
          'Could not complete the action. Try again.',
        ),
      )
    } finally {
      setBusy(false)
    }
  }
  const recorded = useMemo(
    () =>
      rows.map((row) => {
        try {
          const review = cloudReview(
            [...row.reviews].sort((a, b) => b.depth - a.depth)[0]?.payload,
          )
          return { row, review, analysis: classifyReview(review) }
        } catch {
          return { row }
        }
      }),
    [rows],
  )
  const stats = useMemo(
    () =>
      accountStats(
        [...recorded]
          .sort((a, b) =>
            (a.row.played_at ?? a.row.saved_at).localeCompare(
              b.row.played_at ?? b.row.saved_at,
            ),
          )
          .flatMap(({ row, review }) =>
            review
              ? [{ review, result: row.result, opening: row.opening }]
              : [],
          ),
        name,
      ),
    [recorded, name],
  )
  const filtered = recorded.filter(
    ({ row, review, analysis }) =>
      (!result || row.result === result) &&
      (!mistakes ||
        (!!analysis &&
          [analysis.white, analysis.black].some(
            (side) =>
              (side.counts.get('blunder') ?? 0) +
                (side.counts.get('mistake') ?? 0) >
              0,
          ))) &&
      [
        row.opening,
        review?.game.headers.White,
        review?.game.headers.Black,
      ].some((item) =>
        (item ?? '').toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  return (
    <div className="account-library space-y-4">
      <section className="panel space-y-3">
        <h2 className="font-semibold">{translate('โปรไฟล์', 'Profile')}</h2>
        <p className="break-all text-sm">{session.user.email}</p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const display_name = String(
              new FormData(event.currentTarget).get('name'),
            ).trim()
            if (shareName && (!display_name || display_name.includes('@'))) {
              setMessage(
                translate(
                  'กรุณาใช้ชื่อเล่นที่ไม่ใช่อีเมล',
                  'Enter a nickname, not an email address.',
                ),
              )
              return
            }
            void run(
              async () => {
                const { error } = await cloud!.from('settings').upsert({
                  user_id: session.user.id,
                  display_name,
                  share_chess_name: shareName,
                })
                if (error) throw error
              },
              translate('บันทึกโปรไฟล์แล้ว', 'Profile saved'),
            )
          }}
        >
          <label>
            {translate('ชื่อที่ใช้เล่นหมากรุก', 'Chess username')}{' '}
            <input
              key={name}
              defaultValue={name}
              name="name"
              className="control"
              maxLength={60}
            />
          </label>
          {shareName !== undefined && (
            <label className="flex w-full items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!shareName}
                disabled={busy || !ready}
                onChange={(event) => setShareName(event.target.checked)}
              />
              {translate(
                'แสดงชื่อหมากรุกของฉันให้คู่แข่งเห็นในห้องและประวัติเกม รวมถึงเกมเก่า',
                'Show my chess username to opponents in rooms and game history, including past games',
              )}
            </label>
          )}
          <button className="control" disabled={busy || !ready}>
            {translate('บันทึก', 'Save')}
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          <button
            className="control"
            disabled={busy}
            onClick={() =>
              void run(
                async () => {
                  const { error } = await cloud!.auth.signOut()
                  if (error) throw error
                },
                '',
                false,
              )
            }
          >
            {translate('ออกจากระบบ', 'Sign out')}
          </button>
          <button
            className="control"
            disabled={!ready}
            onClick={() =>
              saveFile(
                'chesslens-account.json',
                JSON.stringify(
                  {
                    account: { id: session.user.id, email: session.user.email },
                    rows,
                    cards,
                    settings: {
                      display_name: name,
                      share_chess_name: shareName,
                    },
                  },
                  null,
                  2,
                ),
                'application/json',
              )
            }
          >
            {translate('ส่งออก JSON', 'Export JSON')}
          </button>
          <button
            className="control"
            disabled={!rows.length}
            onClick={() =>
              saveFile(
                'chesslens-games.pgn',
                rows.map(({ pgn }) => pgn).join('\n\n'),
                'application/x-chess-pgn',
              )
            }
          >
            {translate('ส่งออก PGN', 'Export PGN')}
          </button>
          <button
            className="control"
            disabled={busy}
            onClick={() => {
              if (
                !window.confirm(
                  translate(
                    'ลบบัญชีและข้อมูลออนไลน์ทั้งหมดอย่างถาวร?',
                    'Permanently delete your account and all online data?',
                  ),
                )
              )
                return
              void run(
                async () => {
                  const { error } = await cloud!.rpc('delete_my_account')
                  if (error) throw error
                  await cloud!.auth.signOut({ scope: 'local' })
                },
                translate('ลบบัญชีแล้ว', 'Account deleted'),
                false,
              )
            }}
          >
            {translate('ลบบัญชี', 'Delete account')}
          </button>
        </div>
      </section>
      {!!local.length && !imported && (
        <section className="panel">
          <button
            className="control"
            disabled={busy}
            onClick={() =>
              void run(
                async () => {
                  for (const review of local)
                    await saveCloudReview(review, 'local')
                  setImported(true)
                },
                translate('นำเข้ารีวิวจากเครื่องนี้แล้ว', 'Local review imported'),
              )
            }
          >
            {translate('นำเข้ารีวิวจากเครื่องนี้ (', 'Import local review (')}
            {local.length})
          </button>
        </section>
      )}
      {message && <p role="status">{message}</p>}
      <section className="panel space-y-3">
        <h2 className="font-semibold">{translate('สถิติของฉัน', 'My stats')}</h2>
        {!stats.trend.length ? (
          <p className="text-sm">
            {translate(
              'ยังไม่มีรีวิวที่ระบุฝ่ายของคุณ ตั้งชื่อในโปรไฟล์ให้ตรงกับชื่อใน PGN',
              'No reviews identify your side yet. Match your profile name to your name in the PGN.',
            )}
          </p>
        ) : (
          <>
            <p>
              {translate('ขาว ชนะ / เสมอ / แพ้:', 'White W / D / L:')}{' '}
              {stats.outcomes.w.join(' / ')} {translate('· ดำ:', '· Black:')}{' '}
              {stats.outcomes.b.join(' / ')}
            </p>
            <div
              className="h-44"
              aria-label={translate(
                'ความแม่นยำตามลำดับเกม',
                'Accuracy over time',
              )}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stats.trend}>
                  <XAxis dataKey="game" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Line
                    dataKey="accuracy"
                    name="Accuracy"
                    stroke="var(--color-accent)"
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-sm">
              {translate('อัตรา Blunder ·', 'Blunder rate ·')}{' '}
              {(
                [
                  ['opening', translate('เปิดเกม', 'Opening')],
                  ['middle', translate('กลางเกม', 'Middlegame')],
                  ['end', translate('ท้ายเกม', 'Endgame')],
                ] as const
              )
                .map(([id, label]) => {
                  const phase = stats.phases[id]
                  return (
                    label +
                    ' ' +
                    (phase.moves
                      ? ((100 * phase.blunders) / phase.moves).toFixed(1) + '%'
                      : '—')
                  )
                })
                .join(' · ')}
            </p>
            {stats.trend.some(({ rating }) => rating !== null) && (
              <details>
                <summary className="cursor-pointer">
                  {translate(
                    'เรตเกมประมาณการเทียบกับ Accuracy',
                    'Estimated game rating vs. accuracy',
                  )}
                </summary>
                <ol className="mt-2 max-h-40 overflow-auto text-sm">
                  {stats.trend.map(({ game, accuracy, rating }) => (
                    <li key={game}>
                      {translate('เกม', 'Games')} {game} · {rating ?? '—'} /{' '}
                      {accuracy?.toFixed(1) ?? '—'}%
                    </li>
                  ))}
                </ol>
              </details>
            )}
            {!!stats.openings.length && (
              <ul className="text-sm">
                {stats.openings.map(([opening, { games, points }]) => (
                  <li key={opening}>
                    {opening} · {games}{' '}
                    {translate('เกม · ได้', 'games · scored')}{' '}
                    {((points / games) * 100).toFixed(1)}
                    {translate('% ของคะแนน', '% of points')}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
      <section className="panel space-y-3">
        <h2 className="font-semibold">
          {translate('คลังเกมของฉัน', 'My game library')}
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            aria-label={translate('ค้นหาคลังเกม', 'Search game library')}
            placeholder={translate(
              'ชื่อผู้เล่นหรือชื่อเปิดเกม',
              'Player or opening name',
            )}
            className="control"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label={translate('กรองผลเกม', 'Filter results')}
            className="control"
            value={result}
            onChange={(event) => setResult(event.target.value)}
          >
            <option value="">{translate('ทุกผลเกม', 'All results')}</option>
            <option>1-0</option>
            <option>0-1</option>
            <option>1/2-1/2</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={mistakes}
              onChange={(event) => setMistakes(event.target.checked)}
            />{' '}
            {translate('มี Mistake หรือ Blunder', 'Has a mistake or blunder')}
          </label>
        </div>
        {!filtered.length && (
          <p>
            {ready
              ? translate('ไม่พบเกม', 'No games found')
              : translate('กำลังโหลด…', 'Loading…')}
          </p>
        )}
        {filtered.map(({ row, review }) => (
          <div
            className="flex flex-wrap items-center gap-2 border-t border-line pt-2"
            key={row.id}
          >
            <span className="grow break-words">
              {pgnHeader(review?.game.headers.White) ??
                translate('ขาว', 'White')}{' '}
              –{' '}
              {pgnHeader(review?.game.headers.Black) ??
                translate('ดำ', 'Black')}
              {pgnHeader(row.result) && ` · ${pgnHeader(row.result)}`}
              {pgnHeader(row.opening) && ` ${pgnHeader(row.opening)}`}
            </span>
            <button
              className="control primary-control"
              disabled={busy}
              onClick={() =>
                openGameReview(
                  row.pgn,
                  review ? (playerSide(review, name) ?? undefined) : undefined,
                )
              }
            >
              {translate('รีวิวเกมนี้', 'Review this game')}
            </button>
            {review && (
              <button className="control" onClick={() => setOpen(review)}>
                {translate('เปิดรีวิว', 'Open review')}
              </button>
            )}
            {review && (
              <select
                aria-label={translate(
                  'วิเคราะห์เกมใหม่ที่ความลึก',
                  'Reanalyze game at depth',
                )}
                className="control"
                disabled={busy}
                value={
                  pendingAnalysis?.id === row.id ? pendingAnalysis.depth : ''
                }
                onChange={(event) => {
                  const depth = Number(event.target.value) as ReviewDepth
                  setPendingAnalysis(depth ? { id: row.id, depth } : undefined)
                }}
              >
                <option value="">{translate('วิเคราะห์ใหม่', 'Reanalyze')}</option>
                {[12, 16, 18, 20].map((depth) => (
                  <option key={depth}>{depth}</option>
                ))}
              </select>
            )}
            {review && pendingAnalysis?.id === row.id && (
              <button
                className="control"
                disabled={busy}
                onClick={() => {
                  const { depth } = pendingAnalysis
                  void run(
                    async () => {
                      const engine = new StockfishEngine()
                      try {
                        const next = await analyzeGame(
                          engine,
                          review.game,
                          depth,
                          new AbortController().signal,
                          () => {},
                        )
                        await saveCloudReview(next)
                        setPendingAnalysis(undefined)
                        setOpen(next)
                      } finally {
                        engine.destroy()
                      }
                    },
                    translate('วิเคราะห์และบันทึกแล้ว', 'Reanalyzed and saved'),
                  )
                }}
              >
                {reviewText.analyze}
              </button>
            )}
            <button
              className="control"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    translate(
                      'ลบเกมนี้ออกจากคลัง?',
                      'Remove this game from your library?',
                    ),
                  )
                )
                  return
                void run(
                  async () => {
                    const { error } = await cloud!
                      .from('games')
                      .delete()
                      .eq('id', row.id)
                    if (error) throw error
                    setOpen(undefined)
                  },
                  translate('ลบเกมแล้ว', 'Game deleted'),
                )
              }}
            >
              {translate('ลบเกม', 'Delete game')}
            </button>
          </div>
        ))}
      </section>
      <section className="panel space-y-3">
        <h2 className="font-semibold">
          {translate('ชุดฝึกตามกำหนด', 'Scheduled practice')}
        </h2>
        <Training cards={cards} onDone={() => refresh((value) => value + 1)} />
      </section>
      {open && (
        <section>
          <button className="control mb-3" onClick={() => setOpen(undefined)}>
            {translate('ปิดรีวิว', 'Close review')}
          </button>
          <ReviewBoard key={open.game.pgn + open.depth} review={open} />
        </section>
      )}
    </div>
  )
}
