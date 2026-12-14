# FEAT-02 · notes

## Beats (English, voice starts at 0.4 s)
| Time | Voice | Picture |
|---|---|---|
| 0–3.6 | "Still running your stock on paper? Forms get lost." | Seven paper forms + sticky notes tumble in (3D), hook stamped in a pill; a light gust blows them away → "Forms get lost." |
| 3.6–7.2 | "Handwriting gets guessed. And nobody knows who signed." | Close-up of a handwritten transfer form; red rings draw around "4O ?" and the scribbled signature ("40? 48? 4?", "who?") |
| 7.2–8.5 | "With Stacko…" | The paper turns into dots → the Dot core + wordmark, sparks, flash (dot moment 1) |
| 8.5–12.0 | "…a stock move is one message from your phone. About ten seconds." | Phone rises in a halo; "received 120 USB-C cables at Beirut" → bot → draft IN-24031 → Approved |
| 12.0–16.2 | "A paper invoice? Snap a photo, and AI reads it for you." | Paper invoice drops in, camera corners + shutter flash, scan beam, AI draft SHP-24021 with the rows |
| 16.2–20.4 | "Every move is saved: who, what, and when." | Audit-trail ledger (Rami, Lina, Hadi, Omar); the Who / What / Time columns light up in turn with the words |
| 20.4–22.9 | "And it all shows up live, on one map." | Live map, WH-01 Beirut pulses 7,250 → 7,370, "Logged: 120 × USB-C Cable → WH-01" |
| 22.9–27.1 | "Your stock, always in sight." | End card EC-10 `dotword`: dots build "in sight" → Dot core, tagline, "A product by AIPHIN" (dot moment 2) |

## Assets
- Voice: `assets/audio/voice/FEAT-02_vo_EN.mp3` + `.json` (ElevenLabs "Brian", eleven_multilingual_v2, with timestamps).
- Music: `Paperback_Pages.mp3` (FEAT-01 used Second_Cup_of_Coffee). Brand use needs the track's Paid Marketing licence.
- Everything else is drawn in the engine (forms, invoice, chat, ledger, map). No photos, no screenshots.

## Outputs
- `FEAT-02_EN.mp4` (1080×1920, 27.1 s, ~51 MB) for Instagram / TikTok.
- `FEAT-02_EN_whatsapp.mp4` (720×1280, CRF 25, faststart, ~3 MB) for WhatsApp.
- `cover_EN.png` (the hook frame), `preview_EN.png`, `caption_EN.txt`.

## Self-check
- ✓ One language per version; Arabic strings are written (SM.t) for every on-screen line.
- ✓ Transitions silent (zoom-through / cut); only UI sounds (paper, marker, typing, shutter, scan, tick).
- ✓ Dot moments: paper → logo, and the dotword end card. Different end card and music from FEAT-01.
- ✓ Facts only from the Product Bible; demo names/numbers from its example list. No "WhatsApp logging" claim (phase 2), no Telegram name, no phone number, no disclaimer chips.
- ✓ Text inside the safe zone. The red rings and notes are in brand red/low (#C2334A / #F0AAAA).
- ✓ Loudness: mean −16.4 dB, peak −0.9 dB.

## Arabic later
- Needs `FEAT-02_vo_AR.mp3` (Levantine) + alignment; then swap the AR path in `R.audio` and re-time if the take is longer.
- The handwritten field values on the forms use Caveat (Latin only); in the Arabic version decide whether the forms
  keep English handwriting (realistic for Lebanese paperwork) or get Arabic text. Native check of all AR lines.
