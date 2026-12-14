import { translate } from '../../i18n/locale'

function clock(ms: number) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function MatchClock({
  color,
  ms,
  active,
  yours,
  name,
  timed,
}: {
  color: 'w' | 'b'
  ms: number
  active: boolean
  yours: boolean
  name?: string | null
  timed: boolean
}) {
  const label =
    color === 'w' ? translate('ขาว', 'White') : translate('ดำ', 'Black')
  const low = ms <= 30_000
  return (
    <div
      className={`min-w-0 rounded-lg border px-3 py-2 ${timed && active ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm font-semibold">
        <span className="min-w-0 truncate">
          {translate('ฝ่าย', 'Side: ')}
          {label}
          {name && (
            <>
              {' '}
              · <bdi title={name}>{name}</bdi>
            </>
          )}
          {yours ? translate(' · คุณ', ' · You') : ''}
        </span>
        {timed && active && (
          <span className="text-xs text-accent">
            {translate('กำลังนับ', 'Clock running')}
          </span>
        )}
      </div>
      {timed && (
        <span
          aria-label={translate('เวลาฝ่าย{0}', '{0} clock', label)}
          className={`block font-mono text-3xl font-bold tabular-nums sm:text-4xl ${low ? 'text-rose-300' : 'text-foreground'}`}
        >
          {clock(ms)}
        </span>
      )}
    </div>
  )
}
