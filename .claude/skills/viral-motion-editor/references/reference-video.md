# Reference Video → Plan

Use when the user sends a reel, Short, TikTok or local clip and says "make one like this" (a reference, not footage to edit).
If they want the clip itself edited, use the normal workflow in `SKILL.md` instead.
Adapted from OpenMontage's `video-reference-analyst` skill (AGPL, Dec 2026). Only the method was taken, no code.

## 1. Watch it properly
- Prefer a downloaded MP4. From a link alone you can't measure frames, so say so and give only a structural read (see the honesty rule in `training-new-styles.md`).
- Transcribe it (word-level), detect cuts and pull keyframes: one per shot, plus extra frames around animations.
- Classify every shot's **motion type** from the frames, never by guessing:
  `real video` (filmed or generated motion) · `animated still` (photo with pan/zoom) · `designed motion` (HTML/AE graphics, UI, type) · `static`.
  This tells you which tools you'd need. Most of our posts are `designed motion`. If the reference is mostly `real video`, say what we can't match.

## 2. Break it down in five aspects (per shot or group of shots)
Keep the labels so the plan can lift fields directly. Write **N/A** for an aspect that doesn't apply; leaving it out silently is the most common mistake.
- **Subject**: what's in frame (type, count, key features); how subjects enter, leave or hand over (revealing / disappearing / switching / alternating).
- **Subject motion**: actions in order (gesture, walk, UI tap, count change).
- **Scene**: list **overlays separately** (text, captions, UI, logo, stickers); then POV (top-down, macro, handheld, locked-off), setting, time of day, ambient movement.
- **Framing**: shot size (ECU/CU/MS/WS), where the subject sits, foreground/background use, and how it changes during the shot.
- **Camera**: speed (real-time / slow-mo / time-lapse / speed ramp), angle, focus/depth of field, steadiness, movement (push, pull, pan, orbit, whip).

Then add: palette (hex from keyframes), type style, the cut rhythm (average shot length, cuts per 10 s), the hook technique in the first 3 s, the sound pattern, and **2–3 specific things that make it work**.

## 3. Never copy, differentiate
Always give **2–3 concepts**. Each one says:
- **Keeps**: pacing, structure, hook style, tone.
- **Changes**: subject, angle, visual treatment or platform.
- **Honest look**: what it will really look like with our tools (HTML motion engine, real Stacko screens, our backgrounds, ElevenLabs voice). Name any gap plainly.

Patterns: same structure with a new subject · same subject from a new angle · same tone with a different visual treatment · long-form cut down to a 30 s reel · counter-take.
Recommend one concept and say why in one line.

## 4. Check before building
- Do 2–3 minutes of research: 3–5 similar videos, to see what's overdone and what angle is fresh.
- Show a short **sample first** (hook + one middle beat, 10–15 s) before building the full piece. Skip it only if the user insists.
- Stacko posts: the house rules in `stacko-content-studio` still win (separate EN/AR versions, silent transitions, dot moment, real screens only, stage labels, no invented numbers).

## 5. Write beats as visible causes, not moods
Each beat should describe what you'll actually see and hear, not the feeling it's meant to create:

| Avoid | Write instead |
|---|---|
| "epic reveal" | "camera pulls back from the W2 marker until all three warehouses fit in frame" |
| "satisfying moment" | "stock count ticks 0 → 4,980, green check lands on the last digit" |
| "tension builds" | "music drops out at 0:06, 1 s of silence, chat bubble types 'out of stock?'" |
