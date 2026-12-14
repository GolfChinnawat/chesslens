import { afterEach, expect, it, vi } from 'vitest'
import { useRoomSubscription } from '../src/pages/Online/useRoomSubscription'

const mock = vi.hoisted(() => ({
  cleanups: [] as Array<() => void>,
  read: vi.fn(),
  subscribed: vi.fn(),
  listen: vi.fn(),
}))
vi.mock('react', () => ({
  useRef: () => ({ current: undefined }),
  useEffect: (setup: () => () => void) => mock.cleanups.push(setup()),
}))
vi.mock('../src/lib/cloud', () => ({
  cloud: {
    rpc: async () => ({ data: null }),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mock.read }) }),
    }),
    channel: () => ({
      on: mock.listen.mockReturnValue({ subscribe: mock.subscribed }),
    }),
    removeChannel: vi.fn(),
  },
}))

afterEach(() => {
  mock.cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('recovers missed joins and moves without Realtime and refreshes on foreground', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { setInterval, clearInterval }),
  )
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  const id = 'b6e429b0-87cc-42b6-881f-90e2916b4a81'
  let room = { id, revision: 0, black_id: null as string | null, pgn: '' }
  let server = { ...room }
  mock.read.mockImplementation(async () => ({ data: server }))
  useRoomSubscription({
    id,
    user: 'host',
    online: true,
    waitingForOpponent: true,
    setRoom: vi.fn((update) => {
      room = update(room)
    }),
    clockOffset: { current: 0 },
    setNow: vi.fn(),
  })
  await vi.advanceTimersByTimeAsync(0)
  mock.read.mockResolvedValueOnce({ data: null, error: { message: 'offline' } })
  await vi.advanceTimersByTimeAsync(1500)
  expect(room.id).toBe(id)
  mock.read.mockResolvedValueOnce({ data: null, error: null })
  await vi.advanceTimersByTimeAsync(1500)
  expect(room).toBeUndefined()
  await vi.advanceTimersByTimeAsync(1500)
  expect(room.id).toBe(id)
  server = { ...room, revision: 1, black_id: 'guest' }
  await vi.advanceTimersByTimeAsync(1500)
  expect(room.black_id).toBe('guest')
  server = { ...room, revision: 2, pgn: '1. e4' }
  await vi.advanceTimersByTimeAsync(1500)
  expect(room.pgn).toBe('1. e4')
  server = { ...room, revision: 3, pgn: '1. e4 e5' }
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(0)
  expect(room.revision).toBe(3)
  server = { ...room, revision: 2 }
  window.dispatchEvent(new Event('focus'))
  await vi.advanceTimersByTimeAsync(0)
  expect(room.revision).toBe(3)
  expect(mock.subscribed).toHaveBeenCalledTimes(1)
  const receive = mock.listen.mock.calls[0][2]
  const reads = mock.read.mock.calls.length
  const payload = {
    ...room,
    revision: 4,
    pgn: '1. e4 e5 2. Nf3',
    white_id: 'host',
    timed: true,
    white_ms: 179000,
    black_ms: 179000,
    turn_started_at: new Date().toISOString(),
    result: null,
    discord_instance: null,
  }
  receive({ new: payload })
  expect(room.revision).toBe(4)
  expect(mock.read).toHaveBeenCalledTimes(reads)
  receive({ new: { ...payload, revision: 3 } })
  expect(room.revision).toBe(4)
  receive({ new: { id, revision: 5 } })
  expect(mock.read).toHaveBeenCalledTimes(reads + 1)
  // A partial event during a pending read may represent a later server snapshot.
  server = { ...room, revision: 6 }
  receive({ new: { id, revision: 6 } })
  receive({ new: { id, revision: 6 } })
  await vi.advanceTimersByTimeAsync(0)
  expect(room.revision).toBe(6)
  expect(mock.read).toHaveBeenCalledTimes(reads + 2)
})

it('does not overlap room reads and resumes polling after a slow request', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { setInterval, clearInterval }),
  )
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  mock.read.mockReset()
  let finish!: (value: { data: null }) => void
  mock.read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  mock.read.mockResolvedValue({ data: null })
  useRoomSubscription({
    id: 'b6e429b0-87cc-42b6-881f-90e2916b4a81',
    user: 'host',
    online: true,
    waitingForOpponent: true,
    setRoom: vi.fn(),
    clockOffset: { current: 0 },
    setNow: vi.fn(),
  })
  window.dispatchEvent(new Event('focus'))
  await vi.advanceTimersByTimeAsync(4500)
  expect(mock.read).toHaveBeenCalledTimes(1)
  finish({ data: null })
  await vi.advanceTimersByTimeAsync(1500)
  expect(mock.read).toHaveBeenCalledTimes(2)
})
