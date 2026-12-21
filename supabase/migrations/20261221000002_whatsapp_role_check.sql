-- Only the server may ask this yes/no question. Do not grant access to auth.users.
create or replace function public.wa_role_ok(_user uuid,_role text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from auth.users where id=_user and deleted_at is null and (banned_until is null or banned_until<now())
    and (email_confirmed_at is not null or phone_confirmed_at is not null))
  and exists(select from public.myr_user_roles where user_id=_user and role::text=_role and _role in ('tenant','landlord'))
$$;
revoke all on function public.wa_role_ok(uuid,text) from public,anon,authenticated;
grant execute on function public.wa_role_ok(uuid,text) to service_role;
-- Keep the original entry point available to deployed servers during the rollout.
-- Only trusted servers may pass a version read from the verified attestation.
create or replace function public.wa_pair_device_version(_user uuid,_phone text,_id uuid,_role text,_key text,_version integer)
returns boolean language plpgsql set search_path='' as $$
begin
  if _version is null or _version not in (14,15,16) then return false; end if;
  if public.wa_pair_device(_user,_phone,_id,_role,_key) is not true then return false; end if;
  update public.wa_mobile_activations set version_code=_version
    where user_id=_user and challenge_id=_id and role=_role;
  if not found then raise exception 'Missing device activation'; end if;
  return true;
end $$;
revoke all on function public.wa_pair_device_version(uuid,text,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.wa_pair_device_version(uuid,text,uuid,text,text,integer) to service_role;
