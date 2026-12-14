import {
  useEffect,
  useRef,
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
  waitingForOpponent,
}: {
  id: string
  user?: string
  online: boolean
  setRoom: Dispatch<SetStateAction<Room | undefined>>
  clockOffset: MutableRefObject<number>
  setNow: Dispatch<SetStateAction<number>>
  waitingForOpponent: boolean
}) {
  const refreshRoom = useRef<() => void>()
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
    let refreshing = false
    let pendingUpdate = false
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
      if (!live || refreshing) return
      refreshing = true
      try {
        const { data, error } = await client
          .from('online_rooms')
          .select()
          .eq('id', id)
          .maybeSingle()
        if (!live || error) return
        setRoom((current) => {
          // A room closed in another tab disappears from the host's query.
          if (!data)
            return current?.id === id &&
              !current.black_id &&
              !current.discord_instance
              ? undefined
              : current
          return current?.id === id && current.revision >= data.revision
            ? current
            : data
        })
      } finally {
        refreshing = false
        if (pendingUpdate && live) {
          pendingUpdate = false
          void refresh()
        }
      }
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
        ({ new: row }) => {
          if (!live) return
          // Supabase applies read policies to Postgres Changes. Avoid another
          // HTTP round trip for a complete update to our private game.
          if (
            row.id === id &&
            row.discord_instance === null &&
            (row.white_id === user || row.black_id === user) &&
            typeof row.revision === 'number' &&
            typeof row.pgn === 'string' &&
            typeof row.white_ms === 'number' &&
            typeof row.black_ms === 'number' &&
            'turn_started_at' in row &&
            'result' in row &&
            'timed' in row
          ) {
            setRoom((current) =>
              current?.id === id && current.revision >= row.revision
                ? current
                : (row as Room),
            )
          } else if (refreshing) {
            pendingUpdate = true
          } else {
            void refresh()
          }
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (!live) return
          syncClock()
          if (refreshing) pendingUpdate = true
          else void refresh()
        }
      })
    function resume() {
      if (document.hidden) return
      syncClock()
      void refresh()
    }
    refreshRoom.current = refresh
    resume()
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      live = false
      refreshRoom.current = undefined
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
      void client.removeChannel(channel)
    }
  }, [id, user, online, setRoom, clockOffset, setNow])

  // Keep the channel open across turns. A missed join or move must not
  // leave the player waiting for the next Realtime event.
  useEffect(() => {
    if (!id || !online || !user) return
    const fallback = window.setInterval(
      () => {
        if (!document.hidden) refreshRoom.current?.()
      },
      waitingForOpponent ? 1500 : 10_000,
    )
    return () => window.clearInterval(fallback)
  }, [id, user, online, waitingForOpponent])
}
