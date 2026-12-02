import { translate } from '../../i18n/locale'
import { Chess } from 'chess.js'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { CapturedPieces } from '../../components/CapturedPieces'
import { countCaptures } from '../../lib/game'
import { MatchResult } from '../../components/MatchResult'
import { PlayBoard } from '../../components/play-board'
import { cloud } from '../../lib/cloud'
import './discord-activity.css'

const discordAppId = '1577623993525993523'
const inDiscord = location.hostname === `${discordAppId}.discordsays.com`
const DiscordReview = lazy(() => import('./DiscordReview'))

type Room = {
  discord_instance?: string | null
  timed?: boolean
  host_side?: 'w' | 'b'
  white_name?: string | null
  black_name?: string | null
  id: string
  room_code: string
  white_id: string
  black_id: string | null
  revision: number
  turn_started_at: string | null
  white_ms: number
  black_ms: number
  pgn: string
  result: string | null
  reason: string | null
}

type Spectator = { user_id: string; display_name: string }
type ParkBoard = {
  id: string
  creatorName: string | null
  status: 'open' | 'playing' | 'finished'
}

const errors: Record<string, string> = {
  discord_game_exists: translate(
    'มีกระดานที่เปิดอยู่แล้ว ให้กดเข้าร่วมหรือเข้าชม',
    'There is already a board open. Join or watch that game.',
  ),
  no_discord_game: translate(
    'ยังไม่มีเกมในกิจกรรมนี้ ให้คนหนึ่งกดสร้างเกมก่อน',
    'Create a game in this Activity first.',
  ),
  room_full: translate(
    'กิจกรรมนี้มีผู้เล่นครบสองคนแล้ว',
    'This Activity already has two players',
  ),
  activity_unavailable: translate(
    'เปิด ChessLens ในกิจกรรมเดียวกับเพื่อนแล้วลองใหม่',
    'Join the same ChessLens Activity as your friend and try again',
  ),
  invalid_code: translate(
    'รหัสห้องต้องมี 10 ตัว',
    'Room codes must contain 10 characters',
  ),
  room_unavailable: translate(
    'ห้องนี้เต็มแล้วหรือไม่พบห้อง',
    'Room is full or could not be found',
  ),
  room_changed: translate(
    'ห้องมีการอัปเดต กรุณาลองอีกครั้ง',
    'This room has updated. Try again.',
  ),
  room_not_playing: translate(
    'เกมนี้ยังไม่เริ่มหรือจบแล้ว',
    'This game has not started or has already ended',
  ),
  illegal_move: translate('ตานี้เดินไม่ได้', 'Illegal move'),
  not_your_turn: translate('ยังไม่ถึงตาของคุณ', 'It is not your turn yet'),
  sign_in: translate('กรุณาเข้าสู่ระบบใหม่', 'Sign in again to continue'),
}
const reasons: Record<string, string> = {
  mate: translate('รุกฆาต', 'Checkmate'),
  draw: translate('เสมอ', 'Draw'),
  timeout: translate('หมดเวลา', 'Time out'),
  resign: translate('ยอมแพ้', 'Resign'),
}

function clock(ms: number) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function MatchClock({
  color,
  ms,
  active,
  yours,
  name,
  timed,
}: {
  color: 'w' | 'b'
  ms: number
  active: boolean
  yours: boolean
  name?: string | null
  timed: boolean
}) {
  const label =
    color === 'w' ? translate('ขาว', 'White') : translate('ดำ', 'Black')
  const low = ms <= 30_000
  return (
    <div
      className={`min-w-0 rounded-lg border px-3 py-2 ${active ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm font-semibold">
        <span>
          {translate('ฝ่าย', 'Side: ')}
          {label}
          {name && ` · ${name}`}
          {yours ? translate(' · คุณ', ' · You') : ''}
        </span>
        {active && (
          <span className="text-xs text-accent">
            {translate('กำลังนับ', 'Clock running')}
          </span>
        )}
      </div>
      {timed && (
        <span
          aria-label={translate('เวลาฝ่าย{0}', '{0} clock', label)}
          className={`block font-mono text-3xl font-bold tabular-nums sm:text-4xl ${low ? 'text-rose-300' : 'text-foreground'}`}
        >
          {clock(ms)}
        </span>
      )}
    </div>
  )
}

export default function OnlinePage() {
  const [id, setId] = useState(
    () => new URLSearchParams(location.search).get('room') ?? '',
  )
  const [code, setCode] = useState('')
  const normalizedCode = code.replace(/[\s-]/g, '').toUpperCase()
  const [user, setUser] = useState<string>()
  const [checking, setChecking] = useState(true)
  const [room, setRoom] = useState<Room>()
  const [audience, setAudience] = useState<{
    roomId: string
    names: Spectator[]
  }>()
  const [minutes, setMinutes] = useState(10)
  const [configuring, setConfiguring] = useState(false)
  const [parkOpen, setParkOpen] = useState(false)
  const [parkBoards, setParkBoards] = useState<ParkBoard[]>()
  const [hostSide, setHostSide] = useState('random')
  const [timedGame, setTimedGame] = useState(true)
  const [discordMinutes, setDiscordMinutes] = useState(3)
  const [confirmResign, setConfirmResign] = useState(false)
  const [showReview, setShowReview] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [sendingMove, setSendingMove] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [now, setNow] = useState(Date.now)
  const clockOffset = useRef(0)
  const pending = useRef(false)
  const admittedUser = useRef<string>()
  const flagged = useRef<number>()
  const activeRoom = room?.id === id ? room : undefined
  const discordRoomId =
    inDiscord && activeRoom?.discord_instance ? activeRoom.id : undefined
  const blackId = activeRoom?.black_id
  const spectators =
    audience?.roomId === discordRoomId ? (audience?.names ?? []) : []
  const pgn = activeRoom?.pgn ?? ''
  const reviewGame = useMemo(
    () => ({
      pgn,
      headers: {
        White: activeRoom?.white_name ?? undefined,
        Black: activeRoom?.black_name ?? undefined,
        Result: activeRoom?.result ?? undefined,
      },
    }),
    [pgn, activeRoom?.white_name, activeRoom?.black_name, activeRoom?.result],
  )
  const chess = useMemo(() => {
    const game = new Chess()
    if (pgn) game.loadPgn(pgn)
    return game
  }, [pgn])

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
    const started = Date.now()
    void client.rpc('online_clock').then(({ data }) => {
      if (!live || typeof data !== 'string') return
      const server = Date.parse(data)
      if (Number.isFinite(server)) {
        clockOffset.current = server - (started + Date.now()) / 2
        setNow(Date.now())
      }
    })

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
        if (status === 'SUBSCRIBED') void refresh()
      })
    void refresh()
    const fallback = window.setInterval(() => void refresh(), 10_000)
    return () => {
      live = false
      window.clearInterval(fallback)
      void client.removeChannel(channel)
    }
  }, [id, user, online])

  const running = !!activeRoom?.turn_started_at && !activeRoom.result
  const timed = activeRoom?.timed !== false
  useEffect(() => {
    if (!running || !timed) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [running, timed])

  useEffect(() => {
    if (!cloud || !discordRoomId || !online || !user || parkOpen) return
    const client = cloud
    const controller = new AbortController()
    async function refreshSpectators() {
      const { data } = await client
        .rpc('discord_room_spectators', { p_room: discordRoomId })
        .abortSignal(controller.signal)
      if (!controller.signal.aborted && Array.isArray(data)) {
        setAudience({ roomId: discordRoomId!, names: data as Spectator[] })
      }
    }
    void refreshSpectators()
    const timer = window.setInterval(() => void refreshSpectators(), 10_000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [blackId, discordRoomId, online, parkOpen, user])

  async function joinDiscord(
    mode: 'create' | 'join' | 'watch' | 'park',
    roomId?: string,
  ) {
    if (!cloud || pending.current || !navigator.onLine) return
    pending.current = true
    setBusy(true)
    setMessage('')
    try {
      const { DiscordSDK } = await import('@discord/embedded-app-sdk')
      const sdk = new DiscordSDK(discordAppId)
      await sdk.ready()
      const { code } = await sdk.commands.authorize({
        client_id: discordAppId,
        response_type: 'code',
        state: '',
        prompt: 'none',
        scope: ['identify'],
      })
      const { data, error } = await cloud.functions.invoke<{
        room?: Room
        now?: number
        session?: { access_token: string; refresh_token: string }
        boards?: ParkBoard[]
      }>('discord-chess-room', {
        body: {
          code,
          instance: sdk.instanceId,
          mode,
          room: roomId,
          side: hostSide,
          minutes: timedGame ? discordMinutes : null,
        },
      })
      if (error || !data) {
        const payload =
          error?.context instanceof Response
            ? await error.context.json().catch(() => null)
            : null
        setMessage(
          errors[payload?.error] ??
            translate(
              'เข้ากระดาน Discord ไม่สำเร็จ ลองอีกครั้ง',
              'Could not join the Discord game. Try again.',
            ),
        )
        return
      }
      if (mode === 'park') {
        if (!data.boards) throw new Error('missing boards')
        setParkBoards(data.boards)
        return
      }
      if (!data.room || !data.session || data.now === undefined)
        throw new Error('missing room')
      const { data: auth, error: sessionError } = await cloud.auth.setSession(
        data.session,
      )
      if (sessionError || !auth.user) throw new Error('session')
      clockOffset.current = data.now - Date.now()
      setNow(Date.now())
      admittedUser.current = auth.user.id
      setUser(auth.user.id)
      setId(data.room.id)
      setRoom(data.room)
      setConfiguring(false)
      setParkOpen(false)
      setShowReview(false)
      if (
        mode === 'join' &&
        !data.room.result &&
        ![data.room.white_id, data.room.black_id].includes(auth.user.id)
      ) {
        setMessage(
          translate(
            'ที่นั่งเต็มแล้ว คุณยังชมเกมได้',
            'Both seats are taken. You can still watch the game.',
          ),
        )
      }
    } catch {
      setMessage(
        translate(
          'เข้ากระดาน Discord ไม่สำเร็จ กรุณาอนุญาตให้ ChessLens ใช้ชื่อ Discord แล้วลองใหม่',
          'Could not join the game. Allow ChessLens to use your Discord profile and try again.',
        ),
      )
    } finally {
      setBusy(false)
      pending.current = false
    }
  }

  function openPark() {
    setParkOpen(true)
    void joinDiscord('park')
  }

  async function send(action: string, move?: string) {
    if (!cloud || pending.current || !navigator.onLine) return
    pending.current = true
    setBusy(true)
    setSendingMove(action === 'move')
    setMessage('')
    try {
      const { data, error } = await cloud.functions.invoke<{
        room: Room
        now: number
      }>('chess-room', {
        body: {
          action,
          move,
          room: id,
          code: action === 'join' && !id ? normalizedCode : undefined,
          minutes,
          revision: activeRoom?.revision,
        },
      })
      if (error || !data?.room) {
        const payload =
          error?.context instanceof Response
            ? await error.context.json().catch(() => null)
            : null
        if (id) {
          const refreshed = await cloud
            .from('online_rooms')
            .select()
            .eq('id', id)
            .maybeSingle()
          if (refreshed.data)
            setRoom((current) =>
              current?.id === id && current.revision > refreshed.data.revision
                ? current
                : refreshed.data,
            )
        }
        setMessage(
          errors[payload?.error as string] ??
            translate(
              'ติดต่อห้องไม่ได้ ลองอีกครั้ง',
              'Could not reach the room. Try again.',
            ),
        )
        return
      }
      clockOffset.current = data.now - Date.now()
      if (action !== 'timeout') flagged.current = undefined
      setNow(Date.now())
      const next = data.room
      setRoom((current) =>
        current?.id === next.id && current.revision > next.revision
          ? current
          : next,
      )
      setId(next.id)
      if (!inDiscord) {
        const url = new URL(window.location.href)
        url.searchParams.set('room', next.id)
        window.history.replaceState(null, '', url)
      }
    } catch {
      setMessage(
        translate(
          'ติดต่อห้องไม่ได้ ลองอีกครั้ง',
          'Could not reach the room. Try again.',
        ),
      )
    } finally {
      setBusy(false)
      setSendingMove(false)
      pending.current = false
    }
  }

  const moves = useMemo(() => chess.history({ verbose: true }), [chess])
  const lastMove = moves.at(-1)
  const captures = useMemo(() => countCaptures(moves), [moves])
  const seated =
    !!user &&
    !!activeRoom &&
    [activeRoom.white_id, activeRoom.black_id].includes(user)
  const side =
    activeRoom?.black_id === user ||
    (activeRoom?.white_id === user &&
      !activeRoom?.black_id &&
      activeRoom?.host_side === 'b')
      ? 'b'
      : 'w'
  const elapsed =
    running && timed
      ? Math.max(
          0,
          now + clockOffset.current - Date.parse(activeRoom!.turn_started_at!),
        )
      : 0
  const white =
    (activeRoom?.white_ms ?? 0) - (chess.turn() === 'w' ? elapsed : 0)
  const black =
    (activeRoom?.black_ms ?? 0) - (chess.turn() === 'b' ? elapsed : 0)
  const expired = running && timed && (white <= 0 || black <= 0)
  const timeout = useRef<() => void>(() => {})
  useEffect(() => {
    timeout.current = () => void send('timeout')
  })
  useEffect(() => {
    if (
      expired &&
      seated &&
      online &&
      !busy &&
      activeRoom &&
      flagged.current !== activeRoom.revision
    ) {
      flagged.current = activeRoom.revision
      timeout.current()
    }
  }, [activeRoom, busy, expired, online, seated])

  function review() {
    if (activeRoom?.discord_instance) {
      setShowReview(true)
      return
    }
    try {
      sessionStorage.setItem('chesslens.online-review', pgn)
      location.href = '?view=review&online=1'
    } catch {
      setMessage(
        translate(
          'ส่งเกมเข้ารีวิวไม่ได้ กรุณาเปิดให้เบราว์เซอร์บันทึกข้อมูล',
          'Could not open the review. Allow your browser to store data.',
        ),
      )
    }
  }

  return (
    <main
      className={
        inDiscord
          ? 'activity-shell'
          : 'mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-8'
      }
    >
      <header className={inDiscord ? 'activity-header' : 'space-y-3 mb-4'}>
        {inDiscord && (
          <img
            src="./icons/chesslens-192.png"
            alt="ChessLens"
            width="36"
            height="36"
          />
        )}
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {inDiscord ? 'ChessLens' : translate('เล่นกับเพื่อน', 'Play a Friend')}
        </h1>
        {inDiscord && activeRoom && (
          <span className="activity-header-state">
            {activeRoom.result
              ? translate('จบเกม', 'Game over')
              : activeRoom.black_id
                ? translate('กำลังเล่น', 'In play')
                : translate('รอเพื่อน', 'Waiting for a friend')}
          </span>
        )}
        {inDiscord && activeRoom && !parkOpen && (
          <button
            className="control"
            disabled={busy || !online}
            onClick={openPark}
          >
            {translate('รายการกระดาน', 'Park View')}
          </button>
        )}
      </header>
      {!online && (
        <p role="status" className="panel">
          {translate(
            'การเชื่อมต่อหลุด · นาฬิกาเกมยังเดิน เมื่อกลับมาออนไลน์ระบบจะโหลดห้องล่าสุด',
            'Connection lost · The clocks are still running. The room will refresh when you reconnect.',
          )}
        </p>
      )}
      {message && (
        <p role="status" className="panel">
          {message}
        </p>
      )}
      {checking ? (
        <p role="status">{translate('กำลังตรวจบัญชี…', 'Checking account…')}</p>
      ) : parkOpen ? (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">
              {translate('รายการกระดาน', 'Park View')}
            </h2>
            <div className="flex gap-2">
              <button
                className="control"
                disabled={busy || !online}
                onClick={() => void joinDiscord('park')}
              >
                {translate('รีเฟรช', 'Refresh')}
              </button>
              <button
                className="control"
                disabled={busy}
                onClick={() => setParkOpen(false)}
              >
                {translate('กลับ', 'Back')}
              </button>
            </div>
          </div>
          {busy && (
            <p role="status">
              {translate('กำลังโหลดกระดาน…', 'Loading boards…')}
            </p>
          )}
          {parkBoards?.length === 0 && !busy && (
            <p>
              {translate(
                'ยังไม่มีกระดานในกิจกรรมนี้',
                'There are no boards in this Activity yet.',
              )}
            </p>
          )}
          <ul className="grid gap-3 sm:grid-cols-2">
            {parkBoards?.map((board) => (
              <li
                key={board.id}
                className="rounded-lg border border-line bg-raised p-3"
              >
                <h3 className="font-semibold break-all">
                  {board.creatorName ?? 'ChessLens'}
                </h3>
                <p className="mb-2 text-sm text-secondary">
                  {board.status === 'open'
                    ? translate('มีที่ว่าง', 'Open seat')
                    : board.status === 'playing'
                      ? translate('กำลังเล่น', 'In play')
                      : translate('จบเกมแล้ว', 'Finished')}
                </p>
                <button
                  className="control"
                  disabled={busy || !online}
                  onClick={() => void joinDiscord('watch', board.id)}
                >
                  {translate('เข้าชมกระดาน', 'Watch board')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : inDiscord && !activeRoom ? (
        <section className="activity-lobby">
          <div className="activity-lobby-copy">
            <h2>{translate('เล่นกับเพื่อน', 'Play a friend')}</h2>
            <p>
              {translate(
                'สร้างเกม ชวนเพื่อนเข้าร่วมกิจกรรมเดียวกัน หรือเข้าชมเกมที่กำลังเล่น',
                'Create a game, join a friend in this Activity, or watch the match.',
              )}
            </p>
            {configuring ? (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  void joinDiscord('create')
                }}
              >
                <label className="flex items-center gap-2">
                  {translate('ฝั่งของคุณ', 'Your side')}
                  <select
                    className="control"
                    value={hostSide}
                    onChange={(event) => setHostSide(event.target.value)}
                  >
                    <option value="random">{translate('สุ่ม', 'Random')}</option>
                    <option value="w">{translate('ขาว', 'White')}</option>
                    <option value="b">{translate('ดำ', 'Black')}</option>
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={timedGame}
                    onChange={(event) => setTimedGame(event.target.checked)}
                  />
                  {translate('จับเวลา', 'Use a clock')}
                </label>
                {timedGame && (
                  <label className="flex items-center gap-2">
                    {translate('เวลาต่อฝ่าย', 'Time per side')}
                    <select
                      className="control"
                      value={discordMinutes}
                      onChange={(event) =>
                        setDiscordMinutes(Number(event.target.value))
                      }
                    >
                      {[1, 3, 5, 10].map((n) => (
                        <option key={n} value={n}>
                          {n} {translate('นาที', 'min')}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <button className="activity-join" disabled={busy || !online}>
                    {translate('สร้างเกม', 'Create game')}
                  </button>
                  <button
                    className="control"
                    type="button"
                    disabled={busy}
                    onClick={() => setConfiguring(false)}
                  >
                    {translate('กลับ', 'Back')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  className="activity-join"
                  disabled={busy || !online}
                  onClick={() => setConfiguring(true)}
                >
                  {translate('สร้างเกม', 'Create game')}
                </button>
                <button
                  className="control"
                  disabled={busy || !online}
                  onClick={openPark}
                >
                  {translate('รายการกระดาน', 'Park View')}
                </button>
              </div>
            )}
          </div>
          <div className="activity-preview" aria-hidden="true">
            <div className="activity-preview-board">
              <span>♘</span>
              <span>♞</span>
            </div>
          </div>
        </section>
      ) : !user ? (
        <p className="panel">
          {translate('เข้าสู่ระบบผ่าน', 'Sign in on')}{' '}
          <a
            className="text-accent underline"
            href="?view=account"
            target="_blank"
            rel="noopener noreferrer"
          >
            {translate('บัญชี ChessLens', 'ChessLens account')}
          </a>{' '}
          {translate('แล้วกลับมาที่แท็บนี้', 'and return to this tab')}
        </p>
      ) : !activeRoom ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="panel space-y-3">
            <h2 className="font-semibold">
              {id
                ? translate('เข้าห้องที่ได้รับเชิญ', 'Join the invited room')
                : translate('สร้างห้องส่วนตัว', 'Create private room')}
            </h2>
            {!id && (
              <label className="block">
                {translate('เวลาต่อฝ่าย', 'Time per side')}{' '}
                <select
                  className="control"
                  value={minutes}
                  onChange={(event) => setMinutes(Number(event.target.value))}
                >
                  {[3, 5, 10, 15].map((n) => (
                    <option key={n} value={n}>
                      {n} {translate('นาที', 'min')}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              className="control primary-control"
              disabled={busy || !online}
              onClick={() => void send(id ? 'join' : 'create')}
            >
              {id
                ? translate('เข้าห้อง', 'Join room')
                : translate('สร้างห้อง', 'Create room')}
            </button>
          </section>
          {!id && (
            <form
              className="panel space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                if (/^[0-9A-F]{10}$/.test(normalizedCode)) void send('join')
              }}
            >
              <h2 className="font-semibold">
                {translate('เข้าห้องด้วยรหัส', 'Join with a code')}
              </h2>
              <label className="block">
                {translate('รหัสห้อง', 'Room code')}
                <input
                  className="control mt-1 block w-full font-mono uppercase"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder={translate('เช่น A7F32-B0D91', 'E.g. A7F32-B0D91')}
                  maxLength={24}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <button
                className="control primary-control"
                disabled={
                  busy || !online || !/^[0-9A-F]{10}$/.test(normalizedCode)
                }
              >
                {translate('เข้าห้องด้วยรหัส', 'Join with a code')}
              </button>
            </form>
          )}
        </div>
      ) : showReview && activeRoom.discord_instance ? (
        <Suspense
          fallback={
            <p role="status">{translate('กำลังเปิดรีวิว…', 'Opening review…')}</p>
          }
        >
          <DiscordReview
            roomId={activeRoom.id}
            game={reviewGame}
            onBack={() => setShowReview(false)}
          />
        </Suspense>
      ) : (
        <div
          className={
            inDiscord
              ? 'activity-match'
              : 'grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'
          }
        >
          <section
            className="w-full max-w-xl space-y-2"
            aria-label={translate('กระดานออนไลน์', 'Online chessboard')}
          >
            <div className="grid grid-cols-2 gap-2">
              <MatchClock
                color="w"
                ms={white}
                active={running && chess.turn() === 'w'}
                yours={seated && side === 'w'}
                name={
                  !activeRoom.black_id && activeRoom.host_side === 'b'
                    ? null
                    : activeRoom.white_name
                }
                timed={timed}
              />
              <MatchClock
                color="b"
                ms={black}
                active={running && chess.turn() === 'b'}
                yours={seated && side === 'b'}
                name={
                  !activeRoom.black_id && activeRoom.host_side === 'b'
                    ? activeRoom.white_name
                    : activeRoom.black_name
                }
                timed={timed}
              />
            </div>
            <div className={inDiscord ? 'activity-board' : 'panel'}>
              <PlayBoard
                game={chess}
                fen={chess.fen()}
                orientation={side}
                lastMove={lastMove}
                canMove={
                  online &&
                  seated &&
                  running &&
                  !expired &&
                  !busy &&
                  chess.turn() === side
                }
                play={({ from, to, promotion }) => {
                  void send('move', from + to + (promotion ?? ''))
                  return false
                }}
              />
            </div>
          </section>
          <section className="panel space-y-3">
            <CapturedPieces captures={captures} />
            {discordRoomId && (
              <section
                aria-label={translate('ผู้ชม', 'Spectators')}
                className="space-y-2"
              >
                <h2 className="font-semibold">
                  {translate('ผู้ชม', 'Spectators')} · {spectators.length}
                </h2>
                {spectators.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {spectators.map(({ user_id, display_name }) => (
                      <li
                        key={user_id}
                        className="rounded-md bg-raised px-2 py-1 text-sm break-all"
                      >
                        {display_name}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-secondary">
                    {translate('ยังไม่มีผู้ชม', 'No spectators yet')}
                  </p>
                )}
                {!seated && !activeRoom.black_id && !activeRoom.result && (
                  <button
                    className="activity-join"
                    disabled={busy || !online}
                    onClick={() => void joinDiscord('join', activeRoom.id)}
                  >
                    {translate('เปลี่ยนเป็นผู้เล่น', 'Switch to player')}
                  </button>
                )}
              </section>
            )}
            <h2 className="font-semibold">
              {!seated ? (
                translate('กำลังชมเกม', 'Spectating')
              ) : (
                <>
                  {translate(
                    'ห้องส่วนตัว · คุณเล่นฝ่าย',
                    'Private room · Playing as ',
                  )}
                  {side === 'w'
                    ? translate('ขาว', 'White')
                    : translate('ดำ', 'Black')}
                </>
              )}
            </h2>
            <p
              role="status"
              className="rounded-lg bg-raised px-3 py-2 font-semibold"
            >
              {activeRoom.result
                ? activeRoom.result +
                  ' · ' +
                  (reasons[activeRoom.reason ?? ''] ??
                    translate('จบเกม', 'Game over'))
                : sendingMove
                  ? translate('กำลังส่งตาเดิน…', 'Sending move…')
                  : !activeRoom.black_id
                    ? translate('รอเพื่อนเข้าห้อง', 'Waiting for a friend')
                    : expired
                      ? translate(
                          'รอยืนยันผลหมดเวลา',
                          'Waiting for timeout confirmation',
                        )
                      : !seated
                        ? translate('กำลังเล่น', 'In play')
                        : chess.turn() === side
                          ? translate('ตาของคุณ', 'Your turn')
                          : translate('รอคู่แข่งเดิน', 'Opponent’s turn')}
            </p>
            {lastMove && (
              <p className="text-sm text-secondary">
                {translate('เดินล่าสุด · ฝ่าย', 'Last move · ')}
                {lastMove.color === 'w'
                  ? translate('ขาว', 'White')
                  : translate('ดำ', 'Black')}{' '}
                <strong className="font-mono text-foreground">
                  {lastMove.san}
                </strong>
              </p>
            )}
            {running &&
              timed &&
              seated &&
              !expired &&
              (side === 'w' ? white : black) <= 30_000 && (
                <p
                  role="status"
                  className="text-sm font-semibold text-rose-300"
                >
                  {translate(
                    'เวลาของคุณเหลือ 30 วินาทีหรือน้อยกว่า',
                    'You have 30 seconds or less',
                  )}
                </p>
              )}
            {!activeRoom.black_id && activeRoom.discord_instance && (
              <p className="text-sm text-secondary">
                {translate(
                  'ให้เพื่อนเปิดรายการกระดาน เข้าชม แล้วกดเปลี่ยนเป็นผู้เล่น',
                  'Ask your friend to open Park View, watch this board, then switch to player.',
                )}
              </p>
            )}
            {!activeRoom.black_id && !activeRoom.discord_instance && (
              <>
                {activeRoom.room_code && (
                  <div className="space-y-2">
                    <p>
                      {translate('รหัสห้อง', 'Room code')}{' '}
                      <strong className="font-mono text-accent">
                        {activeRoom.room_code.slice(0, 5)}-
                        {activeRoom.room_code.slice(5)}
                      </strong>
                    </p>
                    <button
                      className="control"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(activeRoom.room_code)
                          .then(
                            () =>
                              setMessage(
                                translate('คัดลอกรหัสห้องแล้ว', 'Room code copied'),
                              ),
                            () =>
                              setMessage(
                                translate(
                                  'พิมพ์รหัสที่แสดงให้เพื่อนได้เลย',
                                  'You can share the room code shown above with your friend',
                                ),
                              ),
                          )
                      }
                    >
                      {translate('คัดลอกรหัสห้อง', 'Copy room code')}
                    </button>
                  </div>
                )}
                <button
                  className="control primary-control"
                  onClick={() =>
                    void navigator.clipboard.writeText(location.href).then(
                      () =>
                        setMessage(
                          translate('คัดลอกลิงก์แล้ว', 'Invite link copied'),
                        ),
                      () =>
                        setMessage(
                          translate(
                            'คัดลอก URL จากแถบที่อยู่ของเบราว์เซอร์ได้เลย',
                            'Copy the URL from the browser address bar',
                          ),
                        ),
                    )
                  }
                >
                  {translate('คัดลอกลิงก์เชิญ', 'Copy invite link')}
                </button>
                <p className="text-sm text-secondary">
                  {translate(
                    'ส่งรหัสห้องหรือลิงก์ให้เพื่อนที่มีบัญชี ChessLens คนแรกที่กดเข้าห้องจะได้ฝั่งดำ',
                    'Send the room code or link to a friend with a ChessLens account. The first to join plays Black.',
                  )}
                </p>
              </>
            )}
            {activeRoom.result ? (
              <div className="flex flex-wrap gap-2">
                {seated && (
                  <MatchResult
                    key={activeRoom.id}
                    result={activeRoom.result}
                    reason={
                      reasons[activeRoom.reason ?? ''] ??
                      translate('จบเกม', 'Game over')
                    }
                    side={side}
                    onReview={lastMove ? review : undefined}
                  />
                )}
                {activeRoom.discord_instance && lastMove && (
                  <button className="activity-join" onClick={review}>
                    {translate('รีวิวเกมนี้', 'Review this game')}
                  </button>
                )}
                {activeRoom.discord_instance && (
                  <button
                    className="control"
                    onClick={() => {
                      setId('')
                      setRoom(undefined)
                      setConfiguring(true)
                    }}
                  >
                    {translate('สร้างเกมใหม่', 'Create a new game')}
                  </button>
                )}
                {!activeRoom.discord_instance && (
                  <a href="?view=online" className="control">
                    {translate('สร้างห้องใหม่', 'Create a new room')}
                  </a>
                )}
              </div>
            ) : (
              running &&
              seated &&
              (confirmResign ? (
                <div className="space-y-2">
                  <p>{translate('ยืนยันยอมแพ้เกมนี้?', 'Resign this game?')}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="control"
                      disabled={busy || !online}
                      onClick={() => {
                        setConfirmResign(false)
                        void send('resign')
                      }}
                    >
                      {translate('ยืนยันยอมแพ้', 'Confirm resignation')}
                    </button>
                    <button
                      className="control"
                      onClick={() => setConfirmResign(false)}
                    >
                      {translate('ยกเลิก', 'Cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="control"
                  disabled={busy || !online}
                  onClick={() => setConfirmResign(true)}
                >
                  {translate('ยอมแพ้', 'Resign')}
                </button>
              ))
            )}
          </section>
        </div>
      )}
    </main>
  )
}
