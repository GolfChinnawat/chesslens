import { Chess } from 'chess.js'
export type RatedPuzzle = { fen: string; solution: string; san: string; theme: 'mate' | 'material'; lichessId: string; rating: number; sequence: string[]; gameUrl: string }
export type Difficulty = 'easy' | 'medium' | 'hard'
export function difficulty(rating: number): Difficulty { return rating < 1400 ? 'easy' : rating < 2000 ? 'medium' : 'hard' }
export async function loadRatedPuzzles(): Promise<RatedPuzzle[]> {
  const response = await fetch(import.meta.env.BASE_URL + 'puzzles/lichess.json')
  if (!response.ok) throw new Error('Puzzle library unavailable')
  return response.json()
}
export function ratedMoves(puzzle: RatedPuzzle) {
  const board = new Chess(puzzle.fen)
  return puzzle.sequence.map(move => board.move(move))
}
