import { expect, it, vi } from 'vitest'
import { dailyPuzzles } from '../src/store/puzzle-library'
import { bangkokDay, nextDaily, recordSolved, streak } from '../src/store/daily-progress'
import { difficulty, ratedMoves } from '../src/analysis/rated-puzzles'
import { readFileSync } from 'node:fs'
import type { RatedPuzzle } from '../src/analysis/rated-puzzles'
it('validates all imported puzzles and difficulty counts', () => {
  const pool: RatedPuzzle[] = JSON.parse(readFileSync('public/puzzles/lichess.json','utf8'))
  expect(pool).toHaveLength(5100)
  expect(new Set(pool.map(p => p.lichessId)).size).toBe(5100)
  for (const level of ['easy','medium','hard']) expect(pool.filter(p=>difficulty(p.rating)===level)).toHaveLength(1700)
  for (const p of pool) expect(ratedMoves(p)[0].lan).toBe(p.solution)
  const a = dailyPuzzles(pool,new Date('2026-12-12T23:59:59+07:00'))
  const b = dailyPuzzles(pool,new Date('2026-12-13T00:00:00+07:00'))
  expect(a.some(p=>b.includes(p))).toBe(false)
}, 60000)
it('counts unique solves and consecutive complete days', () => {
  const map = new Map<string,string>()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v)})
  const now = Date.parse('2026-12-12T23:59:59+07:00')
  const day = bangkokDay(now)
  expect(nextDaily(now)-now).toBe(1000)
  for (const id of ['a','a','b','c']) recordSolved(day,id)
  expect(streak(recordSolved(day+1,'d'),day+1)).toBe(1)
  recordSolved(day+1,'e')
  expect(streak(recordSolved(day+1,'f'),day+1)).toBe(2)
  vi.unstubAllGlobals()
})
