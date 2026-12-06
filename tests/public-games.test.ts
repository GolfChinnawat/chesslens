import { afterEach, expect, it, vi } from 'vitest'
import { publicGames } from '../src/lib/public-games'

afterEach(() => vi.unstubAllGlobals())

it('fills the Chess.com game list even when a recent PGN cannot be read', async () => {
  const month = 'https://api.chess.com/pub/player/witty_alien/games/2026/12'
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url.endsWith('/archives')
          ? { archives: [month] }
          : {
              games: [
                {
                  rules: 'chess',
                  time_class: 'blitz',
                  end_time: 2,
                  pgn: '[White "Witty_Alien"]\n\n1. e4 e5 *',
                },
                {
                  rules: 'chess',
                  time_class: 'blitz',
                  end_time: 3,
                  pgn: '1. e9 *',
                },
              ],
            },
      ),
    ),
  )

  const games = await publicGames(
    { provider: 'chesscom', username: 'Witty_Alien', limit: 1, speed: '' },
    new AbortController().signal,
  )
  expect(games).toHaveLength(1)
  expect(games[0]).toMatchObject({
    username: 'witty_alien',
    headers: { White: 'Witty_Alien' },
  })
})
