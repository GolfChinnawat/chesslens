import { useEffect, useRef, useState } from 'react'
import { cloud } from '../../lib/cloud'
import type { Room } from './types'

export function useOnlineSession() {
  const [user, setUser] = useState<string>()
  const [checking, setChecking] = useState(true)
  const [room, setRoom] = useState<Room>()
  const [online, setOnline] = useState(navigator.onLine)
  const admittedUser = useRef<string>()

  useEffect(() => {
    if (!cloud) {
      setChecking(false)
      return
    }
    const { data } = cloud.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user.id)
      setRoom((current) =>
        current &&
        (current.white_id === session?.user.id ||
          current.black_id === session?.user.id ||
          (current.discord_instance &&
            session?.user.id &&
            admittedUser.current === session.user.id))
          ? current
          : undefined,
      )
      setChecking(false)
    })
    const connection = () => setOnline(navigator.onLine)
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
    }
  }, [])

  return { user, setUser, checking, room, setRoom, online, admittedUser }
}
