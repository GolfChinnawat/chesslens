import { createClient } from 'npm:@supabase/supabase-js@2.119.2'

/* global Deno */
const appId = '1577623993525993523'
const origin = `https://${appId}.discordsays.com`
const discord = 'https://discord.com/api/v10'
const url = Deno.env.get('SUPABASE_URL')!
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const db = createClient(
  url,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  options,
)
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
}
const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers })

async function accountCredentials(discordId: string, identityKey: string) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(identityKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  async function derive(purpose: string) {
    const signature = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(purpose + ':' + discordId),
    )
    return Array.from(new Uint8Array(signature), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  }
  return {
    email: `${await derive('email')}@discord.chesslens.invalid`,
    password: `Cl9!${await derive('password')}`,
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return respond({ error: 'method' }, 405)
  const secret = Deno.env.get('DISCORD_CLIENT_SECRET')
  const bot = Deno.env.get('DISCORD_BOT_TOKEN')
  const identityKey = Deno.env.get('DISCORD_IDENTITY_KEY')
  if (!secret || !bot || !identityKey)
    return respond({ error: 'unavailable' }, 503)
  try {
    const raw = await request.text()
    if (raw.length > 1024) return respond({ error: 'invalid_request' }, 400)
    const {
      code,
      instance,
      mode = 'auto',
      side = 'w',
      minutes = 10,
      room: roomId,
    } = JSON.parse(raw)
    if (
      typeof code !== 'string' ||
      !/^[A-Za-z0-9_-]{10,128}$/.test(code) ||
      typeof instance !== 'string' ||
      !/^[A-Za-z0-9_-]{1,180}$/.test(instance) ||
      !['auto', 'create', 'join', 'watch', 'park'].includes(mode) ||
      (roomId !== undefined &&
        (!['join', 'watch'].includes(mode) ||
          typeof roomId !== 'string' ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(roomId))) ||
      !['w', 'b', 'random'].includes(side) ||
      (mode === 'create' &&
        minutes !== null &&
        ![1, 3, 5, 10].includes(minutes))
    )
      return respond({ error: 'invalid_request' }, 400)

    const tokenResponse = await fetch(discord + '/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: appId,
        client_secret: secret,
        grant_type: 'authorization_code',
        code,
      }),
    })
    if (!tokenResponse.ok) return respond({ error: 'sign_in' }, 401)
    const { access_token: accessToken } = await tokenResponse.json()
    if (typeof accessToken !== 'string')
      return respond({ error: 'sign_in' }, 401)

    const [profileResponse, instanceResponse] = await Promise.all([
      fetch(discord + '/users/@me', {
        headers: { Authorization: 'Bearer ' + accessToken },
      }),
      fetch(discord + `/applications/${appId}/activity-instances/${instance}`, {
        headers: { Authorization: 'Bot ' + bot },
      }),
    ])
    if (!profileResponse.ok) return respond({ error: 'sign_in' }, 401)
    if (!instanceResponse.ok)
      return respond({ error: 'activity_unavailable' }, 403)
    const [profile, activity] = await Promise.all([
      profileResponse.json(),
      instanceResponse.json(),
    ])
    if (
      typeof profile.id !== 'string' ||
      !/^\d{17,20}$/.test(profile.id) ||
      activity.application_id !== appId ||
      activity.instance_id !== instance ||
      !Array.isArray(activity.users) ||
      !activity.users.includes(profile.id)
    )
      return respond({ error: 'activity_unavailable' }, 403)

    if (mode === 'park') {
      const { data, error } = await db
        .from('online_rooms')
        .select('id, creator_name, black_id, result')
        .eq('discord_instance', instance)
        .order('result', { ascending: true, nullsFirst: true })
        .order('updated_at', { ascending: false })
        .limit(30)
      if (error) throw error
      return respond({
        boards: data.map(({ id, creator_name, black_id, result }) => ({
          id,
          creatorName: creator_name,
          status: result ? 'finished' : black_id ? 'playing' : 'open',
        })),
      })
    }

    const name = profile.global_name || profile.username
    if (typeof name !== 'string' || !name.trim())
      return respond({ error: 'sign_in' }, 401)
    const credentials = await accountCredentials(profile.id, identityKey)
    const auth = createClient(
      url,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      options,
    ).auth
    let login = await auth.signInWithPassword(credentials)
    if (!login.data.session) {
      await db.auth.admin.createUser({
        ...credentials,
        email_confirm: true,
        app_metadata: { chesslens_discord_id: profile.id },
      })
      login = await auth.signInWithPassword(credentials)
    }
    const { user, session } = login.data
    if (!session || user?.app_metadata.chesslens_discord_id !== profile.id)
      return respond({ error: 'unavailable' }, 503)

    const { data: room, error } = await db.rpc('visit_discord_chess_room', {
      p_instance: instance,
      p_user: user.id,
      p_name: name,
      p_mode: mode,
      p_side:
        side === 'random'
          ? crypto.getRandomValues(new Uint8Array(1))[0] % 2
            ? 'w'
            : 'b'
          : side,
      p_minutes: mode === 'auto' ? 10 : mode === 'create' ? minutes : null,
      p_room: roomId ?? null,
    })
    if (error) throw error
    if (!room?.id)
      return mode === 'create'
        ? respond({ error: 'discord_game_exists' }, 409)
        : respond({ error: 'no_discord_game' }, 404)
    return respond({
      room,
      now: Date.now(),
      session: {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      },
    })
  } catch {
    return respond({ error: 'unavailable' }, 500)
  }
})
