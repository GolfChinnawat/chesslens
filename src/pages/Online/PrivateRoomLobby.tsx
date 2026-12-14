import { translate } from '../../i18n/locale'

export function PrivateRoomLobby({
  id,
  minutes,
  setMinutes,
  hostSide,
  setHostSide,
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
  hostSide: string
  setHostSide: (side: string) => void
  code: string
  setCode: (code: string) => void
  normalizedCode: string
  busy: boolean
  online: boolean
  onCreateOrJoin: () => void
  onJoinByCode: () => void
}) {
  return (
    <div className={id ? 'room-lobby invited' : 'room-lobby'}>
      <section className="panel room-lobby-card">
        <h2>
          <span className="lobby-icon" aria-hidden="true">
            ♜
          </span>
          {id
            ? translate('เข้าห้องที่ได้รับเชิญ', 'Join the invited room')
            : translate('สร้างห้องส่วนตัว', 'Create private room')}
        </h2>
        {!id && (
          <div className="block">
            <p className="room-label">{translate('ฝั่งของคุณ', 'Your side')}</p>
            <div
              className="room-side-options"
              role="group"
              aria-label={translate('ฝั่งของคุณ', 'Your side')}
            >
              {(['w', 'random', 'b'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className="control"
                  disabled={busy}
                  aria-pressed={hostSide === side}
                  onClick={() => setHostSide(side)}
                >
                  <i
                    aria-hidden="true"
                    className={
                      'stone ' +
                      (side === 'w'
                        ? 'white'
                        : side === 'b'
                          ? 'black'
                          : 'random')
                    }
                  />
                  {side === 'w'
                    ? translate('ขาว', 'White')
                    : side === 'b'
                      ? translate('ดำ', 'Black')
                      : translate('สุ่ม', 'Random')}
                </button>
              ))}
            </div>
            <p className="room-label">
              {translate('เวลาต่อฝ่าย', 'Time per side')}
            </p>
            <div
              className="room-time-options"
              role="group"
              aria-label={translate('Time', 'Time per side')}
            >
              {[0, 3, 5, 10, 15].map((n) => (
                <button
                  type="button"
                  key={n}
                  className="control"
                  disabled={busy}
                  aria-pressed={minutes === n}
                  onClick={() => setMinutes(n)}
                >
                  {n === 0 ? (
                    <>
                      <span aria-hidden="true">∞</span>{' '}
                      {translate('ไม่จำกัดเวลา', 'Unlimited')}
                    </>
                  ) : (
                    n + ' ' + translate('นาที', 'min')
                  )}
                </button>
              ))}
            </div>
          </div>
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
          className="panel room-lobby-card"
          onSubmit={(event) => {
            event.preventDefault()
            if (/^[0-9A-F]{10}$/.test(normalizedCode)) onJoinByCode()
          }}
        >
          <h2>
            <span className="lobby-icon" aria-hidden="true">
              ♞
            </span>
            {translate('เข้าห้องด้วยรหัส', 'Join with a code')}
          </h2>
          <div className="invite-art" aria-hidden="true">
            <span>♘</span>
            <span>♞</span>
          </div>
          <label className="room-label">
            {translate('รหัสห้อง', 'Room code')}
            <input
              className="control mt-1 block w-full font-mono uppercase"
              value={code}
              onChange={(event) => {
                const raw = event.target.value
                  .toUpperCase()
                  .replace(/[^0-9A-F]/g, '')
                  .slice(0, 10)
                const deletingDash =
                  code.endsWith('-') && event.target.value === code.slice(0, -1)
                setCode(
                  deletingDash
                    ? raw.slice(0, -1)
                    : raw.length >= 5
                      ? raw.slice(0, 5) + '-' + raw.slice(5)
                      : raw,
                )
              }}
              placeholder="A7F32-B0D91"
              maxLength={11}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button
            className="control primary-control"
            disabled={busy || !online || !/^[0-9A-F]{10}$/.test(normalizedCode)}
          >
            {translate('เข้าห้อง', 'Join room')}
          </button>
        </form>
      )}
    </div>
  )
}
