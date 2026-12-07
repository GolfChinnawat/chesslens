import { Chess, type Color } from 'chess.js'

export type PracticePuzzle = {
  fen: string
  side: Color
  best: { uci: string; san: string }
}

const key = 'chesslens.practice-mistakes.v1'
export const puzzleId = ({ fen, best }: PracticePuzzle) =>
  fen.split(' ').slice(0, 4).join(' ') + ' ' + best.uci

export function readPracticeQueue(): PracticePuzzle[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(entries)) return []
    return entries.slice(0, 100).flatMap((entry: PracticePuzzle) => {
      try {
        const board = new Chess(entry.fen)
        const move = board.move(entry.best.uci)
        return move.color === entry.side ? [entry] : []
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

export function updatePracticeQueue(puzzle: PracticePuzzle, keep: boolean) {
  try {
    const remaining = readPracticeQueue().filter(
      (entry) => puzzleId(entry) !== puzzleId(puzzle),
    )
    if (keep) remaining.unshift(puzzle)
    localStorage.setItem(key, JSON.stringify(remaining.slice(0, 100)))
    return true
  } catch {
    return false
  }
}
