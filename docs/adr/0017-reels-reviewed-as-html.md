# ADR-0017: Reels are reviewed as their HTML page

- Status: accepted (2026-12-16, P8-T34)
- Narrows: P8-T05 (HTML posts in the database); replaces the half-size preview MP4 for reels.

## Context

Posts are reviewed as HTML pages saved as text, with their pictures, fonts and sounds as R2 page files
(P8-T05). Motion reels (`reel.html`, the studio engine) were still rendered to a preview MP4 per
language and uploaded to Supabase Storage, because the page bundler can't see the reel's files: the
reel builds kit paths at run time (`/assets/post-images/final/${code}.jpg`, the engine's font faces and
sound effects under `SM.assets`), so they can't be found and swapped in the text. Storage is being
retired (D1), and a preview video costs a render on every change.

## Decision

- `publish-html.mjs` saves a reel as one HTML page per language (`imported_media` kind `html`,
  `metadata.reel = true`, `source_sha256` of `reel.html`).
- `lib.mjs → bundleReel` opens `reel.html` in headless Chromium on a stand-in origin that serves the
  kit from `content/`, steps through the whole timeline and records every file it loads; adds the
  sound effects, voice and music the player plays and every declared font face. Scripts are inlined;
  every other file becomes an R2 page file (reused by checksum per brand, as for posts).
- A small prelude script at the top of the page maps each kit path to its `@@file:<id>@@` token (a
  signed R2 link in the CRM) wherever the page sets one: `src` of images, video and audio, `new Audio`,
  `setAttribute`, `<style>` text and inline background images. It sets `window.SM_LANG` (the engine
  reads it before `?lang=`) and keeps the engine's player with play / pause, a restart button and the
  time line.
- The CRM shows a reel in the sandboxed frame at its on-screen size (the engine scales its stage), so
  the player bar stays clickable; cards show the first frame.
- After approval `render-approved.mjs` renders the full MP4 from the same `reel.html`, and stops if
  its checksum changed since the approval.

## Consequences

- No preview video is stored or rendered for review; a reel page is about 280 KB of text (the engine
  is inlined) plus shared page files.
- A file the reel only loads in a branch the capture didn't reach would be missing in the CRM (the
  console shows it); stepping every 0.25 s through the timeline, plus the declared fonts and audio,
  covers what the engine loads today.
- The engine change is one line (`G.SM_LANG`), so rendering and local preview behave as before.
