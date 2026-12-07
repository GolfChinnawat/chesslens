import { expect, it, vi } from 'vitest'
import { chesscomLeaderboards } from '../src/lib/chesscom-leaderboard'

it('reads the top ten valid players per time control and reuses the result', async () => {
  const mock = vi.fn(async () =>
    Response.json({
      live_blitz: [
        ...Array.from({ length: 12 }, (_, index) => ({
          username: 'player' + index,
          rank: 12 - index,
          score: 3000,
        })),
        { username: 'invalid/name', rank: 1, score: 3200 },
      ],
      live_rapid: [{ username: 'rapid_player', rank: 1, score: 2900 }],
    }),
  )
  vi.stubGlobal('fetch', mock)
  try {
    const { blitz, rapid, bullet } = await chesscomLeaderboards(
      new AbortController().signal,
    )
    expect(blitz.map(({ rank }) => rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ])
    expect(blitz[0].username).toBe('player11')
    expect(rapid).toHaveLength(1)
    expect(bullet).toEqual([])
    await chesscomLeaderboards(new AbortController().signal)
    expect(mock).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
