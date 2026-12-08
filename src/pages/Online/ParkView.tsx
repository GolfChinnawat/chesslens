import { translate } from '../../i18n/locale'
import type { ParkBoard } from './types'

export function ParkView({
  boards,
  busy,
  online,
  onRefresh,
  onBack,
  onWatch,
}: {
  boards?: ParkBoard[]
  busy: boolean
  online: boolean
  onRefresh: () => void
  onBack: () => void
  onWatch: (id: string) => void
}) {
  return (
    <section className="panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">
          {translate('รายการกระดาน', 'Park View')}
        </h2>
        <div className="flex gap-2">
          <button
            className="control"
            disabled={busy || !online}
            onClick={onRefresh}
          >
            {translate('รีเฟรช', 'Refresh')}
          </button>
          <button className="control" disabled={busy} onClick={onBack}>
            {translate('กลับ', 'Back')}
          </button>
        </div>
      </div>
      {busy && (
        <p role="status">{translate('กำลังโหลดกระดาน…', 'Loading boards…')}</p>
      )}
      {boards?.length === 0 && !busy && (
        <p>
          {translate(
            'ยังไม่มีกระดานในกิจกรรมนี้',
            'There are no boards in this Activity yet.',
          )}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {boards?.map((board) => (
          <li
            key={board.id}
            className="rounded-lg border border-line bg-raised p-3"
          >
            <h3 className="font-semibold break-all">
              {board.creatorName ?? 'ChessLens'}
            </h3>
            <p className="mb-2 text-sm text-secondary">
              {board.status === 'open'
                ? translate('มีที่ว่าง', 'Open seat')
                : board.status === 'playing'
                  ? translate('กำลังเล่น', 'In play')
                  : translate('จบเกมแล้ว', 'Finished')}
            </p>
            <button
              className="control"
              disabled={busy || !online}
              onClick={() => onWatch(board.id)}
            >
              {translate('เข้าชมกระดาน', 'Watch board')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
