import { useEffect, useState } from 'react'
import { cloud } from '../../lib/cloud'
import { translate } from '../../i18n/locale'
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
> & { updated_at: string }
const pageSize = 10

export function FriendGames({
  user,
  finished,
  online,
}: {
  user: string
  finished: boolean
  online: boolean
}) {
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
          'id,white_id,black_id,room_code,host_side,result,timed,updated_at',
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

  if (rows?.length === 0 && !failed) return null
  return (
    <section className="panel space-y-2">
      <h2 className="font-semibold">
        {finished
          ? translate('ประวัติการเล่นกับเพื่อน', 'Friend game history')
          : translate('กลับเข้าเกม', 'Resume a game')}
      </h2>
      {!online ? (
        <p>{translate('รอเชื่อมต่ออินเทอร์เน็ต', 'Waiting for connection')}</p>
      ) : failed ? (
        <button className="control" onClick={() => setRetry((n) => n + 1)}>
          {translate('โหลดเกมอีกครั้ง', 'Retry loading games')}
        </button>
      ) : !rows ? (
        <p>{translate('กำลังโหลดเกม…', 'Loading games…')}</p>
      ) : (
        rows.slice(0, limit).map((r) => {
          const white = r.black_id ? r.white_id === user : r.host_side !== 'b'
          const status = !r.black_id
            ? translate('รอเพื่อน', 'Waiting')
            : !r.result
              ? translate('กำลังเล่น', 'In progress')
              : r.result === '1/2-1/2'
                ? translate('เสมอ', 'Draw')
                : (r.result === '1-0') === white
                  ? translate('ชนะ', 'Won')
                  : translate('แพ้', 'Lost')
          const params = new URLSearchParams(location.search)
          params.set('view', 'online')
          params.set('room', r.id)
          return (
            <a
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3 hover:border-accent"
              key={r.id}
              href={'?' + params}
            >
              <div>
                <strong>
                  {status} ·{' '}
                  {white ? translate('ขาว', 'White') : translate('ดำ', 'Black')}
                </strong>
                <p className="text-sm text-secondary">
                  {r.room_code} · {new Date(r.updated_at).toLocaleString()} ·{' '}
                  {r.timed
                    ? translate('จับเวลา', 'Timed')
                    : translate('ไม่จำกัดเวลา', 'Unlimited')}
                </p>
              </div>
              <span className="text-accent">
                {finished
                  ? translate('ดูเกม', 'View game')
                  : translate('กลับเข้าห้อง', 'Rejoin')}
              </span>
            </a>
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
