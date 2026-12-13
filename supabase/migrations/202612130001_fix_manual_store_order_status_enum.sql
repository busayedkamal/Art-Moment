-- store_orders.status is an enum in production. The manual-order RPC keeps the
-- incoming value as text for validation, then must cast it at insert time.
do $fix_manual_store_order_status_enum$
declare
  function_definition text;
  patched_definition text;
begin
  select pg_get_functiondef(
    'public.admin_create_store_order(jsonb,jsonb,jsonb,uuid,text)'::regprocedure
  ) into function_definition;

  patched_definition := regexp_replace(
    function_definition,
    'order_status,([[:space:]]+)notes_value,',
    E'order_status::public.order_status_enum,\\1notes_value,'
  );

  if patched_definition = function_definition then
    raise exception 'admin_create_store_order_status_cast_patch_not_applied';
  end if;

  execute patched_definition;
end;
$fix_manual_store_order_status_enum$;
