import { useEffect, useMemo, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import { checkmateLine } from '../../analysis/puzzle-mate'
import { puzzleDepth } from '../../analysis/puzzles'
import { StockfishEngine } from '../../engine'

type MatePuzzle = { fen: string; solution: string; mateLine?: string[] }
type Result = Move[] | 'error'

export function useMateLine(puzzle?: MatePuzzle) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; value: Result }>()
  const prepared = useMemo(() => {
    if (!puzzle) return
    return (
      (puzzle.mateLine?.[0] === puzzle.solution
        ? checkmateLine(puzzle.fen, puzzle.mateLine)
        : undefined) ?? checkmateLine(puzzle.fen, [puzzle.solution])
    )
  }, [puzzle])

  useEffect(() => {
    if (!puzzle || prepared) return
    const { fen, solution } = puzzle
    const controller = new AbortController()
    const engine = new StockfishEngine()
    async function load() {
      try {
        const reply = new Chess(fen).move(solution)
        const analysis = await engine.analyze(reply.after, {
          depth: puzzleDepth,
          multiPV: 1,
          signal: controller.signal,
        })
        const line = checkmateLine(fen, [
          solution,
          ...(analysis.lines[0]?.pv ?? []),
        ])
        if (!controller.signal.aborted)
          setResult({ attempt, value: line ?? 'error' })
      } catch {
        if (!controller.signal.aborted) setResult({ attempt, value: 'error' })
      } finally {
        engine.destroy()
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt, prepared, puzzle])

  return {
    line: prepared ?? (result?.attempt === attempt ? result.value : undefined),
    retry: () => setAttempt(attempt + 1),
  }
}
