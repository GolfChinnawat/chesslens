export const leaderboardSpeeds = ['blitz', 'rapid', 'bullet'] as const
export type LeaderboardSpeed = (typeof leaderboardSpeeds)[number]

type Player = { username: string; rank: number; score: number }
export type Leaderboards = Record<LeaderboardSpeed, Player[]>

function isPlayer(value: unknown): value is Player {
  if (!value || typeof value !== 'object') return false
  const player = value as Partial<Player>
  return (
    typeof player.username === 'string' &&
    /^[a-z0-9_-]{1,40}$/i.test(player.username) &&
    Number.isInteger(player.rank) &&
    Number.isInteger(player.score) &&
    (player.rank ?? 0) > 0 &&
    (player.score ?? 0) > 0
  )
}

let cache: { expires: number; boards: Leaderboards } | undefined

export async function chesscomLeaderboards(
  signal: AbortSignal,
): Promise<Leaderboards> {
  if (cache && Date.now() < cache.expires) return cache.boards
  const response = await fetch('https://api.chess.com/pub/leaderboards', {
    signal,
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error('Leaderboard unavailable')
  const data: Record<string, unknown> = await response.json()
  const boards: Leaderboards = { blitz: [], rapid: [], bullet: [] }
  for (const speed of leaderboardSpeeds) {
    const entries = data?.['live_' + speed]
    if (Array.isArray(entries)) {
      boards[speed] = entries
        .filter(isPlayer)
        .sort((a, b) => a.rank - b.rank)
        .slice(0, 10)
    }
  }
  if (leaderboardSpeeds.every((speed) => !boards[speed].length))
    throw new Error('Leaderboard is empty')
  cache = { expires: Date.now() + 300_000, boards }
  return boards
}
