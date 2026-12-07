import { Chess } from 'chess.js'
import { afterEach, expect, it, vi } from 'vitest'
import { isAlienGambit } from '../src/analysis/opening-filter'
import { createReviewLink, readReviewLink } from '../src/analysis/review-link'
import {
  readPracticeQueue,
  updatePracticeQueue,
} from '../src/store/practice-queue'

const alien = '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Ng5 h6 6. Nxf7 *'

afterEach(() => vi.unstubAllGlobals())

it('recognizes Alien Gambit from the moves and accepts the Nd2 transposition', () => {
  expect(isAlienGambit(alien)).toBe(true)
  expect(isAlienGambit(alien.replace('Nc3', 'Nd2'))).toBe(true)
  expect(isAlienGambit(alien.replace('Nxf7', 'N5f3'))).toBe(false)
  expect(isAlienGambit('[Opening "Alien Gambit"]\n\n1. e4 e5 *')).toBe(false)
})

it('opens a shared game at the same position and excludes the original comments', () => {
  const url = new URL(
    createReviewLink(
      'https://example.test/chesslens/?view=review&online=1',
      alien.replace('e4 c6', 'e4 {private note} c6'),
      10,
    ),
  )
  const game = new Chess()
  game.loadPgn(alien)
  expect(url.search).toBe('?view=review')
  const shared = readReviewLink(url.hash)
  expect(shared?.game.pgn).not.toContain('private note')
  expect(shared).toMatchObject({
    ply: 10,
    fen: game.history({ verbose: true })[9].after,
  })
  expect(readReviewLink('#game=invalid&ply=10')).toBeNull()
})

it('deduplicates saved mistakes and removes a solved puzzle across visits', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  const puzzle = {
    fen: new Chess().fen(),
    side: 'w' as const,
    best: { uci: 'e2e4', san: 'e4' },
  }
  expect(updatePracticeQueue(puzzle, true)).toBe(true)
  expect(updatePracticeQueue(puzzle, true)).toBe(true)
  expect(readPracticeQueue()).toEqual([puzzle])
  expect(updatePracticeQueue(puzzle, false)).toBe(true)
  expect(readPracticeQueue()).toEqual([])
})
