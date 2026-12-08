import { Chess, type Move } from 'chess.js'
import { useId, useState, type FormEvent } from 'react'
import { translate } from '../i18n/locale'

export type MoveInputValue = Pick<Move, 'from' | 'to' | 'promotion'>

export function MoveInput({
  fen,
  canMove,
  play,
}: {
  fen: string
  canMove: boolean
  play: (move: MoveInputValue) => boolean
}) {
  const id = useId()
  const [value, setValue] = useState('')
  const [errorFen, setErrorFen] = useState<string>()
  const invalid = errorFen === fen

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = value.trim()
    if (!canMove || !input) return
    let move: Move
    try {
      const game = new Chess(fen)
      const coordinate = input
        .toLowerCase()
        .match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/)
      move = coordinate
        ? game.move({
            from: coordinate[1],
            to: coordinate[2],
            promotion: coordinate[3],
          })
        : game.move(input, { strict: true })
    } catch {
      setErrorFen(fen)
      return
    }
    setErrorFen(undefined)
    setValue('')
    play({ from: move.from, to: move.to, promotion: move.promotion })
  }

  return (
    <form className="mt-2 space-y-1.5" onSubmit={submit}>
      <label htmlFor={id} className="block text-sm text-secondary">
        {translate('พิมพ์ตาเดิน', 'Enter a move')}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          className="control min-w-0 flex-1 font-mono"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setErrorFen(undefined)
          }}
          placeholder="Nf3 / g1f3"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          maxLength={12}
          readOnly={!canMove}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? id + '-error' : undefined}
        />
        <button className="control" disabled={!canMove || !value.trim()}>
          {translate('เดิน', 'Play move')}
        </button>
      </div>
      {invalid && (
        <p id={id + '-error'} role="status" className="text-sm text-rose-200">
          {translate(
            'เดินตานี้ไม่ได้ ลองรูปแบบ Nf3 หรือ g1f3 หากเลื่อนขั้นให้ระบุหมาก เช่น e8=Q หรือ e7e8q',
            'That move is not legal here. Try Nf3 or g1f3. For promotion, add the piece, for example e8=Q or e7e8q.',
          )}
        </p>
      )}
    </form>
  )
}
