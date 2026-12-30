-- Chat consent is recorded with the signed WhatsApp question. Older questions
-- cannot silently opt users in. The service completes this only after authenticating.
alter table public.wa_login_attempts add column chat_offered boolean not null default false,
 add column chat_consumed_at timestamptz;
create table public.wa_login_chat_grants(
 user_id uuid not null references public.whatsapp_links(user_id) on delete cascade,
 role text not null check(role in ('tenant','landlord')),
 phone text not null,
 approved_at timestamptz not null,
 primary key(user_id,role)
);
create table public.play_review_accounts(
 role text primary key check(role in ('tenant','landlord')),
 user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.wa_login_chat_grants enable row level security;
alter table public.play_review_accounts enable row level security;
revoke all on public.wa_login_chat_grants,public.play_review_accounts from public,anon,authenticated;
grant select on public.wa_login_chat_grants,public.play_review_accounts to service_role;

create function public.wa_login_connect(_ref uuid,_proof text,_number text,_portal text,_phone text,_uid uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare a public.wa_login_attempts;
begin
 select * into a from public.wa_login_attempts where ref=_ref and proof=_proof and number_hash=_number
   and portal=_portal and question is not null and confirmed_at is not null and expires_at>now()
   and consumed_at>=now()-interval '90 seconds' and chat_consumed_at is null for update;
 if not found or _uid is null or public.is_admin(_uid) or not exists(
   select from auth.users where id=_uid and email_confirmed_at is not null and deleted_at is null
   and (banned_until is null or banned_until<now()) and (not a.signup or
    (a.tries>0 and a.email_hash=encode(sha256(convert_to(lower(email),'UTF8')),'hex'))))
    then return false; end if;
 if not a.chat_offered then return true; end if;
 perform pg_advisory_xact_lock(hashtextextended(_phone,9242));
 if not exists(select from public.wa_login_numbers where uid=_uid and number_hash=_number)
    and not exists(select from public.whatsapp_links where user_id=_uid and verified and phone_e164=_phone)
    then return false; end if;
 if not a.signup and not public.wa_role_ok(_uid,_portal) then return false; end if;
 if exists(select from public.whatsapp_links where phone_e164=_phone and user_id<>_uid)
    or exists(select from public.wa_login_numbers where number_hash=_number and uid<>_uid)
    then return false; end if;
 -- Preserve existing alert consent, the active portal and any explicit STOP.
 insert into public.whatsapp_links as w(user_id,phone_e164,verified,opted_in,last_verified_at,chat_role,chat_started_at,last_inbound_at)
 values(_uid,_phone,true,false,a.confirmed_at,_portal,a.confirmed_at,a.confirmed_at)
 on conflict(user_id) do update set verified=true,last_verified_at=a.confirmed_at,
    chat_role=coalesce(w.chat_role,_portal),
    chat_started_at=case when w.chat_role is null then a.confirmed_at else w.chat_started_at end,
    last_inbound_at=greatest(w.last_inbound_at,a.confirmed_at)
 where w.phone_e164=_phone;
 if not found then return false; end if;
 insert into public.wa_login_chat_grants values(_uid,_portal,_phone,a.confirmed_at)
 on conflict(user_id,role) do update set approved_at=excluded.approved_at,phone=excluded.phone;
 update public.wa_login_attempts set chat_consumed_at=now() where ref=_ref;
 return true;
end $$;

-- A verified login is independent of device attestation. Neither grants a second role.
create or replace function public.wa_access(_user uuid,_phone text)
returns table(scope text) language sql stable set search_path='' as $$
 select a.role from public.wa_mobile_activations a join public.whatsapp_links l on l.user_id=a.user_id and l.phone_e164=a.phone
 where a.user_id=_user and a.phone=_phone and a.paired_at is not null and l.verified and public.wa_role_ok(_user,a.role)
 union
 select g.role from public.wa_login_chat_grants g join public.whatsapp_links l on l.user_id=g.user_id and l.phone_e164=g.phone
 where g.user_id=_user and g.phone=_phone and l.verified and public.wa_role_ok(_user,g.role)
$$;
create function public.wa_remove_login_grant() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.wa_login_chat_grants where user_id=old.user_id and role=old.role::text;
 return old;
end $$;
create trigger wa_login_role_removed after delete on public.myr_user_roles for each row execute function public.wa_remove_login_grant();

-- Private Play reviewer slots are seeded by UID outside version control.
create function public.wa_play_reviewer(_role text,_email text) returns uuid language sql stable security definer set search_path='' as $$
 select u.id from public.play_review_accounts p join auth.users u on u.id=p.user_id
 where p.role=_role and lower(u.email)=lower(_email) and not public.is_admin(u.id)
 and public.wa_role_ok(u.id,p.role) and u.email_confirmed_at is not null
$$;
revoke all on function public.wa_login_connect(uuid,text,text,text,text,uuid),public.wa_access(uuid,text),public.wa_remove_login_grant(),public.wa_play_reviewer(text,text) from public,anon,authenticated;
grant execute on function public.wa_login_connect(uuid,text,text,text,text,uuid),public.wa_access(uuid,text),public.wa_play_reviewer(text,text) to service_role;
