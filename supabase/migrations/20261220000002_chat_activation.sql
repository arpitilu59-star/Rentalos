-- Customer-initiated chat and optional outbound notifications have separate grants.
create table public.wa_mobile_challenges (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('tenant','landlord')),
  nonce_hash text not null unique, phone text not null,
  expires_at timestamptz not null, issued_at timestamptz not null default now()
);
create table public.wa_mobile_activations (
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('tenant','landlord')),
  challenge_id uuid unique not null, phone text not null, key_digest text not null,
  package_name text not null, version_code int not null, verified_at timestamptz not null default now(),
  paired_at timestamptz, primary key(user_id,role)
);
alter table public.whatsapp_links add column chat_role text check(chat_role in ('tenant','landlord')),
  add column chat_started_at timestamptz, add column last_inbound_at timestamptz,
  add column chat_context jsonb, add column context_at timestamptz;
alter table public.wa_mobile_challenges enable row level security;
alter table public.wa_mobile_activations enable row level security;
revoke all on public.wa_mobile_challenges, public.wa_mobile_activations from public,anon,authenticated;
grant select,insert,update,delete on public.wa_mobile_challenges,public.wa_mobile_activations to service_role;

create function public.wa_role_ok(_user uuid,_role text) returns boolean language sql stable set search_path='' as $$
  select exists(select from auth.users where id=_user and deleted_at is null and (banned_until is null or banned_until<now())
    and (email_confirmed_at is not null or phone_confirmed_at is not null))
  and exists(select from public.myr_user_roles where user_id=_user and role::text=_role and _role in ('tenant','landlord'))
$$;
create function public.wa_begin_activation(_user uuid,_role text,_phone text,_nonce text)
returns boolean language plpgsql set search_path='' as $$
begin
 if not public.wa_role_ok(_user,_role) or exists(select from public.whatsapp_links where user_id=_user and verified and phone_e164<>_phone) then return false; end if;
 insert into public.wa_mobile_challenges as c(user_id,role,phone,nonce_hash,expires_at)
 values(_user,_role,_phone,_nonce,now()+interval '3 minutes')
 on conflict(user_id) do update set role=_role,phone=_phone,nonce_hash=_nonce,issued_at=now(),expires_at=excluded.expires_at
 where c.issued_at < now()-interval '30 seconds';
 return found;
end $$;

create function public.wa_pair_device(_user uuid,_phone text,_id uuid,_role text,_key text)
returns boolean language plpgsql set search_path='' as $$
begin
 if not public.wa_role_ok(_user,_role) or _key !~ '^[0-9a-f]{64}$' then return false; end if;
 if exists(select from public.whatsapp_links where user_id=_user and verified and phone_e164<>_phone) then return false; end if;
 if not public.start_whatsapp_profile_challenge(_user,_phone,_id,'awaiting-chat') then return false; end if;
 insert into public.wa_mobile_activations(user_id,role,phone,key_digest,challenge_id,package_name,version_code)
 values(_user,_role,_phone,_key,_id,case when _role='tenant' then 'in.rentalos.app' else 'in.rentalos.rentdesk' end,14)
 on conflict(user_id,role) do update set phone=_phone,key_digest=_key,challenge_id=_id,version_code=excluded.version_code,verified_at=now(),paired_at=null;
 return true;
end $$;

create function public.wa_confirm_device(_user uuid,_id uuid,_hash text)
returns text language plpgsql set search_path='' as $$
declare a public.wa_mobile_activations%rowtype; r text;
begin
 select * into a from public.wa_mobile_activations where user_id=_user and challenge_id=_id and paired_at is null
   and verified_at>now()-interval '10 minutes' for update;
 if not found or not public.wa_role_ok(_user,a.role) then return 'expired'; end if;
 r:=public.confirm_whatsapp_profile_challenge(_user,_id,_hash);
 if r='verified' then
   update public.wa_mobile_activations set paired_at=now() where challenge_id=_id;
   update public.whatsapp_links set chat_role=a.role,chat_started_at=null,chat_context=null,context_at=null,last_inbound_at=now()
     where user_id=_user and phone_e164=a.phone and verified;
   if not found then raise exception 'Activation mismatch'; end if;
   update public.partner_chat_actions set consumed_at=now() where user_id=_user and consumed_at is null;
 end if;
 return r;
end $$;

create function public.wa_access(_user uuid,_phone text)
returns table(scope text) language sql stable set search_path='' as $$
 select a.role from public.wa_mobile_activations a join public.whatsapp_links l on l.user_id=a.user_id and l.phone_e164=a.phone
 where a.user_id=_user and a.phone=_phone and a.paired_at is not null and l.verified and public.wa_role_ok(_user,a.role)
$$;

create function public.wa_drop_access() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.wa_mobile_challenges where user_id=old.user_id;
 delete from public.wa_mobile_activations where user_id=old.user_id;
 update public.partner_chat_actions set consumed_at=now() where user_id=old.user_id and consumed_at is null;
 update public.whatsapp_profile_challenges set code_hash=null where user_id=old.user_id;
 return old;
end $$;
create trigger wa_revoke after delete on public.whatsapp_links for each row execute function public.wa_drop_access();

create function public.wa_balance(_user uuid,_role text,_room uuid default null,_month date default null,_late boolean default false)
returns table(unpaid bigint,remaining numeric,oldest date,late bigint) language sql stable set search_path='' as $$
 select count(*),coalesce(sum(round(b.total_amount::numeric - coalesce(b.amount_paid,0)::numeric,2)),0),
   min(b.due_date)::date,count(*) filter(where b.due_date < (now() at time zone 'Asia/Kolkata')::date)
 from public.bills b
 where b.archived=false and b.status in ('pending','partial','overdue')
   and (_month is null or (b.due_date>=_month and b.due_date<(_month+interval '1 month')::date))
   and (not _late or b.due_date<(now() at time zone 'Asia/Kolkata')::date)
   and b.total_amount>coalesce(b.amount_paid,0) and (_room is null or b.room_id=_room)
   and ((_role='landlord' and b.owner_id=_user) or (_role='tenant' and exists(
     select 1 from public.tenants t where t.id=b.tenant_id and t.tenant_user_id=_user and t.active)))
$$;

revoke all on function public.wa_begin_activation(uuid,text,text,text),public.wa_pair_device(uuid,text,uuid,text,text),
 public.wa_confirm_device(uuid,uuid,text),public.wa_role_ok(uuid,text),public.wa_access(uuid,text),public.wa_balance(uuid,text,uuid,date,boolean),public.wa_drop_access()
 from public,anon,authenticated;
grant execute on function public.wa_begin_activation(uuid,text,text,text),public.wa_pair_device(uuid,text,uuid,text,text),
 public.wa_confirm_device(uuid,uuid,text),public.wa_role_ok(uuid,text),public.wa_access(uuid,text),public.wa_balance(uuid,text,uuid,date,boolean)
 to service_role;

create function public.wa_collection(_user uuid,_room uuid,_month date) returns numeric
language sql stable set search_path='' as $$
 select coalesce(sum(round(p.amount::numeric,2)),0) from public.payments p
 join public.bills b on b.id=p.bill_id and b.owner_id=p.owner_id
 where p.owner_id=_user and p.verification_status='verified'
   and p.paid_on>=_month and p.paid_on<(_month+interval '1 month')::date
   and (_room is null or b.room_id=_room)
$$;
revoke all on function public.wa_collection(uuid,uuid,date) from public,anon,authenticated;
grant execute on function public.wa_collection(uuid,uuid,date) to service_role;
create function public.wa_suspend() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (old.chat_role is distinct from new.chat_role) or (old.chat_started_at is not null and new.chat_started_at is null) then
  new.chat_context=null;new.context_at=null;
  update public.partner_chat_actions set consumed_at=now() where user_id=old.user_id and consumed_at is null;
 end if;
 return new;
end $$;
revoke all on function public.wa_suspend() from public,anon,authenticated;
create trigger wa_suspend before update of chat_role,chat_started_at on public.whatsapp_links for each row execute function public.wa_suspend();

-- Never reactivate a previous chat just because a role is added back later.
create function public.wa_role_removed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.wa_mobile_activations where user_id=old.user_id and role=old.role::text;
 update public.whatsapp_links set chat_started_at=null,chat_role=null,opted_in=false
 where user_id=old.user_id and chat_role=old.role::text;
 return old;
end $$;
revoke all on function public.wa_role_removed() from public,anon,authenticated;
create trigger wa_role_removed after delete on public.myr_user_roles for each row execute function public.wa_role_removed();

-- Short-lived choices and explicit confirmation previews. Keep these away from profile reads.
create table public.wa_chat_flows(
 user_id uuid not null references auth.users on delete cascade,
 role text not null check(role in ('tenant','landlord')), kind text not null,
 state jsonb not null, version uuid not null default gen_random_uuid(),
 expires_at timestamptz not null, primary key(user_id,role,kind)
);
alter table public.wa_chat_flows enable row level security;
revoke all on public.wa_chat_flows from public,anon,authenticated;
grant select,insert,update,delete on public.wa_chat_flows to service_role;
create function public.wa_clear_flows() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
   delete from public.wa_chat_flows where user_id=old.user_id;
 elsif old.chat_role is distinct from new.chat_role or new.chat_started_at is null then
   delete from public.wa_chat_flows where user_id=old.user_id and (kind<>'draft' or new.chat_started_at is null);
 end if;
 return null;
end $$;
revoke all on function public.wa_clear_flows() from public,anon,authenticated;
create trigger wa_clear_flows after update of chat_started_at,chat_role or delete on public.whatsapp_links for each row execute function public.wa_clear_flows();

-- Late read/sent status webhooks must never demote a more recent delivery state.
create function public.wa_monotonic_status() returns trigger language plpgsql set search_path='' as $$
begin
 if old.direction='outbound' and (old.status='read' or (old.status='delivered' and new.status<>'read') or (old.status='failed' and new.status='sent')) then return old; end if;
 return new;
end $$;
create trigger wa_order_status before update of status on public.whatsapp_messages for each row execute function public.wa_monotonic_status();

-- START is valid only after the signed message arrived from the exact requested
-- WhatsApp number. A plain START must never claim an unpresented app challenge.
alter table public.whatsapp_profile_challenges add column chat_presented_at timestamptz;
create function public.wa_start_from_chat(_phone text,_sent timestamptz,_message text)
returns text language plpgsql set search_path='' as $$
declare c public.whatsapp_profile_challenges%rowtype; result text; granted text;
begin
 if _sent is null or _sent < now()-interval '10 minutes' or _sent>now()+interval '2 minutes' or _message is null then return 'none'; end if;
 perform pg_advisory_xact_lock(hashtextextended(_phone,9242));
 if (select count(*) from public.whatsapp_profile_challenges where phone=_phone and code_hash like 'chat:%'
   and sent_at>now()-interval '10 minutes' and chat_presented_at is not null)>1 then return 'ambiguous';end if;
 select * into c from public.whatsapp_profile_challenges where phone=_phone and code_hash like 'chat:%'
   and chat_presented_at is not null and chat_presented_at<=_sent and chat_presented_at>=sent_at-interval '2 seconds'
   and sent_at>now()-interval '10 minutes' and attempts<5;
 if not found then return 'none';end if;
 insert into public.whatsapp_messages(user_id,direction,event_type,provider_message_id,status)
   values(c.user_id,'inbound','inbound:pair_start',_message,'received') on conflict do nothing;
 if not found then return 'duplicate';end if;
 result:=public.wa_confirm_device(c.user_id,c.challenge_id,c.code_hash);
 if result<>'verified' then return result;end if;
 update public.whatsapp_links set chat_started_at=now(),last_inbound_at=now()
   where user_id=c.user_id and phone_e164=_phone and verified returning chat_role into granted;
 return granted;
end $$;
revoke all on function public.wa_start_from_chat(text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.wa_start_from_chat(text,timestamptz,text) to service_role;
