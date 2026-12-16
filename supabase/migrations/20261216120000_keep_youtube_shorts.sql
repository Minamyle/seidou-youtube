-- Keeps YouTube Shorts as Shorts.
--
-- The Seidou app files a video as a Short only when its link contains
-- /shorts/ (seidou: social/db/migrations/0005_catalogue_sync.sql, and 0006,
-- which keeps a Short a Short). The importer used to rewrite every YouTube
-- link to watch?v=<id>, so Shorts were filed with the long videos.
--
-- The importer now keeps /shorts/ links (and can import a whole file as
-- Shorts). This replaces import_video_batch so that:
--
--   1. A Short that is already stored as a long watch?v= video is MOVED to
--      Shorts: its link is changed to /shorts/<id>. The app's sync trigger
--      then files it as a Short. Re-importing a Shorts page or file fixes
--      Shorts that were imported as long videos.
--   2. A product sharing its link with another product (ASOS sets) is no
--      longer skipped (same fix as 20261123140000 for import_product_batch).
--
-- Returns moved_to_shorts as well as the usual counts.
--
-- Run in the Supabase SQL editor after 20261123140000. Safe to run again.

begin;

create or replace function public.import_video_batch(
  p_batch_id uuid,
  p_records jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer;
  v_moved integer;
  v_total integer;
begin
  if exists (
    select 1
    from jsonb_array_elements(p_records) as record
    where coalesce(nullif(lower(record ->> 'platform'), ''), 'youtube')
      not in ('youtube', 'x', 'asos', 'temu', 'shein')
  ) then
    raise exception 'Unsupported platform in batch';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_records) as record
    where lower(record ->> 'platform') in ('asos', 'temu', 'shein')
      and (nullif(record ->> 'external_id', '') is null or nullif(record ->> 'image_url', '') is null)
  ) then
    raise exception 'Product records need a product ID and an image URL';
  end if;

  select count(*) into v_total from jsonb_array_elements(p_records);

  with raw as (
    select
      (record ->> 'video_url') as video_url,
      coalesce(nullif(lower(record ->> 'platform'), ''), 'youtube') as platform,
      nullif(record ->> 'external_id', '') as external_id,
      (record ->> 'video_title') as video_title,
      (record ->> 'category') as category,
      (record ->> 'channel_name') as channel_name,
      nullif(record ->> 'actual_channel_name', '') as actual_channel_name,
      coalesce((record ->> 'is_unrelated_channel')::boolean, false) as is_unrelated_channel,
      nullif(record ->> 'image_url', '') as image_url,
      row_number() over (
        partition by
          coalesce(nullif(lower(record ->> 'platform'), ''), 'youtube'),
          coalesce(nullif(record ->> 'external_id', ''), record ->> 'video_url')
        -- a /shorts/ link wins over watch?v= for the same video
        order by (record ->> 'video_url' ~* '/shorts/') desc, record ->> 'video_url'
      ) as rn
    from jsonb_array_elements(p_records) as record
  ),
  incoming as (
    select
      r.*,
      case when r.platform = 'youtube' then r.external_id end as youtube_id,
      case when r.platform = 'x' then r.external_id end as x_post_id
    from raw r
    where r.rn = 1
  ),
  -- Stored YouTube videos with the id worked out from the link as well, in
  -- case youtube_id was never filled in.
  stored_youtube as (
    select
      v.id,
      v.video_url,
      v.created_at,
      coalesce(v.youtube_id, substring(v.video_url from '(?:[?&]v=|youtu\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})')) as yt
    from public.catalogue_videos v
    where v.platform = 'youtube'
  ),
  -- 1. Shorts already stored as long videos: one row per video.
  to_shorts as (
    select distinct on (i.youtube_id) s.id, i.video_url
    from incoming i
    join stored_youtube s on s.yt = i.youtube_id
    where i.platform = 'youtube'
      and i.youtube_id is not null
      and i.video_url ~* '/shorts/'
      and s.video_url !~* '/shorts/'
      and not exists (select 1 from public.catalogue_videos o where o.video_url = i.video_url)
    order by i.youtube_id, s.created_at
  ),
  moved as (
    update public.catalogue_videos v
    set video_url = t.video_url
    from to_shorts t
    where v.id = t.id
    returning v.id
  ),
  new_videos as (
    select i.*
    from incoming i
    where i.platform in ('youtube', 'x')
      and not exists (
        select 1 from public.catalogue_videos v
        where v.video_url = i.video_url
           or (i.x_post_id is not null and v.x_post_id = i.x_post_id)
      )
      and not exists (
        select 1 from stored_youtube s
        where i.youtube_id is not null and s.yt = i.youtube_id
      )
  ),
  new_products as (
    select i.*
    from incoming i
    where i.platform in ('asos', 'temu', 'shein')
      and not exists (
        select 1 from public.catalogue_products p
        where p.platform = i.platform and p.product_id = i.external_id
      )
  ),
  inserted_videos as (
    insert into public.catalogue_videos (
      video_url, platform, youtube_id, x_post_id, video_title, category,
      channel_name, actual_channel_name, is_unrelated_channel, import_batch_id
    )
    select
      video_url, platform, youtube_id, x_post_id, video_title, category,
      channel_name, actual_channel_name, is_unrelated_channel, p_batch_id
    from new_videos
    on conflict do nothing
    returning id
  ),
  inserted_products as (
    insert into public.catalogue_products (
      platform, product_id, product_url, title, image_url, category,
      channel_name, brand, import_batch_id
    )
    select
      platform, external_id, video_url, video_title, image_url, category,
      channel_name, actual_channel_name, p_batch_id
    from new_products
    on conflict do nothing
    returning id
  )
  select
    (select count(*) from inserted_videos) + (select count(*) from inserted_products),
    (select count(*) from moved)
    into v_inserted, v_moved;

  update public.video_import_batches
  set
    status = 'completed',
    records_processed = v_total,
    records_inserted = v_inserted,
    records_skipped_existing = v_total - v_inserted,
    records_failed = 0
  where id = p_batch_id;

  return jsonb_build_object(
    'processed', v_total,
    'inserted', v_inserted,
    'skipped_existing', v_total - v_inserted,
    'moved_to_shorts', v_moved
  );
end;
$$;

-- CREATE OR REPLACE keeps the existing grants on the function (service_role
-- only, from the original migration).

commit;
