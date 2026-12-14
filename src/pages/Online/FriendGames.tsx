import { useEffect, useState } from 'react'
import { cloud } from '../../lib/cloud'
import { CancelRoom } from './CancelRoom'
import { resultReason } from './privateGame'
import { openGameReview } from '../../lib/open-review'
import { locale, translate } from '../../i18n/locale'
import type { Room } from './types'

type Summary = Pick<
  Room,
  | 'id'
  | 'white_id'
  | 'black_id'
  | 'room_code'
  | 'host_side'
  | 'result'
  | 'timed'
  | 'revision'
  | 'reason'
> & {
  updated_at: string
  started_at: string | null
  ended_at: string | null
  opponent_name: string | null
}
const pageSize = 5
const dateFormat = new Intl.DateTimeFormat(
  locale === 'th' ? 'th-TH' : 'en-GB',
  {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  },
)

export function FriendGames({
  user,
  finished,
  online,
}: {
  user: string
  finished: boolean
  online: boolean
}) {
  const [notice, setNotice] = useState('')
  const [rows, setRows] = useState<Summary[]>()
  const [limit, setLimit] = useState(pageSize)
  const [retry, setRetry] = useState(0)
  const [failed, setFailed] = useState(false)
  const [reviewing, setReviewing] = useState('')
  async function review(room: Summary, white: boolean) {
    if (!cloud || reviewing) return
    setReviewing(room.id)
    setNotice('')
    try {
      const { data, error } = await cloud
        .from('online_rooms')
        .select('pgn')
        .eq('id', room.id)
        .is('discord_instance', null)
        .not('result', 'is', null)
        .single()
      if (error || !data) throw error
      const { Chess } = await import('chess.js')
      const game = new Chess()
      game.loadPgn(data.pgn)
      if (!game.history().length) {
        setNotice(
          translate('เกมนี้ยังไม่มีตาเดินให้รีวิว', 'There are no moves to review.'),
        )
        return
      }
      openGameReview(data.pgn, white ? 'w' : 'b')
    } catch {
      setNotice(
        translate(
          'เปิดรีวิวไม่ได้ กรุณาลองอีกครั้ง',
          'Could not open the review. Please try again.',
        ),
      )
    } finally {
      setReviewing('')
    }
  }

  useEffect(() => {
    if (!cloud || !online) return
    const client = cloud
    let live = true
    let latest = 0
    async function load() {
      const request = ++latest
      const query = client
        .from('private_room_history')
        .select(
          'id,white_id,black_id,room_code,host_side,result,timed,revision,reason,updated_at,started_at,ended_at,opponent_name',
        )
        .or(`white_id.eq.${user},black_id.eq.${user}`)
      const response = await (
        finished ? query.not('result', 'is', null) : query.is('result', null)
      )
        .order('history_at', { ascending: false })
        .order('id')
        .limit(limit + 1)
      // Keep history accessible while the database is still on the previous schema.
      let { data, error } = response
      if (error?.code === 'PGRST205' || error?.code === '42P01') {
        const legacy = client
          .from('online_rooms')
          .select(
            'id,white_id,black_id,room_code,host_side,result,timed,revision,reason,updated_at',
          )
          .is('discord_instance', null)
          .or(`white_id.eq.${user},black_id.eq.${user}`)
        const fallback = await (
          finished
            ? legacy.not('result', 'is', null)
            : legacy.is('result', null)
        )
          .order('updated_at', { ascending: false })
          .order('id')
          .limit(limit + 1)
        data =
          fallback.data?.map((row) => ({
            ...row,
            started_at: null,
            ended_at: null,
            opponent_name: null,
          })) ?? null
        error = fallback.error
      }
      if (!live || request !== latest) return
      setFailed(!!error)
      if (data) setRows(data)
    }
    void load()
    window.addEventListener('focus', load)
    return () => {
      live = false
      window.removeEventListener('focus', load)
    }
  }, [user, finished, online, limit, retry])

  if (!finished && !rows?.length && !failed)
    return notice ? (
      <p role="status" className="text-accent">
        {notice}
      </p>
    ) : null
  return (
    <section className="friend-list">
      <h2 className="font-semibold">
        {finished
          ? translate('ประวัติการเล่นกับเพื่อน', 'Friend game history')
          : translate('กลับเข้าเกม', 'Resume a game')}
      </h2>
      {notice && (
        <p role="status" className="text-accent">
          {notice}
        </p>
      )}
      {!online ? (
        <p>{translate('รอเชื่อมต่ออินเทอร์เน็ต', 'Waiting for connection')}</p>
      ) : failed ? (
        <button className="control" onClick={() => setRetry((n) => n + 1)}>
          {translate('โหลดเกมอีกครั้ง', 'Retry loading games')}
        </button>
      ) : !rows ? (
        <p>{translate('กำลังโหลดเกม…', 'Loading games…')}</p>
      ) : !rows.length ? (
        <p className="history-empty">
          {translate(
            'เกมที่เล่นจบแล้วจะแสดงที่นี่',
            'Your completed games will appear here.',
          )}
        </p>
      ) : (
        rows.slice(0, limit).map((r) => {
          const white = r.black_id ? r.white_id === user : r.host_side !== 'b'
          const params = new URLSearchParams(location.search)
          params.set('view', 'online')
          params.set('room', r.id)
          const state = !r.black_id
            ? 'waiting'
            : !r.result
              ? 'live'
              : r.result === '1/2-1/2'
                ? 'draw'
                : (r.result === '1-0') === white
                  ? 'win'
                  : 'loss'
          const status = {
            waiting: translate('รอเพื่อน', 'Waiting'),
            live: translate('กำลังเล่น', 'In progress'),
            draw: translate('เสมอ', 'Draw'),
            win: translate('ชนะ', 'Won'),
            loss: translate('แพ้', 'Lost'),
          }[state]
          const canClose = !r.black_id && !r.result && r.white_id === user
          const date = r.ended_at ?? r.updated_at
          return (
            <div key={r.id} className="friend-row">
              <a href={'?' + params} className="friend-link">
                <span className={'game-state ' + state}>{status}</span>
                <span className="game-detail">
                  {r.opponent_name && (
                    <strong className="break-all">
                      {translate('คู่แข่ง', 'Opponent')} ·{' '}
                      <bdi>{r.opponent_name}</bdi>
                    </strong>
                  )}
                  <strong>
                    <i
                      aria-hidden="true"
                      className={white ? 'stone white' : 'stone black'}
                    />
                    {translate('คุณเล่น', 'You played ')}
                    {white
                      ? translate('ขาว', 'White')
                      : translate('ดำ', 'Black')}{' '}
                    ·{' '}
                    {r.reason
                      ? resultReason(r, white)
                      : r.timed
                        ? translate('จับเวลา', 'Timed')
                        : translate('ไม่จำกัดเวลา', 'Unlimited')}
                  </strong>
                  <span>
                    {r.result && r.result + ' · '}
                    {r.room_code.slice(0, 5)}-{r.room_code.slice(5)}
                    {finished && (
                      <>
                        {' '}
                        ·{' '}
                        {r.timed
                          ? translate('จับเวลา', 'Timed')
                          : translate('ไม่จำกัดเวลา', 'Unlimited')}
                      </>
                    )}
                  </span>
                </span>
                <span className="game-dates">
                  {r.started_at && (
                    <time dateTime={r.started_at}>
                      {translate('เริ่ม', 'Started')}{' '}
                      {dateFormat.format(new Date(r.started_at))}
                    </time>
                  )}
                  <time dateTime={date}>
                    {r.ended_at
                      ? translate('จบเมื่อ', 'Ended')
                      : translate('บันทึกเมื่อ', 'Recorded')}{' '}
                    {dateFormat.format(new Date(date))}
                  </time>
                </span>
                <span className="game-open">
                  {finished
                    ? translate('ดูเกม', 'View game')
                    : translate('กลับเข้าห้อง', 'Rejoin')}{' '}
                  <span aria-hidden="true">›</span>
                </span>
              </a>
              {finished && (
                <button
                  type="button"
                  className="control history-review"
                  disabled={!!reviewing || !online}
                  onClick={() => void review(r, white)}
                >
                  {reviewing === r.id
                    ? translate('กำลังเปิด…', 'Opening…')
                    : translate('รีวิวเกม', 'Review game')}
                </button>
              )}
              {canClose && (
                <CancelRoom
                  room={r}
                  disabled={!online}
                  onClosed={() => {
                    setRows((current) =>
                      current?.filter((item) => item.id !== r.id),
                    )
                    setNotice(translate('ยุบห้องแล้ว', 'Room closed'))
                    setRetry((n) => n + 1)
                  }}
                />
              )}
            </div>
          )
        })
      )}
      {rows && rows.length > limit && (
        <button
          className="control"
          onClick={() => setLimit((n) => n + pageSize)}
        >
          {translate('ดูเพิ่มเติม', 'Show more')}
        </button>
      )}
    </section>
  )
}
