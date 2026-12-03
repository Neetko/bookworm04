-- Ingested titles became public immediately but only carried genres on their pending
-- suggestion, so they never matched a genre filter and showed no genre dots. Ingest now
-- seeds the submitter's genres onto genre-less titles; this backfills titles ingested
-- before that change from their earliest pending suggestion. Moderator approval still
-- replaces these genres, and titles that already have genres are left untouched.
update public.titles t
set genre = s.suggested_genres,
    updated_at = now()
from (
  select distinct on (title_id) title_id, suggested_genres
  from public.suggestions
  where status = 'pending'
    and suggested_genres is not null
    and cardinality(suggested_genres) > 0
  order by title_id, created_at asc
) s
where s.title_id = t.id
  and (t.genre is null or cardinality(t.genre) = 0);
