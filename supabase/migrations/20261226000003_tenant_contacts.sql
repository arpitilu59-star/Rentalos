-- A single Auth identity and unique membership per role. Tenant edits never write
-- Partner payout or contact fields. Existing residents keep their prior defaults.
create table public.tenant_contacts (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text check(length(full_name)<=120),
 mobile text check(length(mobile)<=32)
);
alter table public.tenant_contacts enable row level security;
revoke all on public.tenant_contacts from public, anon, authenticated;
grant select,update(full_name,mobile) on public.tenant_contacts to authenticated;
grant all on public.tenant_contacts to service_role;
create policy tenant_self on public.tenant_contacts for select to authenticated using (
 id=(select auth.uid()) and exists(select from public.myr_user_roles where user_id=(select auth.uid()) and role='tenant'));
create policy tenant_self_edit on public.tenant_contacts for update to authenticated using (
 id=(select auth.uid()) and exists(select from public.myr_user_roles where user_id=(select auth.uid()) and role='tenant'))
 with check(id=(select auth.uid()));
create function public.tenant_contact_init() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.role='tenant' then
   insert into public.tenant_contacts(id,full_name,mobile)
    select u.id,left(u.raw_user_meta_data->>'full_name',120),case when u.phone_confirmed_at is not null then '+'||ltrim(u.phone,'+') end
      from auth.users u where u.id=new.user_id on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function public.tenant_contact_init() from public, anon, authenticated;
create trigger init_tenant_contact after insert on public.myr_user_roles for each row execute function public.tenant_contact_init();
insert into public.tenant_contacts(id,full_name,mobile)
 select r.user_id,left(p.full_name,120),left(p.mobile,32) from public.myr_user_roles r join auth.users u on u.id=r.user_id left join public.profiles p on p.id=r.user_id
 where r.role='tenant' on conflict do nothing;
