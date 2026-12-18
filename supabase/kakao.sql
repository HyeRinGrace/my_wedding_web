-- Run after setup.sql. Only the Netlify service may access these tables.
begin;
alter table public.wedding_sessions add column if not exists kakao_nonce text;
alter table public.wedding_sessions add column if not exists kakao_deadline timestamptz;

create table if not exists public.wedding_kakao (
  person text primary key check (person in ('신부','신랑')),
  member text unique,
  credentials text,
  lease_until timestamptz not null default '-infinity',
  issue text
);
insert into public.wedding_kakao(person) values ('신부'),('신랑') on conflict do nothing;
create table if not exists public.wedding_push (
  person text not null references public.wedding_kakao(person),
  item bigint not null,
  revision bigint not null default 1,
  remote_id text,
  attempted_at timestamptz not null default '-infinity',
  pending boolean not null default true,
  primary key(person,item)
);
alter table public.wedding_kakao enable row level security;
alter table public.wedding_push enable row level security;
revoke all on public.wedding_kakao, public.wedding_push from public, anon, authenticated;
grant select,update on public.wedding_kakao to service_role;
grant select,update,insert,delete on public.wedding_push to service_role;

-- Keep remote IDs even when the source event is deleted or reassigned.
-- Wedding events and honeymoon itinerary (trip/일정) rows are synced; budget/gift trips are not.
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
drop trigger if exists wedding_to_kakao on public.wedding_rows;
create trigger wedding_to_kakao after insert or update or delete on public.wedding_rows
for each row execute function public.wedding_enqueue();

create or replace function public.wedding_bulk(p_person text) returns void
language sql set search_path = '' as $$
  insert into public.wedding_push as q (person,item)
  select k.person,r.id from public.wedding_kakao k cross join public.wedding_rows r
  where k.person=p_person and k.credentials is not null
    and (r.kind='event' or (r.kind='trip' and r.body->>'category'='일정'))
    and coalesce(r.body->>'date','') <> '' and coalesce(r.body->>'person','') in ('',k.person)
  on conflict(person,item) do update set revision=q.revision+1,pending=true,attempted_at='-infinity';
$$;
revoke all on function public.wedding_bulk(text) from public,anon,authenticated;
grant execute on function public.wedding_bulk(text) to service_role;
commit;
