import { translate } from '../../i18n/locale'

export function PrivateRoomLobby({
  id,
  minutes,
  setMinutes,
  code,
  setCode,
  normalizedCode,
  busy,
  online,
  onCreateOrJoin,
  onJoinByCode,
}: {
  id: string
  minutes: number
  setMinutes: (minutes: number) => void
  code: string
  setCode: (code: string) => void
  normalizedCode: string
  busy: boolean
  online: boolean
  onCreateOrJoin: () => void
  onJoinByCode: () => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="panel space-y-3">
        <h2 className="font-semibold">
          {id
            ? translate('เข้าห้องที่ได้รับเชิญ', 'Join the invited room')
            : translate('สร้างห้องส่วนตัว', 'Create private room')}
        </h2>
        {!id && (
          <label className="block">
            {translate('เวลาต่อฝ่าย', 'Time per side')}{' '}
            <select
              className="control"
              value={minutes}
              onChange={(event) => setMinutes(Number(event.target.value))}
            >
              {[3, 5, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n} {translate('นาที', 'min')}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="control primary-control"
          disabled={busy || !online}
          onClick={onCreateOrJoin}
        >
          {id
            ? translate('เข้าห้อง', 'Join room')
            : translate('สร้างห้อง', 'Create room')}
        </button>
      </section>
      {!id && (
        <form
          className="panel space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (/^[0-9A-F]{10}$/.test(normalizedCode)) onJoinByCode()
          }}
        >
          <h2 className="font-semibold">
            {translate('เข้าห้องด้วยรหัส', 'Join with a code')}
          </h2>
          <label className="block">
            {translate('รหัสห้อง', 'Room code')}
            <input
              className="control mt-1 block w-full font-mono uppercase"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={translate('เช่น A7F32-B0D91', 'E.g. A7F32-B0D91')}
              maxLength={24}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button
            className="control primary-control"
            disabled={busy || !online || !/^[0-9A-F]{10}$/.test(normalizedCode)}
          >
            {translate('เข้าห้องด้วยรหัส', 'Join with a code')}
          </button>
        </form>
      )}
    </div>
  )
}
