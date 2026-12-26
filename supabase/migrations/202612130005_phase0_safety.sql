begin;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.role(), '') = 'authenticated'
    and auth.uid() is not null
    and exists (
      select 1 from public.admin_users admin
      where admin.user_id = auth.uid()
        or (admin.user_id is null and lower(admin.email) = lower(nullif(auth.jwt() ->> 'email', '')))
    );
$$;

-- Preserve server-side rollback of incomplete checkout attempts.
revoke delete, truncate on public.orders, public.store_orders, public.store_order_items,
  public.order_payments, public.wallets, public.wallet_transactions,
  public.order_status_history, public.store_order_status_history,
  public.store_order_item_status_history, public.admin_activity_logs,
  public.customers, public.products, public.receipts, public.expenses
from public, anon, authenticated;

commit;
