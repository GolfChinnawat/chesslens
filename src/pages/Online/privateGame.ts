import { locale, translate as t } from '../../i18n/locale'
import type { Room } from './types'

export function openPrivateReview(pgn: string, side: 'w' | 'b') {
  sessionStorage.setItem('chesslens.online-review', pgn)
  location.href = '?view=review&online=' + side + '&lang=' + locale
}

export function resultReason(
  room: Pick<Room, 'result' | 'reason'>,
  white: boolean,
) {
  const won = room.result === (white ? '1-0' : '0-1')
  switch (room.reason) {
    case 'timeout':
      if (room.result === '1/2-1/2') return t('หมดเวลา · เสมอ', 'Draw on time')
      return won
        ? t('คู่แข่งหมดเวลา', 'Opponent ran out of time')
        : t('คุณหมดเวลา', 'You ran out of time')
    case 'resign':
      return won
        ? t('คู่แข่งยอมแพ้', 'Opponent resigned')
        : t('คุณยอมแพ้', 'You resigned')
    case 'mate':
      return won
        ? t('คุณรุกฆาต', 'You delivered checkmate')
        : t('คู่แข่งรุกฆาต', 'Opponent delivered checkmate')
    case 'draw':
      return t('เสมอ', 'Draw')
    default:
      return t('จบเกม', 'Game over')
  }
}
