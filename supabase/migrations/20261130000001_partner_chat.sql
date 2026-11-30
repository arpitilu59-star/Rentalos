create table public.partner_chat_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null,
  inbound_id text not null unique,
  reply_to text unique,
  command jsonb not null,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  consumed_at timestamptz
);
alter table public.partner_chat_actions enable row level security;
revoke all on public.partner_chat_actions from public, anon, authenticated;
grant all on public.partner_chat_actions to service_role;
create index partner_chat_current on public.partner_chat_actions(user_id, phone_e164, expires_at) where consumed_at is null;

-- Supabase confirms the phone before this number can be linked. Opt-in remains a separate choice.
create function public.sync_confirmed_rental_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare phone text;
begin
  if tg_op = 'UPDATE' and new.phone is not distinct from old.phone and new.phone_confirmed_at is not distinct from old.phone_confirmed_at then return new; end if;
  if new.phone_confirmed_at is null or new.phone is null or new.phone = '' then
    if tg_op = 'UPDATE' and old.phone_confirmed_at is not null then
      delete from public.whatsapp_links where user_id=new.id and phone_e164='+'||ltrim(old.phone,'+');
    end if;
    return new;
  end if;
  phone := '+'||ltrim(new.phone,'+');
  if phone !~ '^\+[1-9][0-9]{7,14}$' then return new; end if;
  -- A newly proved phone must never continue controlling a previous user's account.
  delete from public.whatsapp_links where phone_e164=phone and user_id<>new.id;
  insert into public.whatsapp_links(user_id,phone_e164,verified,opted_in,last_verified_at)
  values(new.id,phone,true,false,now())
  on conflict (user_id) do update set phone_e164=excluded.phone_e164,verified=true,
    opted_in=public.whatsapp_links.phone_e164=excluded.phone_e164 and public.whatsapp_links.opted_in,last_verified_at=now();
  return new;
end $$;
revoke all on function public.sync_confirmed_rental_phone() from public, anon, authenticated;
create trigger rentalos_confirmed_phone after insert or update of phone,phone_confirmed_at on auth.users
for each row execute function public.sync_confirmed_rental_phone();
