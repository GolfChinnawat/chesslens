-- Existing settings stay private unless their owner explicitly opts in.
alter table public.settings add column share_chess_name boolean not null default false;
alter table public.online_rooms add column started_at timestamptz, add column ended_at timestamptz;

-- Read the old running clock before the final update clears turn_started_at.
create function public.stamp_private_game() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.black_id is null and new.black_id is not null then
    new.started_at := new.turn_started_at;
  end if;
  if old.result is null and new.result is not null then
    new.ended_at := new.updated_at;
    if new.reason = 'timeout' and old.timed and old.turn_started_at is not null then
      new.ended_at := least(new.updated_at, old.turn_started_at +
        (case when new.white_ms = 0 then old.white_ms else old.black_ms end)
        * interval '1 millisecond');
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.stamp_private_game() from public, anon, authenticated;
create trigger stamp_private_game before update of black_id, result on public.online_rooms
for each row when (new.discord_instance is null) execute function public.stamp_private_game();

-- Only the other seat of a private room belonging to the caller can be resolved.
-- The fallback is a stable, pair-specific alias. It never uses email or OAuth metadata.
create function public.private_opponent(p_room uuid) returns text
language sql stable security definer set search_path = '' as $$
  with seat as (
    select case when r.white_id = auth.uid() then r.black_id else r.white_id end as opponent
    from public.online_rooms r
    where r.id = p_room and r.discord_instance is null and r.black_id is not null
      and auth.uid() in (r.white_id, r.black_id)
  )
  select coalesce(
    case when s.share_chess_name and s.display_name !~ '[@[:cntrl:]]'
      then nullif(btrim(s.display_name), '') end,
    '#' || upper(left(md5(auth.uid()::text || ':' || seat.opponent::text), 8))
  )
  from seat left join public.settings s on s.user_id = seat.opponent;
$$;
revoke all on function public.private_opponent(uuid) from public, anon;
grant execute on function public.private_opponent(uuid) to authenticated;

create view public.private_room_history with (security_invoker = true) as
  select r.id, r.white_id, r.black_id, r.room_code, r.host_side, r.result,
    r.timed, r.revision, r.reason, r.updated_at, r.started_at, r.ended_at,
    coalesce(r.ended_at, r.updated_at) as history_at,
    public.private_opponent(r.id) as opponent_name
  from public.online_rooms r
  where r.discord_instance is null and auth.uid() in (r.white_id, r.black_id);
revoke all on public.private_room_history from public, anon, authenticated;
grant select on public.private_room_history to authenticated;
