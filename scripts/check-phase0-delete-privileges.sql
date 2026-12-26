-- Run after Phase 0 on staging. No writes.
do $$
declare
  target text;
  browser_role text;
begin
  foreach target in array array[
    'orders', 'store_orders', 'store_order_items', 'order_payments',
    'wallets', 'wallet_transactions', 'order_status_history',
    'store_order_status_history', 'store_order_item_status_history',
    'admin_activity_logs', 'customers', 'products', 'receipts', 'expenses'
  ] loop
    foreach browser_role in array array['anon', 'authenticated'] loop
      if has_table_privilege(browser_role, format('public.%I', target), 'DELETE')
        or has_table_privilege(browser_role, format('public.%I', target), 'TRUNCATE') then
        raise exception 'Unexpected destructive grant: % on %', browser_role, target;
      end if;
    end loop;
  end loop;
end;
$$;
