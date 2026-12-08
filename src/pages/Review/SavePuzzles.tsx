import { useEffect, useRef, useState } from 'react'
import { generatePuzzles } from '../../analysis/generate-puzzles'
import { locale, translate } from '../../i18n/locale'
import { savePuzzles } from '../../store/puzzle-library'
import type { GameReview } from '../../types/review'

export function SavePuzzles({ review }: { review: GameReview }) {
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')

  useEffect(() => () => active.current?.abort(), [])

  async function save() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setSource('')
    setStatus(translate('กำลังหาโจทย์…', 'Finding puzzles…'))
    try {
      const puzzles = await generatePuzzles(
        [review],
        'both',
        controller.signal,
        (i, total) =>
          setStatus(
            translate(
              'กำลังตรวจตำแหน่ง {0}/{1}',
              'Checking position {0}/{1}',
              i,
              total,
            ),
          ),
      )
      const stored = puzzles.length ? await savePuzzles(puzzles) : []
      if (controller.signal.aborted) return
      setSource(stored[0]?.source.id ?? '')
      setStatus(
        stored.length
          ? translate(
              'บันทึก {0} ข้อไว้ในเครื่องแล้ว',
              'Saved {0} puzzles on this device',
              stored.length,
            )
          : translate(
              'เกมนี้ยังไม่มีตำแหน่งที่ผ่านเกณฑ์โจทย์',
              'No qualifying puzzles in this game',
            ),
      )
    } catch {
      if (!controller.signal.aborted) {
        setStatus(
          translate(
            'สร้างหรือบันทึกโจทย์ไม่สำเร็จ',
            'Could not generate or save puzzles',
          ),
        )
      }
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="control"
        disabled={busy}
        onClick={() => void save()}
      >
        {translate('สร้างโจทย์จากเกมนี้', 'Create puzzles from this game')}
      </button>
      {status && (
        <span role="status" className="text-sm text-muted">
          {status}
        </span>
      )}
      {source && (
        <a
          className="control"
          href={`?view=puzzles&source=${encodeURIComponent(source)}&lang=${locale}`}
        >
          {translate('เล่นโจทย์จากเกมนี้', 'Practice this game')}
        </a>
      )}
    </div>
  )
}
