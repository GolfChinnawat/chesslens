import { Chess } from 'chess.js'
import type { LibraryPuzzle } from '../store/puzzle-library'

// Historical game scores only. Source links are listed in docs/PUZZLES.md.
const games = [
  {
    id: 'opera',
    white: 'Paul Morphy',
    black: 'Duke of Brunswick and Count Isouard',
    moves:
      '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0',
    offset: 3,
  },
  {
    id: 'immortal',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    moves:
      '1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0',
    offset: 3,
  },
  {
    id: 'evergreen',
    white: 'Adolf Anderssen',
    black: 'Jean Dufresne',
    moves:
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3 20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7# 1-0',
    offset: 7,
  },
  {
    id: 'boden',
    white: 'Schulder',
    black: 'Samuel Boden',
    moves:
      '1. e4 e5 2. Nf3 d6 3. c3 f5 4. Bc4 Nf6 5. d4 fxe4 6. dxe5 exf3 7. exf6 Qxf6 8. gxf3 Nc6 9. f4 Bd7 10. Be3 O-O-O 11. Nd2 Re8 12. Qf3 Bf5 13. O-O-O d5 14. Bxd5 Qxc3+ 15. bxc3 Ba3# 0-1',
    offset: 3,
  },
  {
    id: 'king-hunt',
    white: 'Edward Lasker',
    black: 'George Alan Thomas',
    moves:
      '1. d4 f5 2. Nf3 e6 3. Nc3 Nf6 4. Bg5 Be7 5. Bxf6 Bxf6 6. e4 fxe4 7. Nxe4 b6 8. Bd3 Bb7 9. Ne5 O-O 10. Qh5 Qe7 11. Qxh7+ Kxh7 12. Nxf6+ Kh6 13. Neg4+ Kg5 14. h4+ Kf4 15. g3+ Kf3 16. Be2+ Kg2 17. Rh2+ Kg1 18. Kd2# 1-0',
    offset: 15,
  },
]

export const masterPuzzles: LibraryPuzzle[] = games.map(
  ({ id, white, black, moves, offset }) => {
    const pgn = `[White "${white}"]\n[Black "${black}"]\n\n${moves}`
    const game = new Chess()
    game.loadPgn(pgn)
    const history = game.history({ verbose: true })
    const ply = history.length - offset + 1
    const move = history[ply - 1]
    return {
      source: { id, white, black, pgn, ply },
      fen: move.before,
      theme: 'mate',
      solution: move.lan,
      // Use the shorter engine line in the King Hunt after the historical first move.
      mateLine:
        id === 'king-hunt'
          ? 'h5h7 g8h7 e4f6 h7h6 e5g4 h6g5 h2h4 g5f4 g2g3 f4f3 e1g1 e7c5 g4h2'.split(
              ' ',
            )
          : history.slice(ply - 1).map((entry) => entry.lan),
      san: move.san,
    }
  },
)
