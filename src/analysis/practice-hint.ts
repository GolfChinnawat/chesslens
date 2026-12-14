import { Chess } from 'chess.js'
import { translate } from '../i18n/locale'

export function strategicHint(fen: string, uci: string) {
  try {
    const game = new Chess(fen)
    const inCheck = game.isCheck()
    const move = game.move(uci)
    if (game.isCheckmate())
      return translate('มองหาตารุกฆาตในหนึ่งตา', 'Look for checkmate in one move.')
    if (inCheck)
      return translate(
        'มองหาวิธีแก้เช็กอย่างปลอดภัย',
        'Find a safe response to the check.',
      )
    if (move.isKingsideCastle() || move.isQueensideCastle())
      return translate(
        'ให้ความสำคัญกับความปลอดภัยของคิง',
        'Improve your king safety.',
      )
    if (move.promotion)
      return translate('มองหาโอกาสเลื่อนขั้นเบี้ย', 'Look for a pawn promotion.')
    if (move.captured)
      return translate(
        'ตรวจสอบตากินและการตอบโต้ของคู่แข่ง',
        'Look for captures and possible recaptures.',
      )
    if (game.isCheck())
      return translate('ลองพิจารณาตาเช็กที่บังคับคู่แข่ง', 'Consider forcing checks.')
    if (['d4', 'e4', 'd5', 'e5'].includes(move.to))
      return translate('ลองยึดพื้นที่กลางกระดาน', 'Try to occupy the center.')
    if (
      ['n', 'b'].includes(move.piece) &&
      move.from[1] === (move.color === 'w' ? '1' : '8')
    )
      return translate(
        'ลองพัฒนาหมากจากแถวหลัง',
        'Develop a piece from the back rank.',
      )
    return translate(
      'ลองหาตาที่ปรับตำแหน่งหมาก แล้วตรวจคำตอบของคู่แข่ง',
      'Look for a move that improves your position, then check the opponent’s reply.',
    )
  } catch {
    return translate('ลองตรวจสอบตำแหน่งอีกครั้ง', 'Check the position again.')
  }
}
