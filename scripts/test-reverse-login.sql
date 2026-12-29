begin;
-- All rows, including the synthetic account, roll back together. No messages.
do $$
declare
  r uuid:=gen_random_uuid(); n text:=r::text; a uuid:=gen_random_uuid(); owner_ uuid:=gen_random_uuid();
  e text:=r::text||'@example.invalid'; ticket text:=repeat('f',64);
  h text:=encode(sha256(convert_to(e,'UTF8')),'hex');
  t text:=encode(sha256(convert_to(ticket,'UTF8')),'hex');
  meta jsonb:=jsonb_build_object('wa_signup_ticket',ticket,'intended_role','tenant');
begin
  if not public.wa_login_start(r,'session',n,'source','tenant',true,h) then raise exception 'start'; end if;
  if public.wa_login_start(a,'second',n,'source','tenant',true,h) then raise exception 'rate'; end if;
  if public.wa_login_step(r,'session',n,'tenant','check','test')<>'waiting' then raise exception 'premature'; end if;
  if public.wa_login_step(r,'session',n,'landlord','check','test')<>'expired' then raise exception 'portal'; end if;
  if public.wa_login_step(r,'bad',n,'tenant','check','test')<>'expired' then raise exception 'secret'; end if;
  if public.wa_login_step(r,'session','another','tenant','check','test')<>'expired' then raise exception 'number'; end if;
  begin
    insert into auth.users(id,email,raw_user_meta_data) values(owner_,e,'{}');
    raise exception 'unexpected signup';
  exception when raise_exception then if sqlerrm not like 'Verify WhatsApp%' then raise; end if; end;
  update public.wa_login_attempts set confirmed_at=now() where ref=r;
  if public.wa_login_step(r,'session',n,'tenant','check','test',t)<>'email' then raise exception 'email'; end if;
  begin
    insert into auth.users(id,email,raw_user_meta_data) values(owner_,'wrong'||e,meta);
    raise exception 'wrong email';
  exception when raise_exception then if sqlerrm not like 'Start a new%' then raise; end if; end;
  insert into auth.users(id,email,raw_user_meta_data) values(owner_,e,meta);
  if exists(select from auth.users where id=owner_ and raw_user_meta_data?'wa_signup_ticket') then raise exception 'leaked'; end if;
  for i in 1..5 loop
    if public.wa_login_step(r,'session',n,'tenant','verify','test')<>'verify' then raise exception 'verify';end if;
  end loop;
  if public.wa_login_step(r,'session',n,'tenant','verify','test')<>'expired' then raise exception 'limit';end if;
  if public.wa_login_step(r,'session',n,'tenant','finish','test',null,owner_)<>'expired' then raise exception 'unconfirmed';end if;
  update auth.users set email_confirmed_at=now() where id=owner_;
  if public.wa_login_step(r,'session',n,'tenant','finish','test',null,owner_)<>'done' then raise exception 'finish';end if;
  if public.wa_login_step(r,'session',n,'tenant','finish','test',null,owner_)<>'expired' then raise exception 'replay';end if;
  insert into public.myr_user_roles(user_id,role) values(owner_,'landlord') on conflict do nothing;
  if not public.wa_login_start(a,'another',n,'source','landlord',false,null) then raise exception 'separate'; end if;
  update public.wa_login_attempts set confirmed_at=now() where ref=a;
  if public.wa_login_step(a,'another',n,'landlord','check','test')<>owner_::text then raise exception 'login'; end if;
  if public.wa_login_step(a,'another',n,'landlord','check','test')<>'expired' then raise exception 'replay'; end if;
  if has_table_privilege('anon','public.wa_login_attempts','select') or has_table_privilege('authenticated','public.wa_login_numbers','insert') or has_function_privilege('authenticated','public.wa_login_step(uuid,text,text,text,text,text,text,uuid)','execute') then raise exception 'grants'; end if;
end $$;
rollback;
