import { useEffect, useState } from 'react'
import { analyzeGame } from '../../analysis/review'
import { StockfishEngine } from '../../engine'
import { translate } from '../../i18n/locale'
import { reviewText } from '../../i18n/review-th'
import { cloud, cloudReview } from '../../lib/cloud'
import type { GameReview, ImportedGame } from '../../types/review'
import { ReviewBoard } from '../Review/ReviewBoard'

export default function DiscordReview({
  roomId,
  game,
  onBack,
}: {
  roomId: string
  game: ImportedGame
  onBack: () => void
}) {
  const [result, setResult] = useState<GameReview>()
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)

  useEffect(() => {
    if (!cloud || !attempt) return
    const client = cloud
    const controller = new AbortController()
    let engine: StockfishEngine | undefined
    async function read() {
      const { data, error } = await client
        .from('discord_room_reviews')
        .select('payload')
        .eq('room_id', roomId)
        .abortSignal(controller.signal)
        .maybeSingle()
      if (error) throw error
      return data ? cloudReview(data.payload) : undefined
    }
    async function load() {
      const saved = await read()
      controller.signal.throwIfAborted()
      if (saved) {
        setResult(saved)
        return
      }
      engine = new StockfishEngine()
      const analysis = await analyzeGame(
        engine,
        game,
        12,
        controller.signal,
        (done, total) => setProgress(`${done} / ${total}`),
        { multiPV: 2 },
      )
      controller.signal.throwIfAborted()
      const { error } = await client
        .from('discord_room_reviews')
        .upsert(
          { room_id: roomId, payload: cloudReview(analysis) },
          {
            onConflict: 'room_id',
            ignoreDuplicates: true,
          },
        )
        .abortSignal(controller.signal)
      if (error) throw error
      const published = await read()
      controller.signal.throwIfAborted()
      if (!published) throw new Error('Shared review is unavailable')
      setResult(published)
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => {
      controller.abort()
      engine?.destroy()
    }
  }, [attempt, game, roomId])

  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">
          {translate('รีวิวเกมนี้', 'Game review')}
        </h2>
        <button className="control" onClick={onBack}>
          {translate('กลับกระดาน', 'Back to game')}
        </button>
      </header>
      {!attempt ? (
        <div className="panel space-y-3">
          <p className="break-words">
            {reviewText.players(
              game.headers.White || reviewText.white,
              game.headers.Black || reviewText.black,
            )}
            {' · '}
            {game.headers.Result}
          </p>
          <p className="max-h-32 overflow-auto whitespace-pre-wrap break-words text-sm">
            {game.pgn}
          </p>
          <button className="control primary-control" onClick={() => retry(1)}>
            {reviewText.analyze}
          </button>
        </div>
      ) : result ? (
        <ReviewBoard review={result} />
      ) : failed ? (
        <div className="panel space-y-2" role="status">
          <p>{translate('เปิดรีวิวไม่สำเร็จ', 'Could not open the review')}</p>
          <button
            className="control"
            onClick={() => {
              setFailed(false)
              setProgress('')
              retry((current) => current + 1)
            }}
          >
            {translate('ลองอีกครั้ง', 'Try again')}
          </button>
        </div>
      ) : (
        <p role="status" className="panel">
          {translate(
            'กำลังวิเคราะห์เกมที่เพิ่งเล่น',
            'Analyzing the match you just played',
          )}{' '}
          {progress}
        </p>
      )}
    </section>
  )
}
