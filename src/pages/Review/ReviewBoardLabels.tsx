import { evaluationScale, formatScore } from '../../analysis/score'
import { reviewText as t } from '../../i18n/review-th'
import type { ReviewScore } from '../../types/review'

export function PlayerStrip({
  color,
  name,
}: {
  color: 'w' | 'b'
  name?: string
}) {
  const side = color === 'w' ? t.white : t.black
  return (
    <div className="ml-9 flex min-w-0 items-center gap-2 py-2 text-sm sm:ml-10">
      <span
        aria-hidden="true"
        className={`size-3 shrink-0 rounded-full border border-subtle ${color === 'w' ? 'bg-slate-100' : 'bg-canvas'}`}
      />
      <span className="truncate font-semibold" title={name}>
        {name ?? side}
      </span>
      {name && name.toLowerCase() !== side.toLowerCase() && (
        <span className="shrink-0 text-xs text-muted">{side}</span>
      )}
    </div>
  )
}

export function EvalBar({
  score,
  flipped,
}: {
  score: ReviewScore | null
  flipped: boolean
}) {
  const white = ((evaluationScale(score) ?? 0) + 100) / 2
  return (
    <div
      aria-label={t.eval}
      className="relative overflow-hidden rounded-md border border-edge bg-raised"
    >
      <div
        className={`absolute inset-x-0 bg-slate-100 transition-[height] duration-200 motion-reduce:transition-none ${flipped ? 'top-0' : 'bottom-0'}`}
        style={{ height: `${white}%` }}
      />
      <output className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-canvas py-1 text-center font-mono text-[10px] text-foreground">
        {score ? formatScore(score) : '—'}
      </output>
    </div>
  )
}
