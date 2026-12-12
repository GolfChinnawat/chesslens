import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
const input = spawn('zstd', ['-dc', process.argv[2]])
const buckets = [[], [], []]
const seen = new Set()
for await (const line of createInterface({input: input.stdout})) {
  const [id, fen, moves, ratingText, deviation, popularity, plays, , gameUrl] = line.split(',')
  const rating = Number(ratingText)
  if (!Number.isFinite(rating) || Number(popularity) < 85 || Number(plays) < 100 || Number(deviation) > 100) continue
  const bucket = buckets[rating < 1400 ? 0 : rating < 2000 ? 1 : 2]
  if (bucket.length >= 1700) continue
  try {
    const board = new Chess(fen)
    const [first, ...sequence] = moves.split(' ')
    board.move(first)
    const position = board.fen()
    const key = position.split(' ').slice(0,4).join(' ')
    if (seen.has(key) || !sequence.length || sequence.length % 2 !== 1) continue
    const solution = sequence[0]
    const san = board.move(solution).san
    for (const move of sequence.slice(1)) board.move(move)
    seen.add(key)
    bucket.push({fen:position, solution, san, theme:board.isCheckmate()?'mate':'material', lichessId:id, rating, sequence, gameUrl})
  } catch { continue }
  if (buckets.every(b => b.length >= 1700)) break
}
input.kill()
if (buckets.some(b => b.length < 1700)) throw new Error('Insufficient puzzles: '+buckets.map(b=>b.length))
const result = Array.from({length:1700},(_,i)=>buckets.map(b=>b[i])).flat()
writeFileSync('public/puzzles/lichess.json',JSON.stringify(result))
console.log('Imported',result.length,buckets.map(b=>b.length))
