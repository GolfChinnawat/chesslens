// Pipe local Supabase CLI status -o json into this script. Never read project .env.
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const {
  API_URL: url,
  ANON_KEY: key,
  SERVICE_ROLE_KEY: adminKey,
} = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''))
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):54321$/)
const client = (token = key) =>
  createClient(url, token, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
const admin = client(adminKey)
const users = []
async function account() {
  const email = crypto.randomUUID() + '@example.com',
    password = crypto.randomUUID()
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert(!error, error?.message)
  const db = client(),
    id = data.user.id
  users.push({ db, id })
  const login = await db.auth.signInWithPassword({ email, password })
  assert(!login.error, login.error?.message)
  return { db, id }
}
async function call(player, body, allowed = []) {
  const { data, error } = await player.db.functions.invoke('chess-room', {
    body,
  })
  if (error) {
    const code = (await error.context.json()).error
    if (allowed.includes(code)) return null
    throw Error(body.action + ' ' + (code ?? error.message))
  }
  return data.room
}
const play = (p, r, action, move, allowed) =>
  call(p, { room: r.id, revision: r.revision, action, move }, allowed)
async function read(p, r) {
  const { data, error } = await p.db
    .from('online_rooms')
    .select()
    .eq('id', r.id)
    .maybeSingle()
  assert(!error, error?.message)
  return data
}
try {
  const a = await account(),
    b = await account(),
    c = await account()
  const create = (minutes, side, allowed) =>
    call(
      a,
      { action: 'create', minutes, timed: minutes !== null, side },
      allowed,
    )
  const first = await Promise.all([create(10, 'w'), create(10, 'w')])
  assert.equal(first[0].id, first[1].id)
  for (const [m, s] of [
    [3, 'b'],
    [null, 'w'],
    [15, 'b'],
  ]) {
    const r = await create(m, s)
    assert.equal(r.id, first[0].id)
    assert.deepEqual(
      [r.white_ms, r.black_ms, r.timed, r.host_side],
      [m * 60000, m * 60000, m !== null, s],
    )
  }
  console.log('PASS duplicate and waiting changes')
  for (const m of [null, 3, 5, 10, 15])
    for (const s of ['w', 'b', 'random']) {
      let r = await create(m, s)
      assert.deepEqual(
        [r.white_ms, r.black_ms, r.timed, r.turn_started_at],
        [m * 60000, m * 60000, m !== null, null],
      )
      assert(['w', 'b'].includes(r.host_side))
      if (s !== 'random') assert.equal(r.host_side, s)
      const [w, k] = r.host_side === 'b' ? [b, a] : [a, b]
      r = await call(b, { action: 'join', code: r.room_code })
      assert.deepEqual([r.white_id, r.black_id], [w.id, k.id])
      assert(r.turn_started_at)
      assert.equal(await read(c, r), null)
      assert.equal(await play(c, r, 'resign', null, ['room_unavailable']), null)
      assert.equal(await play(k, r, 'move', 'e7e5', ['not_your_turn']), null)
      if (!m) assert.equal((await play(w, r, 'timeout')).revision, r.revision)
      r = await play(w, r, 'move', 'e2e4')
      assert.equal(r.black_ms, m * 60000)
      if (m) assert(r.white_ms < m * 60000)
      const white = r.white_ms
      r = await play(k, r, 'move', 'e7e5')
      assert.equal(r.white_ms, white)
      assert.deepEqual(await read(a, r), r)
      assert.deepEqual(await read(b, r), r)
      if (m === 3 && s === 'w') {
        const { error } = await admin
          .from('online_rooms')
          .update({
            turn_started_at: new Date(Date.now() - 181000).toISOString(),
          })
          .eq('id', r.id)
        assert(!error)
        assert.equal((await play(k, r, 'timeout')).result, '0-1')
      } else assert.equal((await play(w, r, 'resign')).result, '0-1')
      console.log('PASS', m, s, r.host_side)
    }
  const old = await create(10, 'w')
  const [, joined] = await Promise.all([
    create(3, 'b', ['room_changed']),
    play(b, old, 'join', null, ['room_changed']),
  ])
  const live = joined ?? (await play(b, old, 'join'))
  assert(
    live.white_ms === 600000
      ? live.white_id === a.id
      : live.white_ms === 180000 && live.white_id === b.id,
  )
  assert.notEqual((await create(null, 'w')).id, old.id)
  assert.deepEqual(await read(a, old), live)
  console.log('PASS concurrent join and settings, active room immutable')
  const target = await create(10, 'w')
  async function subscribe() {
    await a.db.realtime.setAuth(
      (await a.db.auth.getSession()).data.session.access_token,
    )
    let updated
    const channel = a.db.channel('qa-' + crypto.randomUUID()).on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'online_rooms',
        filter: 'id=eq.' + target.id,
      },
      (event) => {
        updated = event.new
      },
    )
    await new Promise((resolve, reject) =>
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        if (['CHANNEL_ERROR', 'TIMED_OUT'].includes(status))
          reject(Error(status))
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 500))
    return async (expected) => {
      for (let i = 0; i < 400 && updated?.revision !== expected.revision; i++)
        await new Promise((resolve) => setTimeout(resolve, 50))
      assert.equal(updated?.revision, expected.revision)
      await a.db.removeChannel(channel)
    }
  }
  const check = await subscribe()
  await check(await create(5, 'b'))
  const restored = await subscribe()
  await restored(await create(10, 'w'))
  assert.equal((await read(a, target)).white_ms, 600000)
  console.log('PASS realtime and resubscribe')
} finally {
  for (const { db, id } of users) {
    await db.removeAllChannels()
    await db.auth.signOut()
    const { error } = await admin.auth.admin.deleteUser(id)
    assert(!error, error?.message)
  }
}
