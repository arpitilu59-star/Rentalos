-- A portal reminder confers no tenancy, PG bed, account, or session.
create table public.tenant_access_stops (
 phone text primary key, stopped_at timestamptz not null default now()
);
create table public.tenant_access_outbox (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null, tenant_id uuid not null references public.tenants(id) on delete cascade,
 phone text not null, snapshot text not null, requested_at timestamptz not null default now(),
 purpose text not null default 'owner_confirmed_tenant_requested_join_link_v1',
 stage text not null default 'queued' check(stage in ('queued','sending','sent','delivered','read','failed','unknown','cancelled')),
 provider_id text unique, updated_at timestamptz not null default now(),
 unique(owner_id,phone)
);
create index tenant_access_queue on public.tenant_access_outbox(requested_at) where stage='queued';
alter table public.tenant_access_stops enable row level security;
alter table public.tenant_access_outbox enable row level security;
revoke all on public.tenant_access_outbox, public.tenant_access_stops from public,anon,authenticated;
create view public.tenant_access_candidates as
with assigned as (
 select t.id,t.owner_id,t.name,t.tenant_user_id,r.room_number,p.name building,
 '+'||public.tenancy_phone_digits(t.phone) phone,
 encode(sha256(convert_to(jsonb_build_array(t.id,t.owner_id,t.name,t.phone,t.email,t.room_id,t.tenant_user_id,
 t.move_in_date,t.lease_end_date,r.property_id,r.room_number)::text,'UTF8')),'hex') snapshot
 from public.tenants t join public.rooms r on r.id=t.room_id and r.owner_id=t.owner_id
 join public.properties p on p.id=r.property_id and p.owner_id=t.owner_id
 where t.active and coalesce(t.move_in_date,current_date)<=(now() at time zone 'Asia/Kolkata')::date
 and (t.lease_end_date is null or t.lease_end_date>=(now() at time zone 'Asia/Kolkata')::date)
 and exists(select from public.myr_user_roles u where u.user_id=t.owner_id and u.role='landlord')
)
select a.*,
 case when a.phone is null or a.phone !~ '^\+91[6-9][0-9]{9}$' then 'invalid'
 when exists(select from public.tenant_access_stops s where s.phone=a.phone)
 or exists(select from public.pg_permissions c where c.phone=a.phone and c.withdrawn_at is not null)
 or exists(select from public.whatsapp_links w where w.phone_e164=a.phone and
    (w.user_id is distinct from a.tenant_user_id or not coalesce(w.verified and w.opted_in,false) or w.chat_started_at is null))
 or exists(select from public.whatsapp_links w where w.user_id=a.tenant_user_id and w.phone_e164 is distinct from a.phone)
 or exists(select from public.notification_prefs n where n.user_id=a.tenant_user_id and not n.account)
 then 'unavailable'
 when exists(select from public.pg_grants g where g.tenant_id=a.id and g.state not in ('joined','void')) then 'pg'
 when row_number() over(partition by a.owner_id,a.phone order by a.id)>1 then 'duplicate'
 else 'eligible' end eligibility
from assigned a;
revoke all on public.tenant_access_candidates from public,anon,authenticated;

create function public.tenant_access_invites(_actor uuid,_op text,_data jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; n int; j uuid; st text := _data->>'stage'; ref text:=_data->>'provider';
begin
 if _op in ('list','queue') then
  if not exists(select from myr_user_roles where user_id=_actor and role='landlord') then raise exception 'Denied';end if;
  if _op='queue' then
   if _data->'requested' is distinct from 'true'::jsonb or jsonb_array_length(_data->'snapshots') not between 1 and 500 then raise exception 'Permission required';end if;
   insert into tenant_access_outbox(owner_id,tenant_id,phone,snapshot)
    select _actor,c.id,c.phone,c.snapshot from tenant_access_candidates c
    where c.owner_id=_actor and c.eligibility='eligible' and (_data->'snapshots') ? c.snapshot
    order by c.phone on conflict do nothing;
   get diagnostics n=row_count;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('name',c.name,'room',c.room_number,'property',c.building,
   'suffix',right(c.phone,4),'snapshot',c.snapshot,'linked',c.tenant_user_id is not null,
   'stage',case when c.eligibility='duplicate' then 'duplicate' when o.snapshot<>c.snapshot then 'unavailable'
     else coalesce(o.stage,c.eligibility) end) order by c.building,c.room_number,c.id),'[]'::jsonb)
  into result from tenant_access_candidates c left join tenant_access_outbox o on o.owner_id=c.owner_id and o.phone=c.phone
  where c.owner_id=_actor;
  return jsonb_build_object('rows',result,'queued',coalesce(n,0));
 end if;
 if _op='stop' then
  insert into tenant_access_stops(phone) values(_data->>'phone') on conflict do nothing;
  update tenant_access_outbox set stage='cancelled',updated_at=now() where phone=_data->>'phone' and stage='queued';
 elsif _op='take' then
  update tenant_access_outbox set stage='unknown',updated_at=now() where stage='sending' and updated_at<now()-interval '5 minutes';
  update tenant_access_outbox o set stage='cancelled',updated_at=now() where stage='queued' and
    (requested_at<now()-interval '24 hours' or not exists(select from tenant_access_candidates c where c.id=o.tenant_id
    and c.owner_id=o.owner_id and c.snapshot=o.snapshot and c.eligibility='eligible'));
  select o.id into j from tenant_access_outbox o join tenant_access_candidates c
    on c.id=o.tenant_id and c.owner_id=o.owner_id and c.snapshot=o.snapshot and c.eligibility='eligible'
    left join notification_prefs n on n.user_id=c.tenant_user_id
    cross join lateral (select extract(hour from (now() at time zone 'UTC')+make_interval(mins=>coalesce(n.tz_offset_min,330))) h) local_clock
    where o.stage='queued' and (_actor is null or o.owner_id=_actor)
    and (n.quiet_start is null or n.quiet_end is null or n.quiet_start=n.quiet_end or
       case when n.quiet_start<n.quiet_end then h<n.quiet_start or h>=n.quiet_end else h>=n.quiet_end and h<n.quiet_start end)
    order by o.requested_at,o.id limit 1 for update of o skip locked;
  update tenant_access_outbox set stage='sending',updated_at=now() where id=j
   returning jsonb_build_object('job',id,'phone',phone) into result;
  return result;
 elsif _op in ('result','status') then
  if _op='status' and (ref is null or st not in ('read','delivered','failed','sent')) then return null; end if;
  update tenant_access_outbox set provider_id=coalesce(provider_id,ref),updated_at=now(),stage=case
    when stage='read' or st='read' then 'read' when stage='delivered' or st='delivered' then 'delivered'
    when stage='failed' then stage when st='unknown' and stage='sent' then stage else st end
  where (id=(_data->>'job')::uuid or provider_id=ref) and (provider_id is null or provider_id=ref)
    and stage not in ('queued','cancelled');
 else raise exception 'Unknown operation'; end if;
 return null;
end $$;
revoke all on function public.tenant_access_invites(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.tenant_access_invites(uuid,text,jsonb) to service_role;
