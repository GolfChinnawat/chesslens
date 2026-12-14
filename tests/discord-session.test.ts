import { expect, it, vi } from 'vitest'
import { authorizeDiscord } from '../src/pages/Online/discord'

const mock = vi.hoisted(() => ({
  init: vi.fn(),
  authorize: vi.fn(),
  ready: vi.fn(),
}))
vi.mock('@discord/embedded-app-sdk', () => ({
  DiscordSDK: class {
    constructor() {
      mock.init()
    }
    instanceId = 'test-instance'
    ready = mock.ready
    commands = { authorize: mock.authorize }
  },
}))

it('reuses one Activity connection but requests fresh codes after denial and on each action', async () => {
  mock.authorize
    .mockRejectedValueOnce(new Error('denied'))
    .mockResolvedValueOnce({ code: 'first' })
    .mockResolvedValueOnce({ code: 'second' })
  await expect(authorizeDiscord()).rejects.toThrow('denied')
  await expect(authorizeDiscord()).resolves.toEqual({
    code: 'first',
    instance: 'test-instance',
  })
  await expect(authorizeDiscord()).resolves.toEqual({
    code: 'second',
    instance: 'test-instance',
  })
  expect(mock.init).toHaveBeenCalledTimes(1)
  expect(mock.authorize).toHaveBeenCalledTimes(3)
})
