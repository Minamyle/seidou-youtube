# Importing YouTube Shorts

The Seidou app shows a YouTube video under **Shorts** only when its link is a
Shorts link (`youtube.com/shorts/<id>`). A `watch?v=<id>` link is shown with
the long videos.

The importer keeps Shorts as Shorts in two ways.

## 1. Saved YouTube pages keep their Shorts links

Save a channel's **Shorts** tab (or any page listing Shorts) with
**Ctrl + S → "Webpage, HTML only"** and import it as usual. Videos linked as
`/shorts/` stay Shorts. If a video is linked both ways on the page, it is
treated as a Short.

## 2. "These are YouTube Shorts" on the import form

For a JSON file whose links are `watch?v=` (for example a file exported before
this change), tick **These are YouTube Shorts** on the JSON Video Import Form.
Every YouTube video in that file is then imported as a Short.

Only tick it for a file of Shorts: it applies to every YouTube video in the
file.

## Fixing Shorts that landed with the long videos

Import the same Shorts page or file again (with the box ticked for a
`watch?v=` file). Videos already in the catalogue as long videos are
**moved to Shorts** rather than skipped; the result shows how many were moved.
Nothing is duplicated, and a Short never turns back into a long video.

## Setup

Run `supabase/migrations/20261216120000_keep_youtube_shorts.sql` once in the
Supabase SQL editor. Without it, new Shorts still import as Shorts, but
Shorts already imported as long videos are skipped instead of moved.
