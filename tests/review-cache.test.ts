import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { localReviews, readReview, saveReview } from '../src/store/review-cache'
import type { GameReview } from '../src/types/review'

const prefix = 'chesslens.review.v1.'
const key = (name: string) => prefix + name
const data = new Map<string, string>()
const review: GameReview = {
  game: { pgn: '*', headers: {} },
  depth: 12,
  positions: [{ fen: 'initial', turn: 'w' }],
  evaluations: [{ lines: [], score: null }],
}

beforeEach(() => {
  data.clear()
  vi.stubGlobal('localStorage', {
    get length() {
      return data.size
    },
    key: (index: number) => [...data.keys()].sort()[index] ?? null,
    getItem: (name: string) => data.get(name) ?? null,
    setItem: (name: string, value: string) => data.set(name, value),
    removeItem: (name: string) => data.delete(name),
  })
})

afterEach(() => vi.unstubAllGlobals())

it('evicts the least recently saved review independently of storage enumeration', () => {
  for (const name of ['z', 'y', 'a', 'b', 'c', 'd', 'z', 'e']) {
    expect(saveReview(key(name), review)).toBe(true)
  }
  expect(readReview(key('y'))).toBeNull()
  expect(readReview(key('z'))).toEqual(review)
  expect(readReview(key('a'))).toEqual(review)
  expect(localReviews()).toHaveLength(6)
})

it('keeps legacy reviews readable and skips the order index', () => {
  data.set(key('legacy'), JSON.stringify(review))
  data.set(key('latest'), key('legacy'))
  expect(readReview()).toEqual(review)
  expect(saveReview(key('new'), review)).toBe(true)
  expect(readReview(key('legacy'))).toEqual(review)
  expect(readReview(key('order'))).toBeNull()
  expect(localReviews()).toHaveLength(2)
})
