import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { strategicHint } from '../src/analysis/practice-hint'

it('suggests center control and handles invalid engine moves', () => {
  const fen = new Chess().fen()
  expect(strategicHint(fen, 'e2e4')).toBe('Try to occupy the center.')
  expect(strategicHint(fen, 'e2e5')).toBe('Check the position again.')
})
it('recognizes checkmate in one', () => {
  const game = new Chess()
  for (const move of ['f3', 'e5', 'g4']) game.move(move)
  expect(strategicHint(game.fen(), 'd8h4')).toBe(
    'Look for checkmate in one move.',
  )
})
