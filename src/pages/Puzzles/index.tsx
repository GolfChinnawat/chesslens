import { locale, translate } from '../../i18n/locale'
import { Chess } from 'chess.js'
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

type PlayablePuzzle = Puzzle | LibraryPuzzle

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
  const [saved, setSaved] = useState(readPuzzleLibrary)
  const [source, setSource] = useState(
    () => new URLSearchParams(window.location.search).get('source') ?? '',
  )
  const [puzzles, setPuzzles] = useState<PlayablePuzzle[]>(() =>
    source ? saved.filter((puzzle) => puzzle.source.id === source) : [],
  )
  const [round, setRound] = useState(0)
  const [mode, setMode] = useState<'daily' | 'masters' | 'saved' | 'generate'>(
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
    nextMode: 'daily' | 'masters' | 'saved',
    nextSource = source,
  ) {
    setMode(nextMode)
    setRound((number) => number + 1)
    setIndex(0)
    setShowSource(false)
    setMessage('')
    const selected =
      nextMode === 'daily'
        ? dailyPuzzles(masterPuzzles)
        : nextMode === 'masters'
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
    <main className="mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-8">
      <header className="space-y-3 mb-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {translate('โจทย์หมากรุก', 'Chess puzzles')}
        </h1>
      </header>
      <section
        className="panel space-y-3"
        aria-label={translate('ชุดโจทย์', 'Puzzle sets')}
      >
        <div className="flex flex-wrap gap-2">
          <button
            className="control"
            disabled={!!progress}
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
      <section className="panel space-y-3">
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
            className="control primary-control"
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
          onNext={() => {
            setIndex(index + 1)
            setShowSource(false)
          }}
          onSource={() => setShowSource(!showSource)}
          showSource={showSource}
          sourceUrl={'source' in puzzle ? originalGameLink(puzzle) : undefined}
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
  onNext,
  onSource,
  showSource,
  sourceUrl,
}: {
  puzzle: PlayablePuzzle
  number: number
  total: number
  onNext: () => void
  onSource: () => void
  showSource: boolean
  sourceUrl?: string
}) {
  const game = useMemo(() => new Chess(puzzle.fen), [puzzle.fen])
  const [state, setState] = useState<'start' | 'retry' | 'solved' | 'reveal'>(
    'start',
  )
  const done = state === 'solved' || state === 'reveal'
  const side =
    game.turn() === 'w' ? translate('ขาว', 'White') : translate('ดำ', 'Black')
  const prompt =
    'source' in puzzle &&
    masterPuzzles.some((item) => item.source.id === puzzle.source.id)
      ? translate(
          'หาวิธีรุกฆาตที่เร็วที่สุดให้ฝ่าย{0}',
          'Find the fastest checkmate for {0}',
          side,
        )
      : translate('หาตาที่ดีที่สุดของฝ่าย{0}', 'Find the best move for {0}', side)
  const fen = done
    ? new Chess(puzzle.fen).move(puzzle.solution).after
    : puzzle.fen

  return (
    <section
      className="grid items-start gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
      aria-label={translate('กระดานโจทย์', 'Puzzle board')}
    >
      <div className="panel w-full max-w-lg">
        <PlayBoard
          game={game}
          fen={fen}
          orientation={game.turn()}
          canMove={!done}
          play={({ from, to, promotion }) => {
            const correct = from + to + (promotion ?? '') === puzzle.solution
            setState(correct ? 'solved' : 'retry')
            return correct
          }}
        />
      </div>
      <div className="panel space-y-3">
        <h2 className="font-semibold">
          {translate('ข้อ', 'Puzzle')} {number} / {total} ·{' '}
          {puzzleThemes[puzzle.theme]}
        </h2>
        <p role="status">
          {state === 'start'
            ? prompt
            : state === 'retry'
              ? translate('ลองอีกครั้ง', 'Try again')
              : (state === 'solved'
                  ? translate('ถูกต้อง · ', 'Correct · ')
                  : translate('เฉลย · ', 'Solution · ')) + puzzle.san}
        </p>
        <div className="flex flex-wrap gap-2">
          {done ? (
            <>
              <button className="control primary-control" onClick={onNext}>
                {number === total
                  ? translate('จบชุดฝึก', 'Finish practice')
                  : translate('ข้อถัดไป', 'Next puzzle')}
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
                  <a className="control" href={sourceUrl}>
                    {translate('เปิดเกมต้นฉบับ', 'Open original game')}
                  </a>
                )
              )}
            </>
          ) : (
            <button className="control" onClick={() => setState('reveal')}>
              {translate('ดูเฉลย', 'Show solution')}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
