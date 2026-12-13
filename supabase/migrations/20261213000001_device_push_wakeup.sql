-- Wake the delivery worker after an inbox transaction commits. Only production enables it.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table rentalos_private.device_push_wakeup (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  nonce uuid,
  issued_at timestamptz not null default '-infinity'
);
revoke all on rentalos_private.device_push_wakeup from public, anon, authenticated;
insert into rentalos_private.device_push_wakeup(singleton) values (true);

create function rentalos_private.wake_device_push() returns void
language plpgsql security definer set search_path = '' as $$
declare
  token uuid;
begin
  if not exists(select 1 from public.myr_notifications
       where push_sent_at is null and created_at >= now() - interval '48 hours')
     and not exists(select 1 from public.push_deliveries where available_at <= now())
    then return;
  end if;

  -- A burst of inserts uses one request. A lost HTTP request becomes eligible again.
  update rentalos_private.device_push_wakeup set nonce = gen_random_uuid(), issued_at = clock_timestamp()
  where singleton and enabled
    and ((nonce is null and issued_at <= clock_timestamp() - interval '2 seconds')
      or issued_at <= clock_timestamp() - interval '1 minute')
  returning nonce into token;
  if token is null then return; end if;
  perform net.http_post(url := 'https://www.rentalos.in/api/app/push/wake',
    body := jsonb_build_object('nonce',token), timeout_milliseconds := 30000);
end $$;

create function rentalos_private.on_inbox_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform rentalos_private.wake_device_push();
  return null;
exception when others then
  -- A transport failure must never roll back the booking, bill or chat that created the notice.
  raise warning 'RentalOS push wake failed (SQLSTATE %); queued notifications will be retried', SQLSTATE;
  return null;
end $$;

create function public.consume_device_push_wakeup(_nonce uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update rentalos_private.device_push_wakeup set nonce = null
  where singleton and enabled and nonce = _nonce and issued_at > clock_timestamp() - interval '2 minutes';
  return found;
end $$;
revoke all on function rentalos_private.wake_device_push(), rentalos_private.on_inbox_push(),
  public.consume_device_push_wakeup(uuid) from public, anon, authenticated;
grant execute on function public.consume_device_push_wakeup(uuid) to service_role;

create trigger rentalos_wake_device_push after insert on public.myr_notifications
for each statement execute function rentalos_private.on_inbox_push();
select cron.schedule('rentalos-mobile-push-retry', '* * * * *', 'select rentalos_private.wake_device_push()');
