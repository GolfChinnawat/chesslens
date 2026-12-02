alter table public.discord_room_members
  add column display_name text,
  add column last_seen timestamptz;

grant update (display_name, last_seen) on public.discord_room_members to service_role;

create or replace function public.enter_discord_chess_room(
  p_instance text, p_user uuid, p_name text, p_mode text, p_side text, p_minutes integer
)
returns public.online_rooms
language plpgsql
security invoker
set search_path = ''
as $$
declare
  room public.online_rooms;
  milliseconds integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_instance, 0));
  select * into room from public.online_rooms
    where discord_instance = p_instance
    order by (result is null) desc, created_at desc limit 1 for update;

  if (p_mode = 'create' and (room.id is null or room.result is not null))
     or (p_mode = 'auto' and room.id is null) then
    milliseconds := coalesce(p_minutes, 0) * 60000;
    insert into public.online_rooms (
      discord_instance, white_id, white_name, host_side, timed, white_ms, black_ms
    ) values (p_instance, p_user, left(p_name, 80), p_side, p_minutes is not null,
              milliseconds, milliseconds)
    returning * into room;
  elsif room.id is null then
    return null;
  elsif p_mode = 'create' and p_user is distinct from room.white_id
        and p_user is distinct from room.black_id then
    return null;
  elsif p_mode <> 'watch' and room.result is null
        and room.black_id is null and room.white_id <> p_user then
    update public.online_rooms
      set white_id = case when room.host_side = 'b' then p_user else room.white_id end,
          white_name = case when room.host_side = 'b' then left(p_name, 80) else room.white_name end,
          black_id = case when room.host_side = 'b' then room.white_id else p_user end,
          black_name = case when room.host_side = 'b' then room.white_name else left(p_name, 80) end,
          turn_started_at = clock_timestamp(), updated_at = clock_timestamp(),
          revision = room.revision + 1
      where id = room.id
      returning * into room;
  end if;

  insert into public.discord_room_members (room_id, user_id, display_name, last_seen)
    values (room.id, p_user, left(p_name, 80), clock_timestamp())
    on conflict (room_id, user_id) do update
      set display_name = excluded.display_name, last_seen = excluded.last_seen;
  return room;
end;
$$;

create function public.discord_room_spectators(p_room uuid)
returns table (user_id uuid, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  update public.discord_room_members as member
    set last_seen = statement_timestamp()
    where member.room_id = p_room and member.user_id = caller;
  if not found then
    return;
  end if;

  return query
    select member.user_id, member.display_name
    from public.discord_room_members as member
    join public.online_rooms as room on room.id = member.room_id
    where member.room_id = p_room
      and member.display_name is not null
      and member.last_seen > statement_timestamp() - interval '35 seconds'
      and member.user_id is distinct from room.white_id
      and member.user_id is distinct from room.black_id
    order by lower(member.display_name), member.user_id;
end;
$$;

revoke execute on function public.discord_room_spectators(uuid)
  from public, anon, authenticated;
grant execute on function public.discord_room_spectators(uuid) to authenticated;
