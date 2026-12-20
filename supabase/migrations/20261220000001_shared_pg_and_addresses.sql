-- Store only an aggregate on a public room. A tenant row represents one occupied bed.
alter table public.properties add column location_details jsonb not null default '{}';
alter table public.rooms add column occupied_count integer not null default 0;
alter table public.bills add column meter_occupants integer;
update public.rooms r set occupied_count=public.room_active_tenants(r.id)
where public.room_active_tenants(r.id)>0;

create function public.pg_occupancy_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare actual integer;
begin
 if tg_table_name='tenants' then
   if not new.active or new.room_id is null then return new; end if;
   perform 1 from public.rooms where id=new.room_id and owner_id=new.owner_id for update;
   if not found then raise exception 'Invalid room'; end if;
   if (select count(*) from public.tenants t where t.room_id=new.room_id and t.active and t.id<>new.id)
       >= (select capacity from public.rooms where id=new.room_id) then raise exception 'No vacant bed'; end if;
 else
   select count(*) into actual from public.tenants t where t.room_id=new.id and t.active;
   new.occupied_count:=actual;
   if actual>new.capacity then raise exception 'Capacity below current occupancy'; end if;
 end if;
 return new;
end $$;
create trigger pg_tenant_space before insert or update of active,room_id on public.tenants for each row execute function public.pg_occupancy_guard();
create trigger pg_occupancy_guard before insert or update of capacity,occupied_count on public.rooms for each row execute function public.pg_occupancy_guard();
revoke all on function public.pg_occupancy_guard() from public,anon,authenticated;
create function public.pg_refresh_count() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if tg_op<>'INSERT' then update public.rooms set occupied_count=0 where id=old.room_id; end if;
 if tg_op<>'DELETE' and (tg_op='INSERT' or new.room_id is distinct from old.room_id)
 then update public.rooms set occupied_count=0 where id=new.room_id; end if;
 return null;
end $$;
create trigger zz_pg_refresh_count after insert or update of room_id,active or delete on public.tenants for each row execute function public.pg_refresh_count();
revoke all on function public.pg_refresh_count() from public,anon,authenticated;

-- Keep historical listings editable. Check new publications, excluding automatic re-opening after a move-out.
create function public.require_listing_location() returns trigger language plpgsql security definer set search_path=public as $$
declare p public.properties%rowtype;
begin
 if not new.is_public then return new; end if;
 if tg_op='UPDATE' and old.property_id=new.property_id and (old.is_public or old.auto_unpublished) then return new; end if;
 select * into p from public.properties where id=new.property_id and owner_id=new.owner_id;
 if not found or p.latitude is null or p.longitude is null or abs(p.latitude)>90 or abs(p.longitude)>180
   or (p.latitude=0 and p.longitude=0) or length(btrim(coalesce(p.city,'')))<2 or length(btrim(coalesce(p.address,'')))<3
   or coalesce(p.location_details->>'pincode','') !~ '^[1-9][0-9]{5}$'
   or exists(select 1 from unnest(array['area','landmark','locality','district','state']) as k
     where jsonb_typeof(p.location_details->k) is distinct from 'string' or length(btrim(p.location_details->>k)) not between 2 and 100)
 then raise exception 'Add GPS location, nearby area, landmark, locality, city, district, state and PIN code in Properties before publishing.'; end if;
 return new;
end $$;
create trigger require_listing_location before insert or update of is_public,property_id on public.rooms for each row execute function public.require_listing_location();
revoke all on function public.require_listing_location() from public,anon,authenticated;

-- Run before z_snapshot_bill_room_charges and zz_apply_rent_advance. Never alter old bills.
create function public.pg_meter_share() returns trigger language plpgsql security definer set search_path=public as $$
declare r public.rooms%rowtype; n integer; pos integer; amount_paise numeric; delta numeric; people integer;
begin
 new.meter_occupants:=null;
 if new.bill_kind<>'monthly' then return new; end if;
 select x.* into r from public.rooms x join public.properties p on p.id=x.property_id
 where x.id=new.room_id and x.owner_id=new.owner_id and p.property_type='pg' for update of x;
 if not found then return new; end if;
 select count(*), count(*) filter(where id<new.tenant_id), max(persons) filter(where id=new.tenant_id)
 into n,pos,people from public.tenants where owner_id=r.owner_id and room_id=r.id and active;
 if n=0 or people is null then raise exception 'PG bill needs an active tenant in this room'; end if;
 delta:=coalesce(new.curr_reading,0)-coalesce(new.prev_reading,0);
 if delta<0 then raise exception 'Check the meter readings'; end if;
 if delta>0 and exists(select 1 from public.bills b where b.owner_id=new.owner_id and b.tenant_id=new.tenant_id
    and b.room_id=r.id and b.bill_kind='monthly' and not b.archived and b.meter_occupants is not null
    and b.prev_reading=new.prev_reading and b.curr_reading=new.curr_reading) then
    raise exception 'This meter interval has already been billed for this tenant';
 end if;
 amount_paise:=round(delta*coalesce(r.electricity_per_unit,0)*100);
 new.meter_occupants:=n;
 new.units_consumed:=round(delta/n,6);
 new.electricity_amount:=(trunc(amount_paise/n)+case when pos<mod(amount_paise,n) then 1 else 0 end)/100;
 new.persons:=greatest(1,people);
 new.water_amount:=new.persons*coalesce(r.water_per_person,0);
 return new;
end $$;
create trigger pg_meter_share before insert on public.bills for each row execute function public.pg_meter_share();
revoke all on function public.pg_meter_share() from public,anon,authenticated;

-- Only the current owner can preview or commit a PG room run. One transaction and one notification trigger per tenant.
create function public.pg_monthly_bills(_room uuid,_start date,_end date,_from date,_to date,_due date,
 _prev numeric,_curr numeric,_confirm jsonb default null,_actor uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.rooms%rowtype; owner uuid:=auth.uid(); t record; n integer; cost numeric; share numeric;
 extra numeric; lines jsonb:='[]'; quote jsonb; row_data jsonb;
begin
 -- The signed webhook has no end-user JWT. Only the backend role may supply a verified owner.
 if _actor is not null then
   if auth.role() is distinct from 'service_role' then raise exception 'Invalid billing actor'; end if;
   owner:=_actor;
 end if;
 select x.* into r from public.rooms x join public.properties p on p.id=x.property_id and p.owner_id=x.owner_id
 where x.id=_room and x.owner_id=owner and p.property_type='pg' for update of x;
 if not found then raise exception 'Check the selected PG room'; end if;
 if num_nulls(_start,_end,_from,_to,_due,_prev,_curr)>0 or _end<=_start or _from>_to or _prev<0 or _curr<_prev or _curr>99999999
 then raise exception 'Check the billing dates and meter readings'; end if;
 perform 1 from public.tenants where room_id=_room and owner_id=owner and active order by id for update;
 select count(*) into n from public.tenants where room_id=_room and owner_id=owner and active;
 if n<2 then raise exception 'Use an individual bill for a single tenant'; end if;
 select coalesce(sum((v->>'amount')::numeric),0) into extra from jsonb_array_elements(r.additional_charges) v;
 cost:=round((_curr-_prev)*coalesce(r.electricity_per_unit,0)*100);
 for t in select id,name,coalesce(rent_share,r.rent_amount) rent,greatest(persons,1) persons,
  row_number() over(order by id) pos from public.tenants where room_id=_room and owner_id=owner and active order by id loop
  if exists(select 1 from public.bills where owner_id=owner and room_id=_room and tenant_id=t.id and bill_kind='monthly'
     and not archived and ((rent_period_start<=_end and rent_period_end>=_start) or (_curr>_prev and prev_reading=_prev and curr_reading=_curr)))
  then raise exception 'An occupant has already been billed for this period or reading. Review individual bills.'; end if;
  share:=(trunc(cost/n)+case when t.pos<=mod(cost,n) then 1 else 0 end)/100;
  lines:=lines||jsonb_build_array(jsonb_build_object('id',t.id,'name',t.name,'rent',t.rent,'persons',t.persons,
    'electricity',share,'total',t.rent+share+extra+coalesce(r.cleaning_amount,0)+t.persons*coalesce(r.water_per_person,0)));
 end loop;
 quote:=jsonb_build_object('room',_room,'start',_start,'end',_end,'from',_from,'to',_to,'due',_due,'prev',_prev,'curr',_curr,
    'lines',lines,'extras',r.additional_charges,'water',r.water_per_person,'cleaning',r.cleaning_amount,'rate',r.electricity_per_unit);
 if _confirm is null then return quote; end if;
 if _confirm is distinct from quote then raise exception 'Occupancy or billing details changed. Review again.'; end if;
 for row_data in select * from jsonb_array_elements(lines) loop
  insert into public.bills(owner_id,room_id,tenant_id,bill_kind,rent_period_start,rent_period_end,elec_period_start,elec_period_end,
    due_date,prev_reading,curr_reading,rent_amount,persons,cleaning_amount,total_amount,other_charges,previous_dues,status,amount_paid)
  values(owner,_room,(row_data->>'id')::uuid,'monthly',_start,_end,_from,_to,_due,_prev,_curr,(row_data->>'rent')::numeric,
   (row_data->>'persons')::int,coalesce(r.cleaning_amount,0),(row_data->>'total')::numeric,0,0,'pending',0);
 end loop;
 return jsonb_build_object('created',n);
end $$;
revoke all on function public.pg_monthly_bills(uuid,date,date,date,date,date,numeric,numeric,jsonb,uuid) from public,anon;
grant execute on function public.pg_monthly_bills(uuid,date,date,date,date,date,numeric,numeric,jsonb,uuid) to authenticated,service_role;

alter table public.roommate_threads add column shared_room_id uuid references public.rooms(id) on delete set null;
alter table public.roommate_threads add column shared_by uuid;
create function public.share_room_with_match(_me uuid,_peer uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare target uuid;
begin
 select r.id into strict target from public.tenants t join public.rooms r on t.room_id=r.id
 join public.myr_user_profiles u on u.user_id=_peer and u.looking_for_roommate
 where t.active and t.tenant_user_id=_me and r.is_public and r.myr_available and r.capacity>r.occupied_count
 and (r.occupant_type='anyone' or (r.occupant_type='boys' and u.gender='male') or (r.occupant_type='girls' and u.gender='female'))
 for update of r;
 update public.roommate_threads set shared_room_id=target,shared_by=_me
 where status='active' and shared_room_id is null and
 ((requester_id=_me and recipient_id=_peer) or (requester_id=_peer and recipient_id=_me));
 return found;
end $$;
revoke all on function public.share_room_with_match(uuid,uuid) from public,anon,authenticated;
grant execute on function public.share_room_with_match(uuid,uuid) to service_role;
