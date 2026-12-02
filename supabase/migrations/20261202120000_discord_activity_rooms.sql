alter table public.online_rooms
  add column discord_instance text,
  add column white_name text,
  add column black_name text;

create unique index online_rooms_discord_instance
  on public.online_rooms (discord_instance)
  where discord_instance is not null;

drop index public.online_rooms_one_waiting;
create unique index online_rooms_one_waiting
  on public.online_rooms (white_id)
  where black_id is null and discord_instance is null;

create function public.join_discord_chess_room(
  p_instance text, p_user uuid, p_name text
)
returns public.online_rooms
language plpgsql
security invoker
set search_path = ''
as $$
declare
  room public.online_rooms;
begin
  insert into public.online_rooms (
    discord_instance, white_id, white_name, white_ms, black_ms
  ) values (p_instance, p_user, left(p_name, 80), 600000, 600000)
  on conflict (discord_instance) where discord_instance is not null do nothing;

  select * into strict room
  from public.online_rooms
  where discord_instance = p_instance
  for update;

  if p_user in (room.white_id, room.black_id) then
    return room;
  end if;
  if room.black_id is not null then
    return null;
  end if;

  update public.online_rooms
  set black_id = p_user, black_name = left(p_name, 80),
      turn_started_at = clock_timestamp(), updated_at = clock_timestamp(),
      revision = room.revision + 1
  where id = room.id
  returning * into room;
  return room;
end;
$$;

revoke execute on function public.join_discord_chess_room(text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.join_discord_chess_room(text, uuid, text)
  to service_role;
