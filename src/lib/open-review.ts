import { locale, translate } from '../i18n/locale'
import type { Color } from 'chess.js'

// Keep the PGN out of the URL. Each review entry retains its own game on Back.
export function openGameReview(pgn: string, side?: Color) {
  const params = new URLSearchParams({
    view: 'review',
    online: side ?? '1',
    lang: locale,
  })
  try {
    window.history.pushState({ reviewPgn: pgn }, '', '?' + params)
    window.location.reload()
  } catch {
    window.alert(
      translate(
        'เปิดรีวิวไม่ได้ กรุณาลองอีกครั้ง',
        'Could not open the review. Please try again.',
      ),
    )
  }
}
