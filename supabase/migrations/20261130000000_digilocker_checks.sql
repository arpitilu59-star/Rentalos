create table public.digilocker_checks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verified_at timestamptz not null,
  document_label text not null
);
alter table public.digilocker_checks enable row level security;
revoke all on public.digilocker_checks from public, anon, authenticated;
grant select on public.digilocker_checks to authenticated;
grant select, insert, update, delete on public.digilocker_checks to service_role;
create policy read_own_digilocker_check on public.digilocker_checks
  for select to authenticated using ((select auth.uid()) = user_id);
