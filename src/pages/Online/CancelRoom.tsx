import { useRef, useState } from 'react'
import { translate as t } from '../../i18n/locale'
import { cloud } from '../../lib/cloud'
import type { Room } from './types'

export function CancelRoom({
  room,
  disabled,
  onClosed,
}: {
  room: Pick<Room, 'id' | 'room_code' | 'revision'>
  disabled: boolean
  onClosed: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const revision = useRef(room.revision)
  async function cancel() {
    if (!cloud || pending || disabled) return
    setPending(true)
    setError('')
    try {
      const result = await cloud.rpc('cancel_private_room', {
        p_room: room.id,
        p_revision: revision.current,
      })
      if (result.error) throw result.error
      if (result.data !== true) {
        setError(
          t(
            'สถานะห้องเปลี่ยนแล้ว กรุณาโหลดหน้าใหม่เพื่อตรวจสอบ',
            'The room changed. Reload to see the latest status.',
          ),
        )
        return
      }
      dialog.current?.close()
      onClosed()
    } catch {
      setError(
        t('ยุบห้องไม่ได้ ลองอีกครั้ง', 'Could not close the room. Please try again.'),
      )
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className="cancel-room"
        disabled={disabled || pending}
        onClick={() => {
          revision.current = room.revision
          setError('')
          dialog.current?.showModal()
        }}
      >
        {t('ยุบห้อง', 'Close room')}
      </button>
      <dialog
        className="close-room-dialog panel"
        ref={dialog}
        aria-labelledby={'cancel-' + room.id}
        onCancel={(e) => {
          if (pending) e.preventDefault()
        }}
      >
        <h2 id={'cancel-' + room.id}>{t('ยุบห้องนี้ไหม?', 'Close this room?')}</h2>
        <p>
          {t(
            'รหัส {0} และลิงก์เชิญจะใช้ไม่ได้อีก ห้องนี้จะไม่ถูกนับในประวัติ',
            'Code {0} and the invite link will stop working. This room will not count as a game.',
            room.room_code,
          )}
        </p>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            className="control"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            {t('ยกเลิก', 'Cancel')}
          </button>
          <button
            className="control confirm-close"
            disabled={pending || disabled}
            onClick={() => void cancel()}
          >
            {pending
              ? t('กำลังยุบ…', 'Closing…')
              : t('ยืนยันยุบห้อง', 'Confirm closure')}
          </button>
        </div>
      </dialog>
    </>
  )
}
