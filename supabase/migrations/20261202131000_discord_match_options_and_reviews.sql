alter table public.online_rooms
  add column timed boolean not null default true,
  add column host_side text not null default 'w' check (host_side in ('w', 'b'));

drop index public.online_rooms_discord_instance;
create unique index online_rooms_discord_active
  on public.online_rooms (discord_instance) where discord_instance is not null and result is null;
create index online_rooms_discord_recent
  on public.online_rooms (discord_instance, created_at desc) where discord_instance is not null;

create table public.discord_room_members (
  room_id uuid references public.online_rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  primary key (room_id, user_id)
);
alter table public.discord_room_members enable row level security;
grant select on public.discord_room_members to authenticated;
grant select, insert on public.discord_room_members to service_role;
create policy "Members read their own admission" on public.discord_room_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy "Activity viewers read their admitted game" on public.online_rooms
  for select to authenticated using (
    exists (select 1 from public.discord_room_members member
      where member.room_id = online_rooms.id and member.user_id = (select auth.uid()))
  );

create table public.discord_room_reviews (
  room_id uuid primary key references public.online_rooms(id) on delete cascade,
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 2097152
  )
);
alter table public.discord_room_reviews enable row level security;
grant select, insert on public.discord_room_reviews to authenticated;
create policy "Admitted viewers read the completed review" on public.discord_room_reviews
  for select to authenticated using (
    exists (select 1 from public.online_rooms room
      where room.id = room_id and room.discord_instance is not null and room.result is not null)
  );
create policy "Admitted viewers publish one completed review" on public.discord_room_reviews
  for insert to authenticated with check (
    payload->>'depth' = '12' and
    exists (select 1 from public.online_rooms room
      where room.id = room_id and room.discord_instance is not null and room.result is not null
        and room.pgn = payload#>>'{game,pgn}')
  );

create function public.enter_discord_chess_room(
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

  insert into public.discord_room_members (room_id, user_id)
    values (room.id, p_user) on conflict do nothing;
  return room;
end;
$$;

revoke execute on function public.enter_discord_chess_room(text, uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.enter_discord_chess_room(text, uuid, text, text, text, integer)
  to service_role;

create or replace function public.join_discord_chess_room(
  p_instance text, p_user uuid, p_name text
)
returns public.online_rooms
language sql
security invoker
set search_path = ''
as $$
  select * from public.enter_discord_chess_room(p_instance, p_user, p_name, 'auto', 'w', 10)
$$;
