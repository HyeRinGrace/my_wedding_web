-- 이미 배포된 Supabase 프로젝트에서 신혼여행(trip) 기록을 저장하기 위한 마이그레이션입니다.
-- SQL Editor에서 한 번만 실행하세요. setup.sql로 새로 만든 프로젝트는 실행할 필요가 없습니다.
begin;
do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid='public.wedding_rows'::regclass and contype='c' loop
    execute format('alter table public.wedding_rows drop constraint %I',c);
  end loop;
end $$;
alter table public.wedding_rows
  add constraint wedding_rows_kind_check check (kind in ('config','source','file','task','event','expense','trip')),
  add constraint wedding_rows_check check ((id > 0) = (kind in ('task','event','expense','trip')));
commit;