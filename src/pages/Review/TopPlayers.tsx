import { useEffect, useState } from 'react'
import { translate } from '../../i18n/locale'
import {
  chesscomLeaderboards,
  leaderboardSpeeds,
  type Leaderboards,
  type LeaderboardSpeed,
} from '../../lib/chesscom-leaderboard'

const featured = [
  { name: 'Magnus Carlsen', username: 'MagnusCarlsen' },
  { name: 'Hikaru Nakamura', username: 'hikaru' },
  { name: 'Fabiano Caruana', username: 'FabianoCaruana' },
  { name: 'Witty Alien', username: 'Witty_Alien' },
]

export function TopPlayers({
  busy,
  onSelect,
}: {
  busy: boolean
  onSelect: (name: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [speed, setSpeed] = useState<LeaderboardSpeed>('blitz')
  const [boards, setBoards] = useState<Leaderboards>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12000),
    ])
    chesscomLeaderboards(signal).then(
      (data) => {
        if (!controller.signal.aborted) setBoards(data)
      },
      () => {
        if (!controller.signal.aborted) setError(true)
      },
    )
    return () => controller.abort()
  }, [open, retry])

  const players = boards?.[speed] ?? []
  return (
    <details
      className="mb-4 rounded-lg border border-edge p-3"
      onToggle={(event) => {
        const visible = event.currentTarget.open
        if (visible) setError(false)
        setOpen(visible)
      }}
    >
      <summary className="cursor-pointer font-semibold">
        {translate('ผู้เล่นระดับท็อป Chess.com', 'Top Chess.com players')}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-muted">
          {translate(
            'กดชื่อเพื่อค้นเกมด้วยตัวกรองที่เลือกไว้ด้านล่าง',
            'Select a player to find games using the filters below.',
          )}
        </p>
        <div
          className="flex flex-wrap gap-2"
          aria-label={translate('ผู้เล่นแนะนำ', 'Featured players')}
          role="group"
        >
          {featured.map(({ name, username }) => (
            <button
              key={username}
              type="button"
              className="control min-h-11"
              disabled={busy}
              onClick={() => onSelect(username)}
            >
              {name}
            </button>
          ))}
        </div>
        <label className="block text-sm">
          {translate('อันดับตามประเภทเวลา', 'Leaderboard time control')}{' '}
          <select
            className="control"
            value={speed}
            onChange={(event) =>
              setSpeed(event.target.value as LeaderboardSpeed)
            }
          >
            {leaderboardSpeeds.map((mode) => (
              <option key={mode} value={mode}>
                {mode[0].toUpperCase() + mode.slice(1)}
              </option>
            ))}
          </select>
        </label>
        {players.length > 0 && (
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {players.map(({ rank, username, score }) => (
              <li key={username} className="min-w-0">
                <button
                  type="button"
                  className="control flex min-h-11 w-full items-center gap-2 text-left"
                  disabled={busy}
                  onClick={() => onSelect(username)}
                >
                  <span className="text-muted">#{rank}</span>
                  <span className="min-w-0 flex-1 break-all">{username}</span>
                  <span className="tabular-nums">{score}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {error ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="status">
              {translate(
                'โหลดอันดับสดไม่ได้ ยังเลือกผู้เล่นแนะนำได้',
                'Live rankings are unavailable. Featured players are still available.',
              )}
            </p>
            <button
              className="control"
              type="button"
              onClick={() => {
                setError(false)
                setRetry(retry + 1)
              }}
            >
              {translate('ลองอีกครั้ง', 'Retry')}
            </button>
          </div>
        ) : !boards ? (
          <p role="status" className="text-sm">
            {translate('กำลังโหลดอันดับ…', 'Loading rankings…')}
          </p>
        ) : !players.length ? (
          <p role="status" className="text-sm">
            {translate(
              'ยังไม่มีอันดับสำหรับประเภทเวลานี้',
              'No rankings for this time control.',
            )}
          </p>
        ) : null}
      </div>
    </details>
  )
}
