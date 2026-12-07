import { Chess } from 'chess.js'
import { importGames } from './pgn'

const maxLinkData = 16000

export function createReviewLink(base: string, pgn: string, ply: number) {
  const source = new Chess()
  source.loadPgn(pgn)
  const history = source.history({ verbose: true })
  const clean = new Chess(history[0]?.before)
  for (const move of history) clean.move(move.lan)
  const url = new URL(base)
  url.search = '?view=review'
  url.hash = new URLSearchParams({
    game: clean.pgn(),
    ply: String(ply),
  }).toString()
  if (url.hash.length > maxLinkData) throw new Error('Share link is too long')
  return url.href
}

export function readReviewLink(hash: string) {
  if (hash.length > maxLinkData) return null
  const params = new URLSearchParams(hash.slice(1))
  const pgn = params.get('game')
  const ply = params.get('ply')
  if (!pgn || !ply || !/^\d+$/.test(ply)) return null
  try {
    const games = importGames(pgn)
    if (games.length !== 1) return null
    const board = new Chess()
    board.loadPgn(games[0].pgn)
    const history = board.history({ verbose: true })
    const target = Math.min(Number(ply), history.length)
    return {
      game: games[0],
      ply: target,
      fen: history[target - 1]?.after ?? history[0].before,
    }
  } catch {
    return null
  }
}
