import { Chess } from 'chess.js'
import type { Puzzle } from '../analysis/puzzles'
import { reviewKey } from './review-cache'

const storageKey = 'chesslens.puzzles.v1'
const limit = 120

export type LibraryPuzzle = Pick<
  Puzzle,
  'fen' | 'theme' | 'solution' | 'san' | 'mateLine'
> & {
  source: {
    id: string
    pgn: string
    ply: number
    white?: string
    black?: string
  }
}

type PuzzleLibrary = {
  positions: (Omit<LibraryPuzzle, 'source'> & {
    sourceId: string
    ply: number
  })[]
  games: Record<string, Omit<LibraryPuzzle['source'], 'ply' | 'id'>>
}

export function puzzleId(puzzle: Pick<LibraryPuzzle, 'fen'>) {
  return puzzle.fen.split(' ', 4).join(' ')
}

export function readPuzzleLibrary(): LibraryPuzzle[] {
  try {
    const data: PuzzleLibrary | null = JSON.parse(
      localStorage.getItem(storageKey) ?? 'null',
    )
    if (!Array.isArray(data?.positions) || !data.games) return []
    return data.positions
      .slice(0, limit)
      .flatMap(({ sourceId, ply, ...position }) => {
        const game = data.games[sourceId]
        if (
          typeof game?.pgn !== 'string' ||
          !Number.isInteger(ply) ||
          ply < 1 ||
          (position.theme !== 'mate' && position.theme !== 'material')
        )
          return []
        try {
          const move = new Chess(position.fen).move(position.solution)
          return [
            {
              ...position,
              san: move.san,
              source: { ...game, id: sourceId, ply },
            },
          ]
        } catch {
          return []
        }
      })
  } catch {
    return []
  }
}

export async function savePuzzles(puzzles: Puzzle[]) {
  const entries = await Promise.all(
    puzzles.map(
      async ({ review, ply, fen, theme, solution, san, mateLine }) => {
        const { game } = review
        const id = await reviewKey(game, 12)
        return {
          fen,
          theme,
          solution,
          san,
          mateLine,
          source: {
            id,
            pgn: game.pgn,
            ply,
            white: game.headers.White,
            black: game.headers.Black,
          },
        }
      },
    ),
  )
  const unique = new Map<string, LibraryPuzzle>()
  for (const puzzle of [...entries, ...readPuzzleLibrary()]) {
    const key = puzzleId(puzzle)
    if (!unique.has(key)) unique.set(key, puzzle)
    if (unique.size === limit) break
  }
  const games: PuzzleLibrary['games'] = {}
  const positions = [...unique.values()].map(({ source, ...position }) => {
    const { id, ply, ...game } = source
    games[id] = game
    return { ...position, sourceId: id, ply }
  })
  localStorage.setItem(storageKey, JSON.stringify({ positions, games }))
  return entries
}

export function dailyPuzzles<T>(
  pool: T[],
  now = new Date(),
  count = 3,
) {
  if (pool.length <= count) return pool
  // Bangkok is UTC+7 throughout the year. Work in calendar days, independent of the device locale.
  const day = Math.floor((now.getTime() + 7 * 60 * 60 * 1000) / 86_400_000)
  const start = (((day * count) % pool.length) + pool.length) % pool.length
  return [...pool.slice(start), ...pool.slice(0, start)].slice(0, count)
}
