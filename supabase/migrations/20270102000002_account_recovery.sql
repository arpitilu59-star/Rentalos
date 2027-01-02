-- A voluntary grace period. No off-platform copy of user credentials or documents.
create table public.account_closures(
 uid uuid primary key references auth.users(id) on delete cascade,
 purge_at timestamptz not null default now()+interval '60 days',
 ban_stamp timestamptz not null, address_hash text not null,
 token_hash text unique, token_expiry timestamptz,
 failed_at timestamptz
);
create table public.account_support_log(
 id uuid primary key, staff uuid, recipient uuid, kind text not null,
 created_at timestamptz not null default now(), accepted boolean default false
);
alter table public.account_closures enable row level security;
alter table public.account_support_log enable row level security;
revoke all on public.account_closures,public.account_support_log from public,anon,authenticated;
grant select,update on public.account_support_log to service_role;

create function public.schedule_closure(_uid uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare stamp timestamptz:=now()+interval '100 years'; addr text;
begin
 select lower(email) into addr from auth.users where id=_uid and email_confirmed_at is not null and deleted_at is null
   and (banned_until is null or banned_until<=now()) for update;
 if not found or addr is null or public.is_admin(_uid) then return false; end if;
 insert into public.account_closures(uid,ban_stamp,address_hash) values(_uid,stamp,encode(sha256(convert_to(addr,'UTF8')),'hex'));
 update auth.users set banned_until=stamp where id=_uid;
 delete from auth.sessions where user_id=_uid;
 delete from public.push_tokens where user_id=_uid;
 perform public.unlink_whatsapp_profile(_uid);
 return true;
end $$;

-- Resolve only an exact registered address. No support agent receives the recovery link.
create function public.reserve_account_mail(_staff uuid,_email text,_kind text,_id uuid,_digest text)
returns text language plpgsql security definer set search_path='' as $$
declare target uuid; addr text;
begin
 if _kind not in ('reply','recover') or not exists(select from public.admin_users
   where user_id=_staff and active and role::text in ('root_owner','full_admin','support_admin')) then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('account_support',722));
 select id,email into target,addr from auth.users where lower(email)=lower(_email) and email_confirmed_at is not null
   and deleted_at is null and is_sso_user is not true;
 if not found or (select count(*) from public.account_support_log where staff=_staff and created_at>now()-interval '1 hour')>=40
    or exists(select from public.account_support_log where recipient=target and created_at>now()-interval '1 minute') then return null; end if;
 if _kind='recover' then
   if _digest is null or _digest !~ '^[a-f0-9]{64}$' then return null; end if;
   update public.account_closures set token_hash=_digest,token_expiry=least(purge_at,now()+interval '20 minutes')
   where uid=target and purge_at>now() and address_hash=encode(sha256(convert_to(lower(addr),'UTF8')),'hex');
   if not found then return null; end if;
 end if;
 insert into public.account_support_log(id,staff,recipient,kind) values(_id,_staff,target,_kind);
 return addr;
end $$;

create function public.restore_closure(_digest text)
returns boolean language plpgsql security definer set search_path='' as $$
declare rec public.account_closures;
begin
 select * into rec from public.account_closures where token_hash=_digest and token_expiry>now() and purge_at>now() for update;
 if not found or public.is_admin(rec.uid) then return false; end if;
 update auth.users set banned_until=null where id=rec.uid and banned_until=rec.ban_stamp and deleted_at is null
 and email_confirmed_at is not null and encode(sha256(convert_to(lower(email),'UTF8')),'hex')=rec.address_hash;
 if not found then return false; end if;
 delete from public.account_closures where uid=rec.uid;
 return true;
end $$;
create function public.purge_closed_accounts()
returns void language plpgsql security definer set search_path='' as $$
declare rec public.account_closures;
begin
 for rec in select * from public.account_closures where purge_at<=now() order by failed_at nulls first,purge_at limit 25 for update skip locked loop
  begin
   delete from auth.users where id=rec.uid and banned_until=rec.ban_stamp and not public.is_admin(rec.uid);
   if not found then update public.account_closures set failed_at=now() where uid=rec.uid; end if;
  exception when others then
   update public.account_closures set failed_at=now() where uid=rec.uid;
   raise warning 'Scheduled account deletion needs attention, SQLSTATE %',sqlstate;
  end;
 end loop;
 delete from public.account_support_log where created_at<now()-interval '180 days';
end $$;
revoke all on function public.schedule_closure(uuid),public.reserve_account_mail(uuid,text,text,uuid,text),
 public.restore_closure(text),public.purge_closed_accounts() from public,anon,authenticated;
grant execute on function public.schedule_closure(uuid),public.reserve_account_mail(uuid,text,text,uuid,text),
 public.restore_closure(text) to service_role;
select cron.schedule('rentalos-expire-account-grace','17 * * * *','select public.purge_closed_accounts()');
