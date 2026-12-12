export const bangkokDay = (now = Date.now()) => Math.floor((now + 25200000) / 86400000)
export const nextDaily = (now = Date.now()) => (bangkokDay(now) + 1) * 86400000 - 25200000
type Progress = Record<string, string[]>
const key = 'chesslens.daily.v1'
export function readProgress(): Progress {
  try { return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {} } catch { return {} }
}
export function recordSolved(day: number, id: string) {
  const data = readProgress()
  data[day] = [...new Set([...(data[day] ?? []), id])]
  try { localStorage.setItem(key, JSON.stringify(data)) } catch { /* Storage unavailable */ }
  return data
}
export function streak(data: Progress, day: number) {
  let cursor = (data[day]?.length ?? 0) >= 3 ? day : day - 1
  let count = 0
  while ((data[cursor]?.length ?? 0) >= 3) { count++; cursor-- }
  return count
}
