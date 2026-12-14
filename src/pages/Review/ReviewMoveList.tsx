import type { MoveGrade } from '../../analysis/classify'
import { classificationText as labels } from '../../i18n/classification-th'
import { reviewText as t } from '../../i18n/review-th'
import type { ReviewPosition } from '../../types/review'
import { GradeIcon } from './MoveGrade'

export function ReviewMoveList({
  positions,
  grades,
  ply,
  onSelectPly,
}: {
  positions: ReviewPosition[]
  grades: (MoveGrade | undefined)[]
  ply: number
  onSelectPly: (ply: number) => void
}) {
  return (
    <section className="panel review-move-list">
      <h3 className="mb-2 font-semibold">{t.moves}</h3>
      <ol className="flex max-h-28 lg:max-h-52 flex-wrap gap-1 overflow-auto">
        <li>
          <button
            className="control aria-current:border-accent"
            aria-current={ply === 0}
            onClick={() => onSelectPly(0)}
          >
            {t.start}
          </button>
        </li>
        {positions.map(
          ({ move }, index) =>
            move && (
              <li key={index}>
                <button
                  className="control inline-flex items-center gap-1 font-mono aria-current:bg-accent aria-current:text-canvas"
                  aria-current={ply === index}
                  onClick={() => onSelectPly(index)}
                >
                  {grades[index] && <GradeIcon kind={grades[index].kind} />}
                  {move.number}
                  {move.color === 'w' ? '.' : '…'} {move.san}
                  {grades[index] && (
                    <span className="ml-1 font-sans font-semibold">
                      {labels.grade[grades[index].kind].split(' · ')[0]}
                    </span>
                  )}
                </button>
              </li>
            ),
        )}
      </ol>
    </section>
  )
}
