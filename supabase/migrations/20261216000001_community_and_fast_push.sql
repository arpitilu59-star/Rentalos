-- Private survey answers are separate from opt-in product reviews.
create table public.community_forms (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(title) between 2 and 100),
  intro text not null check(length(intro)<=240),
  title_hi text not null check(length(title_hi) between 2 and 100),
  intro_hi text not null check(length(intro_hi)<=240),
  preset boolean not null default false,
  questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions)<=20),
  starts_at timestamptz,
  ends_at timestamptz,
  check (ends_at is null or starts_at is null or ends_at>starts_at),
  notify_once boolean not null default false,
  notified_at timestamptz,
  accepting boolean not null default false,
  featured boolean not null default false,
  popup boolean not null default false check(not popup or (featured and accepting)),
  created_at timestamptz not null default now()
);
create unique index community_featured on public.community_forms(featured) where featured;
insert into public.community_forms(id,title,intro,title_hi,intro_hi,preset,questions,accepting,featured,popup)
  values('c0b890c5-b677-4212-81cc-90db23db20be','What would make you trust a rental?','Help your neighbourhood rent with confidence. Tell us what you need before a visit.','किराये पर भरोसा कैसे बढ़ेगा?','आपकी राय से आपके इलाके में किराये का अनुभव बेहतर हो सकता है। बताइए, जगह देखने से पहले आप क्या जानना चाहेंगे?',true,'[]',true,true,true);
alter table public.community_forms enable row level security;
revoke all on public.community_forms from public,anon,authenticated;
grant select,insert,update on public.community_forms to service_role;

create function public.change_community_form(_id uuid,_action text) returns void
language plpgsql security definer set search_path='' as $$
begin
  lock table public.community_forms in share row exclusive mode;
  if not exists(select 1 from public.community_forms where id=_id) then raise exception 'Unknown form';end if;
  if _action='feature' then
    update public.community_forms set featured=false,popup=false where featured;
    update public.community_forms set featured=true,accepting=true,popup=false where id=_id;
  elsif _action='pause' then
    update public.community_forms set accepting=false,popup=false,notify_once=false where id=_id;
  elsif _action in ('notify','cancel') then
    update public.community_forms set notify_once=(_action='notify') where id=_id and notified_at is null and
      (_action='cancel' or (accepting and (ends_at is null or ends_at>now())));
    if not found then raise exception 'Unavailable';end if;
  elsif _action='open' then
    update public.community_forms set accepting=true where id=_id;
  elsif _action in ('show','hide') then
    update public.community_forms set popup=(_action='show') where id=_id and featured and accepting;
    if not found then raise exception 'Inactive';end if;
  else raise exception 'Invalid action'; end if;
end $$;
revoke all on function public.change_community_form(uuid,text) from public,anon,authenticated;
grant execute on function public.change_community_form(uuid,text) to service_role;

-- The administrator opts in explicitly per form. A resumed or edited form never sends twice.
create function rentalos_private.notify_surveys() returns void
language plpgsql security definer set search_path='' as $$
declare f record;
begin
  for f in select id,title,intro from public.community_forms
    where notify_once and notified_at is null and accepting and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())
    for update skip locked loop
    insert into public.myr_notifications(user_id,kind,title,body,link)
      select distinct t.user_id,'survey',left(f.title,80),left(f.intro,135)||' · Open the form in English or Hindi.','/survey?form='||f.id
        from public.push_tokens t;
    update public.community_forms set notified_at=now(),notify_once=false where id=f.id;
  end loop;
end $$;
revoke all on function rentalos_private.notify_surveys() from public,anon,authenticated;
do $schedule$ begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
   perform cron.schedule('rentalos-survey-once','* * * * *','select rentalos_private.notify_surveys()');
 end if;
end $schedule$;

create table public.rental_surveys (
  form_id uuid not null references public.community_forms(id),
  id uuid not null,
  contact_hash text,
  answers jsonb not null check(jsonb_typeof(answers)='object'),
  source text not null check(source in ('landing','whatsapp','group','instagram','app','direct')),
  created_at timestamptz not null default now(),
  primary key (form_id,id),
  unique(form_id,contact_hash)
);
create index rental_surveys_recent on public.rental_surveys(form_id,created_at desc);
create table public.rental_reviews (
  id uuid primary key default gen_random_uuid(),
  author_hash text not null,
  display_name text not null check(length(trim(display_name)) between 2 and 60),
  role text not null check(role in ('tenant','landlord')),
  stars integer not null check(stars between 1 and 5),
  body text not null check(length(body) between 15 and 400),
  consented_at timestamptz not null default now(),
  state text not null default 'pending' check(state in ('pending','published','hidden')),
  unique (author_hash,role)
);
alter table public.rental_surveys enable row level security;
alter table public.rental_reviews enable row level security;
revoke all on public.rental_surveys,public.rental_reviews from public,anon,authenticated;
grant select,insert,update,delete on public.rental_surveys,public.rental_reviews to service_role;
create table rentalos_private.survey_buckets (
  digest text primary key, hits int not null, expires_at timestamptz not null
);
revoke all on rentalos_private.survey_buckets from public,anon,authenticated;
create function public.record_rental_survey(_bucket text, _answers jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare hits_now int;
begin
  delete from rentalos_private.survey_buckets where expires_at < now();
  insert into rentalos_private.survey_buckets as b values(_bucket,1,now()+interval '10 minutes')
    on conflict(digest) do update set hits = b.hits+1 returning hits into hits_now;
  if hits_now > 30 then return false; end if;
  perform 1 from public.community_forms where id=(_answers->>'form_id')::uuid and accepting and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())
    and (_answers->>'source'<>'landing' or featured) for share;
  if not found then return null; end if;
  insert into public.rental_surveys(form_id,id,contact_hash,answers,source)
    values ((_answers->>'form_id')::uuid,(_answers->>'id')::uuid,_answers->>'contact_hash',_answers->'answers',_answers->>'source')
    on conflict do nothing;
  return true;
end $$;
revoke all on function public.record_rental_survey(text,jsonb) from public,anon,authenticated;
grant execute on function public.record_rental_survey(text,jsonb) to service_role;

-- Claim and read delivery preferences in the same transaction as authenticating the wake.
-- No authenticated client can read tokens or trigger work with this function.
create function public.take_device_push(_nonce uuid,_lease uuid,_limit int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare batch jsonb;
begin
  if _nonce is not null and not public.consume_device_push_wakeup(_nonce) then return null; end if;
  -- Expired or stopped surveys must not be re-sent after quiet hours.
  delete from public.push_deliveries d using public.myr_notifications n
   where n.kind='survey' and n.id=d.notification_id and d.ticket_id is null and not exists(
    select 1 from public.community_forms f where n.link='/survey?form='||f.id and f.accepting
      and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()));
  update public.myr_notifications n set push_sent_at=now()
   where n.kind='survey' and n.push_sent_at is null and not exists(
    select 1 from public.community_forms f where n.link='/survey?form='||f.id and f.accepting
      and (f.starts_at is null or f.starts_at<=now()) and (f.ends_at is null or f.ends_at>now()));
  select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object('prefs',to_jsonb(p)) order by d.ticket_id is not null,d.delivery_id),'[]'::jsonb)
    into batch from public.claim_device_push(_limit,_lease) d
    left join public.notification_prefs p on p.user_id=d.user_id;
  return batch;
end $$;
revoke all on function public.take_device_push(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.take_device_push(uuid,uuid,int) to service_role;

-- A private browser key lets a guest replace or withdraw their own review. The raw key is never stored.
create function public.save_public_review(_bucket text,_author text,_role text,_name text,_body text,_stars int) returns text
language plpgsql security definer set search_path='' as $$
declare attempts int; outcome text;
begin
  delete from rentalos_private.survey_buckets where expires_at < now();
  insert into rentalos_private.survey_buckets as b values(_bucket,1,now()+interval '10 minutes')
    on conflict(digest) do update set hits=b.hits+1 returning hits into attempts;
  if attempts>10 then return 'limited'; end if;
  insert into public.rental_reviews as r(author_hash,role,display_name,stars,body,state)
    values(_author,_role,_name,_stars,_body,'published')
    on conflict(author_hash,role) do update set
      display_name=excluded.display_name,body=excluded.body,stars=excluded.stars,consented_at=clock_timestamp(),
      state=case when r.state='published' then 'published' else 'pending' end
    returning state into outcome;
  return outcome;
end $$;
revoke all on function public.save_public_review(text,text,text,text,text,int) from public,anon,authenticated;
grant execute on function public.save_public_review(text,text,text,text,text,int) to service_role;
