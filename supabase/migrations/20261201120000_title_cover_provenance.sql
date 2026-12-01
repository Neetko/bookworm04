-- Cover provenance for the cover pipeline (apps/start/src/server/covers.server.ts).
-- Titles link a genuine published cover; covers are never generated or copied.
--   openlibrary -> covers.openlibrary.org cover-ID link
--   google      -> books.google.com cover link (shown with Google Books attribution)
--   bundled     -> fixture cover shipped with the app (local seed only)
--   manual      -> chosen by staff
-- cover_checked_at records when the pipeline last looked; titles with no cover and a
-- recent check had no genuine cover at any source and need a staff-chosen one.

alter table public.titles
  add column if not exists cover_source text,
  add column if not exists cover_checked_at timestamptz;

do $$
begin
  alter table public.titles
    add constraint titles_cover_source_check
    check (cover_source is null or cover_source in ('openlibrary', 'google', 'bundled', 'manual'));
exception
  when duplicate_object then null;
end $$;

update public.titles
set cover_source = 'bundled'
where cover_source is null
  and cover_image_url like '/demo-covers/%';

create index if not exists titles_missing_cover_idx
  on public.titles (cover_checked_at nulls first)
  where cover_image_url is null;
