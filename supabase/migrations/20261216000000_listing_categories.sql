-- Existing residential rows and partner imports keep their original category and data.
alter table public.properties add column if not exists listing_details jsonb not null default '{}';
alter table public.myr_listings add column if not exists listing_details jsonb not null default '{}';
alter type public.myr_listing_type add value if not exists 'house';
alter type public.myr_listing_type add value if not exists 'shop';
alter type public.myr_listing_type add value if not exists 'office';
alter type public.myr_listing_type add value if not exists 'showroom';
alter type public.myr_listing_type add value if not exists 'godown';
alter type public.myr_listing_type add value if not exists 'plot';

create or replace function public.guard_listing_details() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  kind text;
  details jsonb := new.listing_details;
  keys text[] := '{}';
begin
  if tg_table_name = 'properties' then
    kind := new.property_type;
    if tg_op = 'UPDATE' then
      if old.property_type is not distinct from kind and old.listing_details = details then return new; end if;
      if old.property_type is distinct from kind and exists (
        select 1 from public.rooms where property_id = new.id and (is_public or auto_unpublished)
      ) then
        raise exception 'PROPERTY_TYPE_LIVE: Unpublish all units before changing property type.';
      end if;
    end if;
    if kind = 'flat' and details = '{}' and new.source = 'partner' then return new; end if;
  else
    kind := new.type::text;
    if tg_op = 'UPDATE' and old.type::text = kind and old.listing_details = details then return new; end if;
  end if;
  case
    when kind in ('pg','room','hostel','shared') then keys := '{}';
    when kind in ('flat','house') then keys := array['furnishing'];
    when kind in ('shop','showroom') then keys := array['area','floor'];
    when kind = 'office' then keys := array['area','floor','furnishing'];
    when kind = 'godown' then keys := array['area','storage','loading'];
    when kind = 'plot' then keys := array['area','use'];
    else raise exception 'INVALID_PROPERTY_TYPE';
  end case;
  if jsonb_typeof(details) <> 'object' or not (details ?& keys) or details - keys <> '{}'::jsonb then
    raise exception 'PROPERTY_DETAILS_REQUIRED';
  end if;
  if exists (select 1 from jsonb_each(details) where jsonb_typeof(value) <> 'string')
    or (details ? 'area' and (details->>'area' !~ '^[0-9]{1,9}([.][0-9]{1,2})?$' or details->>'area' ~ '^0+([.]0+)?$'))
    or (details ? 'floor' and details->>'floor' not in ('Basement','Ground floor','First floor','Second floor','Third floor or above'))
    or (details ? 'furnishing' and details->>'furnishing' not in ('Unfurnished','Semi-furnished','Fully furnished'))
    or (details ? 'storage' and details->>'storage' not in ('Dry storage','Cold storage','Open yard'))
    or (details ? 'loading' and details->>'loading' not in ('Truck access','Small vehicle access','Manual loading only'))
    or (details ? 'use' and details->>'use' not in ('Commercial','Residential','Industrial','Agricultural'))
    then raise exception 'INVALID_PROPERTY_DETAILS';
  end if;
  return new;
end $$;
revoke all on function public.guard_listing_details() from public, anon, authenticated;
drop trigger if exists guard_listing_details on public.properties;
create trigger guard_listing_details before insert or update of property_type,listing_details on public.properties
for each row execute function public.guard_listing_details();
drop trigger if exists guard_listing_details on public.myr_listings;
create trigger guard_listing_details before insert or update of type,listing_details on public.myr_listings
for each row execute function public.guard_listing_details();

create or replace function public.trg_rooms_guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  kind text;
  detail jsonb;
begin
  if not coalesce(new.is_public,false) then return new; end if;
  if tg_op = 'UPDATE' and new.property_id = old.property_id and
     (coalesce(old.auto_unpublished,false) or (old.is_public and old.room_size is not distinct from new.room_size and old.occupant_type is not distinct from new.occupant_type)) then
    return new;
  end if;
  select property_type,listing_details into kind,detail from public.properties
    where id = new.property_id and owner_id = new.owner_id for share;
  if not found then raise exception 'PROPERTY_NOT_FOUND'; end if;
  if kind in ('shop','office','showroom','godown','plot') then
    new.occupant_type := null;
    new.room_size := null;
    new.capacity := 1;
    return new;
  end if;
  if new.occupant_type is null or new.room_size is null or
      (kind in ('flat','house') and detail ? 'furnishing' and new.room_size in ('single_room','shared_room')) then
    raise exception 'ROOM_PROFILE_INCOMPLETE: add occupancy and a matching layout before publishing.';
  end if;
  return new;
end $$;
drop trigger if exists trg_rooms_guard_profile on public.rooms;
create trigger trg_rooms_guard_profile before insert or update of is_public,property_id,room_size,occupant_type on public.rooms
for each row execute function public.trg_rooms_guard_profile();
