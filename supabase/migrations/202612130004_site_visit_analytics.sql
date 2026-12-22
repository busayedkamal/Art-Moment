begin;

alter table public.store_funnel_events
  drop constraint if exists store_funnel_events_event_name_check;

alter table public.store_funnel_events
  add constraint store_funnel_events_event_name_check
  check (
    event_name in (
      'page_view', 'print_builder_started',
      'store_visit', 'product_view', 'add_to_cart', 'cart_view',
      'login', 'checkout_started', 'order_created', 'payment_completed',
      'product_share_open', 'product_share_whatsapp',
      'product_share_telegram', 'product_share_email', 'product_share_copy'
    )
  );

create index if not exists store_funnel_events_path_created_idx
  on public.store_funnel_events(path, created_at desc)
  where event_name = 'page_view';

create or replace function public.track_store_funnel_event(
  p_event_name text,
  p_anonymous_id text,
  p_session_id text default null,
  p_path text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $track_store_funnel_event$
begin
  if octet_length(coalesce(p_metadata, '{}'::jsonb)::text) > 5000 then
    raise exception 'metadata_too_large';
  end if;

  if p_event_name not in (
    'page_view', 'print_builder_started',
    'store_visit', 'product_view', 'add_to_cart', 'cart_view',
    'login', 'checkout_started', 'order_created', 'payment_completed',
    'product_share_open', 'product_share_whatsapp',
    'product_share_telegram', 'product_share_email', 'product_share_copy'
  ) then
    raise exception 'invalid_funnel_event';
  end if;

  if nullif(trim(coalesce(p_anonymous_id, '')), '') is null then
    raise exception 'invalid_anonymous_id';
  end if;

  if (
    select count(*)
    from public.store_funnel_events
    where anonymous_id = left(trim(p_anonymous_id), 100)
      and created_at >= now() - interval '1 hour'
  ) >= 300 then
    return;
  end if;

  insert into public.store_funnel_events (
    event_name, anonymous_id, session_id, path, metadata
  ) values (
    p_event_name,
    left(trim(p_anonymous_id), 100),
    left(nullif(trim(coalesce(p_session_id, '')), ''), 100),
    left(nullif(trim(coalesce(p_path, '')), ''), 500),
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$track_store_funnel_event$;

create or replace function public.get_site_analytics_summary(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $get_site_analytics_summary$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'not_authorized';
  end if;

  select jsonb_build_object(
    'totalPageViews', count(*) filter (where event_name = 'page_view'),
    'totalVisitors', count(distinct anonymous_id) filter (where event_name = 'page_view'),
    'todayPageViews', count(*) filter (where event_name = 'page_view' and created_at >= date_trunc('day', now())),
    'todayVisitors', count(distinct anonymous_id) filter (where event_name = 'page_view' and created_at >= date_trunc('day', now())),
    'weekPageViews', count(*) filter (where event_name = 'page_view' and created_at >= now() - interval '7 days'),
    'weekVisitors', count(distinct anonymous_id) filter (where event_name = 'page_view' and created_at >= now() - interval '7 days'),
    'monthPageViews', count(*) filter (where event_name = 'page_view' and created_at >= now() - interval '30 days'),
    'monthVisitors', count(distinct anonymous_id) filter (where event_name = 'page_view' and created_at >= now() - interval '30 days'),
    'selectedPageViews', count(*) filter (where event_name = 'page_view' and created_at >= now() - make_interval(days => v_days)),
    'selectedVisitors', count(distinct anonymous_id) filter (where event_name = 'page_view' and created_at >= now() - make_interval(days => v_days)),
    'printBuilderStarts', count(*) filter (where event_name = 'print_builder_started' and created_at >= now() - make_interval(days => v_days))
  )
  into v_result
  from public.store_funnel_events;

  return v_result || jsonb_build_object(
    'topPages', coalesce((
      select jsonb_agg(jsonb_build_object('path', ranked.path, 'views', ranked.views, 'visitors', ranked.visitors) order by ranked.views desc)
      from (
        select coalesce(path, '/') as path,
               count(*) as views,
               count(distinct anonymous_id) as visitors
        from public.store_funnel_events
        where event_name = 'page_view'
          and created_at >= now() - make_interval(days => v_days)
        group by coalesce(path, '/')
        order by count(*) desc
        limit 10
      ) ranked
    ), '[]'::jsonb)
  );
end;
$get_site_analytics_summary$;

revoke all on function public.get_site_analytics_summary(integer) from public, anon;
grant execute on function public.get_site_analytics_summary(integer) to authenticated;

comment on function public.get_site_analytics_summary(integer) is
  'Admin-only aggregate for page views, approximate unique visitors, print starts, and popular pages.';

commit;
