import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'
import {
  privateSettings,
  roomChange,
  type Room,
} from '../supabase/functions/chess-room/rules'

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

for (const minutes of [null, 3, 5, 10, 15]) {
  for (const side of ['w', 'b', 'random']) {
    it(`private room ${minutes ?? 'unlimited'} / ${side}`, () => {
      const host = { ...waiting, ...privateSettings(minutes, side) }
      const ms = (minutes ?? 0) * 60000
      expect(host).toMatchObject({
        timed: minutes !== null,
        white_ms: ms,
        black_ms: ms,
        turn_started_at: null,
      })
      expect(side === 'random' ? ['w', 'b'] : [side]).toContain(host.host_side)
      const game = { ...host, ...roomChange(host, black, 'join', null, now) }
      expect([game.white_id, game.black_id]).toEqual(
        host.host_side === 'w' ? [white, black] : [black, white],
      )
      const moved = {
        ...game,
        ...roomChange(game, game.white_id, 'move', 'e2e4', now + 1000),
      }
      expect([moved.white_ms, moved.black_ms]).toEqual([
        minutes ? ms - 1000 : 0,
        ms,
      ])
      expect(
        roomChange(moved, moved.black_id!, 'move', 'e7e5', now + 3000).black_ms,
      ).toBe(minutes ? ms - 2000 : 0)
    })
  }
}

it('rejects missing or invalid durations without a time default', () => {
  for (const value of [undefined, 0, 1, 30, '3'])
    expect(() => privateSettings(value)).toThrow('invalid_time')
  expect(() => privateSettings(3, 'x')).toThrow('invalid_request')
})

it('ends unlimited games by mate or repetition even after long delays', () => {
  for (const [moves, reason] of [
    ['f2f3 e7e5 g2g4 d8h4', 'mate'],
    ['g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8', 'draw'],
  ]) {
    let game: Room = {
      ...waiting,
      ...privateSettings(null),
      ...roomChange(waiting, black, 'join', null, now),
    }
    moves.split(' ').forEach((move, i) => {
      game = {
        ...game,
        ...roomChange(
          game,
          i % 2 ? black : white,
          'move',
          move,
          now + (i + 1) * 999999,
        ),
      }
    })
    expect(game).toMatchObject({
      reason,
      result: reason === 'mate' ? '0-1' : '1/2-1/2',
      turn_started_at: null,
    })
  }
})

it('draws on flag fall against a bare king', () => {
  const game = new Chess('7k/8/8/8/8/8/R7/K7 w - - 0 1')
  const room = {
    ...waiting,
    ...roomChange(waiting, black, 'join', null, now),
    pgn: game.pgn(),
  }
  expect(roomChange(room, black, 'timeout', null, now + 180000).result).toBe(
    '1/2-1/2',
  )
})

it('distinguishes resignation from expiry at the server deadline after 1.d4', () => {
  const room = { ...waiting, ...roomChange(waiting, black, 'join', null, now) }
  const started = now + 6234
  const moved = {
    ...room,
    ...roomChange(room, white, 'move', 'd2d4', started),
  }
  const deadline = started + moved.black_ms
  expect(roomChange(moved, white, 'timeout', null, deadline - 1)).toEqual({})
  expect(roomChange(moved, black, 'resign', null, deadline - 1)).toMatchObject({
    result: '1-0',
    reason: 'resign',
    black_ms: 1,
  })
  expect(roomChange(moved, black, 'resign', null, deadline)).toMatchObject({
    result: '1-0',
    reason: 'timeout',
    black_ms: 0,
  })
})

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
    await db.exec('reset role')
    const preflight = readFileSync(
      new URL('../supabase/checks/cancel-private-room.sql', import.meta.url),
      'utf8',
    )
    const expectedCheck = (installed: boolean) => ({
      rooms_rls: true,
      room_columns: true,
      rpc_exists: installed,
      rpc_contract: installed,
      rpc_permissions: installed,
    })
    expect((await db.query(preflight)).rows).toEqual([expectedCheck(false)])
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261213000100_cancel_private_room.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    expect((await db.query(preflight)).rows).toEqual([expectedCheck(true)])
    const cancel = async (id: string, revision: number) =>
      (
        await db.query<{ closed: boolean }>(
          'select public.cancel_private_room($1,$2) as closed',
          [id, revision],
        )
      ).rows[0].closed
    const asUser = async (user: string) => {
      await db.exec('reset role; set role authenticated')
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
        user,
      ])
    }
    const create = async () => {
      await db.exec('reset role; set role service_role')
      return (
        await db.query<{ id: string }>(
          "insert into online_rooms(white_id,host_side,white_ms,black_ms) values ($1,'b',0,0) returning id",
          [white],
        )
      ).rows[0].id
    }
    const roomId = await create()
    await db.exec('reset role; set role anon')
    await expect(cancel(roomId, 0)).rejects.toThrow()
    await asUser(outsider)
    expect(await cancel(roomId, 0)).toBe(false)
    await asUser(black)
    expect(await cancel(otherBoard.id, otherBoard.revision)).toBe(false)
    await asUser(white)
    expect(await cancel(roomId, 1)).toBe(false)
    expect(await cancel(roomId, 0)).toBe(true)
    expect(await cancel(roomId, 0)).toBe(false)
    const replacement = await create()
    expect(replacement).not.toBe(roomId)
    const joinWaiting = (id: string) =>
      db.query(
        'update online_rooms set black_id=$1, revision=1, turn_started_at=now() where id=$2 and revision=0',
        [black, id],
      )
    expect((await joinWaiting(roomId)).affectedRows).toBe(0)
    expect((await joinWaiting(replacement)).affectedRows).toBe(1)
    await asUser(white)
    expect(await cancel(replacement, 0)).toBe(false)
    expect(await cancel(replacement, 1)).toBe(false)

    await db.exec(`
      reset role;
      create table public.settings(user_id uuid primary key, display_name text);
      insert into public.settings values ('${white}', 'Alice'), ('${black}', 'Bob');
    `)
    await db.exec(
      readFileSync(
        new URL(
          '../supabase/migrations/20261214170000_friend_history.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    )
    const opponent = async (id: string) =>
      (
        await db.query<{ name: string | null }>(
          'select public.private_opponent($1) as name',
          [id],
        )
      ).rows[0].name
    await db.exec('set role anon')
    await expect(opponent(replacement)).rejects.toThrow()
    await expect(
      db.query('select * from public.private_room_history'),
    ).rejects.toThrow()
    await asUser(white)
    const alias = await opponent(replacement)
    expect(alias).toMatch(/^#[A-F0-9]{8}$/)
    await db.exec(
      'reset role; update public.settings set share_chess_name=true',
    )
    await asUser(outsider)
    expect(await opponent(replacement)).toBeNull()
    const history = () =>
      db.query('select * from public.private_room_history where id=$1', [
        replacement,
      ])
    expect((await history()).rows).toEqual([])
    await asUser(white)
    expect(await opponent(replacement)).toBe('Bob')
    expect((await history()).rows[0]).toMatchObject({
      opponent_name: 'Bob',
      ended_at: null,
    })
    await asUser(black)
    expect(await opponent(replacement)).toBe('Alice')
    expect(await opponent(board.id)).toBeNull()
    await db.exec(
      "reset role; update public.settings set display_name='private@example.test'",
    )
    await asUser(white)
    expect(await opponent(replacement)).toBe(alias)
    await db.exec('reset role; set role service_role')
    const testRoom = await db.query<{ id: string }>(
      'insert into online_rooms(white_id,white_ms,black_ms) values ($1,300000,300000) returning id',
      [white],
    )
    const fixture = testRoom.rows[0].id
    await db.query(
      "update online_rooms set black_id=$1, turn_started_at='2026-12-13 00:00:00Z' where id=$2",
      [black, fixture],
    )
    await db.query(
      "update online_rooms set result='0-1', reason='timeout', white_ms=0, turn_started_at=null, updated_at='2026-12-14 00:00:00Z' where id=$1",
      [fixture],
    )
    await asUser(black)
    expect(
      (
        await db.query(
          'select started_at,ended_at,history_at from public.private_room_history where id=$1',
          [fixture],
        )
      ).rows[0],
    ).toEqual({
      started_at: new Date('2026-12-13T00:00:00Z'),
      ended_at: new Date('2026-12-13T00:05:00Z'),
      history_at: new Date('2026-12-13T00:05:00Z'),
    })
    await db.exec('reset role; set role service_role')
    const resignedRoom = (
      await db.query<{ id: string }>(
        'insert into online_rooms(white_id,white_ms,black_ms) values ($1,300000,300000) returning id',
        [black],
      )
    ).rows[0].id
    await db.query(
      "update online_rooms set black_id=$1, turn_started_at='2026-12-13 00:10:00Z' where id=$2",
      [white, resignedRoom],
    )
    await db.query(
      "update online_rooms set result='1-0', reason='resign', turn_started_at=null, updated_at='2026-12-13 00:11:00Z' where id=$1",
      [resignedRoom],
    )
    await asUser(white)
    expect(
      (
        await db.query(
          'select id,opponent_name from public.private_room_history where id in ($1,$2) order by history_at desc',
          [fixture, resignedRoom],
        )
      ).rows,
    ).toEqual([
      { id: resignedRoom, opponent_name: alias },
      { id: fixture, opponent_name: alias },
    ])
  } finally {
    await db.close()
  }
}, 15000)

it('joins a private black host and never flags an untimed game', () => {
  const host = {
    ...waiting,
    host_side: 'b',
    timed: false,
    white_ms: 0,
    black_ms: 0,
  }
  const game = { ...host, ...roomChange(host, black, 'join', null, now) }
  expect(game).toMatchObject({ white_id: black, black_id: white })
  expect(roomChange(game, white, 'timeout', null, now + 999999)).toEqual({})
  expect(roomChange(game, black, 'move', 'e2e4', now + 999999).pgn).toContain(
    'e4',
  )
  expect(() => roomChange(game, outsider, 'join', null, now)).toThrow(
    'room_unavailable',
  )
})
