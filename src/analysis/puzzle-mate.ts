import { Chess, type Move } from 'chess.js'

export function checkmateLine(
  fen: string,
  line: readonly string[],
): Move[] | undefined {
  try {
    const game = new Chess(fen)
    const moves = line.map((uci) => game.move(uci))
    if (moves.length % 2 === 1 && game.isCheckmate()) return moves
  } catch {
    // An old or truncated engine line can be rebuilt from the puzzle position.
  }
}
