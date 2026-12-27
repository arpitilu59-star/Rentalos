-- Local until explicitly reviewed. The only occupancy ledger remains public.tenants.
create table public.pg_beds(
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms on delete cascade,
 label text not null check(length(label) between 1 and 32), unique(room_id,label)
);
create table public.pg_permissions(
 id uuid primary key default gen_random_uuid(), property_id uuid not null references public.properties on delete cascade,
 phone text not null,actor uuid not null,recorded_at timestamptz not null default now(),
 purpose text not null default 'pg_join_only', wording text not null default 'I agree to receive my PG joining link from RentalOS on this WhatsApp number. I can withdraw permission at any time.',
 version text not null default 'v1', source text not null check(source in ('reception','admission')),
 evidence text not null, withdrawn_at timestamptz, withdrawal text
);
create unique index pg_one_permission on public.pg_permissions(property_id,phone) where withdrawn_at is null;
create table public.pg_batches(
 id uuid primary key default gen_random_uuid(),property_id uuid not null references public.properties on delete cascade,
 actor uuid not null, approved_at timestamptz not null default now(), fingerprint text not null,unique(property_id,fingerprint)
);
create table public.pg_grants(
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants on delete cascade,
 bed_id uuid not null references public.pg_beds on delete cascade, batch_id uuid not null references public.pg_batches on delete cascade,
 phone text not null, revision int not null default 1,created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '72 hours', digest text unique,
 state text not null default 'pending' check(state in ('pending','joined','wrong','disputed','void')),
 renew_requested boolean not null default false,bound_user uuid, accepted_at timestamptz, unique(tenant_id)
);
create unique index pg_allocated on public.pg_grants(bed_id) where state<>'void';
create index pg_lookup on public.pg_grants(phone,state);
create table public.pg_outbox(
 id uuid primary key default gen_random_uuid(), grant_id uuid not null references public.pg_grants on delete cascade,
 revision int not null, permission_id uuid not null references public.pg_permissions,
 provider_id text unique, stage text not null default 'queued',attempts int not null default 0,
 due_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(grant_id,revision)
);
create index pg_queue on public.pg_outbox(stage,due_at);
create table public.pg_events(event_key text primary key,created_at timestamptz not null default now());
do $$ declare tab text; begin
 foreach tab in array array['pg_beds','pg_permissions','pg_batches','pg_grants','pg_outbox','pg_events'] loop
   execute format('alter table public.%I enable row level security',tab);
   execute format('revoke all on public.%I from public, anon, authenticated',tab);
 end loop;
end $$;

-- Fail closed on a corrected or moved resident. A joined historical tenant remains a separate record.
create function public.pg_invalidate() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='tenants' then
   update pg_grants set state='void',digest=null,revision=revision+1 where tenant_id=old.id and state<>'void';
 else
   update pg_grants set state='void',digest=null,revision=revision+1 where state<>'void' and bed_id in(select id from pg_beds where room_id=old.id);
 end if;
 update pg_outbox o set stage='cancelled',updated_at=now() from pg_grants g where g.id=o.grant_id and g.state='void' and o.stage in ('queued','sending');
 return new;
end $$;
create trigger pg_resident_edit after update on public.tenants for each row when
 ((old.active,old.room_id,old.name,old.phone,old.owner_id,old.move_in_date,old.lease_end_date,old.email)
 is distinct from (new.active,new.room_id,new.name,new.phone,new.owner_id,new.move_in_date,new.lease_end_date,new.email)
 or (old.tenant_user_id is distinct from new.tenant_user_id and old.tenant_user_id is not null))
 execute function public.pg_invalidate();
create trigger pg_room_edit after update on public.rooms for each row when
 ((old.property_id,old.owner_id,old.room_number,old.occupant_type) is distinct from (new.property_id,new.owner_id,new.room_number,new.occupant_type))
 execute function public.pg_invalidate();

-- Includes active residents only. No data is granted to an account on a name/phone match alone.
create view public.pg_targets as
 select g.id,g.phone,g.revision,g.state,g.expires_at,g.tenant_id,g.bound_user,r.property_id,r.owner_id,
        r.room_number,b.label,t.name,p.name as property_name,t.tenant_user_id,t.move_in_date,g.renew_requested
 from pg_grants g join pg_beds b on b.id=g.bed_id join rooms r on r.id=b.room_id
 join properties p on p.id=r.property_id and p.owner_id=r.owner_id
 join tenants t on t.id=g.tenant_id and t.room_id=r.id and t.owner_id=r.owner_id
 join pg_batches h on h.id=g.batch_id and h.property_id=p.id and h.actor=p.owner_id
 where t.active and p.property_type='pg' and t.phone=g.phone and g.state<>'void'
 and (t.lease_end_date is null or t.lease_end_date>=current_date);
revoke all on public.pg_targets from public,anon,authenticated;

create function public.pg_enqueue(_property uuid, _phone text default null,_batch uuid default null)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n int;
begin
 insert into pg_outbox(grant_id,revision,permission_id)
 select t.id,t.revision,c.id from pg_targets t join pg_permissions c on c.property_id=t.property_id and c.phone=t.phone
 join pg_grants g on g.id=t.id
 where t.property_id=_property and (_phone is null or t.phone=_phone) and (_batch is null or g.batch_id=_batch)
 and c.withdrawn_at is null and t.state='pending' and t.expires_at>now() and t.tenant_user_id is null
 and not exists(select 1 from pg_outbox o where o.grant_id=t.id and o.stage='unknown')
 on conflict do nothing;
 get diagnostics n=row_count;
 return n;
end $$;

-- Service-only actor comes from a validated bearer session. Never forward a client-supplied operation.
create function public.pg_manage(_actor uuid,_op text,_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 prop uuid:=(_data->>'property')::uuid; plan jsonb; rec record; rid uuid; cap int; labels text[];
 bid uuid; tid uuid; result jsonb; marker text; n int:=0; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if not exists(select 1 from myr_user_roles where user_id=_actor and role='landlord') then raise exception 'Denied';end if;
 perform 1 from properties where id=prop and owner_id=_actor and property_type='pg' for update;
 if not found then raise exception 'Denied';end if;
 if _op='progress' then
   return jsonb_build_object('rooms',coalesce((select jsonb_agg(jsonb_build_object('room',r.room_number,'capacity',r.capacity,
   'beds',(select array_agg(b.label order by b.label) from pg_beds b where b.room_id=r.id),
   'occupied',(select count(*) from tenants t where t.room_id=r.id and active)) order by r.room_number)
   from rooms r where property_id=prop and owner_id=_actor),'[]'),
   'people',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'mobile','••••'||right(t.phone,4),
    'room',t.room_number,'bed',t.label,'status',case when t.state='joined' then 'Joined'
    when t.state='wrong' then 'Wrong number' when t.state='disputed' then 'Details disputed'
    when t.expires_at<=now() then 'Expired' when c.id is null then 'Needs permission'
    when o.stage in ('failed','unknown') then 'Failed' when o.stage='delivered' then 'Delivered'
    when o.stage='sent' then 'Sent' when o.stage='simulated' then 'Simulated'
    when o.stage in ('queued','sending') then 'Queued' else 'Ready' end,
    'issue',case when t.renew_requested then 'Resident requested renewal' when o.stage='unknown' then 'Check provider before retry' end) order by t.room_number,t.label)
    from pg_targets t left join pg_permissions c on c.property_id=t.property_id and c.phone=t.phone and c.withdrawn_at is null
    left join pg_outbox o on o.grant_id=t.id and o.revision=t.revision where t.property_id=prop and t.owner_id=_actor),'[]'));
 end if;
 if _op='beds' then
   for plan in select value from jsonb_array_elements(_data->'rooms') loop
     labels:=array(select jsonb_array_elements_text(plan->'beds'));
     if cardinality(labels) not between 1 and 50 or cardinality(labels)<>(select count(distinct lower(x)) from unnest(labels)x) then raise exception 'Check beds';end if;
     select id,capacity into rid,cap from rooms where property_id=prop and owner_id=_actor and lower(room_number)=lower(plan->>'room') for update;
     if not found then
       if (plan->>'rent')::numeric<=0 then raise exception 'Set rent';end if;
       insert into rooms(property_id,owner_id,room_number,capacity,rent_amount,is_public,myr_available)
       values(prop,_actor,plan->>'room',cardinality(labels),(plan->>'rent')::numeric,false,false) returning id into rid;
     else
       if exists(select 1 from tenants where room_id=rid and active) or exists(select 1 from pg_grants g join pg_beds b on b.id=g.bed_id where b.room_id=rid and g.state<>'void') then
         raise exception 'Occupied room';
       end if;
       if cap<>cardinality(labels) then update rooms set capacity=cardinality(labels) where id=rid;end if;
       delete from pg_beds where room_id=rid and label<>all(labels);
     end if;
     insert into pg_beds(room_id,label) select rid,x from unnest(labels)x on conflict do nothing;
   end loop;
   return jsonb_build_object('saved',true);
 end if;
 if _op='review' then
   -- A human has rechecked a failed/expired assignment. A disputed number must be corrected manually.
   perform 1 from pg_targets t where t.id=(_data->>'id')::uuid and t.property_id=prop and t.state='pending' and t.tenant_user_id is null
    and (t.expires_at<=now() or exists(select 1 from pg_outbox where grant_id=t.id and revision=t.revision and stage='failed'))
    and not exists(select 1 from pg_outbox where grant_id=t.id and stage in ('unknown','sending'));
   if not found then raise exception 'Review required';end if;
   update pg_grants set renew_requested=false,revision=revision+1,expires_at=now()+interval '72 hours',digest=null
   where id=(_data->>'id')::uuid and revision<3 and state='pending' returning phone into marker;
   if not found then raise exception 'Resend limit';end if;
   return jsonb_build_object('queued',pg_enqueue(prop,marker));
 end if;
 if _op not in ('preview','approve') then raise exception 'Denied';end if;
 -- Lock the rooms in stable order before rechecking pending reservations and occupancy.
 perform 1 from rooms where property_id=prop order by id for update;
 create temporary table pg_sheet on commit drop as
 select x.*,r.occupant_type,r.id room_id,b.id bed_id,c.id permission_id,g.id previous,g.state previous_state
 from jsonb_to_recordset(_data->'rows') as x(idx int,name text,phone text,room text,bed text,moved date,issue text,gender text)
 left join rooms r on r.property_id=prop and r.owner_id=_actor and r.room_number=x.room
 left join pg_beds b on b.room_id=r.id and b.label=x.bed
 left join pg_permissions c on c.property_id=prop and c.phone=x.phone and c.withdrawn_at is null
 left join pg_targets g on g.property_id=prop and g.room_number=x.room and g.label=x.bed and g.phone=x.phone and g.name=x.name and g.move_in_date=x.moved;
 update pg_sheet s set issue=case
 when s.issue<>'' then s.issue
 when s.bed_id is null then 'Unknown room or bed'
 when s.previous is not null then case when s.previous_state='joined' then 'Already joined' else 'Already assigned' end
 when (s.occupant_type='boys' and s.gender is distinct from 'male') or (s.occupant_type='girls' and s.gender is distinct from 'female') then 'Check room restrictions and gender'
 when s.moved>today then 'Wait until move-in day'
 when exists(select 1 from pg_grants g where g.bed_id=s.bed_id and g.state<>'void') then 'Bed already assigned'
 when exists(select 1 from tenants t where t.room_id=s.room_id and t.active and not exists(
   select 1 from pg_grants g where g.tenant_id=t.id and g.state<>'void')) then 'Check existing residents manually'
 when exists(select 1 from tenants t join rooms r on t.room_id=r.id where r.property_id=prop
   and right(regexp_replace(t.phone,'[^0-9]','','g'),10)=right(s.phone,10)
   and (t.active or t.lease_end_date is null or t.lease_end_date>=s.moved)) then 'Overlapping tenancy or inactive record to check'
 when exists(select 1 from tenants t where t.room_id=s.room_id and not t.active and t.lease_end_date>=s.moved) then 'Check previous lease dates'
 else '' end;
 select jsonb_build_object('rows',jsonb_agg(jsonb_build_object('idx',idx,'issue',issue,'ready',issue='' and permission_id is not null) order by idx),
 'ready',count(*) filter(where issue='' and permission_id is not null),'valid',count(*) filter(where issue=''),
 'joined',count(*) filter(where issue='Already joined'),'assigned',count(*) filter(where issue='Already assigned'),
 'blocked',count(*) filter(where issue not in ('','Already joined','Already assigned'))) into result from pg_sheet;
 marker:=encode(sha256(convert_to((_data->'rows')::text||result::text,'utf8')),'hex');
 if _op='preview' then return result||jsonb_build_object('fingerprint',marker);end if;
 if exists(select 1 from pg_batches where property_id=prop and fingerprint=_data->>'fingerprint') then return '{"queued":0,"saved":0}'::jsonb;end if;
 if marker is distinct from _data->>'fingerprint' or (result->>'valid')::int=0 or
    ((result->>'blocked')::int>0 and (_data->>'validOnly') is distinct from 'true') then raise exception 'Preview required';end if;
 insert into pg_batches(property_id,actor,fingerprint) values(prop,_actor,marker) returning id into bid;
 for rec in select * from pg_sheet where issue='' order by idx loop
   insert into tenants(owner_id,room_id,name,phone,persons,move_in_date,active,gender,tenant_code)
    values(_actor,rec.room_id,rec.name,rec.phone,1,rec.moved,true,nullif(rec.gender,''),public.generate_tenant_code()) returning id into tid;
   insert into pg_grants(tenant_id,bed_id,batch_id,phone) values(tid,rec.bed_id,bid,rec.phone);
 end loop;
 n:=pg_enqueue(prop,null,bid);
 if n<>(result->>'ready')::int then raise exception 'Refresh preview';end if;
 return jsonb_build_object('queued',n,'saved',(result->>'valid')::int);
end $$;

-- Never derive a resident's identity from a profile field, a CSV or a URL.
create function public.pg_resident(_actor uuid,_op text,_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 number_ text; prop uuid:=case when _op in ('consent','withdraw') then (_data->>'property')::uuid end; gid uuid:=(_data->>'id')::uuid; t record; result jsonb;
begin
 if not exists(select 1 from myr_user_roles where user_id=_actor and role='tenant') then raise exception 'Denied';end if;
 select coalesce(case when u.phone_confirmed_at is not null then '+'||ltrim(u.phone,'+') end,
   case when w.verified and w.last_verified_at>now()-interval '90 days' then w.phone_e164 end)
 into number_ from auth.users u left join whatsapp_links w on w.user_id=u.id where u.id=_actor;
 if number_ is null or number_ !~ '^\+91[6-9][0-9]{9}$' or
 exists(select 1 from auth.users u where u.id<>_actor and u.phone_confirmed_at is not null and ltrim(u.phone,'+')=substr(number_,2))
 or exists(select 1 from whatsapp_links w where w.phone_e164=number_ and w.verified and w.user_id<>_actor)
 then return '{"verified":false,"invites":[]}'::jsonb;end if;
 if _op in ('consent','withdraw') then
   perform pg_advisory_xact_lock(hashtext(number_));
   if _op='consent' and _data->>'agree'='true' and exists(select 1 from properties where id=prop and property_type='pg') then
     insert into pg_permissions(property_id,phone,actor,source,evidence) values(prop,number_,_actor,'reception','Signed-in resident checked the PG invitation notice v1') on conflict do nothing;
     -- A fresh, individual opt-in may replace a cancelled job that never left the queue.
     update pg_grants g set revision=revision+1,digest=null where g.phone=number_ and state='pending' and revision<3 and expires_at>now()
       and exists(select 1 from pg_outbox o join pg_permissions c on c.id=o.permission_id where o.grant_id=g.id
         and o.revision=g.revision and o.stage='cancelled' and o.attempts=0 and c.property_id=prop and c.withdrawn_at is not null);
     perform pg_enqueue(prop,number_);
   elsif _op='withdraw' then
     update pg_permissions set withdrawn_at=now(),withdrawal='Tenant app' where phone=number_ and withdrawn_at is null and (prop is null or property_id=prop);
     update pg_outbox o set stage='cancelled',updated_at=now() from pg_permissions c where c.id=o.permission_id and c.phone=number_ and c.withdrawn_at is not null and o.stage in ('queued','sending');
   end if;
   return '{"verified":true,"recorded":true}'::jsonb;
 end if;
 if _op='pending' then
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,'room',room_number,
    'bed',label,'property',property_name,'start',move_in_date) order by property_name,room_number),'[]') into result
    from pg_targets where phone=number_ and owner_id<>_actor and state='pending' and expires_at>now()
      and tenant_user_id is null and move_in_date<=current_date;
   return jsonb_build_object('verified',true,'ending',right(number_,4),'invites',result);
 end if;
 if _op='renew' then
   -- Request review only. Never extend an old grant by opening a link.
   update pg_grants set renew_requested=true where phone=number_ and state='pending' and expires_at<=now();
   return '{"recorded":true}'::jsonb;
 end if;
 perform 1 from tenants where id=(select tenant_id from pg_grants where id=gid and phone=number_) for update;
 perform 1 from pg_grants where id=gid and phone=number_ for update;
 select * into t from pg_targets where id=gid and phone=number_ and owner_id<>_actor and revision=(_data->>'revision')::int;
 if not found then raise exception 'Check account';end if;
 if _op='accept' and t.state='joined' and t.bound_user=_actor and t.tenant_user_id=_actor then return '{"joined":true}'::jsonb;end if;
 if t.state<>'pending' or t.expires_at<=clock_timestamp() or t.tenant_user_id is not null or t.move_in_date>current_date then raise exception 'Check account';end if;
 if _op='dispute' then
   update pg_grants set state='disputed',digest=null where id=gid;
 elsif _op='accept' then
   update tenants set tenant_user_id=_actor where id=t.tenant_id and tenant_user_id is null and active and phone=number_;
   if not found then raise exception 'Check account';end if;
   update pg_grants set state='joined',bound_user=_actor,accepted_at=now(),digest=null where id=gid;
 else raise exception 'Denied';end if;
 update pg_outbox set stage='cancelled',updated_at=now() where grant_id=gid and stage in ('queued','sending');
 return jsonb_build_object('joined',_op='accept');
end $$;

-- A lease that may have crossed the network is quarantined, never blindly resent.
create function public.pg_delivery(_op text,_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 j record; key_ text; event_ text:=_data->>'event'; number_ text:=_data->>'phone';
 provider text:=_data->>'provider'; stage_ text:=_data->>'stage'; job uuid:=(_data->>'job')::uuid;
begin
 if _op='take' then
   update pg_outbox set stage='unknown',updated_at=now() where stage='sending' and updated_at<now()-interval '2 minutes';
   select o.id,o.grant_id,o.revision,t.phone into j from pg_outbox o
   join pg_targets t on t.id=o.grant_id and t.revision=o.revision
   join pg_permissions c on c.id=o.permission_id and c.property_id=t.property_id and c.phone=t.phone
   where o.stage='queued' and o.due_at<=now() and o.attempts<3 and c.withdrawn_at is null
    and t.state='pending' and t.expires_at>now() and t.tenant_user_id is null
   order by o.due_at,o.id limit 1 for update of o skip locked;
   if not found then return null;end if;
   update pg_grants set digest=_data->>'digest' where id=j.grant_id and state='pending' and revision=j.revision;
   if not found then return null;end if;
   update pg_outbox set stage='sending',updated_at=now(),attempts=attempts+1 where id=j.id;
   return jsonb_build_object('job',j.id,'phone',j.phone);
 elsif _op='result' then
   update pg_outbox set stage=case when stage_='retry' and attempts<3 then 'queued'
     when stage_ in ('sent','simulated','unknown') then stage_ else 'failed' end,
     due_at=now()+interval '1 minute'*power(3,attempts),updated_at=now(),provider_id=provider
     where id=job and stage='sending';
 elsif _op='status' then
   if provider is null or stage_ not in ('sent','delivered','read','failed') then return null;end if;
   select id into job from pg_outbox where provider_id=provider or
     (id=job and provider_id is null and stage in ('unknown','sending')) for update;
   if not found then return null;end if;
   key_:='delivery:'||provider||':'||stage_;
   insert into pg_events values(key_,now()) on conflict do nothing;
   if not found then return null;end if;
   update pg_outbox set provider_id=provider,updated_at=now(),stage=case
     when stage_ in ('read','delivered') then 'delivered'
     when stage_='failed' then 'failed' when stage='failed' then stage else 'sent' end
   where id=job and stage not in ('cancelled','delivered','simulated');
 elsif _op='optout' and number_ is not null and event_ is not null then
   perform pg_advisory_xact_lock(hashtext(number_));
   insert into pg_events values('in:'||event_,now()) on conflict do nothing;
   if not found then return null;end if;
   update pg_permissions set withdrawn_at=now(),withdrawal=stage_ where phone=number_ and withdrawn_at is null;
   if stage_='wrong' then update pg_grants set state='wrong',digest=null where phone=number_ and state='pending';end if;
   update pg_outbox o set stage='cancelled',updated_at=now() from pg_grants g where o.grant_id=g.id and g.phone=number_ and o.stage in ('queued','sending');
 else raise exception 'Denied';end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.pg_invalidate(),public.pg_enqueue(uuid,text,uuid),public.pg_manage(uuid,text,jsonb),
 public.pg_resident(uuid,text,jsonb),public.pg_delivery(text,jsonb) from public,anon,authenticated;
grant execute on function public.pg_manage(uuid,text,jsonb),public.pg_resident(uuid,text,jsonb),public.pg_delivery(text,jsonb) to service_role;
