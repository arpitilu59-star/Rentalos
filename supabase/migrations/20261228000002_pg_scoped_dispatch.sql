create or replace function public.pg_delivery(_op text,_data jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare
 j record; key_ text; event_ text:=_data->>'event'; number_ text:=_data->>'phone';
 provider text:=_data->>'provider'; stage_ text:=_data->>'stage'; job uuid:=(_data->>'job')::uuid;
begin
 if _op='take' then
   update pg_outbox set stage='unknown',updated_at=now() where stage='sending' and updated_at<now()-interval '2 minutes';
   select o.id,o.grant_id,o.revision,t.phone into j from pg_outbox o
   join pg_targets t on t.id=o.grant_id and t.revision=o.revision
   join pg_permissions c on c.id=o.permission_id and c.property_id=t.property_id and c.phone=t.phone
   where o.stage='queued' and o.due_at<=now() and o.attempts<3 and c.withdrawn_at is null
    and t.state='pending' and t.expires_at>now() and t.tenant_user_id is null
    and (not (_data ? 'scope') or
      (t.property_id=(_data->'scope'->>'property')::uuid and
        (case when _data->'scope'->>'kind'='owner' then t.owner_id
              when _data->'scope'->>'kind'='permission' then c.actor end)=(_data->'scope'->>'actor')::uuid))
   order by o.due_at,o.id limit 1 for update of o skip locked;
   if not found then return null;end if;
   update pg_grants set digest=_data->>'digest' where id=j.grant_id and state='pending' and revision=j.revision;
   if not found then return null;end if;
   update pg_outbox set stage='sending',updated_at=now(),attempts=attempts+1 where id=j.id;
   return jsonb_build_object('job',j.id,'phone',j.phone);
 elsif _op='result' then
   update pg_outbox set stage=case when stage_='retry' and attempts<3 then 'queued'
     when stage_ in ('sent','simulated','unknown') then stage_ else 'failed' end,
     due_at=now()+interval '1 minute'*power(3,attempts),updated_at=now(),provider_id=provider
     where id=job and stage='sending';
 elsif _op='status' then
   if provider is null or stage_ not in ('sent','delivered','read','failed') then return null;end if;
   select id into job from pg_outbox where provider_id=provider or
     (id=job and provider_id is null and stage in ('unknown','sending')) for update;
   if not found then return null;end if;
   key_:='delivery:'||provider||':'||stage_;
   insert into pg_events values(key_,now()) on conflict do nothing;
   if not found then return null;end if;
   update pg_outbox set provider_id=provider,updated_at=now(),stage=case
     when stage_ in ('read','delivered') then 'delivered'
     when stage_='failed' then 'failed' when stage='failed' then stage else 'sent' end
   where id=job and stage not in ('cancelled','delivered','simulated');
 elsif _op='optout' and number_ is not null and event_ is not null then
   perform pg_advisory_xact_lock(hashtext(number_));
   insert into pg_events values('in:'||event_,now()) on conflict do nothing;
   if not found then return null;end if;
   update pg_permissions set withdrawn_at=now(),withdrawal=stage_ where phone=number_ and withdrawn_at is null;
   if stage_='wrong' then update pg_grants set state='wrong',digest=null where phone=number_ and state='pending';end if;
   update pg_outbox o set stage='cancelled',updated_at=now() from pg_grants g where o.grant_id=g.id and g.phone=number_ and o.stage in ('queued','sending');
 else raise exception 'Denied';end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.pg_delivery(text,jsonb) from public,anon,authenticated;
grant execute on function public.pg_delivery(text,jsonb) to service_role;
