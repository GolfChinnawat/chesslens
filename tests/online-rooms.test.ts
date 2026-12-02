import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import { roomChange, type Room } from '../supabase/functions/chess-room/rules'

const white = '8d7be724-a9f0-4f3e-a854-edf652e2ec94'
const black = '93869248-0c58-4f84-a0d8-207186ee6c2b'
const outsider = '9774c60d-85da-48ea-a275-6d955bb937d0'
const now = Date.parse('2026-01-01T00:00:00Z')
const waiting: Room = {
  id: 'b6e429b0-87cc-42b6-881f-90e2916b4a81',
  white_id: white,
  black_id: null,
  revision: 0,
  turn_started_at: null,
  white_ms: 180000,
  black_ms: 180000,
  pgn: '',
  result: null,
  reason: null,
}

it('starts a clock on join and rejects outsiders, illegal moves and wrong turns', () => {
  expect(roomChange(waiting, white, 'join', null, now)).toEqual({})
  const room = { ...waiting, ...roomChange(waiting, black, 'join', null, now) }
  expect(room.black_id).toBe(black)
  expect(() => roomChange(room, outsider, 'join', null, now)).toThrow(
    'room_unavailable',
  )
  expect(() => roomChange(room, black, 'move', 'e7e5', now)).toThrow(
    'not_your_turn',
  )
  expect(() => roomChange(room, white, 'move', 'e2e5', now)).toThrow(
    'illegal_move',
  )
  const moved = {
    ...room,
    ...roomChange(room, white, 'move', 'e2e4', now + 1000),
  }
  expect([moved.white_ms, moved.black_ms]).toEqual([179000, 180000])
  const game = new Chess()
  game.loadPgn(moved.pgn)
  expect(game.history()).toEqual(['e4'])
  expect(roomChange(moved, black, 'move', 'e7e5', now + 181000)).toMatchObject({
    result: '1-0',
    reason: 'timeout',
    black_ms: 0,
  })
  expect(roomChange(moved, black, 'resign', null, now + 2000)).toMatchObject({
    result: '1-0',
    reason: 'resign',
    black_ms: 179000,
  })
})

it('isolates live room reads, rejects client writes and admits a single join', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        'select current_setting(''request.jwt.claim.sub'', true)::uuid';
      grant usage on schema auth to authenticated;
      insert into auth.users values ('${white}'), ('${black}'), ('${outsider}');
      create publication supabase_realtime;
    `)
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261126191330_online_rooms.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.exec('set role service_role')
    await db.query(
      'insert into online_rooms(id,white_id,white_ms,black_ms) values ($1,$2,180000,180000)',
      [waiting.id, white],
    )
    expect(
      (
        await db.query(
          'update online_rooms set black_id=$1, revision=1 where id=$2 and revision=0',
          [black, waiting.id],
        )
      ).affectedRows,
    ).toBe(1)
    expect(
      (
        await db.query(
          'update online_rooms set black_id=$1, revision=1 where id=$2 and revision=0',
          [outsider, waiting.id],
        )
      ).affectedRows,
    ).toBe(0)
    await db.exec('reset role')
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261127190902_online_room_codes.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    const existing = await db.query<{ room_code: string }>(
      'select room_code from online_rooms where id=$1',
      [waiting.id],
    )
    expect(existing.rows[0].room_code).toMatch(/^[0-9A-F]{10}$/)
    await expect(
      db.query(
        'insert into online_rooms(white_id, white_ms, black_ms, room_code) values ($1, 180000, 180000, $2)',
        [white, existing.rows[0].room_code],
      ),
    ).rejects.toThrow()
    await db.exec('reset role; set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      outsider,
    ])
    expect((await db.query('select * from online_rooms')).rows).toEqual([])
    for (const player of [white, black]) {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
        player,
      ])
      expect((await db.query('select * from online_rooms')).rows).toHaveLength(
        1,
      )
      await expect(
        db.query('update online_rooms set white_ms=900000'),
      ).rejects.toThrow()
    }
    await db.exec('reset role')
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261202120000_discord_activity_rooms.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    const join = (user: string, name: string) =>
      db.query(
        'select id, white_name, black_name, revision from public.join_discord_chess_room($1, $2, $3)',
        ['i-discord-friends', user, name],
      )
    await db.exec('set role authenticated')
    await expect(join(outsider, 'Other')).rejects.toThrow()
    await db.exec('reset role; set role service_role')
    const first = (await join(white, 'White player')).rows[0]
    expect(first).toMatchObject({
      white_name: 'White player',
      black_name: null,
      revision: 0,
    })
    const second = (await join(black, 'Black player')).rows[0]
    expect(second).toMatchObject({
      id: (first as { id: string }).id,
      white_name: 'White player',
      black_name: 'Black player',
      revision: 1,
    })
    expect((await join(black, 'Black player')).rows[0]).toEqual(second)
    expect((await join(outsider, 'Other')).rows[0]).toMatchObject({ id: null })
    await db.exec('reset role')
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261202131000_discord_match_options_and_reviews.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.exec('set role service_role')
    const enter = (user: string, mode: string) =>
      db.query<Room>(
        "select * from public.enter_discord_chess_room('i-new-game', $1, 'Discord name', $2, 'b', null)",
        [user, mode],
      )
    const host = (await enter(white, 'create')).rows[0]
    expect(host).toMatchObject({ timed: false, white_ms: 0, host_side: 'b' })
    const game = (await enter(black, 'join')).rows[0]
    expect(game).toMatchObject({
      white_id: black,
      black_id: white,
      id: host.id,
    })
    expect(
      roomChange(game, black, 'timeout', null, Date.now() + 600_000),
    ).toEqual({})
    const moved = {
      ...game,
      ...roomChange(game, black, 'move', 'e2e4', Date.now()),
    }
    const finished = roomChange(moved, white, 'resign', null, Date.now())
    expect(finished).toMatchObject({ result: '1-0', reason: 'resign' })
    await db.query('update online_rooms set result=$1, pgn=$2 where id=$3', [
      finished.result,
      finished.pgn,
      game.id,
    ])
    await db.exec('reset role; set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      outsider,
    ])
    expect(
      (await db.query('select id from online_rooms where id=$1', [game.id]))
        .rows,
    ).toEqual([])
    await db.exec('reset role; set role service_role')
    expect((await enter(outsider, 'watch')).rows[0]).toMatchObject({
      id: game.id,
      black_id: white,
    })
    await db.exec('reset role; set role authenticated')
    const payload = { game: { pgn: finished.pgn }, depth: 12 }
    const submit =
      'insert into discord_room_reviews values ($1,$2) on conflict do nothing'
    await expect(
      db.query(submit, [game.id, { ...payload, game: { pgn: 'incorrect' } }]),
    ).rejects.toThrow()
    await db.query(submit, [game.id, payload])
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      white,
    ])
    expect(
      (
        await db.query(
          'select payload from discord_room_reviews where room_id=$1',
          [game.id],
        )
      ).rows,
    ).toEqual([{ payload }])
    await db.exec('reset role')
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261202140000_discord_spectator_presence.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.exec('set role service_role')
    const newRoom = (await enter(white, 'create')).rows[0]
    expect((await enter(black, 'watch')).rows[0]).toMatchObject({
      id: newRoom.id,
      black_id: null,
    })
    const spectators = () =>
      db.query('select * from discord_room_spectators($1)', [newRoom.id])
    await db.exec('reset role; set role authenticated')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      outsider,
    ])
    expect((await spectators()).rows).toEqual([])
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
      white,
    ])
    expect((await spectators()).rows).toEqual([
      { user_id: black, display_name: 'Discord name' },
    ])
    await db.exec('reset role; set role service_role')
    expect((await enter(black, 'join')).rows[0]).toMatchObject({
      id: newRoom.id,
      white_id: black,
      black_id: white,
    })
    await db.exec('reset role; set role authenticated')
    expect((await spectators()).rows).toEqual([])
    await db.exec('reset role')
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261202150000_discord_park_boards.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    await db.exec('set role service_role')
    const visit = (
      user: string,
      mode: string,
      target: string | null,
      instance = 'i-park',
    ) =>
      db.query<Room>(
        "select * from public.visit_discord_chess_room($1, $2, 'Creator', $3, 'w', 3, $4)",
        [instance, user, mode, target],
      )
    const board = (await visit(white, 'create', null)).rows[0]
    const otherBoard = (await visit(black, 'create', null)).rows[0]
    expect(otherBoard.id).not.toBe(board.id)
    expect((await visit(white, 'create', null)).rows[0].id).toBe(board.id)
    expect(
      (await visit(outsider, 'watch', board.id, 'i-other-park')).rows[0].id,
    ).toBeNull()
    expect((await visit(outsider, 'watch', board.id)).rows[0]).toMatchObject({
      id: board.id,
      creator_name: 'Creator',
      black_id: null,
    })
    expect((await visit(outsider, 'join', board.id)).rows[0]).toMatchObject({
      id: board.id,
      black_id: outsider,
    })
  } finally {
    await db.close()
  }
}, 15000)
