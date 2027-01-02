-- Service-only preflight runs after wa_login_start reserves the rate limit.
-- Never use an unverified contact to identify a login.
create or replace function public.wa_login_available(_number text,_phone text,_portal text)
returns boolean language sql stable security definer set search_path='' as $$
  with owners as (
    select uid from public.wa_login_numbers where number_hash=_number
    union select user_id from public.whatsapp_links where phone_e164=_phone and verified
  )
  select exists(select 1 from owners o join auth.users u on u.id=o.uid
    where (select count(*) from owners)=1 and public.wa_role_ok(u.id,_portal)
      and not public.is_admin(u.id) and u.deleted_at is null and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until<now())
      and not exists(select 1 from public.whatsapp_links w where w.user_id=u.id and w.verified and w.phone_e164<>_phone)
      and not exists(select 1 from auth.users a where a.phone_confirmed_at is not null
        and ltrim(a.phone,'+')=ltrim(_phone,'+') and a.id<>u.id))
$$;

-- Deduplicate Meta delivery retries without keeping the raw incoming message.
create table public.wa_login_receipts(
  message_hash text primary key,
  created_at timestamptz not null default now()
);
create index wa_login_receipt_age on public.wa_login_receipts(created_at);
alter table public.wa_login_receipts enable row level security;
revoke all on public.wa_login_receipts from public,anon,authenticated;
create function public.wa_login_receipt(_message text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  delete from public.wa_login_receipts where created_at < now()-interval '1 hour';
  insert into public.wa_login_receipts(message_hash) values(_message) on conflict do nothing;
  return found;
end $$;
revoke all on function public.wa_login_available(text,text,text),public.wa_login_receipt(text) from public,anon,authenticated;
grant delete,select on public.wa_login_receipts to service_role;
grant execute on function public.wa_login_available(text,text,text),public.wa_login_receipt(text) to service_role;
create function public.wa_password_missing(_uid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from auth.users where id=_uid and coalesce(encrypted_password,'')=''
 and email_confirmed_at is not null and deleted_at is null)
$$;
revoke all on function public.wa_password_missing(uuid) from public,anon,authenticated;
grant execute on function public.wa_password_missing(uuid) to service_role;

create or replace function public.wa_login_start(_ref uuid,_proof text,_number text,_source text,_portal text,_signup boolean,_email text)
returns boolean language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtext('wa-source'),hashtext(_source));
  perform pg_advisory_xact_lock(hashtext('wa-phone'),hashtext(_number));
  delete from public.wa_login_attempts where created_at < now()-interval '1 hour';
  if exists(select from public.wa_login_attempts where number_hash=_number and portal=_portal and signup=_signup
      and created_at > now()-interval '30 seconds')
    or (select count(*) from public.wa_login_attempts where number_hash=_number) >= 8
    or (select count(*) from public.wa_login_attempts where source_hash=_source) >= 90 then
    return false;
  end if;
  insert into public.wa_login_attempts(ref,proof,number_hash,source_hash,portal,signup,email_hash)
    values(_ref,_proof,_number,_source,_portal,_signup,_email);
  return true;
end $$;
