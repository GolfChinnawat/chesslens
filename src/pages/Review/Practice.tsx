import { translate } from '../../i18n/locale'
import { strategicHint } from '../../analysis/practice-hint'
import { useState } from 'react'
import { Chess, type Color, type Square } from 'chess.js'
import { Chessboard } from '../../components/chessboard'
import type { GameReview } from '../../types/review'
import {
  puzzleId,
  updatePracticeQueue,
  type PracticePuzzle,
} from '../../store/practice-queue'
import { missedClasses, type MoveGrade } from '../../analysis/classify'

export function Practice({
  review,
  grades,
  onClose,
}: {
  review: GameReview
  grades: (MoveGrade | undefined)[]
  onClose: () => void
}) {
  const [side, setSide] = useState<Color>(() =>
    review.game.username?.toLowerCase() ===
      review.game.headers.Black?.toLowerCase() && review.game.username
      ? 'b'
      : 'w',
  )
  const [index, setIndex] = useState(0)
  const entries = review.positions.flatMap(({ move }, ply) =>
    move?.color === side &&
    grades[ply] &&
    missedClasses.has(grades[ply]!.kind) &&
    review.evaluations[ply - 1].lines[0]?.moves[0]
      ? [ply]
      : [],
  )
  return (
    <section className="panel practice-shell mx-auto space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {translate('ฝึกจากตาพลาด', 'Practice mistakes')}
        </h2>
        <button className="control" onClick={onClose}>
          {translate('กลับไปหน้ารีวิว', 'Back to review')}
        </button>
      </div>
      <label className="text-sm">
        {translate('ฝึกฝ่าย', 'Practice as')}{' '}
        <select
          className="control"
          value={side}
          onChange={(event) => {
            setSide(event.target.value as Color)
            setIndex(0)
          }}
        >
          <option value="w">{translate('ขาว', 'White')}</option>
          <option value="b">{translate('ดำ', 'Black')}</option>
        </select>
      </label>
      {entries[index] === undefined ? (
        <p>
          {entries.length
            ? translate('ฝึกครบแล้ว', 'Practice complete')
            : translate(
                'ไม่มีตาพลาดที่ใช้ฝึกสำหรับฝ่ายนี้',
                'No mistakes to practice for this side',
              )}
        </p>
      ) : (
        <>
          <p>
            {translate('ข้อ', 'Puzzle')} {index + 1} / {entries.length}{' '}
            {translate(
              '· หาตาที่ Stockfish แนะนำ',
              '· Find Stockfish’s recommended move',
            )}
          </p>
          <Exercise
            key={entries[index]}
            puzzle={{
              fen: review.positions[entries[index] - 1].fen,
              side,
              best: review.evaluations[entries[index] - 1].lines[0].moves[0],
            }}
            onNext={() => setIndex(index + 1)}
          />
        </>
      )}
      {index === entries.length && index > 0 && (
        <button className="control" onClick={() => setIndex(0)}>
          {translate('เริ่มฝึกใหม่', 'Restart practice')}
        </button>
      )}
    </section>
  )
}

export function SavedPractice({
  entries,
  onClose,
}: {
  entries: PracticePuzzle[]
  onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const puzzle = entries[index]
  return (
    <section className="panel practice-shell mx-auto space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {translate('ฝึกตาที่บันทึกไว้', 'Practice saved mistakes')}
        </h2>
        <button className="control" onClick={onClose}>
          {translate('กลับไปหน้ารีวิว', 'Back to review')}
        </button>
      </div>
      {puzzle ? (
        <>
          <p>
            {index + 1} / {entries.length} ·{' '}
            {puzzle.side === 'w'
              ? translate('ขาวเดิน', 'White to move')
              : translate('ดำเดิน', 'Black to move')}
          </p>
          <Exercise
            key={puzzleId(puzzle)}
            puzzle={puzzle}
            onNext={() => setIndex(index + 1)}
          />
        </>
      ) : (
        <p>
          {translate(
            'ฝึกครบแล้ว ข้อที่ยังตอบไม่ได้จะอยู่ในชุดฝึกครั้งถัดไป',
            'Practice complete. Unsolved puzzles stay in the queue.',
          )}
        </p>
      )}
    </section>
  )
}

function Exercise({
  puzzle,
  onNext,
}: {
  puzzle: PracticePuzzle
  onNext: () => void
}) {
  const { fen, side, best } = puzzle
  const game = new Chess(fen)
  const [missed, setMissed] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  function save(keep: boolean) {
    if (!updatePracticeQueue(puzzle, keep)) setStorageFailed(true)
  }
  const from = best.uci.slice(0, 2) as Square
  const to = best.uci.slice(2, 4) as Square
  const [selected, setSelected] = useState<Square>()
  const [promotion, setPromotion] = useState<{ from: Square; to: Square }>()
  const [state, setState] = useState<'start' | 'wrong' | 'correct' | 'reveal'>(
    'start',
  )
  const [hint, setHint] = useState(0)
  const done = state === 'correct' || state === 'reveal'
  function attempt(start: Square, stop: Square, piece?: string) {
    if (done) return false
    const legal = game
      .moves({ square: start, verbose: true })
      .filter((move) => move.to === stop)
    if (!legal.length) return false
    if (legal[0].promotion && !piece) {
      setPromotion({ from: start, to: stop })
      return false
    }
    const move = legal.find((candidate) => candidate.promotion === piece)
    if (!move) return false
    const correct = move.lan === best.uci
    if (!correct) {
      setMissed(true)
      save(true)
    } else if (!missed && !hint) {
      save(false)
    }
    setState(correct ? 'correct' : 'wrong')
    setPromotion(undefined)
    setSelected(undefined)
    return correct
  }
  return (
    <div className="practice-exercise mx-auto w-full">
      <div className="practice-board"><Chessboard
        customLightSquareStyle={{ backgroundColor: 'var(--board-light)' }}
        customDarkSquareStyle={{ backgroundColor: 'var(--board-dark)' }}
        id="practice-board"
        position={state === 'correct' ? game.move(best.uci).after : fen}
        boardOrientation={side === 'w' ? 'white' : 'black'}
        arePiecesDraggable={!done}
        areArrowsAllowed={false}
        showPromotionDialog={false}
        customSquareStyles={Object.fromEntries(
          [selected, hint >= 2 ? from : undefined]
            .filter(Boolean)
            .map((square) => [
              square,
              { boxShadow: 'inset 0 0 0 3px #a3e635' },
            ]),
        )}
        customArrows={state === 'reveal' ? [[from, to, '#a3e635']] : []}
        onPieceDrop={(start, stop) => attempt(start, stop)}
        onSquareClick={(square) => {
          if (
            !done &&
            !(
              selected &&
              game.get(square)?.color !== side &&
              attempt(selected, square)
            )
          )
            setSelected(game.get(square)?.color === side ? square : undefined)
        }}
      /></div>
      <div className="practice-controls space-y-3">
      {promotion && (
        <div
          role="group"
          aria-label={translate('เลื่อนขั้นเบี้ย', 'Promote pawn')}
          className="flex gap-2"
        >
          {['q', 'r', 'b', 'n'].map((piece) => (
            <button
              className="control uppercase"
              key={piece}
              onClick={() => attempt(promotion.from, promotion.to, piece)}
            >
              {piece}
            </button>
          ))}
        </div>
      )}
      <p role="status">
        {state === 'wrong'
          ? translate('ลองหาตาอื่นอีกครั้ง', 'Try another move')
          : state === 'correct'
            ? translate('ถูกต้อง · ', 'Correct · ') + best.san
            : state === 'reveal'
              ? translate('เฉลย · ', 'Solution · ') + best.san
              : hint >= 2
                ? translate('ลองเดินหมากจากช่อง ', 'Try moving the piece on ') +
                  from
                : translate(
                    'เลือกหมากแล้วเลือกช่อง หรือใช้การลาก',
                    'Click a piece and destination, or drag it',
                  )}
      </p>
      {hint > 0 && !done && (
        <p className="rounded-xl border border-line bg-raised p-3 text-secondary" role="status">
          {strategicHint(fen, best.uci)}
        </p>
      )}
      {storageFailed && (
        <p role="status">
          {translate(
            'บันทึกชุดฝึกในเบราว์เซอร์ไม่ได้',
            'Could not save the practice queue in this browser.',
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="control"
          disabled={done || hint >= 2}
          onClick={() => setHint((level) => level + 1)}
        >
          {translate('คำใบ้', 'Hint')}
        </button>
        <button
          className="control"
          disabled={done}
          onClick={() => {
            setPromotion(undefined)
            save(true)
            setState('reveal')
          }}
        >
          {translate('เฉลย', 'Solution')}
        </button>
        <button className="control" disabled={!done} onClick={onNext}>
          {translate('ข้อถัดไป', 'Next puzzle')}
        </button>
      </div>
      </div>
    </div>
  )
}
