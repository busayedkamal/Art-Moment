-- Allow a customer to review a later experience, or review the same completed
-- order again through a newly issued trusted invitation.
drop index if exists public.reviews_verified_print_order_unique;
drop index if exists public.reviews_verified_store_order_unique;

create index if not exists reviews_verified_print_order_idx
  on public.reviews (print_order_id)
  where print_order_id is not null and is_verified;

create index if not exists reviews_verified_store_order_idx
  on public.reviews (store_order_id)
  where store_order_id is not null and is_verified;
