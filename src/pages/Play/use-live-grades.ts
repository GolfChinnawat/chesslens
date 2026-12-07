import { useEffect, useRef, useState } from 'react'
import type { Move } from 'chess.js'
import type { MoveClass } from '../../analysis/classify'
import { StockfishEngine } from '../../engine'

type Grade = MoveClass | 'pending' | 'unavailable'
const key = 'chesslens.play.live-grades'
const moveKey = (move: Move) => move.before + ' ' + move.lan

function createSession() {
  return {
    controller: new AbortController(),
    engine: undefined as StockfishEngine | undefined,
    queue: Promise.resolve(),
  }
}

export function useLiveGrades() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(key) === 'on'
    } catch {
      return false
    }
  })
  const [grades, setGrades] = useState<Record<string, Grade>>({})
  const session = useRef<ReturnType<typeof createSession>>()

  useEffect(
    () => () => {
      session.current?.controller.abort()
      session.current?.engine?.destroy()
      session.current = undefined
    },
    [],
  )

  function reset(history: Move[] = []) {
    session.current?.controller.abort()
    session.current?.engine?.destroy()
    session.current = undefined
    setGrades((old) => {
      const retained = new Set(history.map(moveKey))
      return Object.fromEntries(
        Object.entries(old).filter(
          ([id, value]) => retained.has(id) && value !== 'pending',
        ),
      )
    })
  }

  function toggle(value: boolean) {
    if (!value) reset()
    setEnabled(value)
    try {
      localStorage.setItem(key, value ? 'on' : 'off')
    } catch {
      /* Session preference still applies. */
    }
  }

  function evaluate(history: Move[], terminal: 'mate' | 'draw' | null) {
    const move = history.at(-1)
    if (!enabled || !move) return
    const current = (session.current ??= createSession())
    const id = moveKey(move)
    const root = history[0].before
    const previous = history.slice(0, -1).map((entry) => entry.lan)
    setGrades((old) => ({ ...old, [id]: 'pending' }))
    current.queue = current.queue.then(async () => {
      if (current.controller.signal.aborted) return
      let grade: Grade
      try {
        const { gradeLiveMove } = await import('../../analysis/live-move-grade')
        current.controller.signal.throwIfAborted()
        const engine = (current.engine ??= new StockfishEngine())
        const signal = AbortSignal.any([
          current.controller.signal,
          AbortSignal.timeout(4500),
        ])
        grade = await gradeLiveMove(
          engine,
          move,
          root,
          previous,
          signal,
          terminal,
        )
      } catch {
        grade = 'unavailable'
      }
      if (!current.controller.signal.aborted)
        setGrades((old) => ({ ...old, [id]: grade }))
    })
  }

  return {
    enabled,
    toggle,
    evaluate,
    reset,
    grade: (move: Move) => grades[moveKey(move)],
  }
}
