update public.expenses
set quantity = round(quantity)
where quantity is not null
  and quantity <> round(quantity);

alter table public.expenses
  alter column quantity type numeric(12, 0)
  using round(quantity);
