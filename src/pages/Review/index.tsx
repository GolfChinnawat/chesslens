import { Chessboard } from '../../components/chessboard'
import { readReviewLink } from '../../analysis/review-link'
import { translate } from '../../i18n/locale'
import { readPracticeQueue } from '../../store/practice-queue'
import { SavedPractice } from './Practice'
import { useEffect, useRef, useState } from 'react'
import { analyzeGame } from '../../analysis/review'
import { StockfishEngine } from '../../engine'
import { reviewText as t } from '../../i18n/review-th'
import { readReview, reviewKey, saveReview } from '../../store/review-cache'
import type { GameReview, ImportedGame, ReviewDepth } from '../../types/review'
import { Import, parseOnlineGame } from './Import'
import { ReviewBoard } from './ReviewBoard'

export default function ReviewPage() {
  const [onlinePgn] = useState(() => {
    if (!new URLSearchParams(window.location.search).has('online')) return ''
    if (typeof window.history.state?.reviewPgn === 'string')
      return window.history.state.reviewPgn as string
    try {
      return sessionStorage.getItem('chesslens.online-review') ?? ''
    } catch {
      return ''
    }
  })
  const [onlineGames] = useState(() => parseOnlineGame(onlinePgn))
  const [shared] = useState(() => readReviewLink(window.location.hash))
  const [showShared, setShowShared] = useState(!!shared)
  const [reviewPly, setReviewPly] = useState(0)
  const [practice, setPractice] = useState<ReturnType<
    typeof readPracticeQueue
  > | null>(null)
  const [review, setReview] = useState<GameReview | null>(readReview)
  const [partial, setPartial] = useState<GameReview | null>(null)
  const [opening, setOpening] = useState(
    () => !!onlinePgn || !!shared || !review,
  )
  const [progress, setProgress] = useState<{
    done: number
    total: number
    seconds: number
  } | null>(null)
  const [message, setMessage] = useState('')
  const engine = useRef<StockfishEngine | null>(null)
  const active = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      active.current?.abort()
      engine.current?.destroy()
      engine.current = null
    }
  }, [])

  async function start(
    game: ImportedGame,
    depth: ReviewDepth,
    multiPV: number,
    initialPly = 0,
  ) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setMessage('')
    setProgress({ done: 0, total: 0, seconds: 0 })
    try {
      const key = await reviewKey(game, depth, multiPV)
      controller.signal.throwIfAborted()
      const cached = readReview(key)
      const result =
        cached ??
        (await analyzeGame(
          (engine.current ??= new StockfishEngine()),
          game,
          depth,
          controller.signal,
          (done, total, seconds) => {
            setProgress({ done, total, seconds })
          },
          {
            multiPV,
            onPartial: initialPly === 0 && !showShared ? setPartial : undefined,
          },
        ))
      controller.signal.throwIfAborted()
      const finished = { ...result, game }
      setReview(finished)
      setReviewPly(initialPly)
      setShowShared(false)
      setOpening(false)
      if (!saveReview(key, finished)) setMessage(t.cacheFailed)
    } catch {
      setMessage(controller.signal.aborted ? t.cancelled : t.failed)
    } finally {
      active.current = null
      setProgress(null)
      setPartial(null)
    }
  }

  function openPracticeQueue() {
    setPractice(readPracticeQueue())
  }

  return (
    <main className="review-page workspace-page mx-auto w-full px-4 py-4">
      <header className="space-y-3 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold sm:text-3xl">{t.title}</h1>
          {opening && !practice && !partial && (
            <button
              className="control"
              disabled={!!progress}
              onClick={openPracticeQueue}
            >
              {translate('ชุดฝึกของฉัน', 'My practice queue')}
            </button>
          )}
          {!opening && !practice && (
            <button
              className="control"
              onClick={() => {
                setOpening(true)
                setMessage('')
              }}
            >
              {t.load}
            </button>
          )}
        </div>
      </header>
      {practice &&
        (practice.length ? (
          <SavedPractice entries={practice} onClose={() => setPractice(null)} />
        ) : (
          <section className="panel space-y-3">
            <p>
              {translate(
                'ยังไม่มีตาที่บันทึกไว้ ลองโหมดฝึกจากตาพลาดในเกมที่รีวิวแล้ว',
                'No saved mistakes yet. Try Practice mistakes in a reviewed game.',
              )}
            </p>
            <button className="control" onClick={() => setPractice(null)}>
              {translate('กลับไปหน้ารีวิว', 'Back to review')}
            </button>
          </section>
        ))}
      {!practice && showShared && shared && (
        <section className="panel max-w-xl space-y-3">
          <h2 className="font-semibold">
            {translate('ตำแหน่งที่แชร์', 'Shared position')} · {shared.ply}
          </h2>
          <Chessboard
            id="shared-review-board"
            position={shared.fen}
            arePiecesDraggable={false}
            areArrowsAllowed={false}
            customLightSquareStyle={{ backgroundColor: 'var(--board-light)' }}
            customDarkSquareStyle={{ backgroundColor: 'var(--board-dark)' }}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className="control primary-control"
              disabled={!!progress}
              onClick={() => void start(shared.game, 12, 3, shared.ply)}
            >
              {t.analyze}
            </button>
            <button
              className="control"
              disabled={!!progress}
              onClick={() => setShowShared(false)}
            >
              {t.load}
            </button>
          </div>
        </section>
      )}
      {!practice && !showShared && opening && !partial && (
        <Import
          initialPgn={onlinePgn}
          initialGames={onlineGames}
          busy={!!progress}
          cached={review}
          onRestore={() => {
            setOpening(false)
            setMessage('')
          }}
          onAnalyze={(game, depth, multiPV) => void start(game, depth, multiPV)}
        />
      )}
      {progress && (
        <section className="panel mt-4 max-w-3xl">
          <p role="status">
            {progress.total
              ? t.progress(progress.done, progress.total)
              : t.analyze}
          </p>
          <progress
            aria-label={t.analyze}
            className="mt-2 w-full accent-accent"
            value={progress.total ? progress.done : undefined}
            max={progress.total || 1}
          />
          {progress.seconds > 0 && (
            <p className="mt-1 text-sm text-secondary">
              {t.eta(progress.seconds)}
            </p>
          )}
          <button
            className="control mt-2"
            onClick={() => active.current?.abort()}
          >
            {t.cancel}
          </button>
        </section>
      )}
      {!practice && (partial || (!opening && review)) && (
        <div className="mt-4">
          <ReviewBoard
            key={(partial ?? review)?.game.pgn}
            review={(partial ?? review)!}
            analyzing={!!partial}
            initialPly={partial ? 0 : reviewPly}
            initialFlipped={
              onlineGames[0]?.pgn === (partial ?? review)?.game.pgn &&
              new URLSearchParams(location.search).get('online') === 'b'
            }
            onOpenPracticeQueue={openPracticeQueue}
          />
        </div>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-amber-200">
          {message}
        </p>
      )}
    </main>
  )
}
