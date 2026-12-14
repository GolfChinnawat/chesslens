import {
  Area,
  AreaChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { evaluationScale, formatScore } from '../../analysis/score'
import { reviewText as t } from '../../i18n/review-th'
import type { PositionEval } from '../../types/review'

export function ReviewGraph({
  evaluations,
  boardPly,
  triedMove,
  onSelectPly,
}: {
  evaluations: PositionEval[]
  boardPly: number
  triedMove: boolean
  onSelectPly: (ply: number) => void
}) {
  const chart = evaluations.map(({ score }, index) => ({
    ply: index,
    score: evaluationScale(score),
    label: score ? formatScore(score) : '—',
  }))
  return (
    <section className="panel">
      <h3 className="font-semibold">{t.graph}</h3>
      <p className="text-sm text-secondary">{t.eval}</p>
      <div className="mt-2 h-28 w-full min-w-0 sm:h-32">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={chart}
            margin={{ top: 8, right: 12, bottom: 2, left: 0 }}
            onClick={(state) => {
              if (typeof state?.activeTooltipIndex === 'number')
                onSelectPly(state.activeTooltipIndex)
            }}
          >
            <XAxis dataKey="ply" tick={{ fill: '#cbd5e1', fontSize: 11 }} />
            <YAxis
              domain={[-100, 100]}
              ticks={[-100, 0, 100]}
              width={38}
              tick={{ fill: '#cbd5e1', fontSize: 11 }}
            />
            <ReferenceLine y={0} stroke="#94a3b8" />
            {!triedMove && <ReferenceLine x={boardPly} stroke="#f8fafc" />}
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.[0]?.payload ? (
                  <div className="rounded bg-raised px-2 py-1 text-sm text-foreground">
                    {t.ply(payload[0].payload.ply)} · {payload[0].payload.label}
                  </div>
                ) : null
              }
            />
            <Area
              type="linear"
              dataKey="score"
              stroke="var(--color-accent)"
              fill="var(--chart-fill)"
              baseValue={0}
              isAnimationActive={false}
            />
            {!triedMove && (
              <ReferenceDot
                x={boardPly}
                y={chart[boardPly]?.score ?? 0}
                r={4}
                fill="#f8fafc"
              />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
