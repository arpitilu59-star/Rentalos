-- Keep the original entry point available to deployed servers during the rollout.
-- Only trusted servers may pass a version read from the verified attestation.
create or replace function public.wa_pair_device_version(_user uuid,_phone text,_id uuid,_role text,_key text,_version integer)
returns boolean language plpgsql set search_path='' as $$
begin
  if _version is null or (_version not in (14,15,16,17) and not (_version in (18,19,20,21,22,23) and _role is not null and _role in ('tenant','landlord'))) then return false; end if;
  if public.wa_pair_device(_user,_phone,_id,_role,_key) is not true then return false; end if;
  update public.wa_mobile_activations set version_code=_version
    where user_id=_user and challenge_id=_id and role=_role;
  if not found then raise exception 'Missing device activation'; end if;
  return true;
end $$;
revoke all on function public.wa_pair_device_version(uuid,text,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.wa_pair_device_version(uuid,text,uuid,text,text,integer) to service_role;
