-- Verification challenges are server-only. The previously verified number remains
-- linked until a challenge for its replacement succeeds.
create table public.whatsapp_profile_challenges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null,
  challenge_id uuid not null,
  code_hash text,
  sent_at timestamptz not null,
  window_started_at timestamptz not null,
  send_count integer not null,
  attempts integer not null
);
alter table public.whatsapp_profile_challenges enable row level security;
revoke all on public.whatsapp_profile_challenges from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_profile_challenges to service_role;

create function public.start_whatsapp_profile_challenge(_user uuid, _phone text, _id uuid, _hash text)
returns boolean language plpgsql set search_path = '' as $$
begin
  insert into public.whatsapp_profile_challenges as c
    (user_id, phone, challenge_id, code_hash, sent_at, window_started_at, send_count, attempts)
  values (_user, _phone, _id, _hash, now(), now(), 1, 0)
  on conflict(user_id) do update set
    phone=excluded.phone, challenge_id=excluded.challenge_id, code_hash=excluded.code_hash,
    sent_at=now(), attempts=0,
    send_count=case when c.window_started_at <= now()-interval '1 hour' then 1 else c.send_count+1 end,
    window_started_at=case when c.window_started_at <= now()-interval '1 hour' then now() else c.window_started_at end
  where c.sent_at <= now()-interval '1 minute'
    and (c.send_count < 5 or c.window_started_at <= now()-interval '1 hour');
  return found;
end $$;

create function public.confirm_whatsapp_profile_challenge(_user uuid, _id uuid, _hash text)
returns text language plpgsql set search_path = '' as $$
declare c public.whatsapp_profile_challenges%rowtype;
begin
  select * into c from public.whatsapp_profile_challenges where user_id=_user for update;
  if not found or c.challenge_id<>_id or c.code_hash is null or c.attempts>=5
      or c.sent_at <= now()-interval '10 minutes' then return 'expired'; end if;
  if c.code_hash<>_hash then
    update public.whatsapp_profile_challenges set attempts=attempts+1 where user_id=_user;
    return 'incorrect';
  end if;
  update public.whatsapp_profile_challenges set code_hash=null where user_id=_user;
  begin
    delete from public.whatsapp_links where phone_e164=c.phone and user_id<>_user and not verified;
    insert into public.whatsapp_links as link (user_id,phone_e164,verified,opted_in,last_verified_at)
    values (_user,c.phone,true,false,now()) on conflict(user_id) do update set
        phone_e164=excluded.phone_e164, verified=true, last_verified_at=now(),
        opted_in=link.verified and link.phone_e164=excluded.phone_e164 and link.opted_in;
  exception when unique_violation then return 'claimed';
  end;
  return 'verified';
end $$;

revoke all on function public.start_whatsapp_profile_challenge(uuid,text,uuid,text),
  public.confirm_whatsapp_profile_challenge(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.start_whatsapp_profile_challenge(uuid,text,uuid,text),
  public.confirm_whatsapp_profile_challenge(uuid,uuid,text) to service_role;

-- Register only after storage succeeded. A review that won the race cannot be overwritten.
create function public.unlink_whatsapp_profile(_user uuid)
returns void language plpgsql set search_path = '' as $$
begin
  update public.whatsapp_profile_challenges set code_hash=null where user_id=_user;
  delete from public.whatsapp_links where user_id=_user;
end $$;
revoke all on function public.unlink_whatsapp_profile(uuid) from public, anon, authenticated;
grant execute on function public.unlink_whatsapp_profile(uuid) to service_role;

create function public.register_tenant_document(_user uuid, _type text, _path text)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(_user::text, 0));
  if split_part(_path,'/',1)<>_user::text then raise exception 'Invalid upload.'; end if;
  if exists(select 1 from public.tenant_documents where user_id=_user and doc_type=_type and status='verified')
    then raise exception 'This document is already verified.'; end if;
  if (select count(*) from public.tenant_documents where user_id=_user and status='pending')>=6
    then raise exception 'Six documents are already waiting for review.'; end if;
  if exists(select 1 from public.tenant_documents where user_id=_user and doc_type=_type and status='pending')
    then raise exception 'This document is waiting for review.'; end if;
  insert into public.tenant_documents(user_id,doc_type,storage_path) values(_user,_type,_path);
end $$;
revoke all on function public.register_tenant_document(uuid,text,text) from public, anon, authenticated;
grant execute on function public.register_tenant_document(uuid,text,text) to service_role;

create or replace function public.tenant_verified(_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.tenant_documents where user_id=_uid and status='verified' and doc_type<>'photo');
$$;
