-- Run after trip.sql (and kakao.sql) on an existing project to also sync
-- honeymoon itinerary rows (trip/일정) to the Kakao Talk calendar.
-- Safe to re-run. Budget/gift trip rows are never synced.
begin;

create or replace function public.wedding_enqueue() returns trigger
language plpgsql set search_path = '' as $$
declare
  source_id bigint;
  target jsonb;
begin
  if tg_op = 'DELETE' then
    if old.kind <> 'event' and not (old.kind = 'trip' and coalesce(old.body->>'category','') = '일정') then return old; end if;
    source_id := old.id;
  else
    if new.kind <> 'event' and not (new.kind = 'trip' and coalesce(new.body->>'category','') = '일정') then return new; end if;
    source_id := new.id;
    target := new.body;
  end if;
  insert into public.wedding_push as q(person,item)
  select k.person,source_id from public.wedding_kakao k
  where k.credentials is not null and (
    (coalesce(target->>'date','') <> '' and coalesce(target->>'person','') in ('',k.person))
    or exists(select 1 from public.wedding_push p where p.item=source_id and p.person=k.person)
  )
  on conflict(person,item) do update set revision=q.revision+1,pending=true,attempted_at='-infinity';
  return null;
end; $$;

create or replace function public.wedding_bulk(p_person text) returns void
language sql set search_path = '' as $$
  insert into public.wedding_push as q (person,item)
  select k.person,r.id from public.wedding_kakao k cross join public.wedding_rows r
  where k.person=p_person and k.credentials is not null
    and (r.kind='event' or (r.kind='trip' and r.body->>'category'='일정'))
    and coalesce(r.body->>'date','') <> '' and coalesce(r.body->>'person','') in ('',k.person)
  on conflict(person,item) do update set revision=q.revision+1,pending=true,attempted_at='-infinity';
$$;

commit;