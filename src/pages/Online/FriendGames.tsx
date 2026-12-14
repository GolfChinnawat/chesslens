import { useEffect, useState } from 'react'
import { cloud } from '../../lib/cloud'
import { CancelRoom } from './CancelRoom'
import { locale, translate } from '../../i18n/locale'
import type { Room } from './types'

type Summary = Pick<
  Room,
  | 'id'
  | 'white_id'
  | 'black_id'
  | 'room_code'
  | 'host_side'
  | 'result'
  | 'timed'
  | 'revision'
  | 'reason'
> & { updated_at: string }
const pageSize = 5
const dateFormat = new Intl.DateTimeFormat(
  locale === 'th' ? 'th-TH' : 'en-GB',
  {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  },
)
const reasons: Record<string, string> = {
  mate: translate('รุกฆาต', 'Checkmate'),
  resign: translate('ยอมแพ้', 'Resignation'),
  timeout: translate('หมดเวลา', 'Time out'),
  draw: translate('เสมอ', 'Draw'),
}

export function FriendGames({
  user,
  finished,
  online,
}: {
  user: string
  finished: boolean
  online: boolean
}) {
  const [notice, setNotice] = useState('')
  const [rows, setRows] = useState<Summary[]>()
  const [limit, setLimit] = useState(pageSize)
  const [retry, setRetry] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!cloud || !online) return
    const client = cloud
    let live = true
    async function load() {
      const query = client
        .from('online_rooms')
        .select(
          'id,white_id,black_id,room_code,host_side,result,timed,revision,reason,updated_at',
        )
        .is('discord_instance', null)
        .or(`white_id.eq.${user},black_id.eq.${user}`)
      const { data, error } = await (
        finished ? query.not('result', 'is', null) : query.is('result', null)
      )
        .order('updated_at', { ascending: false })
        .order('id')
        .limit(limit + 1)
      if (!live) return
      setFailed(!!error)
      if (data) setRows(data)
    }
    void load()
    window.addEventListener('focus', load)
    return () => {
      live = false
      window.removeEventListener('focus', load)
    }
  }, [user, finished, online, limit, retry])

  if (!finished && !rows?.length && !failed)
    return notice ? (
      <p role="status" className="text-accent">
        {notice}
      </p>
    ) : null
  return (
    <section className="friend-list">
      <h2 className="font-semibold">
        {finished
          ? translate('ประวัติการเล่นกับเพื่อน', 'Friend game history')
          : translate('กลับเข้าเกม', 'Resume a game')}
      </h2>
      {notice && (
        <p role="status" className="text-accent">
          {notice}
        </p>
      )}
      {!online ? (
        <p>{translate('รอเชื่อมต่ออินเทอร์เน็ต', 'Waiting for connection')}</p>
      ) : failed ? (
        <button className="control" onClick={() => setRetry((n) => n + 1)}>
          {translate('โหลดเกมอีกครั้ง', 'Retry loading games')}
        </button>
      ) : !rows ? (
        <p>{translate('กำลังโหลดเกม…', 'Loading games…')}</p>
      ) : !rows.length ? (
        <p className="history-empty">
          {translate(
            'เกมที่เล่นจบแล้วจะแสดงที่นี่',
            'Your completed games will appear here.',
          )}
        </p>
      ) : (
        rows.slice(0, limit).map((r) => {
          const white = r.black_id ? r.white_id === user : r.host_side !== 'b'
          const params = new URLSearchParams(location.search)
          params.set('view', 'online')
          params.set('room', r.id)
          const state = !r.black_id
            ? 'waiting'
            : !r.result
              ? 'live'
              : r.result === '1/2-1/2'
                ? 'draw'
                : (r.result === '1-0') === white
                  ? 'win'
                  : 'loss'
          const status = {
            waiting: translate('รอเพื่อน', 'Waiting'),
            live: translate('กำลังเล่น', 'In progress'),
            draw: translate('เสมอ', 'Draw'),
            win: translate('ชนะ', 'Won'),
            loss: translate('แพ้', 'Lost'),
          }[state]
          const canClose = !r.black_id && !r.result && r.white_id === user
          return (
            <div key={r.id} className="friend-row">
              <a href={'?' + params} className="friend-link">
                <span className={'game-state ' + state}>{status}</span>
                <span className="game-detail">
                  <strong>
                    <i
                      aria-hidden="true"
                      className={white ? 'stone white' : 'stone black'}
                    />
                    {white
                      ? translate('ขาว', 'White')
                      : translate('ดำ', 'Black')}{' '}
                    ·{' '}
                    {r.reason
                      ? reasons[r.reason]
                      : r.timed
                        ? translate('จับเวลา', 'Timed')
                        : translate('ไม่จำกัดเวลา', 'Unlimited')}
                  </strong>
                  <span>
                    {r.room_code.slice(0, 5)}-{r.room_code.slice(5)}
                    {finished && (
                      <>
                        {' '}
                        ·{' '}
                        {r.timed
                          ? translate('จับเวลา', 'Timed')
                          : translate('ไม่จำกัดเวลา', 'Unlimited')}
                      </>
                    )}
                  </span>
                </span>
                <time dateTime={r.updated_at}>
                  {dateFormat.format(new Date(r.updated_at))}
                </time>
                <span className="game-open">
                  {finished
                    ? translate('ดูเกม', 'View game')
                    : translate('กลับเข้าห้อง', 'Rejoin')}{' '}
                  <span aria-hidden="true">›</span>
                </span>
              </a>
              {canClose && (
                <CancelRoom
                  room={r}
                  disabled={!online}
                  onClosed={() => {
                    setRows((current) =>
                      current?.filter((item) => item.id !== r.id),
                    )
                    setNotice(translate('ยุบห้องแล้ว', 'Room closed'))
                    setRetry((n) => n + 1)
                  }}
                />
              )}
            </div>
          )
        })
      )}
      {rows && rows.length > limit && (
        <button
          className="control"
          onClick={() => setLimit((n) => n + pageSize)}
        >
          {translate('ดูเพิ่มเติม', 'Show more')}
        </button>
      )}
    </section>
  )
}
