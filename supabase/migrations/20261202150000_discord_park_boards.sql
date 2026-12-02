alter table public.online_rooms
  add column creator_id uuid references auth.users(id) on delete set null,
  add column creator_name text;

update public.online_rooms
set creator_id = case when host_side = 'b' then coalesce(black_id, white_id) else white_id end,
    creator_name = case when host_side = 'b' then coalesce(black_name, white_name) else white_name end
where discord_instance is not null;

drop index public.online_rooms_discord_active;
create unique index online_rooms_discord_creator_active
  on public.online_rooms (discord_instance, creator_id)
  where discord_instance is not null and result is null;

create function public.visit_discord_chess_room(
  p_instance text, p_user uuid, p_name text, p_mode text, p_side text, p_minutes integer, p_room uuid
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
      and (p_room is null or id = p_room)
      and (p_mode <> 'create' or (creator_id = p_user and result is null))
    order by (result is null) desc, created_at desc limit 1 for update;

  if p_room is null and room.id is null and p_mode in ('create', 'auto') then
    milliseconds := coalesce(p_minutes, 0) * 60000;
    insert into public.online_rooms (
      discord_instance, creator_id, creator_name, white_id, white_name,
      host_side, timed, white_ms, black_ms
    ) values (p_instance, p_user, left(p_name, 80), p_user, left(p_name, 80),
              p_side, p_minutes is not null,
              milliseconds, milliseconds)
    returning * into room;
  elsif room.id is null then
    return null;
  elsif p_mode in ('join', 'auto') and room.result is null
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

revoke execute on function public.visit_discord_chess_room(text, uuid, text, text, text, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.visit_discord_chess_room(text, uuid, text, text, text, integer, uuid)
  to service_role;

create or replace function public.enter_discord_chess_room(
  p_instance text, p_user uuid, p_name text, p_mode text, p_side text, p_minutes integer
)
returns public.online_rooms
language sql
security invoker
set search_path = ''
as $$
  select * from public.visit_discord_chess_room(p_instance, p_user, p_name, p_mode, p_side, p_minutes, null)
$$;
