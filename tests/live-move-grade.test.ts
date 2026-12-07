import { Chess, DEFAULT_POSITION } from 'chess.js'
import { expect, it, vi } from 'vitest'
import { gradeLiveMove } from '../src/analysis/live-move-grade'

function result(bestMove: string, value: number) {
  return {
    bestMove,
    ponder: null,
    lines: [{ score: { kind: 'cp' as const, value } }],
  }
}

it('returns Best after one search when the player chose the engine move', async () => {
  const move = new Chess().move('e4')
  const analyze = vi.fn().mockResolvedValue(result('e2e4', 30))
  await expect(
    gradeLiveMove(
      { analyze },
      move,
      DEFAULT_POSITION,
      [],
      new AbortController().signal,
      null,
    ),
  ).resolves.toBe('best')
  expect(analyze).toHaveBeenCalledTimes(1)
})

it('scores from the black player viewpoint and includes prior moves in both searches', async () => {
  const game = new Chess()
  game.move('e4')
  const move = game.move('f6')
  const analyze = vi
    .fn()
    .mockResolvedValueOnce(result('e7e5', 30))
    .mockResolvedValueOnce(result('d2d4', 800))
  await expect(
    gradeLiveMove(
      { analyze },
      move,
      DEFAULT_POSITION,
      ['e2e4'],
      new AbortController().signal,
      null,
    ),
  ).resolves.toBe('blunder')
  expect(analyze.mock.calls.map(([, settings]) => settings.moves)).toEqual([
    ['e2e4'],
    ['e2e4', 'f7f6'],
  ])
})

it('grades a checkmating move without searching the terminal position', async () => {
  const board = new Chess('7k/8/5KQ1/8/8/8/8/8 w - - 0 1')
  const fen = board.fen()
  const move = board.move('Qg7#')
  const analyze = vi.fn()
  await expect(
    gradeLiveMove(
      { analyze },
      move,
      fen,
      [],
      new AbortController().signal,
      'mate',
    ),
  ).resolves.toBe('best')
  expect(analyze).not.toHaveBeenCalled()
})
