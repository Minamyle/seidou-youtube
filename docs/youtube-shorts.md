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

## 2. "What are you importing?" on the import form

At the top of the JSON Video Import Form, choose:

- **Long videos** (the default): regular YouTube videos, X posts and shop
  products. Any YouTube Shorts links in the file still go to Shorts.
- **YouTube Shorts**: every YouTube video in the file goes to Shorts. Use it
  for a file of Shorts whose links are `watch?v=` (for example a file
  exported before this change).

The choice stays selected for your next import, so you can import several
Shorts files in a row. Switch back to **Long videos** before importing long
videos.

## Fixing Shorts that landed with the long videos

Import the same Shorts page or file again with **YouTube Shorts** chosen.
Videos already in the catalogue as long videos are **moved to Shorts** rather
than skipped; the result shows how many were moved. Nothing is duplicated,
and a Short never turns back into a long video.

## Setup

Run `supabase/migrations/20261216120000_keep_youtube_shorts.sql` once in the
Supabase SQL editor. Without it, new Shorts still import as Shorts, but
Shorts already imported as long videos are skipped instead of moved.
