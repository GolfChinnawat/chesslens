import { expect, it } from 'vitest'
import { resultReason } from '../src/pages/Online/privateGame'

it.each([
  ['1-0', 'timeout', 'Opponent ran out of time', 'You ran out of time'],
  ['0-1', 'timeout', 'You ran out of time', 'Opponent ran out of time'],
  ['1-0', 'resign', 'Opponent resigned', 'You resigned'],
  ['0-1', 'resign', 'You resigned', 'Opponent resigned'],
  ['0-1', 'mate', 'Opponent delivered checkmate', 'You delivered checkmate'],
  ['1/2-1/2', 'timeout', 'Draw on time', 'Draw on time'],
])('describes %s %s from both seats', (result, reason, white, black) => {
  expect(resultReason({ result, reason }, true)).toBe(white)
  expect(resultReason({ result, reason }, false)).toBe(black)
})
