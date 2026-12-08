import type { GameReview, ImportedGame, ReviewDepth } from '../types/review'

const prefix = 'chesslens.review.v1.'
const latest = prefix + 'latest'
const indexKey = prefix + 'order'
const limit = 6

function isReviewKey(key: string) {
  return key.startsWith(prefix) && key !== latest && key !== indexKey
}

function cachedKeys() {
  return Array.from({ length: localStorage.length }, (_, i) =>
    localStorage.key(i),
  ).filter((key): key is string => key !== null && isReviewKey(key))
}

function savedOrder(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(indexKey) ?? '[]')
    return Array.isArray(value)
      ? value.filter((key): key is string => typeof key === 'string')
      : []
  } catch {
    return []
  }
}

export async function reviewKey(
  game: ImportedGame,
  depth: ReviewDepth,
  multiPV = 3,
) {
  const data = new TextEncoder().encode(
    JSON.stringify([game.pgn, depth, ...(multiPV === 3 ? [] : [multiPV])]),
  )
  const hash = await crypto.subtle.digest('SHA-256', data)
  return (
    prefix +
    Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  )
}

export function readReview(key?: string): GameReview | null {
  try {
    const target = key ?? localStorage.getItem(latest)
    if (!target || !isReviewKey(target)) return null
    const review: GameReview = JSON.parse(
      localStorage.getItem(target) ?? 'null',
    )
    return review?.positions?.length &&
      review.positions.length === review.evaluations?.length
      ? review
      : null
  } catch {
    return null
  }
}

export function saveReview(key: string, review: GameReview) {
  try {
    if (!isReviewKey(key)) return false
    const existing = new Set(cachedKeys())
    existing.delete(key)
    const known = [...new Set(savedOrder())].filter((name) =>
      existing.delete(name),
    )
    // Old caches only recorded the latest key. Use a stable order for the others.
    const previousLatest = localStorage.getItem(latest)
    const legacy = [...existing].sort()
    if (previousLatest && existing.has(previousLatest)) {
      legacy.splice(legacy.indexOf(previousLatest), 1)
      legacy.push(previousLatest)
    }
    const order = [...legacy, ...known, key]

    localStorage.setItem(key, JSON.stringify(review))
    localStorage.setItem(indexKey, JSON.stringify(order))
    localStorage.setItem(latest, key)
    for (const name of order.slice(0, Math.max(0, order.length - limit))) {
      localStorage.removeItem(name)
    }
    return true
  } catch {
    return false
  }
}

export function localReviews() {
  try {
    return cachedKeys().flatMap((key) => {
      const review = readReview(key)
      return review ? [review] : []
    })
  } catch {
    return []
  }
}
