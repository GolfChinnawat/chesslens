import { Chess, DEFAULT_POSITION } from 'chess.js'

const alienPosition = new Chess()
for (const move of [
  'e4',
  'c6',
  'd4',
  'd5',
  'Nc3',
  'dxe4',
  'Nxe4',
  'Nf6',
  'Ng5',
  'h6',
  'Nxf7',
]) {
  alienPosition.move(move)
}
const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
const alienKey = positionKey(alienPosition.fen())

export function isAlienGambit(pgn: string) {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const history = chess.history({ verbose: true })
  return (
    history[0]?.before === DEFAULT_POSITION &&
    positionKey(history[10]?.after ?? '') === alienKey
  )
}
