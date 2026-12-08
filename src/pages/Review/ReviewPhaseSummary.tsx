import type { reviewSummary } from '../../analysis/review-summary'
import { translate } from '../../i18n/locale'

export function ReviewPhaseSummary({
  summary,
  onSelectSwing,
}: {
  summary: ReturnType<typeof reviewSummary>
  onSelectSwing: (ply: number) => void
}) {
  const average = (values: number[]) =>
    values.length
      ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) + '%'
      : '—'
  return (
    <details className="panel space-y-2">
      <summary className="cursor-pointer font-semibold">
        {translate(
          'จุดเปลี่ยนและความแม่นยำแยกช่วงเกม',
          'Turning points and accuracy by game phase',
        )}
      </summary>

      {summary.swings.length ? (
        <ol className="flex flex-wrap gap-2">
          {summary.swings.map(({ ply, move, swing }) => (
            <li key={ply}>
              <button className="control" onClick={() => onSelectSwing(ply)}>
                {move.number}
                {move.color === 'w' ? '.' : '…'} {move.san} · −
                {swing.toFixed(1)} {translate('จุด', 'points')}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm">
          {translate('ยังไม่มีคะแนนประเมินที่ลดลง', 'No evaluation drops recorded')}
        </p>
      )}
      <table className="w-full text-sm">
        <caption className="text-left font-semibold">
          {translate('ความแม่นยำแยกช่วงเกม', 'Accuracy by game phase')}
        </caption>
        <thead>
          <tr>
            <td />
            <th scope="col">{translate('ขาว', 'White')}</th>
            <th scope="col">{translate('ดำ', 'Black')}</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ['opening', translate('เปิดเกม', 'Opening')],
              ['middle', translate('กลางเกม', 'Middlegame')],
              ['end', translate('ท้ายเกม', 'Endgame')],
            ] as const
          ).map(([phase, label]) => (
            <tr key={phase}>
              <th scope="row" className="text-left">
                {label}
              </th>
              <td className="text-center">
                {average(summary.phases[phase].w)}
              </td>
              <td className="text-center">
                {average(summary.phases[phase].b)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
