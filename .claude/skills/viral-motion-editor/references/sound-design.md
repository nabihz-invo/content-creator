# Sound Design

Apply only after picture lock.

## Sound map
| Visual event | Sound |
|---|---|
| Text highlight / word emphasis | soft click or tick |
| Scene transition | short whoosh |
| Line drawing / graph climbing | rising tone or light tick per step |
| Painting/illustration reveal | paper slide or soft swell |
| Quote scene | subtle low hit |
| Final beat | soft tail, no abrupt cut |

## Music
- Cinematic, low-energy bed (ambient/piano/pads), no vocals. Use royalty-free or user-owned tracks and record the license.
- Duck music 8-12 dB under speech; raise to a gentle level during silent visual moments.

## Levels (loudness measured: 5 of 5 reference clips at -14.1 to -14.4 LUFS integrated)
- Whole mix: -14 LUFS integrated; true peak below -1 dBTP.
- SFX 6-12 dB under speech; music 18-24 dB under speech.
- Avoid stacking more than 2 SFX at once.

## Process
1. Place SFX per the map on the render timeline.
2. Add music and ducking.
3. Measure loudness (ffmpeg loudnorm or equivalent), adjust, render.

## Added Dec 2026 (from OpenMontage's sound-design guide)
- **Stacko posts**: transitions stay silent (house rule in `stacko-content-studio`). The whoosh row above is for client talking-head edits only.
- **Sync**: start an SFX about one frame (10–30 ms) before the visual it belongs to; the peak of a whoosh lands on the moment of biggest visual change. Nudge in 1-frame steps.
- If two whooshes or swells overlap, pick ones in different pitch ranges so they don't blur.
- **Music choice**: instrumental only under voice; calm 60–80 BPM, explainer 90–110, upbeat promo 120–140. Prefer even tracks with no big drops under speech.
- **Make room for the voice**: cut 2–4 kHz on the music bed (where speech clarity lives) as well as ducking it.
- **AI voice (ElevenLabs) clean-up chain**, before mixing:
  1. High-pass 80–100 Hz.
  2. Cut a little around 500 Hz (boxiness), +2–3 dB at 2–5 kHz (presence), gentle cut 6–8 kHz (harsh "s" sounds).
  3. Compress about 3:1, fast attack (1–5 ms), release 10–30 ms. AI voices vary in level more than you'd expect.
  4. Limiter at −1.5 dBTP.
  Example ffmpeg filter: `highpass=f=90,equalizer=f=500:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1.5:g=2.5,equalizer=f=7000:t=q:w=2:g=-2,acompressor=ratio=3:attack=3:release=20:threshold=-26dB:makeup=6dB,alimiter=limit=0.84`
- Test the mix on a phone speaker; if the voice vanishes, boost 2–4 kHz on the voice more.
