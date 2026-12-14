-- The waiting host occupies white_id until join assigns the final colors.
create function public.cancel_private_room(p_room uuid, p_revision integer)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with cancelled as (
    delete from public.online_rooms
    where id = p_room and revision = p_revision
      and white_id = (select auth.uid())
      and discord_instance is null and black_id is null
      and turn_started_at is null and result is null and pgn = ''
    returning id
  )
  select exists (select 1 from cancelled);
$$;

revoke execute on function public.cancel_private_room(uuid, integer) from public, anon;
grant execute on function public.cancel_private_room(uuid, integer) to authenticated;
