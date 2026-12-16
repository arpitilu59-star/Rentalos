-- Tenancy is the authority, including landlord-confirmed manual assignments.
drop policy if exists "room reviews tenant write" on public.room_reviews;
revoke insert,update,delete on public.room_reviews from public,anon,authenticated;
revoke select on public.room_reviews from public,anon,authenticated;
grant select(id,room_id,rating,body,matched_expectations,created_at) on public.room_reviews to anon,authenticated;

create function public.can_review_stay(_room uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.tenants t where t.room_id=_room
   and t.tenant_user_id=auth.uid() and t.active and t.move_in_date <= (now() at time zone 'Asia/Kolkata')::date);
$$;
create function public.save_stay_review(_room uuid,_stars int,_body text,_matched boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.can_review_stay(_room) then
  raise exception 'Only a current tenant can review this room after moving in.';
 end if;
 if _stars is null or _stars not between 1 and 5 or length(trim(coalesce(_body,''))) not between 1 and 1000 or _matched is null then
  raise exception 'Give a rating, a review and a listing match answer.';
 end if;
 insert into public.room_reviews(room_id,tenant_user_id,rating,body,matched_expectations)
 values(_room,auth.uid(),_stars,trim(_body),_matched)
 on conflict(room_id,tenant_user_id) do update set rating=excluded.rating,body=excluded.body,matched_expectations=excluded.matched_expectations,created_at=now();
end;
$$;
revoke all on function public.can_review_stay(uuid),public.save_stay_review(uuid,int,text,boolean) from public,anon;
grant execute on function public.can_review_stay(uuid),public.save_stay_review(uuid,int,text,boolean) to authenticated;

create table public.admin_notices(
 id uuid primary key, created_at timestamptz not null default now(), created_by uuid not null,
 audience text not null check (audience in ('tenant','landlord','both')),
 title text not null check (length(title) between 1 and 80),
 body text not null check (length(body) between 1 and 400),
 destination text not null check(destination in ('message','survey','review','app-update','bookings','bills','meters')),
 recipients integer not null default 0
);
alter table public.admin_notices enable row level security;
revoke all on public.admin_notices from public,anon,authenticated;
grant select on public.admin_notices to service_role;
alter table public.myr_notifications add column target_app text check(target_app in ('tenant','landlord'));
-- Scope even shared destinations like /review to the app selected by the sender.
create function rentalos_private.restrict_app_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.myr_notifications n join public.push_tokens t on t.id=new.device_id
    where n.id=new.notification_id and n.target_app is not null and t.app_role is distinct from n.target_app) then return null; end if;
 return new;
end;
$$;
create trigger restrict_app_push before insert on public.push_deliveries for each row execute function rentalos_private.restrict_app_push();
create function public.admin_broadcast(_admin uuid,_id uuid,_audience text,_title text,_body text,_destination text,_preview boolean)
returns int language plpgsql security definer set search_path='' as $$
declare recipients_count int; target text; survey_id uuid;
begin
 if not exists(select from public.admin_users where active and user_id=_admin and role::text in ('root_owner','full_admin')) then
   raise exception 'Full administrator required';
 end if;
 if _audience='both' and _destination in ('bookings','bills','meters') then raise exception 'Choose a single app';end if;
 if _preview then
   select count(distinct t.user_id) into recipients_count from public.push_tokens t
     left join public.notification_prefs p on p.user_id=t.user_id
     where (_audience='both' or t.app_role=_audience) and coalesce(p.push_enabled,true) and coalesce(p.account,true);
   return recipients_count;
 end if;
 insert into public.admin_notices(id,created_by,audience,title,body,destination)
 values(_id,_admin,_audience,trim(_title),trim(_body),_destination) on conflict(id) do nothing;
 if not found then
   select recipients into recipients_count from public.admin_notices where id=_id and created_by=_admin and audience=_audience and destination=_destination and title=trim(_title) and body=trim(_body);
   if not found then raise exception 'New announcement ID required'; end if;
   return recipients_count;
 end if;
 if _destination='survey' then
   select id into survey_id from public.community_forms where featured and accepting
     and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now());
   if survey_id is null then raise exception 'No live featured survey'; end if;
 end if;
 target:=case _destination
   when 'message' then null when 'survey' then '/survey?form='||survey_id when 'review' then '/review'
   when 'app-update' then '/#android-apps'
   when 'meters' then case when _audience='tenant' then '/tenant?section=meter' else '/meters' end
   when 'bills' then case when _audience='tenant' then '/tenant?section=bills' else '/bills' end
   else (case when _audience='tenant' then '/myr/' else '/' end)||_destination end;
 insert into public.myr_notifications(user_id,kind,title,body,link,target_app)
   select distinct t.user_id,case _destination when 'survey' then 'survey' when 'app-update' then 'app_update' else 'announcement' end,
     trim(_title),trim(_body),target,nullif(_audience,'both')
   from public.push_tokens t left join public.notification_prefs p on p.user_id=t.user_id
   where (_audience='both' or t.app_role=_audience) and coalesce(p.push_enabled,true) and coalesce(p.account,true);
 get diagnostics recipients_count=row_count;
 update public.admin_notices set recipients=recipients_count where id=_id;
 return recipients_count;
end;
$$;
revoke all on function public.admin_broadcast(uuid,uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_broadcast(uuid,uuid,text,text,text,text,boolean) to service_role;
