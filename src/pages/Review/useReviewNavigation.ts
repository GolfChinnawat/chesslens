import { useEffect } from 'react'

export function useReviewNavigation({
  auto,
  practice,
  ply,
  last,
  changePly,
}: {
  auto: boolean
  practice: boolean
  ply: number
  last: number
  changePly: (index: number) => void
}) {
  useEffect(() => {
    if (!auto || practice || ply >= last) return
    const timer = setTimeout(() => changePly(ply + 1), 1100)
    return () => clearTimeout(timer)
  }, [auto, practice, ply, last, changePly])

  useEffect(() => {
    if (practice) return
    function navigate(event: KeyboardEvent) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !(event.target instanceof HTMLElement) ||
        event.target.closest('input, textarea, select, [contenteditable]')
      )
        return
      switch (event.key) {
        case 'ArrowLeft':
          changePly(Math.max(0, ply - 1))
          break
        case 'ArrowRight':
          changePly(Math.min(last, ply + 1))
          break
        case 'Home':
          changePly(0)
          break
        case 'End':
          changePly(last)
          break
        default:
          return
      }
      event.preventDefault()
    }
    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [changePly, last, ply, practice])
}
