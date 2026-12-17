-- No historical payment is inferred. Rent advances are separate, payable bills.
alter table public.bills
  add column advance_bill_id uuid references public.bills(id) on delete no action,
  add column advance_credit numeric not null default 0 check (advance_credit >= 0);
create unique index bills_one_rent_advance on public.bills(tenant_id)
  where bill_kind='rent_advance';
create unique index bills_apply_advance_once on public.bills(advance_bill_id)
  where advance_bill_id is not null;

create function public.apply_rent_advance() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  agreed numeric;
  source public.bills%rowtype;
begin
  if tg_op='DELETE' then
    if pg_trigger_depth()=1 and (old.advance_bill_id is not null
        or (old.bill_kind='rent_advance' and (old.amount_paid>0 or old.status='paid'))) then
      raise exception 'Cannot delete a paid advance or its settlement';
    end if;
    return old;
  end if;
  if tg_op='UPDATE' then
    if new.bill_kind is distinct from old.bill_kind and
       (new.bill_kind='rent_advance' or old.bill_kind='rent_advance')
       or new.advance_bill_id is distinct from old.advance_bill_id
       or new.advance_credit is distinct from old.advance_credit then
      raise exception 'Cannot change an advance or its allocation';
    end if;
    if old.bill_kind='rent_advance' or old.advance_bill_id is not null then
      if (new.id,new.owner_id,new.tenant_id,new.room_id,new.rent_amount,new.total_amount,
          new.rent_period_start,new.rent_period_end,new.bill_kind,new.archived)
         is distinct from
         (old.id,old.owner_id,old.tenant_id,old.room_id,old.rent_amount,old.total_amount,
          old.rent_period_start,old.rent_period_end,old.bill_kind,old.archived)
         and (new.tenant_id is not null or pg_trigger_depth()=1) then
        raise exception 'Cannot reassign or change a rent advance or settlement';
      end if;
      if old.bill_kind='rent_advance' and (new.status is distinct from 'paid'
         or new.amount_paid is distinct from old.total_amount)
         and exists (select 1 from public.bills b where b.advance_bill_id=old.id) then
        raise exception 'This advance is already in use.';
      end if;
    end if;
    return new;
  end if;

  new.advance_credit := 0;
  if new.bill_kind is distinct from 'rent_advance' and new.advance_bill_id is null then
    return new;
  end if;
  select coalesce(t.rent_share,r.rent_amount) into agreed
    from public.tenants t join public.rooms r on r.id=t.room_id and r.owner_id=t.owner_id
    where t.id=new.tenant_id and t.room_id=new.room_id and t.owner_id=new.owner_id and t.active;
  if agreed is null or agreed<=0 or agreed is distinct from new.rent_amount then
    raise exception 'Use the current agreed rent for this bill.';
  end if;
  if new.rent_period_start is null or new.rent_period_end is null or
     new.rent_period_end<=new.rent_period_start or new.status is distinct from 'pending'
     or coalesce(new.amount_paid,0)<>0 or new.archived is true then
    raise exception 'Review billing dates and payment status';
  end if;
  if new.bill_kind='rent_advance' then
    if new.advance_bill_id is not null then raise exception 'Invalid advance'; end if;
    new.electricity_amount:=0; new.units_consumed:=0;
    new.prev_reading:=0; new.curr_reading:=0;
    new.cleaning_amount:=0; new.water_amount:=0; new.previous_dues:=0;
    new.other_charges:=0; new.other_charges_note:=null;
    new.total_amount:=agreed;
    return new;
  end if;
  -- Runs after z_snapshot_bill_room_charges. Never credit utilities or earlier debts.
  select * into source from public.bills b
    where b.id=new.advance_bill_id and b.bill_kind='rent_advance'
      and b.tenant_id=new.tenant_id and b.room_id=new.room_id and b.owner_id=new.owner_id
      and b.status='paid' and b.amount_paid=b.total_amount and not b.archived
      and b.rent_period_start<=new.rent_period_start for update;
  if not found or new.bill_kind is distinct from 'monthly' or
     source.total_amount<>agreed or new.total_amount<agreed or
     least(new.electricity_amount,new.cleaning_amount,new.water_amount,new.previous_dues,new.other_charges)<0 then
    raise exception 'Review the paid advance for this tenant and room';
  end if;
  new.advance_credit:=agreed;
  new.total_amount:=new.total_amount-agreed;
  if new.total_amount=0 then new.status:='paid'; new.paid_at:=now(); end if;
  return new;
end;
$$;
revoke all on function public.apply_rent_advance() from public,anon,authenticated;
create trigger zz_apply_rent_advance before insert or update or delete on public.bills
  for each row execute function public.apply_rent_advance();

-- One transaction for a submitted proof or a manual payment. Never trusts an app-supplied owner.
create function public.post_bill_payment(_owner uuid, _decision text,
  _proof uuid default null, _bill uuid default null, _amount numeric default null,
  _expected_paid numeric default null, _method text default null, _note text default null)
returns text language plpgsql security invoker set search_path='' as $$
declare
  p public.payments%rowtype;
  b public.bills%rowtype;
  paid numeric;
  result text;
begin
  if _decision in ('verify','reject') then
    select * into p from public.payments where id=_proof and owner_id=_owner for update;
    if not found or p.verification_status is null or p.verification_status not in ('submitted','pending') then
      raise exception 'Payment is unavailable or already reviewed';
    end if;
    if (_bill is not null and _bill is distinct from p.bill_id) or
       (_amount is not null and _amount is distinct from p.amount) then
      raise exception 'This payment has changed';
    end if;
    _bill:=p.bill_id;
    _amount:=p.amount;
  elsif _decision is distinct from 'manual' or _proof is not null then
    raise exception 'Invalid decision';
  end if;
  select * into b from public.bills where id=_bill and owner_id=_owner for update;
  if not found then raise exception 'Bill unavailable'; end if;
  if _decision='reject' then
    update public.payments set verification_status='rejected',verified_at=now(),verified_by=_owner where id=p.id;
    return 'rejected';
  end if;
  if b.status='paid' or b.archived or _amount is null or _amount<=0 or round(_amount,2)<>_amount or
     (_decision='manual' and _expected_paid is distinct from coalesce(b.amount_paid,0)) then
    raise exception 'Bill has changed. Check the remaining amount.';
  end if;
  paid:=coalesce(b.amount_paid,0)+_amount;
  if paid>b.total_amount then raise exception 'Payment exceeds balance'; end if;
  result:=case when paid=b.total_amount then 'paid' else 'partial' end;
  update public.bills set amount_paid=paid,status=result,paid_at=case when result='paid' then now() end where id=b.id;
  if _decision='manual' then
    insert into public.payments(owner_id,bill_id,amount,method,note,verification_status,verified_at,verified_by)
      values (_owner,b.id,_amount,left(_method,30),left(_note,200),'verified',now(),_owner);
  else
    update public.payments set verification_status='verified',verified_at=now(),verified_by=_owner where id=p.id;
  end if;
  return result;
end;
$$;
revoke all on function public.post_bill_payment(uuid,text,uuid,uuid,numeric,numeric,text,text) from public,anon,authenticated;
grant execute on function public.post_bill_payment(uuid,text,uuid,uuid,numeric,numeric,text,text) to service_role;

-- No public destination until the owner supplies the link from their Google Business Profile.
create table public.company_review_destination (
  singleton boolean primary key default true check (singleton),
  url text check (length(url) between 1 and 300),
  changed_at timestamptz not null default now()
);
alter table public.company_review_destination enable row level security;
revoke all on public.company_review_destination from public,anon,authenticated;
grant select,insert,update on public.company_review_destination to service_role;

-- One bounded lookup per queue instead of a network round trip per room.
create function public.latest_meter_readings(_owner uuid, _rooms uuid[])
returns table (room_id uuid, reading numeric) language sql stable security invoker set search_path='' as $$
  select distinct on (r.room_id) r.room_id, r.reading::numeric
  from public.meter_readings r where r.owner_id=_owner and r.room_id=any(_rooms[1:50])
  order by r.room_id,r.reading_date desc,r.created_at desc, r.id desc
$$;
revoke all on function public.latest_meter_readings(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.latest_meter_readings(uuid,uuid[]) to service_role;
