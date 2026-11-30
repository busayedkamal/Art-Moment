begin;

create extension if not exists pgcrypto;

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  public_id uuid not null unique default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  print_order_id text references public.orders(id) on delete set null,
  store_order_id uuid references public.store_orders(id) on delete set null,
  invitation_id uuid,
  reviewer_name text not null,
  city text,
  rating smallint,
  original_content text not null default '',
  published_content text not null default '',
  source text not null default 'website',
  source_reviewed_at timestamptz,
  status text not null default 'pending',
  is_verified boolean not null default false,
  publication_consent boolean not null default false,
  external_permission_confirmed boolean not null default false,
  rejection_reason text,
  submitted_contact text,
  notify_on_publish boolean not null default false,
  published_at timestamptz,
  hidden_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_rating_check check (rating between 1 and 5 or rating is null),
  constraint reviews_status_check check (status in ('pending', 'published', 'rejected', 'hidden')),
  constraint reviews_source_check check (source in ('website', 'whatsapp', 'instagram', 'snapchat', 'tiktok', 'direct', 'other')),
  constraint reviews_order_link_check check (num_nonnulls(print_order_id, store_order_id) <= 1),
  constraint reviews_content_check check (char_length(trim(original_content)) > 0 or source <> 'website')
);

create table if not exists public.review_media (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  media_type text not null,
  storage_path text not null unique,
  original_name text,
  mime_type text not null,
  size_bytes bigint not null default 0,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  constraint review_media_type_check check (media_type in ('image', 'video', 'screenshot')),
  constraint review_media_size_check check (size_bytes between 0 and 52428800)
);

create table if not exists public.review_replies (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique references public.reviews(id) on delete cascade,
  reply_text text not null,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.review_invitations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  print_order_id text references public.orders(id) on delete cascade,
  store_order_id uuid references public.store_orders(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint review_invitation_order_check check (num_nonnulls(print_order_id, store_order_id) = 1)
);

alter table public.reviews
  drop constraint if exists reviews_invitation_id_fkey;
alter table public.reviews
  add constraint reviews_invitation_id_fkey foreign key (invitation_id)
  references public.review_invitations(id) on delete set null;

create table if not exists public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  reason text not null,
  details text,
  reporter_contact text,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint review_reports_status_check check (status in ('open', 'resolved', 'dismissed'))
);

create table if not exists public.review_submission_limits (
  fingerprint_hash text primary key,
  window_started_at timestamptz not null default now(),
  submission_count integer not null default 0
);

create index if not exists reviews_public_feed_idx on public.reviews (status, published_at desc, created_at desc);
create index if not exists reviews_rating_idx on public.reviews (rating) where status = 'published';
create unique index if not exists reviews_verified_print_order_unique on public.reviews (print_order_id) where print_order_id is not null and is_verified;
create unique index if not exists reviews_verified_store_order_unique on public.reviews (store_order_id) where store_order_id is not null and is_verified;
create index if not exists review_media_review_idx on public.review_media (review_id, sort_order);
create index if not exists review_reports_open_idx on public.review_reports (status, created_at desc);

create or replace function public.touch_review_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.protect_review_original_content()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.original_content is distinct from old.original_content then
    raise exception 'review_original_content_is_immutable';
  end if;
  if new.rating is distinct from old.rating then
    raise exception 'review_rating_is_immutable';
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_touch_updated_at on public.reviews;
create trigger reviews_touch_updated_at before update on public.reviews
for each row execute function public.touch_review_updated_at();

drop trigger if exists reviews_protect_original on public.reviews;
create trigger reviews_protect_original before update on public.reviews
for each row execute function public.protect_review_original_content();

drop trigger if exists review_replies_touch_updated_at on public.review_replies;
create trigger review_replies_touch_updated_at before update on public.review_replies
for each row execute function public.touch_review_updated_at();

alter table public.reviews enable row level security;
alter table public.review_media enable row level security;
alter table public.review_replies enable row level security;
alter table public.review_invitations enable row level security;
alter table public.review_reports enable row level security;
alter table public.review_submission_limits enable row level security;

revoke all on public.reviews, public.review_media, public.review_replies,
  public.review_invitations, public.review_reports, public.review_submission_limits
from anon, authenticated;

grant all on public.reviews, public.review_media, public.review_replies,
  public.review_invitations, public.review_reports to authenticated;

create policy reviews_admin_all on public.reviews for all to authenticated
using (public.is_admin()) with check (public.is_admin());

create policy review_media_admin_all on public.review_media for all to authenticated
using (public.is_admin()) with check (public.is_admin());

create policy review_replies_admin_all on public.review_replies for all to authenticated
using (public.is_admin()) with check (public.is_admin());

create policy review_invitations_admin_all on public.review_invitations for all to authenticated
using (public.is_admin()) with check (public.is_admin());
create policy review_reports_admin_all on public.review_reports for all to authenticated
using (public.is_admin()) with check (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'review-media', 'review-media', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists review_media_storage_admin_all on storage.objects;
create policy review_media_storage_admin_all on storage.objects for all to authenticated
using (bucket_id = 'review-media' and public.is_admin())
with check (bucket_id = 'review-media' and public.is_admin());

alter table public.settings
  add column if not exists review_max_images integer not null default 5,
  add column if not exists review_max_image_mb integer not null default 5,
  add column if not exists review_max_videos integer not null default 1,
  add column if not exists review_max_video_mb integer not null default 50,
  add column if not exists review_home_limit integer not null default 6,
  add column if not exists review_page_limit integer not null default 12,
  add column if not exists review_moderation_required boolean not null default true;

commit;
