-- Room-specific recurring charges; historical bills keep their original amounts.
alter table public.rooms add column if not exists additional_charges jsonb not null default '[]';
alter table public.rooms add column if not exists electricity_per_unit numeric;
alter table public.bills add column if not exists additional_charges jsonb not null default '[]';

create or replace function public.valid_additional_charges(value jsonb) returns boolean
language plpgsql immutable set search_path=public as $$
declare item jsonb; seen text[] := '{}'; label text; amount numeric;
begin
 if jsonb_typeof(value) <> 'array' or jsonb_array_length(value)>50 then return false; end if;
 for item in select * from jsonb_array_elements(value) loop
   if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'label')<>'string' or jsonb_typeof(item->'amount')<>'number' then return false; end if;
   label := btrim(item->>'label'); amount := (item->>'amount')::numeric;
   if label is null or length(label)<1 or length(label)>80 or amount is null or amount<0 or amount>1000000 or amount<>round(amount,2) or lower(label)=any(seen) then return false; end if;
   seen := array_append(seen,lower(label));
 end loop;
 return true;
exception when others then return false;
end $$;
alter table public.rooms add constraint valid_room_additional_charges check(public.valid_additional_charges(additional_charges));
alter table public.rooms add constraint valid_room_electricity_rate check(electricity_per_unit between 0 and 1000000);
alter table public.bills add constraint valid_bill_additional_charges check(public.valid_additional_charges(additional_charges));

-- Preserve the old defaults as explicit room rates before removing their settings UI.
update public.rooms r set electricity_per_unit=coalesce(r.electricity_per_unit,s.electricity_per_unit,0),
 water_per_person=coalesce(r.water_per_person,s.water_per_person,0),
 cleaning_amount=coalesce(r.cleaning_amount,s.cleaning_amount,0)
from public.settings s where s.owner_id=r.owner_id;
update public.rooms set electricity_per_unit=coalesce(electricity_per_unit,0),water_per_person=coalesce(water_per_person,0),cleaning_amount=coalesce(cleaning_amount,0);
alter table public.rooms alter column electricity_per_unit set default 0;
alter table public.rooms alter column water_per_person set default 0;
alter table public.rooms alter column cleaning_amount set default 0;

create or replace function public.snapshot_bill_room_charges() returns trigger
language plpgsql security definer set search_path=public as $$
declare rows jsonb; extra numeric; detail text;
begin
 -- A deposit or adjustment must never receive monthly recurring charges.
 if new.bill_kind <> 'monthly' then new.additional_charges := '[]'; return new; end if;
 select r.additional_charges into rows from public.rooms r where r.id=new.room_id and r.owner_id=new.owner_id;
 if rows is null then raise exception 'Room not found for this bill owner'; end if;
 new.additional_charges := rows;
 select coalesce(sum((j->>'amount')::numeric),0),string_agg((j->>'label') || ': Rs ' || (j->>'amount'), '; ')
 into extra,detail from jsonb_array_elements(rows) j;
 new.other_charges := coalesce(new.other_charges,0)+extra;
 if extra>0 then new.other_charges_note := concat_ws('; ',nullif(new.other_charges_note,''),detail); end if;
 new.total_amount := coalesce(new.rent_amount,0)+coalesce(new.electricity_amount,0)+coalesce(new.water_amount,0)+coalesce(new.cleaning_amount,0)+new.other_charges+coalesce(new.previous_dues,0);
 return new;
end $$;
create trigger z_snapshot_bill_room_charges before insert on public.bills for each row execute function public.snapshot_bill_room_charges();
revoke all on function public.snapshot_bill_room_charges() from public,anon,authenticated;
