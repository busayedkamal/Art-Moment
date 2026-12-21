alter table public.expenses
  add column if not exists quantity numeric(12, 3),
  add column if not exists unit_price numeric(12, 2);

alter table public.expenses
  drop constraint if exists expenses_quantity_positive_check,
  drop constraint if exists expenses_unit_price_positive_check,
  drop constraint if exists expenses_quantity_price_pair_check;

alter table public.expenses
  add constraint expenses_quantity_positive_check
    check (quantity is null or quantity > 0),
  add constraint expenses_unit_price_positive_check
    check (unit_price is null or unit_price > 0),
  add constraint expenses_quantity_price_pair_check
    check ((quantity is null) = (unit_price is null));
