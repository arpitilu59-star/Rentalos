-- Shared location search. Caller privileges and the existing room/property RLS still apply.
create extension if not exists pg_trgm with schema extensions;
create or replace function public.rentalos_normalize(v text)
returns text language sql immutable parallel safe set search_path = pg_catalog as $$
  select trim(regexp_replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(translate(coalesce(v,''),'०१२३४५६७८९','0123456789')), 'जयपुर', 'jaipur'), 'दिल्ली', 'delhi'), 'मुंबई', 'mumbai'), 'पुणे', 'pune'), 'मानसरोवर', 'mansarovar'), 'जोधपुर', 'jodhpur'), 'उदयपुर', 'udaipur'), 'कोटा', 'kota'), 'अजमेर', 'ajmer'), 'गुरुग्राम', 'gurugram'), 'नोएडा', 'noida'), 'राजस्थान', 'rajasthan'), 'gurgaon', 'gurugram'), 'bangalore', 'bengaluru'), 'bombay', 'mumbai'),
    '[^a-z0-9ऀ-ॿ[:alnum:]]+', ' ', 'g'));
$$;

create or replace function public.rentalos_location(n text, a text, b text, c text, d text, loc jsonb)
returns text language sql immutable parallel safe set search_path = pg_catalog as $$
  select public.rentalos_normalize(coalesce(n,'')||' '||coalesce(a,'')||' '||coalesce(b,'')||' '||
    coalesce(c,'')||' '||coalesce(d,'')||' '||coalesce(loc->>'locality','')||' '||
    coalesce(loc->>'landmark','')||' '||coalesce(loc->>'area','')||' '||coalesce(loc->>'district','')||' '||
    coalesce(loc->>'state','')||' '||coalesce(loc->>'pincode','')||
    case when lower(coalesce(c,d)) in ('jaipur','जयपुर') then ' rajasthan' else '' end);
$$;

create index if not exists properties_public_place_trgm on public.properties using gin
 (public.rentalos_location(name,myr_address,address,myr_city,city,location_details) extensions.gin_trgm_ops)
 where is_public_listing;
create index if not exists rooms_public_by_price on public.rooms(rent_amount,id) where is_public and myr_available;
create index if not exists rooms_public_recent on public.rooms(created_at desc,id) where is_public and myr_available;
create index if not exists notifications_recent_by_user on public.myr_notifications(user_id,created_at desc);
create index if not exists bills_upcoming_by_owner on public.bills(owner_id,due_date) where not archived and status <> 'paid';

-- Use the longest word to narrow candidates via the trigram index. Require every
-- other token too. No approximate matches for numbers, short fragments or IDs.
create or replace function public.rentalos_search_rooms(_q text default '', _city text default '')
returns setof public.rooms language sql stable security invoker as $$
  with criteria as materialized (
    select q,city, string_to_array(q,' ') as tokens,
      (select w from unnest(string_to_array(q,' ')) w
        where w !~ '^[0-9]{1,5}$' order by length(w) desc limit 1) as anchor
    from (select public.rentalos_normalize(left(_q,80)) as q,
                 public.rentalos_normalize(left(_city,60)) as city) args
  ), candidates as (
    select p.id from public.properties p, criteria s
    where p.is_public_listing and s.anchor is not null and
      (public.rentalos_location(p.name,p.myr_address,p.address,p.myr_city,p.city,p.location_details)
          like '%'||s.anchor||'%'
       or (s.anchor ~ '^[a-z]{4,}$' and
           public.rentalos_location(p.name,p.myr_address,p.address,p.myr_city,p.city,p.location_details)
             operator(extensions.%>) s.anchor))
    union all
    select p.id from public.properties p, criteria s
    where p.is_public_listing and s.anchor is null
  )
  select r.* from candidates hit join public.properties p on p.id=hit.id
  join public.rooms r on r.property_id=p.id cross join criteria s
  cross join lateral (select public.rentalos_location(p.name,p.myr_address,p.address,p.myr_city,p.city,p.location_details) as place,
    public.rentalos_normalize(coalesce(p.myr_city,'')||' '||coalesce(p.city,'')) as towns) f
  where r.is_public and r.myr_available and r.occupied_count < r.capacity
    and (trim(_city)='' or (s.city<>'' and (f.towns like '%'||s.city||'%' or
      (s.city ~ '^[a-z]{4,}$' and f.towns operator(extensions.%>) s.city))))
    and (trim(_q)='' or (s.q<>'' and not exists (
        select 1 from unnest(s.tokens) w where w is distinct from s.anchor
          and strpos(f.place,w)=0 and not (w ~ '^[a-z]{4,}$' and f.place operator(extensions.%>) w)
          and not (w ~ '^[0-9]{1,5}$' and strpos(public.rentalos_normalize(r.room_number),w)>0)
      )
    ));
$$;
create or replace function public.rentalos_city_counts()
returns table(city_name text,room_count bigint) language sql stable security invoker set search_path='' as $$
  select lower(coalesce(nullif(trim(p.myr_city),''),trim(p.city))),count(*)
  from public.rooms r join public.properties p on p.id=r.property_id
  where p.is_public_listing and r.is_public and r.myr_available and r.occupied_count < r.capacity
  group by 1 having coalesce(lower(coalesce(nullif(trim(p.myr_city),''),trim(p.city))),'')<>''
  order by 2 desc,1;
$$;
revoke all on function public.rentalos_search_rooms(text,text),public.rentalos_city_counts() from public;
grant execute on function public.rentalos_search_rooms(text,text),public.rentalos_city_counts() to anon,authenticated,service_role;
notify pgrst,'reload schema';
