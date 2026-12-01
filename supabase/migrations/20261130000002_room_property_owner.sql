-- The marketplace makes published properties readable. Only the owning landlord
-- may attach a room to a property when writing through an authenticated client.
create policy "room parent belongs to owner on insert" on public.rooms
  as restrictive for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.properties p
    where p.id = rooms.property_id and p.owner_id = (select auth.uid())
  ));
create policy "room parent belongs to owner on update" on public.rooms
  as restrictive for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.properties p
    where p.id = rooms.property_id and p.owner_id = (select auth.uid())
  ));
