export type Room = {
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

export type Spectator = { user_id: string; display_name: string }
export type ParkBoard = {
  id: string
  creatorName: string | null
  status: 'open' | 'playing' | 'finished'
}
