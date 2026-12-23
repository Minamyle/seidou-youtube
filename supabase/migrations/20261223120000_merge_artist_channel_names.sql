-- Merges an artist's channel names into one.
--
-- Imported YouTube videos were stored under several names for the same
-- artist: the channel YouTube lists each video under ("DavidoVEVO",
-- "FalzVEVO") and the saved page's title ("Falz - YouTube"), next to the
-- plain name ("Davido", "Falz"). Seidou Social builds one channel per name
-- (seidou: social/db/migrations/0005_catalogue_sync.sql), so one artist's
-- videos were split across several channels.
--
-- The importer now keeps one name per artist. This fixes the rows already
-- stored:
--   1. YouTube rows in catalogue_videos get the artist's plainest name (no
--      VEVO/Official/... ending, no " - YouTube", written with spaces, then
--      the most used), for channel_name and actual_channel_name. Seidou
--      Social's sync trigger then moves the videos into that one channel.
--   2. The placeholder channels left with no videos (e.g. "DavidoVEVO") are
--      removed. Only users the sync created (no email) are touched.
--
-- Names are only merged with a name that already exists for the same artist;
-- an artist with only a VEVO name keeps it.
--
-- Run in the Supabase SQL editor. Safe to run again.

begin;

-- "Fireboy DML - YouTube" -> "Fireboy DML"
create or replace function pg_temp.channel_label(name text) returns text
language sql immutable as $$
  select btrim(regexp_replace(name, '\s*([-–—|_]\s*youtube|\(youtube\))\s*$', '', 'i'))
$$;

-- "FireboyDMLVEVO", "Fireboy DML" -> "fireboydml" (same key = same artist)
create or replace function pg_temp.channel_key(name text) returns text
language sql immutable as $$
  select case
    when length(stripped) >= 2 then stripped
    else plain
  end
  from (
    select
      lower(regexp_replace(pg_temp.channel_label(name), '[^a-zA-Z0-9]', '', 'g')) as plain,
      regexp_replace(
        lower(regexp_replace(pg_temp.channel_label(name), '[^a-zA-Z0-9]', '', 'g')),
        '(vevo|officialchannel|official|channel|musictv|music|tv|records|hq|topic)+$', ''
      ) as stripped
  ) s
$$;

create temporary table channel_renames on commit drop as
with names as (
  select channel_name as name, count(*) as n
  from public.catalogue_videos
  where platform = 'youtube' and channel_name is not null
  group by channel_name
),
labelled as (
  select name, n, pg_temp.channel_label(name) as label, pg_temp.channel_key(name) as key
  from names
),
plainest as (
  select distinct on (key) key, label as canonical
  from labelled
  order by
    key,
    (lower(regexp_replace(label, '[^a-zA-Z0-9]', '', 'g')) = key) desc, -- no VEVO/Official ending
    (label ~ '\s') desc,                                                -- "Fireboy DML" over "FireboyDML"
    n desc,
    label
)
select l.name as old_name, p.canonical as new_name
from labelled l
join plainest p using (key)
where l.name <> p.canonical;

-- What will change, shown in the SQL editor's output.
do $$
declare r record;
begin
  for r in select old_name, new_name from channel_renames order by new_name, old_name loop
    raise notice 'Merging channel "%" into "%"', r.old_name, r.new_name;
  end loop;
end;
$$;

-- 1. Rename. The catalogue_videos trigger re-syncs each row into Seidou Social.
update public.catalogue_videos v
set channel_name = r.new_name,
    actual_channel_name = case
      when v.actual_channel_name is null then null
      when pg_temp.channel_key(v.actual_channel_name) = pg_temp.channel_key(r.new_name) then r.new_name
      else v.actual_channel_name
    end
from channel_renames r
where v.platform = 'youtube'
  and v.channel_name = r.old_name;

-- Rows already under the right channel_name but with an old actual_channel_name.
update public.catalogue_videos v
set actual_channel_name = r.new_name
from channel_renames r
where v.platform = 'youtube'
  and v.actual_channel_name = r.old_name;

-- 2. Remove placeholder channels that no longer have any videos.
do $$
declare
  r record;
begin
  if to_regclass('public.social_profiles') is null
     or to_regclass('public.users') is null
     or to_regclass('public.videos') is null
     or to_regprocedure('public.social_slug(text)') is null then
    return;
  end if;

  for r in
    select u.id, u.display_name
    from channel_renames c
    join public.social_profiles sp on sp.channel_key = public.social_slug(c.old_name)
    join public.users u on u.id = sp.user_id
    where u.email is null
      and not exists (select 1 from public.videos v where v.user_id = u.id)
  loop
    begin
      delete from public.social_profiles where user_id = r.id;
      delete from public.users where id = r.id;
      raise notice 'Removed empty placeholder channel "%"', r.display_name;
    exception when others then
      raise notice 'Kept placeholder channel "%": %', r.display_name, sqlerrm;
    end;
  end loop;
end;
$$;

commit;
