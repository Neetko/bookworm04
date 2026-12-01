create table public.title_duplicate_reports (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.titles(id) on delete cascade,
  duplicate_title_id uuid not null references public.titles(id) on delete cascade,
  reporter_profile_id uuid references public.user_profiles(id) on delete set null,
  status public.suggestion_status not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by_profile_id uuid references public.user_profiles(id) on delete set null,
  check (title_id <> duplicate_title_id)
);

create unique index title_duplicate_reports_active_pair
  on public.title_duplicate_reports (
    least(title_id, duplicate_title_id), greatest(title_id, duplicate_title_id)
  ) where status in ('pending', 'approved');

create index title_duplicate_reports_pending
  on public.title_duplicate_reports (created_at desc) where status = 'pending';

create index title_duplicate_reports_reporter_date
  on public.title_duplicate_reports (reporter_profile_id, created_at desc);

alter table public.title_duplicate_reports enable row level security;
revoke all on table public.title_duplicate_reports from public, anon, authenticated;
grant select, insert, update on table public.title_duplicate_reports to service_role;

create function public.submit_title_duplicate_report(
  p_title_id uuid,
  p_duplicate_title_id uuid,
  p_reporter_profile_id uuid
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_title_id is null or p_duplicate_title_id is null or p_reporter_profile_id is null
    or p_title_id = p_duplicate_title_id then
    return 'invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('title_duplicate_reports:' || p_reporter_profile_id::text, 0)
  );

  if exists (
    select 1 from public.title_duplicate_reports
    where least(title_id, duplicate_title_id) = least(p_title_id, p_duplicate_title_id)
      and greatest(title_id, duplicate_title_id) = greatest(p_title_id, p_duplicate_title_id)
      and status in ('pending', 'approved')
  ) then
    return 'already_reported';
  end if;

  if (select count(*) from public.title_duplicate_reports
    where reporter_profile_id = p_reporter_profile_id
      and created_at > now() - interval '24 hours') >= 10 then
    return 'rate_limited';
  end if;

  insert into public.title_duplicate_reports (title_id, duplicate_title_id, reporter_profile_id)
  values (p_title_id, p_duplicate_title_id, p_reporter_profile_id)
  on conflict do nothing;

  if found then
    return 'submitted';
  end if;
  return 'already_reported';
exception
  when foreign_key_violation then return 'missing';
end;
$$;

revoke all on function public.submit_title_duplicate_report(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.submit_title_duplicate_report(uuid, uuid, uuid) to service_role;
