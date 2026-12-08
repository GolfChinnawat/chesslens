import { useEffect, useRef, useState } from 'react'

export function useReviewFit(practice: boolean, analyzing: boolean) {
  const layout = useRef<HTMLDivElement>(null)
  const boardRow = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<{ board: number; sidebar: number }>()
  useEffect(() => {
    const container = layout.current
    const row = boardRow.current
    if (practice || !container || !row) return

    function measure() {
      if (!container || !row) return
      const viewport = window.innerHeight
      const sidebar = Math.floor(
        viewport - container.getBoundingClientRect().top - window.scrollY - 16,
      )
      const board = Math.floor(
        // Reserve space for the player label and navigation without measuring changing move details.
        viewport - row.getBoundingClientRect().top - window.scrollY - 156,
      )
      const next =
        window.matchMedia('(min-width: 1024px)').matches && board >= 230
          ? { board, sidebar }
          : undefined
      setFit((current) =>
        current?.board === next?.board && current?.sidebar === next?.sidebar
          ? current
          : next,
      )
    }

    window.addEventListener('resize', measure)
    measure()
    return () => {
      window.removeEventListener('resize', measure)
    }
  }, [practice, analyzing])
  return { layout, boardRow, fit }
}
