import { locale, translate } from '../../i18n/locale'
import { Chess } from 'chess.js'
import { loadRatedPuzzles, difficulty, ratedMoves, type RatedPuzzle, type Difficulty } from '../../analysis/rated-puzzles'
import { bangkokDay, nextDaily, readProgress, recordSolved, streak } from '../../store/daily-progress'
import { lazy, useEffect, useMemo, useRef, useState } from 'react'
import { puzzleThemes, type Puzzle } from '../../analysis/puzzles'
import { generatePuzzles } from '../../analysis/generate-puzzles'
import { masterPuzzles } from '../../analysis/master-puzzles'
import { createReviewLink } from '../../analysis/review-link'
import {
  dailyPuzzles,
  puzzleId,
  readPuzzleLibrary,
  savePuzzles,
  type LibraryPuzzle,
} from '../../store/puzzle-library'
import { pgnHeader } from '../../lib/pgn-display'
import { useMateLine } from './useMateLine'
import { MoveInput, type MoveInputValue } from '../../components/MoveInput'
import { PlayBoard } from '../../components/play-board'
import { localReviews } from '../../store/review-cache'
import type { GameReview } from '../../types/review'

const SourceReview = lazy(() =>
  import('../Review/ReviewBoard').then(({ ReviewBoard }) => ({
    default: ReviewBoard,
  })),
)

async function loadCloudReviews(signal: AbortSignal) {
  if (!import.meta.env.VITE_SUPABASE_URL) return []
  const { cloud, cloudReview } = await import('../../lib/cloud')
  if (!cloud) return []
  const { data: auth, error: authError } = await cloud.auth.getSession()
  if (authError) throw authError
  if (!auth.session) return []
  const { data, error } = await cloud
    .from('games')
    .select('reviews(depth,payload)')
    .order('saved_at', { ascending: false })
    .order('id')
    .limit(20)
    .order('depth', { referencedTable: 'reviews', ascending: false })
    .limit(1, { referencedTable: 'reviews' })
    .abortSignal(signal)
  if (error) throw error
  return (data ?? []).flatMap(({ reviews }) => {
    try {
      return [cloudReview(reviews[0]?.payload)]
    } catch {
      return []
    }
  })
}

type PlayablePuzzle = Puzzle | LibraryPuzzle | RatedPuzzle

function originalGameLink(puzzle: LibraryPuzzle) {
  try {
    const link = new URL(
      createReviewLink(
        window.location.href,
        puzzle.source.pgn,
        puzzle.source.ply - 1,
      ),
    )
    link.searchParams.set('lang', locale)
    return link.href
  } catch {
    return undefined
  }
}

export default function PuzzlesPage() {
  const [side, setSide] = useState('both')
  const [rated, setRated] = useState<RatedPuzzle[]>([])
  const [level, setLevel] = useState<Difficulty>('medium')
  const [now, setNow] = useState(Date.now)
  const [dailyProgress, setDailyProgress] = useState(readProgress)
  const [libraryError, setLibraryError] = useState(false)
  const day = bangkokDay(now)
  const remaining = Math.max(0, Math.ceil((nextDaily(now) - now) / 1000))
  const countdown = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60].map(n => String(n).padStart(2, '0')).join(':')
  useEffect(() => {
    let cancelled = false
    loadRatedPuzzles().then(data => { if (!cancelled) setRated(data) }).catch(() => { if (!cancelled) setLibraryError(true) })
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [])
  const [saved, setSaved] = useState(readPuzzleLibrary)
  const [source, setSource] = useState(
    () => new URLSearchParams(window.location.search).get('source') ?? '',
  )
  const [puzzles, setPuzzles] = useState<PlayablePuzzle[]>(() =>
    source ? saved.filter((puzzle) => puzzle.source.id === source) : [],
  )
  const [round, setRound] = useState(0)
  const [mode, setMode] = useState<'daily' | 'masters' | 'saved' | 'generate' | 'rated'>(
    source ? 'saved' : 'generate',
  )
  const sources = Array.from(
    new Map(saved.map((puzzle) => [puzzle.source.id, puzzle.source])).values(),
  )
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState('')
  const [showSource, setShowSource] = useState(false)
  const active = useRef<AbortController | null>(null)
  const puzzle = puzzles[index]
  const [setDay, setSetDay] = useState(day)
  useEffect(() => {
    if (mode !== 'daily' || setDay === day) return
    setSetDay(day)
    setPuzzles(dailyPuzzles<PlayablePuzzle>(rated.length ? rated : masterPuzzles, new Date(day * 86400000)))
    setIndex(0)
    setRound(n => n + 1)
    setShowSource(false)
  }, [day, mode, rated, setDay])

  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )

  async function generate() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    setMode('generate')
    setProgress(translate('กำลังโหลดเกมที่เคยรีวิว…', 'Loading reviewed games…'))
    setMessage('')
    setShowSource(false)
    setIndex(0)
    setPuzzles([])
    try {
      let cloud: GameReview[] = []
      try {
        cloud = await loadCloudReviews(signal)
      } catch {
        if (!signal.aborted)
          setMessage(
            translate(
              'โหลดคลังออนไลน์ไม่ได้ กำลังใช้รีวิวในเครื่อง',
              'Could not load the online library. Using local reviews.',
            ),
          )
      }
      signal.throwIfAborted()
      const reviews = [...localReviews(), ...cloud]
      const results = await generatePuzzles(reviews, side, signal, (i, total) =>
        setProgress(
          translate(
            'กำลังตรวจตำแหน่ง {0}/{1}',
            'Checking position {0}/{1}',
            i,
            total,
          ),
        ),
      )
      setPuzzles(results)
      setRound((number) => number + 1)
      if (results.length) {
        try {
          await savePuzzles(results)
          if (!signal.aborted) setSaved(readPuzzleLibrary())
        } catch {
          if (!signal.aborted)
            setMessage(
              translate(
                'เล่นชุดนี้ได้ แต่บันทึกลงเครื่องไม่สำเร็จ',
                'You can play this set, but it could not be saved on this device.',
              ),
            )
        }
      }
      if (!results.length)
        setMessage((previous) =>
          [
            previous,
            reviews.length
              ? translate(
                  'ยังไม่พบตำแหน่งที่ผ่านเกณฑ์ ลองเลือกอีกฝ่ายหรือรีวิวเกมเพิ่ม',
                  'No eligible positions found. Try the other side or review more games.',
                )
              : translate(
                  'ยังไม่มีเกมที่รีวิวแล้ว ลองรีวิวเกมหรือลงชื่อเข้าใช้เพื่อโหลดคลัง',
                  'No reviewed games yet. Review a game or sign in to load your library.',
                ),
          ]
            .filter(Boolean)
            .join(' · '),
        )
    } catch {
      if (active.current === controller)
        setMessage(
          signal.aborted
            ? translate('หยุดตรวจตำแหน่งแล้ว', 'Position search stopped')
            : translate(
                'สร้างโจทย์ไม่สำเร็จ ลองใหม่อีกครั้ง',
                'Could not generate puzzles. Try again.',
              ),
        )
    } finally {
      if (active.current === controller) {
        active.current = null
        setProgress('')
      }
    }
  }

  function startSet(
    nextMode: 'daily' | 'masters' | 'saved' | 'rated',
    nextSource = source,
  ) {
    setMode(nextMode)
    setSetDay(day)
    setRound((number) => number + 1)
    setIndex(0)
    setShowSource(false)
    setMessage('')
    const selected =
      nextMode === 'daily'
        ? dailyPuzzles<PlayablePuzzle>(rated.length ? rated : masterPuzzles, new Date(now))
        : nextMode === 'rated' ? rated.filter(p => difficulty(p.rating) === level) : nextMode === 'masters'
          ? masterPuzzles
          : saved.filter(
              (puzzle) => !nextSource || puzzle.source.id === nextSource,
            )
    setPuzzles(selected)
    if (!selected.length)
      setMessage(
        translate(
          'ยังไม่มีโจทย์ที่บันทึกไว้ ลองสร้างจากหน้ารีวิวเกม',
          'No saved puzzles yet. Create puzzles from Game Review.',
        ),
      )
  }

  return (
    <main className="puzzles-page workspace-page mx-auto w-full space-y-4 px-4 py-4">
      <header className="space-y-3 mb-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {translate('โจทย์หมากรุก', 'Chess puzzles')}
        </h1>
      </header>
      <section
        className="panel puzzle-sets space-y-3"
        aria-label={translate('ชุดโจทย์', 'Puzzle sets')}
      >
        <div className="flex flex-wrap gap-2">
          <button
            className="control primary-control"
            disabled={!!progress || (!rated.length && !libraryError)}
            aria-pressed={mode === 'daily'}
            onClick={() => startSet('daily')}
          >
            {translate('โจทย์ประจำวัน', 'Daily puzzles')}
          </button>
          <button
            className="control"
            disabled={!!progress}
            aria-pressed={mode === 'masters'}
            onClick={() => startSet('masters')}
          >
            {translate('เกมผู้เล่นระดับสูง', 'Master games')}
          </button>
          <button
            className="control"
            disabled={!!progress}
            aria-pressed={mode === 'saved'}
            onClick={() => startSet('saved')}
          >
            {translate('โจทย์ที่บันทึกไว้', 'Saved puzzles')} ({saved.length})
          </button>
        </div>
        {mode === 'saved' && sources.length > 0 && (
          <label className="text-sm">
            {translate('กรองตามเกม', 'Filter by game')}{' '}
            <select
              className="control"
              value={source}
              onChange={(event) => {
                setSource(event.target.value)
                startSet('saved', event.target.value)
              }}
            >
              <option value="">{translate('ทุกเกม', 'All games')}</option>
              {sources.map((game, index) => (
                <option key={game.id} value={game.id}>
                  {index + 1}.{' '}
                  {pgnHeader(game.white) ?? translate('ขาว', 'White')} —{' '}
                  {pgnHeader(game.black) ?? translate('ดำ', 'Black')}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      <section className="panel puzzle-generator space-y-3">
        <div className="space-y-2 text-sm">
          <p>{translate('ชุดใหม่ใน', 'Next daily set in')} {countdown}</p>
          <p>{translate('วันนี้', 'Today')}: {dailyProgress[day]?.length ?? 0}/3 · {translate('ต่อเนื่อง', 'Streak')}: {streak(dailyProgress, day)}</p>
          <p>{translate('แก้สำเร็จสะสม (รายวัน)', 'Total daily solves')}: {Object.values(dailyProgress).reduce((n, ids) => n + ids.length, 0)}</p>
          <select className="control" aria-label={translate('ระดับ', 'Difficulty')} value={level} onChange={e => setLevel(e.target.value as Difficulty)}>
            <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
          </select>
          <button className="control" disabled={!rated.length || !!progress} onClick={() => startSet('rated')}>{translate('ฝึกโจทย์ Lichess', 'Lichess puzzles')} ({rated.length})</button>
          {libraryError && <p>{translate('คลังโจทย์ยังโหลดไม่ได้', 'Puzzle library unavailable')}</p>}
        </div>
        <h2 className="font-semibold">
          {translate('สร้างชุดโจทย์', 'Create a puzzle set')}
        </h2>
        <p className="text-sm text-secondary">
          {translate(
            'Stockfish คัดโจทย์รุกฆาตและชนะหมากจากรีวิวในเครื่องและเกมล่าสุดในคลัง',
            'Stockfish finds checkmate and material-winning puzzles in local reviews and recent library games.',
          )}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-sm">
            {translate('ฝึกฝ่าย', 'Practice as')}{' '}
            <select
              className="control"
              value={side}
              disabled={!!progress}
              onChange={(event) => setSide(event.target.value)}
            >
              <option value="both">
                {translate('ทั้งสองฝ่าย', 'Both sides')}
              </option>
              <option value="w">{translate('ขาว', 'White')}</option>
              <option value="b">{translate('ดำ', 'Black')}</option>
            </select>
          </label>
          <button
            className="control"
            disabled={!!progress}
            onClick={() => void generate()}
          >
            {translate('สร้างโจทย์', 'Generate puzzles')}
          </button>
          {progress && (
            <button className="control" onClick={() => active.current?.abort()}>
              {translate('หยุด', 'Stop')}
            </button>
          )}
        </div>
        {(progress || message) && <p role="status">{progress || message}</p>}
      </section>
      {puzzle && (
        <PuzzleBoard
          key={`${round}:${index}:${puzzleId(puzzle)}`}
          puzzle={puzzle}
          number={index + 1}
          total={puzzles.length}
          onSolved={() => { if (mode === "daily") setDailyProgress(recordSolved(setDay, puzzleId(puzzle))) }}
          onNext={() => {
            setIndex(index + 1)
            setShowSource(false)
          }}
          onSource={() => setShowSource(!showSource)}
          showSource={showSource}
          sourceUrl={'source' in puzzle ? originalGameLink(puzzle) : 'gameUrl' in puzzle ? puzzle.gameUrl : undefined}
        />
      )}
      {!puzzle && puzzles.length > 0 && (
        <section className="panel space-y-2">
          <p role="status">
            {translate('ฝึกครบ', 'Completed')} {puzzles.length}{' '}
            {translate('ข้อแล้ว', 'puzzles')}
          </p>
          <button className="control" onClick={() => setIndex(0)}>
            {translate('ฝึกชุดนี้อีกครั้ง', 'Practice this set again')}
          </button>
        </section>
      )}
      {puzzle && 'review' in puzzle && showSource && (
        <SourceReview review={puzzle.review} initialPly={puzzle.ply} />
      )}
    </main>
  )
}

function PuzzleBoard({
  puzzle,
  number,
  total,
  onSolved,
  onNext,
  onSource,
  showSource,
  sourceUrl,
}: {
  puzzle: PlayablePuzzle
  number: number
  total: number
  onSolved: () => void
  onNext: () => void
  onSource: () => void
  showSource: boolean
  sourceUrl?: string
}) {
  const isMate = puzzle.theme === 'mate'
  const { line, retry } = useMateLine(isMate && !('sequence' in puzzle) ? puzzle : undefined)
  const moves = useMemo(
    () =>
        'sequence' in puzzle ? ratedMoves(puzzle) : isMate ? Array.isArray(line)
          ? line
          : []
        : [new Chess(puzzle.fen).move(puzzle.solution)],
    [isMate, line, puzzle],
  )
  const [step, setStep] = useState(0)
  const [state, setState] = useState<'start' | 'retry' | 'solved' | 'reveal'>(
    'start',
  )
  const next = moves[step]
  const revealing = state === 'reveal' && !!next
  const done = state === 'solved' || (state === 'reveal' && !next)
  const replying = !done && !revealing && step % 2 === 1
  const lastMove = moves[step - 1]
  const fen = lastMove?.after ?? puzzle.fen
  const game = useMemo(() => new Chess(fen), [fen])
  const orientation = puzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w'
  const side =
    orientation === 'w' ? translate('ขาว', 'White') : translate('ดำ', 'Black')
  const prompt = isMate
    ? translate('หาวิธีรุกฆาตให้ฝ่าย{0}', 'Find checkmate for {0}', side)
    : translate('หาตาที่ดีที่สุดของฝ่าย{0}', 'Find the best move for {0}', side)
  const solution = moves.map((move) => move.san).join(' ')

  useEffect(() => {
    if (!replying && !revealing) return
    const timer = window.setTimeout(
      () => setStep((ply) => ply + 1),
      revealing ? 650 : 260,
    )
    return () => window.clearTimeout(timer)
  }, [replying, revealing, step])

  function playSolution() {
    setStep(0)
    setState('reveal')
  }

  const canMove = !done && !replying && !revealing && !!next

  function play({ from, to, promotion }: MoveInputValue) {
    if (!canMove || !next) return false
    if (from + to + (promotion ?? '') !== next.lan) {
      setState('retry')
      return false
    }
    setStep(step + 1)
    if (step + 1 === moves.length) onSolved()
    setState(step + 1 === moves.length ? 'solved' : 'start')
    return true
  }

  function status() {
    if (revealing)
      return translate(
        'กำลังเล่นเฉลย {0}/{1}',
        'Playing solution {0}/{1}',
        step,
        moves.length,
      )
    if (done)
      return (
        (state === 'solved'
          ? translate('ถูกต้อง · ', 'Correct · ')
          : translate('เฉลย · ', 'Solution · ')) + solution
      )
    if (line === 'error')
      return translate(
        'โหลดแนวรุกฆาตไม่สำเร็จ',
        'Could not load the checkmate line',
      )
    if (!next)
      return translate('กำลังเตรียมแนวรุกฆาต…', 'Preparing the checkmate line…')
    if (replying) return translate('คู่แข่งกำลังตอบ…', 'Opponent is responding…')
    if (state === 'retry') return translate('ลองอีกครั้ง', 'Try again')
    if (step)
      return translate(
        isMate ? 'ถูกต้อง เดินต่อจนรุกฆาต' : 'ถูกต้อง หาตาเดินที่ดีที่สุดต่อไป',
        'Correct. Keep going.',
      )
    return prompt
  }

  return (
    <section
      className="puzzle-workspace grid items-start gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
      aria-label={translate('กระดานโจทย์', 'Puzzle board')}
    >
      <div className="panel puzzle-board-panel w-full">
        <PlayBoard
          game={game}
          fen={fen}
          orientation={orientation}
          lastMove={lastMove}
          canMove={canMove}
          play={play}
        />
      </div>
      <div className="panel puzzle-actions space-y-3">
        <h2 className="font-semibold">
          {translate('ข้อ', 'Puzzle')} {number} / {total} ·{' '}
          {'rating' in puzzle ? difficulty(puzzle.rating) + ' · ' + puzzle.rating : puzzleThemes[puzzle.theme]}
        </h2>
        <p role="status">{status()}</p>
        {!done && !revealing && line !== 'error' && (
          <MoveInput fen={fen} canMove={canMove} play={play} />
        )}
        <div className="flex flex-wrap gap-2">
          {done ? (
            <>
              <button className="control primary-control" onClick={onNext}>
                {number === total
                  ? translate('จบชุดฝึก', 'Finish practice')
                  : translate('ข้อถัดไป', 'Next puzzle')}
              </button>
              <button className="control" onClick={playSolution}>
                {translate('ดูเฉลยอีกครั้ง', 'Replay solution')}
              </button>
              {'review' in puzzle ? (
                <button
                  className="control"
                  aria-expanded={showSource}
                  onClick={onSource}
                >
                  {showSource
                    ? translate('ซ่อนเกมต้นฉบับ', 'Hide original game')
                    : translate('เปิดเกมต้นฉบับ', 'Open original game')}
                </button>
              ) : (
                sourceUrl && (
                  <a className="control" href={sourceUrl} target="_blank" rel="noopener noreferrer">
                    {translate('เปิดเกมต้นฉบับ', 'Open original game')}
                  </a>
                )
              )}
            </>
          ) : line === 'error' ? (
            <>
              <button className="control" onClick={retry}>
                {translate('ลองโหลดอีกครั้ง', 'Retry loading')}
              </button>
              <button className="control" onClick={onNext}>
                {translate('ข้ามข้อนี้', 'Skip puzzle')}
              </button>
            </>
          ) : (
            !revealing && (
              <button
                className="control"
                disabled={!next || replying}
                onClick={playSolution}
              >
                {translate('ดูเฉลย', 'Show solution')}
              </button>
            )
          )}
        </div>
      </div>
    </section>
  )
}
