# Planning, Pacing and QA

## Plan document template
Two columns: script (left, with timecodes) and scene card (right). Per segment:

| Time | Script line | Scene type | Why (one line) | Assets needed | Alt option |
|---|---|---|---|---|---|

Plus a header block: language, style pack, palette (60/30/10 hex), fonts, total duration, hook line.

## Planning rules
- Pattern: announce on the face, describe with a scene.
- Alternate: A-roll -> designed scene -> A-roll -> designed scene; avoid three designed scenes in a row.
- Match the scene to the logic of the sentence (object, two objects, progression, number, person, quote).
- End on a text-centric (quote) or a strong A-roll beat.

## Hook rules (first 3 seconds)
- Open with the strongest line of the clip, even if it must be moved up (ask the user).
- Show a designed visual or text hook within 3-5 s; do not start with logos or intros.
- First caption on screen by 0.3 s.
- If the first line is slow, cut into the first complete claim.

## Retention pacing
- A visual change at least every 3-4 s (cut, scene change, or caption emphasis).
- Alternate intensity: heavy scene followed by lighter A-roll.
- Mid-video pattern interrupt around 40-60% of the duration (new scene type, zoom, or sound accent).
- Keep short clips under 60 s unless content demands more; mark `[TBD-measure]` target from reference videos.

## QA checklist (run before every draft shown)
Hard fails (must fix):
1. Audio sync: captions within 80 ms of speech [TBD-measure tolerance].
2. No silences longer than padding setting; no clipped words at cuts.
3. Text inside safe zones; all text readable at phone size (min 40 px for body, 64+ for emphasis at 1080 wide) [TBD-measure].
4. No two same scene types adjacent.
5. One focal point per scene; no overlapping text/objects.
6. Only 2 fonts, palette within 60/30/10.
7. Every asset licensed or flagged; no watermarks.
8. Arabic checks (if AR): joins intact, RTL order, punctuation placement.
9. Texture overlays move with their layer.
10. Final frame is clean (no cut-off animation).

Soft checks: rhythm feels varied, animations ease in and out, loudness targets met (see sound-design.md).

How to check: render preview frames at the start/middle/end of every scene, view them, and run an automated pass for text bounding boxes and caption timing against the transcript.

## Revision protocol
- User sends numbered notes with timecodes. Apply all, re-render, re-run QA, and reply with a one-line list of what changed per note.
- After 2 rounds, ask "ready for sound design?" and lock picture.

## Story and script craft (added Dec 2026, from OpenMontage's creative guides)
- **Hook types**: contrarian ("Everyone counts stock wrong"), result first (show the finished outcome, then how), stakes ("This mistake costs you a container a month", real numbers only), question, mystery. Pick one per piece and vary across posts.
- **Misconception first**: open with what the viewer thinks is true, then overturn it. Research (Muller, 2008) found this teaches better than just stating the right answer.
- **But / therefore, never "and then"**: join beats with a turn ("…BUT the sheet is a week old, THEREFORE…"). Each beat should cause the next.
- **One idea per beat.** Cut interesting extras that don't serve the main point; they lower recall.
- **Narration and visuals together**: show the thing while it is said. Being a second or more off hurts understanding.
- **Pause after the key insight**: hold 1–2 s with little motion so it lands (still within the 4 s visual-change rule).
- **Loop ending**: on short pieces, make the last frame lead back into the first so a replay feels natural.
- **Script length for short-form EN voice-over at ~180–200 wpm**: 15 s ≈ 35–40 words · 30 s ≈ 70–80 · 60 s ≈ 125–150. Arabic fits fewer words in the same time, so time the TTS take instead of counting words.
- **Length vs completion** (rough industry figures, not our data): completion drops as length grows, and total watch time is what platforms reward. 15–30 s is the safe default; go to 45–60 s only if every beat earns its place.
- When reading analytics: aim for ~70% still watching at 3 s, ~60% at 15 s, ~50% at 30 s. A drop at a specific second points to the beat to fix.

## Caption timing (added Dec 2026)
- Each caption block: at least 1 s on screen, at most ~6 s; leave a 2-frame gap between blocks.
- After an animation finishes, hold text at least 1 s per ~13 characters so it can be read.
- Max 2 lines per block.

## Cutting talking heads (added Dec 2026)
- Cut at word boundaries only. Cut fillers, false starts (keep the final take) and repeated points.
- Keep natural breath pauses (0.3–0.8 s) and intentional emphasis pauses; trimming them all makes speech sound robotic. Dead air over ~1.5 s gets trimmed to ~0.5 s.
- J-cut (next audio starts ~0.5 s before the picture cut) and L-cut (audio runs ~0.5 s past it) smooth topic changes; use hard cuts for big topic jumps.
- When jump-cutting the same shot, add a small punch-in (1.0 → ~1.05 scale) to hide the edit.

## Export and final check (added Dec 2026)
- MP4, H.264 High, 8–15 Mbps (below ~5 Mbps platforms re-compress visibly), audio 48 kHz.
- Watch the final render on a real phone, at phone size, with sound on and off, before calling it done.
