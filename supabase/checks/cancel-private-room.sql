-- Read-only release check. Never invokes the room cancellation function.
with target as (
  select to_regclass('public.online_rooms') as rooms,
         to_regprocedure('public.cancel_private_room(uuid,integer)') as rpc
)
select
  coalesce(c.relrowsecurity, false) as rooms_rls,
  (select count(*) = 9 from pg_attribute
    where attrelid = target.rooms and not attisdropped
      and attname in ('id','revision','white_id','discord_instance','black_id',
                      'turn_started_at','result','pgn','room_code')) as room_columns,
  target.rpc is not null as rpc_exists,
  coalesce(p.proargnames = array['p_room','p_revision'] and
           p.prorettype = 'boolean'::regtype and not p.proretset and
           p.prosecdef and 'search_path=""' = any(p.proconfig), false) as rpc_contract,
  coalesce(has_function_privilege('authenticated', target.rpc::oid, 'EXECUTE')
       and not has_function_privilege('anon', target.rpc::oid, 'EXECUTE'), false) as rpc_permissions
from target
left join pg_class c on c.oid = target.rooms
left join pg_proc p on p.oid = target.rpc;
