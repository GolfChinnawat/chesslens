import { useSyncExternalStore } from 'react'

const desktopQuery = '(min-width: 1024px)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(desktopQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function isCompact() {
  return !window.matchMedia(desktopQuery).matches
}

export function useCompactReview() {
  return useSyncExternalStore(subscribe, isCompact)
}
