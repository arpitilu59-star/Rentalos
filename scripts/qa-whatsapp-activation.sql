-- Run against a migrated QA database with Supabase SQL privileges. Always rolls back.
begin;
do $qa$
declare u uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();r uuid:=gen_random_uuid();t uuid:=gen_random_uuid();q jsonb; ch uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data,created_at,updated_at)
 values (u,'qa-'||u||'@example.invalid','{}','{}',now(),now());
 perform set_config('request.jwt.claim.sub',u::text,true);
 insert into public.properties(id,owner_id,name,property_type) values (p,u,'PG QA','pg');
 insert into public.rooms(id,owner_id,property_id,room_number,rent_amount,capacity,electricity_per_unit,water_per_person)
 values (r,u,p,'QA',3000,2,10,100);
 begin
   update public.rooms set is_public=true where id=r;
   raise exception 'Allowed incomplete listing';
 exception when others then if sqlerrm not like '%Add GPS location%' then raise;end if; end;
 update public.properties set latitude=26.9,longitude=75.8,city='Jaipur',address='QA Street 42',
 location_details='{"area":"Metro","locality":"Sector 2","landmark":"Central park","district":"Jaipur","state":"Rajasthan","pincode":"302020"}' where id=p;
 update public.rooms set is_public=true, occupant_type='boys',room_size='single_room' where id=r;
 insert into public.tenants(id,owner_id,room_id,name,phone,active,persons,rent_share,move_in_date) values (t,u,r,'QA A','0000000001',true,1,3000,'2026-09-01');
 if not exists(select from public.rooms where id=r and occupied_count=1 and myr_available) then raise exception 'First bed count failed'; end if;
 insert into public.tenants(owner_id,room_id,name,phone,active,persons,rent_share,move_in_date) values (u,r,'QA B','0000000002',true,1,2900,'2026-09-01');
 if not exists(select from public.rooms where id=r and occupied_count=2 and not myr_available) then raise exception 'Full bed count failed'; end if;
 begin
  insert into public.tenants(owner_id,room_id,name,phone,active,persons) values (u,r,'QA extra','0000000003',true,1);
  raise exception 'Overbooked';
 exception when others then if sqlerrm not like '%No vacant bed%' then raise;end if;end;
 q:=public.pg_monthly_bills(r,'2026-11-01','2026-11-30','2026-10-01','2026-10-31','2026-11-05',110,135);
 if jsonb_array_length(q->'lines')<>2 then raise exception 'Preview count failed';end if;
 begin
  perform public.pg_monthly_bills(r,'2026-11-01','2026-11-30','2026-10-01','2026-10-31','2026-11-05',110,135,q,u);
  raise exception 'Allowed caller to supply actor';
 exception when others then if sqlerrm not like '%Invalid billing actor%' then raise;end if;end;
 begin
  perform public.pg_monthly_bills(r,'2026-11-01','2026-11-30','2026-10-01','2026-10-31','2026-11-05',110,136,q);
  raise exception 'Allowed stale draft';
 exception when others then if sqlerrm not like '%billing details changed%' then raise;end if;end;
 perform set_config('request.jwt.claim.role','service_role',true);
 perform public.pg_monthly_bills(r,'2026-11-01','2026-11-30','2026-10-01','2026-10-31','2026-11-05',110,135,q,u);
 if (select count(*) from public.bills where room_id=r and units_consumed=12.5 and electricity_amount=125 and water_amount=100 and total_amount=rent_amount+225)<>2
   then raise exception 'Incorrect PG amount';end if;
 update public.tenants set active=false where id=t;
 if not exists(select from public.rooms where id=r and occupied_count=1 and myr_available) then raise exception 'Move out failed'; end if;

update auth.users set email_confirmed_at=now() where id=u;
insert into public.myr_user_roles(user_id,role) values(u,'landlord') on conflict do nothing;
if not public.wa_begin_activation(u,'landlord','+919000000001',repeat('f',64)) then raise exception 'challenge';end if;
if public.wa_pair_device_version(u,'+919000000001',ch,'landlord',repeat('a',64),13) then raise exception 'invalid version';end if;
if not public.wa_pair_device_version(u,'+919000000001',ch,'landlord',repeat('a',64),15) then raise exception 'pair';end if;
if not exists(select from public.wa_mobile_activations where challenge_id=ch and version_code=15) then raise exception 'device version';end if;
if exists(select from public.wa_access(u,'+919000000001')) then raise exception 'early grant';end if;
update public.whatsapp_profile_challenges set code_hash='chat:test',chat_presented_at=now() where user_id=u;
if public.wa_start_from_chat('+919000000002',now(),'wa-synthetic-1')<>'none' then raise exception 'other phone';end if;
if public.wa_start_from_chat('+919000000001',now()-interval '30 seconds','wa-synthetic-2')<>'none' then raise exception 'earlier start';end if;
if public.wa_start_from_chat('+919000000001',now(),'wa-synthetic-3')<>'landlord' then raise exception 'link';end if;
if not exists(select from public.whatsapp_links where user_id=u and chat_started_at is not null and not opted_in) then raise exception 'consent';end if;
if public.wa_confirm_device(u,ch,'chat:test')<>'expired' then raise exception 'replay';end if;
if (select count(*) from public.wa_access(u,'+919000000001'))<>1 then raise exception 'scope';end if;
if (select unpaid from public.wa_balance(u,'landlord',r))<>2 then raise exception 'balance';end if;
if (select unpaid from public.wa_balance(gen_random_uuid(),'landlord',r))<>0 then raise exception 'other user';end if;
update public.tenants set active=true where id=t;
update public.bills set amount_paid=10,status='partial' where tenant_id=t and room_id=r;
insert into public.bills(owner_id,room_id,tenant_id,bill_kind,rent_period_start,rent_period_end,elec_period_start,elec_period_end,
due_date,prev_reading,curr_reading,rent_amount,persons,cleaning_amount,total_amount,other_charges,previous_dues,status,amount_paid)
select u,r,t,'monthly',d,d+interval '1 month -1 day',d,d+interval '1 month -1 day',d,0,0,30,1,0,30,0,0,'pending',0
from generate_series(date '2015-01-01',date '2023-05-01',interval '1 month') g(d);
if (select unpaid from public.wa_balance(u,'landlord',r))<>103 then raise exception 'pagination';end if;
if (select remaining from public.wa_balance(u,'landlord',r))<>(select sum(total_amount-amount_paid) from public.bills where room_id=r) then raise exception 'amount';end if;
if (select remaining from public.wa_balance(u,'landlord',r,'2015-02-01',true)) is distinct from (select sum(total_amount-amount_paid) from public.bills where room_id=r and due_date='2015-02-01') or (select late from public.wa_balance(u,'landlord',r,'2015-02-01',true))<>1 then raise exception 'late filter';end if;
perform public.unlink_whatsapp_profile(u);
if exists(select from public.wa_mobile_activations where user_id=u) then raise exception 'unlink';end if;
end $qa$;
select 'PG split, role, sender, START, duplicate, consent, 103 bills, late filter, unlink OK' as result;
rollback;
