-- No table or RPC here is available to an app client. The reference in chat
-- cannot be redeemed without the separate secret on the initiating device.
create table public.wa_login_attempts (
  ref uuid primary key, proof text not null unique, number_hash text not null,
  source_hash text not null, portal text not null check (portal in ('tenant','landlord')),
  signup boolean not null, email_hash text, ticket_hash text unique, ticket_used boolean default false,
  created_at timestamptz not null default now(), question text,
  confirmed_at timestamptz, expires_at timestamptz not null default now()+interval '5 minutes',
  consumed_at timestamptz, tries int not null default 0
);
create index wa_login_number on public.wa_login_attempts(number_hash,created_at);
create index wa_login_source on public.wa_login_attempts(source_hash,created_at);
create index wa_login_expiry on public.wa_login_attempts(created_at);
create table public.wa_login_numbers (
  uid uuid primary key references auth.users(id) on delete cascade,
  number_hash text unique not null, enrolled_at timestamptz default now()
);
alter table public.wa_login_attempts enable row level security;
alter table public.wa_login_numbers enable row level security;
revoke all on public.wa_login_attempts, public.wa_login_numbers from public,anon,authenticated;
grant select,insert,update,delete on public.wa_login_attempts, public.wa_login_numbers to service_role;

create function public.wa_login_start(_ref uuid,_proof text,_number text,_source text,_portal text,_signup boolean,_email text)
returns boolean language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtext('wa-source'),hashtext(_source));
  perform pg_advisory_xact_lock(hashtext('wa-phone'),hashtext(_number));
  delete from public.wa_login_attempts where created_at < now()-interval '1 hour';
  if exists(select from public.wa_login_attempts where number_hash=_number and portal=_portal
      and created_at > now()-interval '30 seconds')
    or (select count(*) from public.wa_login_attempts where number_hash=_number) >= 8
    or (select count(*) from public.wa_login_attempts where source_hash=_source) >= 90 then
    return false;
  end if;
  insert into public.wa_login_attempts(ref,proof,number_hash,source_hash,portal,signup,email_hash)
    values(_ref,_proof,_number,_source,_portal,_signup,_email);
  return true;
end $$;

-- Called after matching the sender and explicit approval on the signed webhook.
-- Existing verified automation links can identify an account. Contact fields cannot.
create function public.wa_login_step(_ref uuid,_proof text,_number text,_portal text,
  _action text,_phone text,_ticket text default null,_uid uuid default null)
returns text language plpgsql security definer set search_path='' as $$
declare a public.wa_login_attempts; owner_id uuid; other_id uuid;
begin
  select * into a from public.wa_login_attempts where ref=_ref and proof=_proof and number_hash=_number
    and portal=_portal and consumed_at is null and expires_at>now() for update;
  if not found then return 'expired'; end if;
  if _action='cancel' then
    update public.wa_login_attempts set consumed_at=now() where ref=_ref;
    return 'cancelled';
  end if;
  if a.confirmed_at is null then return 'waiting'; end if;
  select uid into owner_id from public.wa_login_numbers where number_hash=_number;
  select user_id into other_id from public.whatsapp_links where phone_e164=_phone and verified;
  if owner_id is not null and other_id is not null and owner_id<>other_id then return 'useEmail'; end if;
  owner_id:=coalesce(owner_id,other_id);
  if exists(select from auth.users where phone_confirmed_at is not null and ltrim(phone,'+')=ltrim(_phone,'+')
      and id is distinct from owner_id) then return 'useEmail'; end if;
  if _action='check' and not a.signup then
    update public.wa_login_attempts set consumed_at=now() where ref=_ref;
    if owner_id is null or not public.wa_role_ok(owner_id,_portal) or public.is_admin(owner_id)
      or exists(select from public.whatsapp_links where user_id=owner_id and verified and phone_e164<>_phone)
      then return 'useEmail'; end if;
    return owner_id::text;
  end if;
  if not a.signup or a.email_hash is null then return 'expired'; end if;
  if owner_id is not null and not exists(select from auth.users where id=owner_id
    and encode(sha256(convert_to(lower(email),'UTF8')),'hex')=a.email_hash) then return 'useEmail'; end if;
  if _action='check' and _ticket is not null then
    update public.wa_login_attempts set ticket_hash=_ticket where ref=_ref;
    return 'email';
  end if;
  if _action='verify' and a.tries<5 and a.ticket_hash is not null then
    update public.wa_login_attempts set tries=tries+1 where ref=_ref;
    return 'verify';
  end if;
  if _action='finish' and a.tries>0 and _uid is not null and exists(select from auth.users
      where id=_uid and email_confirmed_at is not null and deleted_at is null
      and encode(sha256(convert_to(lower(email),'UTF8')),'hex')=a.email_hash)
    and not exists(select from public.whatsapp_links where user_id=_uid and verified and phone_e164<>_phone)
    and (owner_id is null or owner_id=_uid) then
    insert into public.wa_login_numbers(uid,number_hash) values(_uid,_number) on conflict do nothing;
    if not exists(select from public.wa_login_numbers where uid=_uid and number_hash=_number) then return 'useEmail'; end if;
    -- Only populate an empty contact on this role. A contact field is never a login credential.
    if _portal='tenant' then
      update public.tenant_contacts set mobile=_phone where id=_uid and nullif(trim(mobile),'') is null;
    else
      update public.profiles set mobile=_phone where id=_uid and nullif(trim(mobile),'') is null;
    end if;
    update public.wa_login_attempts set consumed_at=now() where ref=_ref;
    return 'done';
  end if;
  return 'expired';
end $$;
revoke all on function public.wa_login_start(uuid,text,text,text,text,boolean,text),
 public.wa_login_step(uuid,text,text,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.wa_login_start(uuid,text,text,text,text,boolean,text),
 public.wa_login_step(uuid,text,text,text,text,text,text,uuid) to service_role;

-- Unlink also revokes independent sign-in even when chat was never enabled.
create or replace function public.unlink_whatsapp_profile(_user uuid)
returns void language plpgsql set search_path='' as $$
begin
  update public.whatsapp_profile_challenges set code_hash=null where user_id=_user;
  delete from public.whatsapp_links where user_id=_user;
  delete from public.wa_login_numbers where uid=_user;
end $$;
revoke all on function public.unlink_whatsapp_profile(uuid) from public,anon,authenticated;
grant execute on function public.unlink_whatsapp_profile(uuid) to service_role;

-- Public signup must present a single-use grant for this email and role.
-- Consume inside the auth transaction and discard the grant before storing metadata.
create function public.wa_signup_required() returns trigger
language plpgsql security definer set search_path='' as $$
declare ticket text:=new.raw_user_meta_data->>'wa_signup_ticket';
begin
  if ticket is null or length(ticket)<>64 then raise exception 'Verify WhatsApp on the latest RentalOS signup page'; end if;
  update public.wa_login_attempts set ticket_used=true where signup and confirmed_at is not null
    and expires_at>now() and consumed_at is null and not ticket_used
    and ticket_hash=encode(sha256(convert_to(ticket,'UTF8')),'hex')
    and email_hash=encode(sha256(convert_to(lower(new.email),'UTF8')),'hex')
    and portal=new.raw_user_meta_data->>'intended_role';
  if not found then raise exception 'Start a new WhatsApp verification'; end if;
  new.raw_user_meta_data:=new.raw_user_meta_data-'wa_signup_ticket';
  return new;
end $$;
revoke all on function public.wa_signup_required() from public,anon,authenticated;
