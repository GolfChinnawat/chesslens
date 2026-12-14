import { FriendGames } from './FriendGames'
import { openPrivateReview, resultReason } from './privateGame'
import { authorizeDiscord, discordAppId } from './discord'
import { CancelRoom } from './CancelRoom'
import { PrivateRoomLobby } from './PrivateRoomLobby'
import { MatchClock } from './MatchClock'
import { ParkView } from './ParkView'
import { useOnlineSession } from './useOnlineSession'
import { useRoomSubscription } from './useRoomSubscription'
import type { Room, Spectator, ParkBoard } from './types'
import { translate } from '../../i18n/locale'
import { Chess } from 'chess.js'
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { CapturedPieces } from '../../components/CapturedPieces'
import { countCaptures } from '../../lib/game'
import { MatchResult } from '../../components/MatchResult'
import { PlayBoard } from '../../components/play-board'
import { cloud } from '../../lib/cloud'
import './discord-activity.css'
import './friend-lobby.css'

const OnlineBoard = memo(PlayBoard)
const inDiscord = location.hostname === `${discordAppId}.discordsays.com`
const DiscordReview = lazy(() => import('./DiscordReview'))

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

export default function OnlinePage() {
  const [id, setId] = useState(
    () => new URLSearchParams(location.search).get('room') ?? '',
  )
  const [code, setCode] = useState('')
  const normalizedCode = code.replace(/[\s-]/g, '').toUpperCase()
  const { user, setUser, checking, room, setRoom, online, admittedUser } =
    useOnlineSession()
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
  const [preview, setPreview] = useState<{ fen: string; revision: number }>()
  const sendingMove = !!preview && preview.revision === room?.revision
  const [now, setNow] = useState(Date.now)
  const clockOffset = useRef(0)
  const pending = useRef(false)
  const activeRoom = room?.id === id ? room : undefined
  const boardFrame = useRef<HTMLDivElement>(null)
  const privateRoomId = !inDiscord && activeRoom?.id
  useLayoutEffect(() => {
    if (!privateRoomId) return
    // Center once on entry. Clock ticks and moves must not pull users away from controls.
    const frame = requestAnimationFrame(() => {
      boardFrame.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [privateRoomId])
  const discordRoomId =
    inDiscord && activeRoom?.discord_instance ? activeRoom.id : undefined
  const blackId = activeRoom?.black_id
  const [opponent, setOpponent] = useState<{ key: string; name: string }>()
  const opponentKey = privateRoomId && blackId && user ? [privateRoomId, user, blackId].join(':') : ''
  useEffect(() => {
    if (!opponentKey || !cloud || !online || !privateRoomId) return
    const client = cloud
    let live = true
    async function refreshName() {
      const { data } = await client.rpc('private_opponent', { p_room: privateRoomId })
      if (live) setOpponent({ key: opponentKey, name: typeof data === 'string' ? data : '' })
    }
    void refreshName()
    window.addEventListener('focus', refreshName)
    return () => {
      live = false
      window.removeEventListener('focus', refreshName)
    }
  }, [opponentKey, privateRoomId, online])
  const rival = opponent?.key === opponentKey ? opponent.name : ''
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

  const waitingForOpponent =
    !!activeRoom &&
    !activeRoom.discord_instance &&
    !activeRoom.result &&
    (!activeRoom.black_id ||
      (chess.turn() === 'w' ? activeRoom.white_id : activeRoom.black_id) !==
        user)
  useRoomSubscription({
    id,
    user,
    online,
    setRoom,
    clockOffset,
    setNow,
    waitingForOpponent,
  })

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
      const { code, instance } = await authorizeDiscord()
      const { data, error } = await cloud.functions.invoke<{
        room?: Room
        now?: number
        session?: { access_token: string; refresh_token: string }
        boards?: ParkBoard[]
      }>('discord-chess-room', {
        body: {
          code,
          instance,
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
    setMessage('')
    try {
      if (action === 'move' && move && activeRoom) {
        const position = new Chess(chess.fen())
        position.move(move)
        setPreview({ fen: position.fen(), revision: activeRoom.revision })
      }
      const { data, error } = await cloud.functions.invoke<{
        room: Room
        now: number
      }>('chess-room', {
        body: {
          action,
          move,
          room: id,
          code: action === 'join' && !id ? normalizedCode : undefined,
          minutes: minutes === 0 ? null : minutes,
          timed: minutes !== 0,
          side: hostSide,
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
      if (!activeRoom) clockOffset.current = data.now - Date.now()
      setNow(Date.now())
      const next = data.room
      if (action === 'join' && !next.black_id && next.white_id === user)
        setMessage(
          translate(
            'บัญชีนี้เป็นผู้สร้างห้องอยู่แล้ว ให้เพื่อนเข้าด้วยอีกบัญชีหนึ่ง',
            'This account already hosts the room. Your friend needs a separate account.',
          ),
        )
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
      setPreview(undefined)
      pending.current = false
    }
  }

  // Keep the board stable while the clock ticks, but use the latest revision.
  const sendRef = useRef(send)
  useLayoutEffect(() => {
    sendRef.current = send
  })
  const playMove = useCallback(
    ({
      from,
      to,
      promotion,
    }: Parameters<React.ComponentProps<typeof PlayBoard>['play']>[0]) => {
      if (pending.current || !navigator.onLine) return false
      void sendRef.current('move', from + to + (promotion ?? ''))
      return true
    },
    [],
  )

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
    if (!expired || !seated || !online || busy) return
    // An early flag or a lost response can leave the same revision running.
    const retry = window.setTimeout(() => timeout.current(), 500)
    return () => window.clearTimeout(retry)
  }, [activeRoom?.id, activeRoom?.revision, busy, expired, online, seated])

  function review() {
    if (activeRoom?.discord_instance) {
      setShowReview(true)
      return
    }
    try {
      openPrivateReview(pgn, side)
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
          : 'online-page workspace-page mx-auto w-full space-y-4 px-4 py-4'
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
        {!inDiscord && !id && (
          <p className="friend-intro">
            {translate(
              'เลือกฝั่งและเวลา แล้วส่งรหัสให้เพื่อน หรือใช้รหัสที่เพื่อนส่งมา',
              'Choose your side and time, then share a code or use one from a friend.',
            )}
          </p>
        )}
        {!inDiscord && id && (
          <a
            href="?view=online"
            className="inline-block text-sm text-accent underline"
          >
            {translate('ห้องของฉันและประวัติการเล่น', 'My rooms and history')}
          </a>
        )}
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
        <ParkView
          boards={parkBoards}
          busy={busy}
          online={online}
          onRefresh={() => void joinDiscord('park')}
          onBack={() => setParkOpen(false)}
          onWatch={(id) => void joinDiscord('watch', id)}
        />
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
        <>
          {!id && !inDiscord && (
            <FriendGames
              key={'live-' + user}
              user={user}
              online={online}
              finished={false}
            />
          )}
          <PrivateRoomLobby
            id={id}
            minutes={minutes}
            setMinutes={setMinutes}
            hostSide={hostSide}
            setHostSide={setHostSide}
            code={code}
            setCode={setCode}
            normalizedCode={normalizedCode}
            busy={busy}
            online={online}
            onCreateOrJoin={() => void send(id ? 'join' : 'create')}
            onJoinByCode={() => void send('join')}
          />
          {!id && !inDiscord && (
            <FriendGames
              key={'past-' + user}
              user={user}
              online={online}
              finished
            />
          )}
        </>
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
              : 'online-workspace online-match-layout'
          }
        >
          <section
            className={
              inDiscord ? 'w-full max-w-xl space-y-2' : 'online-board-column'
            }
            aria-label={translate('กระดานออนไลน์', 'Online chessboard')}
          >
            <div
              className={
                inDiscord ? 'grid grid-cols-2 gap-2' : 'online-player-clocks'
              }
              data-side={side}
            >
              <MatchClock
                color="w"
                ms={white}
                active={running && chess.turn() === 'w'}
                yours={seated && side === 'w'}
                name={
                  !activeRoom.black_id && activeRoom.host_side === 'b'
                    ? null
                    : side === 'b' && rival ? rival : activeRoom.white_name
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
                    : side === 'w' && rival ? rival : activeRoom.black_name
                }
                timed={timed}
              />
            </div>
            <div
              className={
                inDiscord ? 'activity-board' : 'panel online-board-frame'
              }
              ref={boardFrame}
            >
              <OnlineBoard
                game={chess}
                fen={sendingMove ? preview.fen : chess.fen()}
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
                play={playMove}
              />
            </div>
          </section>
          <section className="panel online-room-controls space-y-3">
            {rival && (
              <p className="break-all text-sm">
                {translate('คู่แข่ง', 'Opponent')} · <bdi className="font-semibold">{rival}</bdi>
                {' · '}{side === 'w' ? translate('ดำ', 'Black') : translate('ขาว', 'White')}
              </p>
            )}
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
                  <div className="online-invite-code space-y-2">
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
                    'ส่งรหัสห้องหรือลิงก์ให้เพื่อนที่มีบัญชี ChessLens เพื่อนจะเล่นฝั่งตรงข้าม',
                    'Send the room code or link to a friend with a ChessLens account. Your friend plays the opposite side.',
                  )}
                </p>
                {activeRoom.white_id === user && !activeRoom.result && (
                  <CancelRoom
                    room={activeRoom}
                    disabled={!online || busy}
                    onClosed={() => {
                      const url = new URL(location.href)
                      url.searchParams.delete('room')
                      window.history.replaceState(null, '', url)
                      setRoom(undefined)
                      setId('')
                      setCode('')
                      setMessage(
                        translate(
                          'ยุบห้องแล้ว รหัสและลิงก์เดิมใช้ไม่ได้อีก',
                          'Room closed. The old code and link are no longer valid.',
                        ),
                      )
                    }}
                  />
                )}
              </>
            )}
            {activeRoom.result ? (
              <div className="flex flex-wrap gap-2">
                {seated && (
                  <MatchResult
                    key={activeRoom.id}
                    opponent={rival}
                    result={activeRoom.result}
                    reason={inDiscord
                      ? reasons[activeRoom.reason ?? ''] ?? translate('จบเกม', 'Game over')
                      : resultReason(activeRoom, side === 'w')}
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
