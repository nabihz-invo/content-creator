# FEAT-01 · notes

## Reference → Stacko (beat by beat, 24.1 s, 9:16)
| Time | Voice (EN) | Reference effect | Stacko version |
|---|---|---|---|
| 0–2.4 | Meet Stacko. | light streaks converge into the logo, sparks, glow dissolve | 5 Glow light trails + sparks → dots build the Dot core (dot moment) → wordmark with a light underline |
| 2.4–5.4 | Log a move from your phone, in one message. | phone rises in a halo, push-in, typing | Stacko chat rises in a Glow halo; "sent 40 LED strips from Beirut to Sidon" → draft TRF-24019 |
| 5.4–8.8 | Stacko finds every item, in every warehouse. | 3D product grid explodes around the phone | 11 item cards (SKU · warehouse · qty) burst out in 3D, fold back; LED Strip 5m record per warehouse |
| 8.8–10.9 | Approve it in one tap. | light trail traces "Buy now" → "Order placed ✓" | push into the draft card, a light trail traces Approve, tap → "Approved ✓" |
| 10.9–13.7 | Then watch it move, live on the map. | tilted 3D city, route draws, "Arriving today" tracker | tilted live map, truck Beirut → Sidon (ETA 50m), tracker Logged · Approved · On the way · Arrived |
| 13.7–15.6 | And know the second it lands. | box lands, "Delivered" notification | WH-02 Sidon warehouse, boxes drop in, "Delivered" notification, counter 4,980 → 5,020 units |
| 15.6–18.3 | Every warehouse. Every move. | "Everything you love." light underline sweep | same kinetic type with Glow light sweeps |
| 18.3–20.9 | Your stock, always in sight. | "From A to Z." with the arrow trail | tagline with a light trail that ends in sparks |
| 20.9–24.1 | (music) | logo end card | EC-01 dots → Dot core + wordmark + tagline + A product by AIPHIN |

## Assets
- Voice: `assets/audio/voice/FEAT-01_vo_EN.mp3` (+ `.json` alignment), ElevenLabs "Brian" (nPczCjzI2devNBz1zQrb), multilingual v2, speed .95. Swap the voice by regenerating with another voice id.
- Music: `assets/audio/music/Second_Cup_of_Coffee.mp3` at .2, ducked under the voice. MU-02 "Upbeat tech" would fit better once it is picked. Check the track's Paid Marketing licence before running it as an ad.
- No photos: everything is built in HTML (chat, item cards, live map, iso warehouse, dots).

## Deviations
- The reference films a monitor on a desk; this is the brand film itself, full screen. It can be placed on a monitor in an office background (BG with a screen) later if wanted.
- No "Prototype · demo data" badge or "ETA-based" small print on screen (owner's standing rule: no status chips or disclaimers). Numbers are the engine's demo data (WH-02 Sidon 4,980, LED Strip 5m 1,380 / 210 / 420).

## Arabic (later)
Every on-screen string already has its Arabic line (`SM.t`). Needed: the Arabic voice (`FEAT-01_vo_AR.mp3`, same lines in Levantine) and then `--lang ar`. The audio line currently points both versions at the English voice; change the second path when the Arabic file exists.

## Self-check (EN)
- ✓ motion in the first 0.5 s, no logo-first frame (trails, then dots build the mark)
- ✓ dot moment (opener + end card) · ✓ silent transitions · ✓ one language per frame
- ✓ text inside the safe zone · ✓ brand palette, Glow only on dark
- ✓ product features from the Product Bible only (phone logging, search, approvals, live map with ETA, stock lands)
