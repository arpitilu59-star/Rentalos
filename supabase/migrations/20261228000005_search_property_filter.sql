-- Keep property filters inside the RPC. Some PostgREST releases incorrectly
-- apply nested filters to the function's room row before embedding properties.
create or replace function public.rentalos_search_rooms(_q text, _city text, _type text)
returns setof public.rooms language sql stable security invoker as $$
  select r.* from public.rentalos_search_rooms(_q,_city) r
  where nullif(_type,'') is null or exists (
    select 1 from public.properties p where p.id=r.property_id and p.is_public_listing
      and p.property_type::text=_type
  );
$$;
revoke all on function public.rentalos_search_rooms(text,text,text) from public;
grant execute on function public.rentalos_search_rooms(text,text,text) to anon,authenticated,service_role;
notify pgrst,'reload schema';
