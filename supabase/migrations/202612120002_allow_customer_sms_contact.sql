-- The manual store-order form and its RPC accept SMS as a customer contact
-- method. Keep the database constraint aligned with those supported values.
alter table public.customers
  drop constraint if exists customers_preferred_contact_method_check;

alter table public.customers
  add constraint customers_preferred_contact_method_check
  check (preferred_contact_method in ('whatsapp', 'email', 'phone', 'sms'));
