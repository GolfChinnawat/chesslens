import { useState, type ComponentPropsWithoutRef } from 'react'
import { Chessboard as Board } from 'react-chessboard'
import type { Square } from 'chess.js'

type Props = Omit<ComponentPropsWithoutRef<typeof Board>, 'onSquareRightClick'>

export function Chessboard({
  customSquareStyles,
  onSquareClick,
  onPieceDragBegin,
  ...props
}: Props) {
  const [marks, setMarks] = useState<Square[]>([])
  const styles = { ...customSquareStyles }
  for (const square of marks) {
    const base = styles[square]
    styles[square] = {
      ...base,
      boxShadow: [base?.boxShadow, 'inset 0 0 0 100vmax rgba(255, 0, 0, 0.45)']
        .filter(Boolean)
        .join(', '),
    }
  }

  function clearMarks() {
    // The drag handler may have been registered before the latest right click.
    setMarks((current) => (current.length ? [] : current))
  }

  return (
    <Board
      {...props}
      customSquareStyles={styles}
      // The library handles context menus and reserves cross-square drags for arrows.
      onSquareRightClick={(square) =>
        setMarks((current) =>
          current.includes(square)
            ? current.filter((mark) => mark !== square)
            : [...current, square],
        )
      }
      onSquareClick={(square, piece) => {
        clearMarks()
        onSquareClick?.(square, piece)
      }}
      onPieceDragBegin={(piece, square) => {
        clearMarks()
        onPieceDragBegin?.(piece, square)
      }}
    />
  )
}
