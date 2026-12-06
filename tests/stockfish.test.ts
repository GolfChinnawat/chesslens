import { Chess, DEFAULT_POSITION } from 'chess.js'
import { afterEach, expect, it, vi } from 'vitest'
import { StockfishEngine } from '../src/engine'

class TestWorker {
  static instance: TestWorker
  onmessage?: (message: { data: string }) => void
  commands: string[] = []

  constructor() {
    TestWorker.instance = this
  }

  postMessage(command: string) {
    this.commands.push(command)
    if (command === 'uci') queueMicrotask(() => this.emit('uciok'))
    if (command === 'isready') queueMicrotask(() => this.emit('readyok'))
  }

  emit(data: string) {
    this.onmessage?.({ data })
  }

  terminate() {}
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('drains a cancelled search before starting the next and protects cached results', async () => {
  vi.stubGlobal('Worker', TestWorker)
  vi.stubGlobal('document', { baseURI: 'http://localhost/' })
  const engine = new StockfishEngine()
  try {
    await engine.init()
    const worker = TestWorker.instance
    const first = engine.analyze(DEFAULT_POSITION, { depth: 10 })
    const aborted = expect(first).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(worker.commands).toContain('go depth 10'))

    const second = engine.analyze(DEFAULT_POSITION, { depth: 11 })
    expect(worker.commands.at(-1)).toBe('stop')
    expect(worker.commands).not.toContain('go depth 11')

    worker.emit('bestmove e2e4')
    await aborted
    await vi.waitFor(() => expect(worker.commands).toContain('go depth 11'))
    worker.emit('info depth 11 score cp 28 pv d2d4')
    worker.emit('bestmove d2d4')
    const result = await second
    expect(result.bestMove).toBe('d2d4')
    result.lines[0].pv?.push('a7a5')

    const before = worker.commands.length
    expect(
      (await engine.analyze(DEFAULT_POSITION, { depth: 11 })).lines[0].pv,
    ).toEqual(['d2d4'])
    expect(worker.commands).toHaveLength(before)
  } finally {
    engine.destroy()
  }
})

it('validates only new moves in a review and configures MultiPV only when it changes', async () => {
  vi.stubGlobal('Worker', TestWorker)
  vi.stubGlobal('document', { baseURI: 'http://localhost/' })
  const validateMove = vi.spyOn(Chess.prototype, 'move')
  const engine = new StockfishEngine()
  try {
    await engine.init()
    const worker = TestWorker.instance
    const search = async (moves: string[], multiPV: number, depth: number) => {
      const result = engine.analyze(DEFAULT_POSITION, { depth, moves, multiPV })
      await vi.waitFor(() =>
        expect(worker.commands).toContain(`go depth ${depth}`),
      )
      worker.emit('bestmove d2d4')
      await result
    }

    await search(['e2e4'], 3, 10)
    await search(['e2e4', 'e7e5'], 3, 11)
    expect(validateMove.mock.calls).toEqual([
      [{ from: 'e2', to: 'e4' }],
      [{ from: 'e7', to: 'e5' }],
    ])
    expect(
      worker.commands.filter((command) => command.startsWith('setoption')),
    ).toEqual(['setoption name MultiPV value 3'])
    expect(worker.commands).toContain(
      `position fen ${DEFAULT_POSITION} moves e2e4 e7e5`,
    )

    await expect(
      engine.analyze(DEFAULT_POSITION, { moves: ['e2e4', 'e2e3'], multiPV: 3 }),
    ).rejects.toThrow()
    await expect(
      engine.analyze(DEFAULT_POSITION, { moves: ['e2e4q'] }),
    ).rejects.toThrow('Invalid UCI promotion')
    await search(['d2d4', 'd7d5'], 1, 12)
    expect(worker.commands).toContain('setoption name MultiPV value 1')
  } finally {
    engine.destroy()
  }
})
