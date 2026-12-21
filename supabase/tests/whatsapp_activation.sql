-- Exercise the same role as PostgREST. No messages are dispatched.
begin;
do $qa$
declare u uuid; ch uuid; account_role text; num text;
begin
 if has_function_privilege('anon','public.wa_role_ok(uuid,text)','EXECUTE') or
    has_function_privilege('authenticated','public.wa_role_ok(uuid,text)','EXECUTE') then raise exception 'public auth lookup'; end if;
 foreach account_role in array array['tenant','landlord'] loop
 u:=gen_random_uuid();
 ch:=gen_random_uuid();
 num:=case when account_role='tenant' then '+919000000001' else '+919000000003' end;
 insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data,created_at,updated_at)
 values (u,'qa-'||u||'@example.invalid','{}','{}',now(),now());
update auth.users set email_confirmed_at=now() where id=u;
insert into public.myr_user_roles(user_id,role) values(u,case when account_role='tenant' then 'tenant'::public.myr_role else 'landlord'::public.myr_role end) on conflict do nothing;
set local role service_role;
if public.wa_begin_activation(u,'invalid',num,repeat('e',64)) then raise exception 'invalid role';end if;
if not public.wa_begin_activation(u,account_role,num,repeat('f',64)) then raise exception 'challenge';end if;
if public.wa_begin_activation(u,account_role,num,repeat('e',64)) then raise exception 'cooldown';end if;
if public.wa_pair_device_version(u,num,ch,account_role,repeat('a',64),13) then raise exception 'invalid version';end if;
if not public.wa_pair_device_version(u,num,ch,account_role,repeat('a',64),16) then raise exception 'pair';end if;
if not exists(select from public.wa_mobile_activations where challenge_id=ch and version_code=16) then raise exception 'device version';end if;
if exists(select from public.wa_access(u,num)) then raise exception 'early grant';end if;
update public.whatsapp_profile_challenges set code_hash='chat:test',chat_presented_at=now() where user_id=u;
if public.wa_start_from_chat('+919000000002',now(),'wa-synthetic-1')<>'none' then raise exception 'other phone';end if;
if public.wa_start_from_chat(num,now()-interval '30 seconds','wa-synthetic-2')<>'none' then raise exception 'earlier start';end if;
if public.wa_start_from_chat(num,now(),'wa-synthetic-3'||account_role)<>account_role then raise exception 'link';end if;
if not exists(select from public.whatsapp_links where user_id=u and chat_started_at is not null and not opted_in) then raise exception 'consent';end if;
if public.wa_confirm_device(u,ch,'chat:test')<>'expired' then raise exception 'replay';end if;
if (select count(*) from public.wa_access(u,num))<>1 then raise exception 'scope';end if;
perform public.unlink_whatsapp_profile(u);
if exists(select from public.wa_mobile_activations where user_id=u) then raise exception 'unlink';end if;
reset role;
end loop;
end $qa$;
select 'Both apps under service_role, access checks, cooldown, sender, START, duplicate, consent and unlink OK' as result;
rollback;
