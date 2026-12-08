import { StockfishEngine } from '../engine'
import type { GameReview } from '../types/review'
import {
  puzzleCandidates,
  puzzleDepth,
  qualifyPuzzle,
  type Puzzle,
} from './puzzles'

export async function generatePuzzles(
  reviews: GameReview[],
  side: string,
  signal: AbortSignal,
  onProgress: (index: number, total: number) => void,
) {
  const engine = new StockfishEngine()
  const candidates = puzzleCandidates(reviews, side)
  const results: Puzzle[] = []
  try {
    for (const [index, candidate] of candidates.entries()) {
      signal.throwIfAborted()
      onProgress(index + 1, candidates.length)
      const result = await engine.analyze(candidate.fen, {
        depth: puzzleDepth,
        multiPV: 2,
        signal,
      })
      const verified = qualifyPuzzle(candidate, result)
      if (verified) results.push(verified)
      if (results.length >= 8) break
    }
    signal.throwIfAborted()
    return results
  } finally {
    engine.destroy()
  }
}
