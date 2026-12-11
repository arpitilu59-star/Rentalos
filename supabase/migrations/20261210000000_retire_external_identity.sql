-- Keep the original migration in history for previously deployed databases.
-- Preserve existing review records if an older installation has used this provider.
revoke all on public.digilocker_checks from public, anon, authenticated, service_role;
do $$
begin
  if not exists (select 1 from public.digilocker_checks) then
    drop table public.digilocker_checks;
  end if;
end $$;
