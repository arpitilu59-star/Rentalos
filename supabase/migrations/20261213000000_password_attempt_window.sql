-- Reserve before password verification to keep concurrent submissions inside the limit.
create schema if not exists rentalos_private;
revoke all on schema rentalos_private from public, anon, authenticated;

create table rentalos_private.password_attempts (
  id uuid primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index on rentalos_private.password_attempts(account_id, attempted_at);
alter table rentalos_private.password_attempts enable row level security;
revoke all on rentalos_private.password_attempts from public, anon, authenticated;

create function public.reserve_password_attempt(account_email text, attempt_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  account uuid;
begin
  select id into account from auth.users
    where lower(email) = lower(trim(account_email)) and is_sso_user is not true limit 1;
  -- The identity provider returns the same credential error for an unknown address.
  if account is null then return true; end if;
  perform pg_advisory_xact_lock(hashtextextended(account::text, 8317));
  delete from rentalos_private.password_attempts
    where account_id = account and attempted_at <= clock_timestamp() - interval '5 hours';
  if (select count(*) from rentalos_private.password_attempts where account_id = account) >= 5 then
    return false;
  end if;
  insert into rentalos_private.password_attempts(id,account_id) values (attempt_id,account);
  return true;
end $$;

create function public.release_password_attempt(attempt_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from rentalos_private.password_attempts where id = attempt_id;
$$;
revoke all on function public.reserve_password_attempt(text,uuid), public.release_password_attempt(uuid)
  from public, anon, authenticated;
grant execute on function public.reserve_password_attempt(text,uuid), public.release_password_attempt(uuid)
  to service_role;

-- A password changed after a verified recovery must immediately work on every portal.
create function rentalos_private.clear_changed_password_attempts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from rentalos_private.password_attempts where account_id = new.id;
  return new;
end $$;
revoke all on function rentalos_private.clear_changed_password_attempts() from public, anon, authenticated;
create trigger rentalos_password_changed after update of encrypted_password on auth.users
for each row when (old.encrypted_password is distinct from new.encrypted_password)
execute function rentalos_private.clear_changed_password_attempts();

