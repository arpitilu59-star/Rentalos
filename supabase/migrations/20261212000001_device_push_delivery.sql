-- Expand pending inbox rows into per-device work. A leased row can be retried after an interrupted dispatch.
alter table public.push_tokens add column app_role text check (app_role in ('tenant', 'landlord'));

create table public.push_deliveries (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.myr_notifications(id) on delete cascade,
  device_id uuid not null references public.push_tokens(id) on delete cascade,
  ticket_id text,
  attempts int not null default 0,
  available_at timestamptz not null default now(),
  lease uuid,
  unique (notification_id, device_id)
);
create index push_deliveries_due on public.push_deliveries(available_at, id);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from public, anon, authenticated;
grant all on public.push_deliveries to service_role;

create function public.claim_device_push(_limit int, _lease uuid)
returns table (delivery_id bigint, notification_id uuid, device_id uuid, user_id uuid,
  kind text, title text, body text, link text, token text, ticket_id text, attempts int)
language plpgsql set search_path = public as $$
begin
  -- push_sent_at closes fan-out. Provider acceptance and receipt polling belong to each device row.
  with pending as materialized (
    select n.id, n.user_id, n.link from myr_notifications n
    where n.push_sent_at is null and n.created_at >= now() - interval '48 hours'
    order by n.created_at, n.id limit greatest(1, least(_limit, 250)) for update skip locked
  ), queued as (
    insert into push_deliveries(notification_id, device_id)
    select p.id, t.id from pending p join push_tokens t on t.user_id = p.user_id
    where t.app_role is null or p.link is null or p.link = '/' or
      case
        when p.link ~ '^/(myr|tenant)(/|$)' then t.app_role = 'tenant'
        when p.link ~ '^/(bills|bookings|meters|payment-verify|deposits|maintenance|tenants|moves|rooms|properties|rental-terms|subscription|rentdesk|landlord)(/|$)' then t.app_role = 'landlord'
        else true
      end
    on conflict do nothing
  )
  update myr_notifications n set push_sent_at = now() from pending p where n.id = p.id;

  delete from push_deliveries d using myr_notifications n, push_tokens t
    where d.notification_id = n.id and d.device_id = t.id and
      (n.created_at < now() - interval '48 hours' or n.user_id <> t.user_id);

  return query
  with due as (
    select d.id from push_deliveries d where d.available_at <= now()
    order by d.available_at,d.id limit greatest(1, least(_limit, 250)) for update skip locked
  ), claimed as (
    update push_deliveries d set lease = _lease, available_at = now() + interval '10 minutes'
    from due where d.id = due.id returning d.*
  )
  select c.id, n.id, t.id, n.user_id, n.kind, n.title, n.body, n.link, t.token, c.ticket_id, c.attempts
  from claimed c join myr_notifications n on n.id = c.notification_id
  join push_tokens t on t.id = c.device_id and t.user_id = n.user_id;
end;
$$;
revoke all on function public.claim_device_push(int,uuid) from public, anon, authenticated;
grant execute on function public.claim_device_push(int,uuid) to service_role;
