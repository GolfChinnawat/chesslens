import { afterEach, expect, it, vi } from 'vitest'
import { Chess } from 'chess.js'
import { masterPuzzles } from '../src/analysis/master-puzzles'
import {
  dailyPuzzles,
  readPuzzleLibrary,
  savePuzzles,
} from '../src/store/puzzle-library'

afterEach(() => vi.unstubAllGlobals())

it('keeps the same daily selection until midnight in Bangkok', () => {
  const get = (time: string) => dailyPuzzles(masterPuzzles, new Date(time))
  expect(get('2026-12-08T00:00:00+07:00')).toEqual(
    get('2026-12-08T23:59:59+07:00'),
  )
  expect(get('2026-12-08T23:59:59+07:00')).not.toEqual(
    get('2026-12-09T00:00:00+07:00'),
  )
})

it('places each master position and solution at the cited game ply', () => {
  expect(masterPuzzles).toHaveLength(5)
  for (const puzzle of masterPuzzles) {
    const game = new Chess()
    game.loadPgn(puzzle.source.pgn)
    const move = game.history({ verbose: true })[puzzle.source.ply - 1]
    expect(move.before).toBe(puzzle.fen)
    expect(move.lan).toBe(puzzle.solution)
    expect(game.isCheckmate()).toBe(true)
  }
})

it('keeps one copy of a puzzle and can reopen it without the source review cache', async () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  const { source, ...puzzle } = masterPuzzles[0]
  const reviewedPuzzle = {
    ...puzzle,
    ply: source.ply,
    review: {
      game: {
        pgn: source.pgn,
        headers: { White: source.white, Black: source.black },
      },
      depth: 12 as const,
      positions: [],
      evaluations: [],
    },
  }
  await savePuzzles([reviewedPuzzle, reviewedPuzzle])
  expect(data.size).toBe(1)
  expect(readPuzzleLibrary()).toMatchObject([
    { ...puzzle, source: { pgn: source.pgn, ply: source.ply } },
  ])
})
