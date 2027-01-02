-- Only a service-side challenge can grant access to this particular Auth session.
create table public.admin_login_proofs(
 sid uuid primary key references auth.sessions(id) on delete cascade,
 uid uuid not null references auth.users(id) on delete cascade,
 sent_at timestamptz, code_hash text, delivered boolean not null default false,
 attempts int not null default 0, email_at timestamptz, totp_at timestamptz,
 valid_until timestamptz, totp_hash text
);
create index admin_proof_uid on public.admin_login_proofs(uid,sent_at);
alter table public.admin_login_proofs enable row level security;
revoke all on public.admin_login_proofs,public.admin_otp_codes,public.admin_trusted_devices,public.admin_security from public,anon,authenticated;
grant select,insert,update on public.admin_security to service_role;

create function public.admin_session_ok(_uid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select case when auth.role()='service_role' or (auth.uid() is null and auth.role() is null) then true
 else auth.uid()=_uid and exists(
 select from public.admin_login_proofs p where p.uid=_uid and p.sid=(auth.jwt()->>'session_id')::uuid
 and p.valid_until>now() and p.email_at is not null and (p.totp_at is not null or not exists(
 select from public.admin_security s where s.user_id=_uid and s.totp_enabled))) end
$$;
create or replace function public.is_admin(_uid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.admin_users where user_id=_uid and active) and public.admin_session_ok(_uid)
$$;
create or replace function public.is_root_owner(_uid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.admin_users where user_id=_uid and role='root_owner' and active) and public.admin_session_ok(_uid)
$$;

create table public.admin_login_limits(
 uid uuid primary key references auth.users(id) on delete cascade,
 sent_at timestamptz, first_at timestamptz, sends int default 0,
 last_totp text, totp_at timestamptz
);
alter table public.admin_login_limits enable row level security;
revoke all on public.admin_login_limits from public,anon,authenticated;
create function public.admin_login_gate(_uid uuid,_sid uuid,_op text,_hash text default null,_valid boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare p public.admin_login_proofs; l public.admin_login_limits; otp boolean; state text;
begin
 if not exists(select from public.admin_users where user_id=_uid and active)
 or not exists(select from auth.sessions s join auth.users u on u.id=s.user_id where s.id=_sid and s.user_id=_uid
 and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 and (s.not_after is null or s.not_after>now())) then return 'denied'; end if;
 perform pg_advisory_xact_lock(hashtextextended(_uid::text,10046));
 select exists(select from public.admin_security where user_id=_uid and totp_enabled) into otp;
 select * into p from public.admin_login_proofs where sid=_sid and uid=_uid for update;
 if p.valid_until>now() and p.email_at is not null and (not otp or p.totp_at is not null) then return 'verified'; end if;
 select * into l from public.admin_login_limits where uid=_uid for update;
 state:=case when p.email_at>now()-interval '10 minutes' and otp then 'totp'
  when p.delivered and p.sent_at>now()-interval '10 minutes' and p.code_hash is not null then 'email' else 'request' end;
 if _op='status' then return state; end if;
 if _op='send' then
   if state='totp' then return state; end if;
   if _hash is null or l.sent_at>now()-interval '60 seconds' or (l.first_at>now()-interval '1 hour' and l.sends>=5) then return 'limited';end if;
   insert into public.admin_login_limits(uid,sent_at,first_at,sends) values(_uid,now(),now(),1)
     on conflict(uid) do update set sent_at=now(),
      first_at=case when l.first_at>now()-interval '1 hour' then l.first_at else now() end,
      sends=case when l.first_at>now()-interval '1 hour' then l.sends+1 else 1 end;
   insert into public.admin_login_proofs(sid,uid,sent_at,code_hash) values(_sid,_uid,now(),_hash)
     on conflict (sid) do update set sent_at=now(),code_hash=_hash,delivered=false,attempts=0,email_at=null,totp_at=null,valid_until=null;
   return 'send';
 end if;
 if _op='delivered' and p.code_hash=_hash and p.sent_at>now()-interval '10 minutes' then
  update public.admin_login_proofs set delivered=true where sid=_sid;
  return 'email';
 end if;
 if p.attempts>=5 then return 'locked';end if;
 if state='email' and _op='email' then
   if p.code_hash=_hash then
     update public.admin_login_proofs set email_at=now(),code_hash=null,valid_until=case when not otp then now()+interval '8 hours' end where sid=_sid;
     return case when otp then 'totp' else 'verified' end;
   end if;
 elsif state='totp' and _op='totp' then
   if _valid and _hash is not null and (l.last_totp is distinct from _hash or l.totp_at<now()-interval '90 seconds') then
     update public.admin_login_limits set last_totp=_hash,totp_at=now() where uid=_uid;
     update public.admin_login_proofs set totp_at=now(),valid_until=now()+interval '8 hours' where sid=_sid;
     return 'verified';
   end if;
 else return 'expired'; end if;
 update public.admin_login_proofs set attempts=attempts+1 where sid=_sid;
 return 'invalid';
end $$;
revoke all on function public.admin_login_gate(uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_login_gate(uuid,uuid,text,text,boolean) to service_role;
