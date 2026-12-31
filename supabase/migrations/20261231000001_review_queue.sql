create unique index if not exists one_pending_kyc_tenancy on public.verifications(owner_id,tenant_id)
  where kind='tenant' and status='pending';
create unique index if not exists one_pending_kyc_property on public.verifications(owner_id,property_id)
  where kind='property' and status='pending';

-- Keep one pending identity check per user and allow a separate selfie.
create unique index if not exists one_pending_kyc_identity on public.tenant_documents(user_id)
  where status = 'pending' and doc_type <> 'photo';
create unique index if not exists one_pending_kyc_owner on public.myr_verifications(user_id,kind)
  where status = 'pending';

create or replace function public.preserve_pending_attachments()
returns trigger language plpgsql set search_path='' as $$
begin
  if old.status='pending' and new.status='pending' and (
    (old.id_doc_path is not null and new.id_doc_path is distinct from old.id_doc_path) or
    (old.selfie_path is not null and new.selfie_path is distinct from old.selfie_path) or
    (old.property_doc_path is not null and new.property_doc_path is distinct from old.property_doc_path)
  ) then
    raise exception 'Verification can take up to 48 hours. No need to submit this document again.';
  end if;
  return new;
end $$;
revoke all on function public.preserve_pending_attachments() from public, anon, authenticated;
drop trigger if exists preserve_pending_attachments on public.myr_verifications;
create trigger preserve_pending_attachments before update of id_doc_path,selfie_path,property_doc_path
  on public.myr_verifications for each row execute function public.preserve_pending_attachments();

-- Keep the original entry point available to deployed servers during the rollout.
-- Only trusted servers may pass a version read from the verified attestation.
create or replace function public.wa_pair_device_version(_user uuid,_phone text,_id uuid,_role text,_key text,_version integer)
returns boolean language plpgsql set search_path='' as $$
begin
  if _version is null or (_version not in (14,15,16,17) and not (_version in (18,19,20,21,22,23,24) and _role is not null and _role in ('tenant','landlord'))) then return false; end if;
  if public.wa_pair_device(_user,_phone,_id,_role,_key) is not true then return false; end if;
  update public.wa_mobile_activations set version_code=_version
    where user_id=_user and challenge_id=_id and role=_role;
  if not found then raise exception 'Missing device activation'; end if;
  return true;
end $$;
revoke all on function public.wa_pair_device_version(uuid,text,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.wa_pair_device_version(uuid,text,uuid,text,text,integer) to service_role;
