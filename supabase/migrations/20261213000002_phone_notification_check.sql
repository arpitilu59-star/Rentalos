-- A new event immediately after a completed dispatch must get its own wake.
create or replace function rentalos_private.wake_device_push() returns void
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
    and (nonce is null
      or issued_at <= clock_timestamp() - interval '1 minute')
  returning nonce into token;
  if token is null then return; end if;
  perform net.http_post(url := 'https://www.rentalos.in/api/app/push/wake',
    body := jsonb_build_object('nonce',token), timeout_milliseconds := 30000);
end $$;

-- A user can ask their current registered installation to ring once per minute.
alter table public.push_tokens add column last_test_at timestamptz;

create function public.queue_phone_notification_check(_user uuid, _token text, _role text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  device public.push_tokens%rowtype;
  notice uuid;
begin
  select * into device from public.push_tokens
    where user_id=_user and token=_token and app_role=_role for update;
  if not found then return 'unregistered'; end if;
  if device.last_test_at > clock_timestamp() - interval '1 minute' then return 'recent'; end if;
  update public.push_tokens set last_test_at=clock_timestamp() where id=device.id;
  insert into public.myr_notifications(user_id,kind,title,body,link,push_sent_at)
    values (_user,'phone_notification_check',case when _role='landlord' then 'RentalOS Partner' else 'RentalOS' end,
      'Your phone is receiving RentalOS notifications.',
      case when _role='landlord' then '/notifications' else '/myr/notifications' end,now())
    returning id into notice;
  insert into public.push_deliveries(notification_id,device_id) values (notice,device.id);
  begin
    perform rentalos_private.wake_device_push();
  exception when others then
    raise warning 'RentalOS phone check queued for retry (SQLSTATE %)', SQLSTATE;
  end;
  return 'queued';
end $$;
revoke all on function public.queue_phone_notification_check(uuid,text,text) from public,anon,authenticated;
grant execute on function public.queue_phone_notification_check(uuid,text,text) to service_role;
