-- A contact match offers an existing tenancy to its landlord for approval.
create function public.tenancy_phone_digits(value text) returns text
language sql immutable strict set search_path = '' as $$
  select case when digits ~ '^[0-9]{10}$' then '91' || digits
              when digits ~ '^[1-9][0-9]{7,14}$' then digits end
  from (select regexp_replace(value,'[[:space:]()+.-]','','g') digits) n
$$;

create table public.tenant_account_matches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  candidate_id uuid not null references auth.users(id) on delete cascade,
  owner_id uuid not null,
  room_id uuid not null,
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  created_at timestamptz not null default now(),
  unique (tenant_id,candidate_id,owner_id,room_id)
);
alter table public.tenant_account_matches enable row level security;
revoke all on public.tenant_account_matches from public, anon, authenticated;
create index tenant_account_match_owner on public.tenant_account_matches(owner_id) where status='pending';
create index tenants_unlinked_email on public.tenants(lower(btrim(email))) where active and tenant_user_id is null;

-- The account email must be confirmed. Phone proof comes from Auth or the verified WhatsApp flow.
create view public.eligible_tenant_accounts as
select t.id tenant_id,t.room_id,t.owner_id,u.id candidate_id
from public.tenants t
join public.rooms r on r.id=t.room_id and r.owner_id=t.owner_id
join auth.users u on lower(btrim(u.email))=lower(btrim(t.email)) and u.email_confirmed_at is not null
left join public.whatsapp_links w on w.user_id=u.id and w.verified
where t.active and t.tenant_user_id is null and u.id<>t.owner_id and t.email<>''
and (public.tenancy_phone_digits(t.phone)=case when u.phone_confirmed_at is not null then public.tenancy_phone_digits(u.phone) end
     or public.tenancy_phone_digits(t.phone)=public.tenancy_phone_digits(w.phone_e164));
revoke all on public.eligible_tenant_accounts from public,anon,authenticated;

create function public.queue_tenant_account_matches(_user uuid,_tenant uuid) returns void
language plpgsql security definer set search_path='' as $$
declare m record;
begin
  for m in
    insert into public.tenant_account_matches(tenant_id,candidate_id,owner_id,room_id)
    select tenant_id,candidate_id,owner_id,room_id from public.eligible_tenant_accounts
    where (_user is null or candidate_id=_user) and (_tenant is null or tenant_id=_tenant)
    on conflict do nothing returning owner_id,tenant_id
  loop
    perform public.notify_user(m.owner_id,'tenant_account_match','Confirm your tenant’s account',
      'A verified email and phone match a tenant you added. Review the account in Tenants.','/tenants');
  end loop;
end $$;
revoke all on function public.queue_tenant_account_matches(uuid,uuid) from public,anon,authenticated;

create function public.refresh_tenant_account_matches() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='tenants' then
    perform public.queue_tenant_account_matches(null,new.id);
  elsif tg_table_name='whatsapp_links' then
    if new.verified then perform public.queue_tenant_account_matches(new.user_id,null); end if;
  else
    if new.email_confirmed_at is not null then perform public.queue_tenant_account_matches(new.id,null); end if;
  end if;
  return new;
end $$;
revoke all on function public.refresh_tenant_account_matches() from public, anon, authenticated;
create trigger match_registered_tenant after insert or update of phone,email,active,room_id,owner_id on public.tenants
for each row when (new.active and new.tenant_user_id is null) execute function public.refresh_tenant_account_matches();
create trigger match_registered_account after insert or update of email,email_confirmed_at,phone,phone_confirmed_at on auth.users
for each row execute function public.refresh_tenant_account_matches();
create trigger match_verified_whatsapp after insert or update of verified,phone_e164 on public.whatsapp_links
for each row execute function public.refresh_tenant_account_matches();

create function public.list_tenant_account_matches() returns table(
  id uuid,tenant_name text,room_number text,tenant_email text,tenant_phone text)
language sql stable security definer set search_path='' as $$
 select m.id,t.name,r.room_number::text,t.email,t.phone
 from public.tenant_account_matches m
 join public.eligible_tenant_accounts e using(tenant_id,candidate_id,owner_id,room_id)
 join public.tenants t on t.id=m.tenant_id join public.rooms r on r.id=m.room_id
 where m.owner_id=auth.uid() and m.status='pending' order by m.created_at,m.id
$$;
revoke all on function public.list_tenant_account_matches() from public,anon;
grant execute on function public.list_tenant_account_matches() to authenticated;

create function public.decide_tenant_account_match(_match uuid,_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m public.tenant_account_matches;
begin
  if auth.uid() is null or _approve is null then raise exception 'Sign in to review a tenant.'; end if;
  select * into m from public.tenant_account_matches where id=_match and owner_id=auth.uid() for update;
  if not found then raise exception 'Tenant match unavailable.'; end if;
  if m.status=(case when _approve then 'approved' else 'declined' end) then return; end if;
  if m.status<>'pending' then raise exception 'This request was already reviewed.'; end if;
  perform 1 from public.tenants where id=m.tenant_id for update;
  if not exists(select 1 from public.eligible_tenant_accounts e where
      (e.tenant_id,e.candidate_id,e.room_id,e.owner_id)=(m.tenant_id,m.candidate_id,m.room_id,m.owner_id))
  then raise exception 'Tenant or verified contact details have changed.'; end if;
  if _approve then
    update public.tenants set tenant_user_id=m.candidate_id where id=m.tenant_id and tenant_user_id is null;
    perform public.notify_user(m.candidate_id,'tenant_account_linked','Your room is linked',
      'Your landlord confirmed your account. Open your tenant portal to see your room.','/tenant');
  end if;
  update public.tenant_account_matches set status=case when _approve then 'approved' else 'declined' end where id=_match;
end $$;
revoke all on function public.decide_tenant_account_match(uuid,boolean) from public,anon;
grant execute on function public.decide_tenant_account_match(uuid,boolean) to authenticated;

select public.queue_tenant_account_matches(null,null);
