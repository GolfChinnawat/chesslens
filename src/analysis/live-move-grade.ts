import { Chess, type Move } from 'chess.js'
import { basicClass, winPercent, type MoveClass } from './classify'
import type { StockfishEngine } from '../engine'
import { normalizeScore } from './score'

export async function gradeLiveMove(
  engine: Pick<StockfishEngine, 'analyze'>,
  move: Move,
  initialFen: string,
  previousMoves: string[],
  signal: AbortSignal,
  terminal: 'mate' | 'draw' | null,
): Promise<MoveClass> {
  if (terminal === 'mate') return 'best'
  if (new Chess(move.before).moves().length === 1) return 'forced'
  const options = { movetime: 180, signal }
  const before = await engine.analyze(initialFen, {
    ...options,
    moves: previousMoves,
  })
  signal.throwIfAborted()
  if (!before.bestMove) throw new Error('Missing best move')
  if (before.bestMove === move.lan) return 'best'
  const beforeScore = before.lines[0]?.score
  if (!beforeScore) throw new Error('Missing position score')
  const afterScore =
    terminal === 'draw'
      ? { kind: 'cp' as const, value: 0 }
      : (
          await engine.analyze(initialFen, {
            ...options,
            moves: [...previousMoves, move.lan],
          })
        ).lines[0]?.score
  if (!afterScore) throw new Error('Missing position score')

  const previous = winPercent(
    normalizeScore(beforeScore, move.color),
    move.color,
  )
  const next = winPercent(
    normalizeScore(afterScore, move.color === 'w' ? 'b' : 'w'),
    move.color,
  )
  return basicClass(Math.max(0, previous - next), false, previous, next)
}
