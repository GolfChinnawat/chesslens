import {
  useEffect,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react'
import { cloud } from '../../lib/cloud'
import type { Room } from './types'

export function useRoomSubscription({
  id,
  user,
  online,
  setRoom,
  clockOffset,
  setNow,
}: {
  id: string
  user?: string
  online: boolean
  setRoom: Dispatch<SetStateAction<Room | undefined>>
  clockOffset: MutableRefObject<number>
  setNow: Dispatch<SetStateAction<number>>
}) {
  useEffect(() => {
    if (
      !cloud ||
      !id ||
      !user ||
      !online ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
    )
      return
    const client = cloud
    let live = true
    function syncClock() {
      const started = Date.now()
      void client.rpc('online_clock').then(({ data }) => {
        if (!live || typeof data !== 'string') return
        const server = Date.parse(data)
        if (Number.isFinite(server)) {
          clockOffset.current = server - (started + Date.now()) / 2
          setNow(Date.now())
        }
      })
    }

    async function refresh() {
      const { data } = await client
        .from('online_rooms')
        .select()
        .eq('id', id)
        .maybeSingle()
      if (live && data)
        setRoom((current) =>
          current?.id === id && current.revision > data.revision
            ? current
            : data,
        )
    }
    const channel = client
      .channel('online-room:' + id)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'online_rooms',
          filter: 'id=eq.' + id,
        },
        () => void refresh(),
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          syncClock()
          void refresh()
        }
      })
    void refresh()
    syncClock()
    window.addEventListener('focus', syncClock)
    const fallback = window.setInterval(() => void refresh(), 10_000)
    return () => {
      live = false
      window.removeEventListener('focus', syncClock)
      window.clearInterval(fallback)
      void client.removeChannel(channel)
    }
  }, [id, user, online, setRoom, clockOffset, setNow])
}
