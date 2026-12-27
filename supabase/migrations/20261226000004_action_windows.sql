-- Suppress concurrent identical mutations on every server replica without saving request bodies.
create table public.action_windows (
 fingerprint text primary key check(length(fingerprint)=64),
 claim uuid not null, expires_at timestamptz not null
);
create index action_windows_expiry on public.action_windows(expires_at);
alter table public.action_windows enable row level security;
revoke all on public.action_windows from public,anon,authenticated;
create function public.reserve_action(_fingerprint text,_claim uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 delete from public.action_windows where fingerprint in
   (select fingerprint from public.action_windows where expires_at<now()-interval '1 minute' order by expires_at limit 32 for update skip locked);
 insert into public.action_windows(fingerprint,claim,expires_at)
 values(_fingerprint,_claim,clock_timestamp()+interval '310 seconds')
 on conflict(fingerprint) do update set claim=excluded.claim,expires_at=excluded.expires_at
 where public.action_windows.expires_at<=clock_timestamp();
 return found;
end $$;
create function public.finish_action(_fingerprint text,_claim uuid) returns void
language sql security definer set search_path='' as $$
 update public.action_windows set expires_at=clock_timestamp()+interval '5 seconds'
 where fingerprint=_fingerprint and claim=_claim;
$$;
revoke all on function public.reserve_action(text,uuid),public.finish_action(text,uuid) from public,anon,authenticated;
grant execute on function public.reserve_action(text,uuid),public.finish_action(text,uuid) to service_role;
