# ADR-0018: The CRM uses a glass layout and a warm palette

- Status: accepted (2026-12-15, P8-T36)
- Replaces: the Stacko navy sidebar layout and palette in `apps/crm` (kept from P1).

## Context

The owner asked for a new CRM look modelled on a "glass dashboard" reference: a floating top bar, a
narrow icon rail, the page on a frosted sheet over a room photo, a dock of tabs at the bottom, rounded
panels and soft motion, with a control to change how frosted the glass is. The change had to cover the
menu, its position, cards, edges and animation, not only colours. The CRM has three apps (team, company,
client) that each had a copy of the header, and every page is built from `components/ui`.

## Decision

- One shell, `components/layout/GlassShell.tsx`, for all three apps. Large screens: floating top bar,
  icon rail with every page (sections split by a hairline, tooltips beside the icons), the page on a
  glass sheet, and a dock at the bottom with the pages of the current section (a pill slides to the
  open one). Small screens: no rail; the menu button opens a glass sheet with every page, and the dock
  stays at the bottom. The client app has one page, so no rail or dock.
- Glass is CSS only (`index.css`): `.glass` (blurred sheet), `.glass-panel` (cards on a sheet: tinted,
  not blurred again, so pages stay fast), `.glass-pop` (dialogs, menus, popovers; always readable). They
  are in `@layer components`, so a page's own `bg-*` on a card still wins. `components/ui` (card,
  button, badge, inputs, tabs, table, dialog, menu) took the new shapes, so every page changed at once.
- "Adjust glass" (top bar) sets blur, opacity, edge light and the backdrop (room photo, soft light drawn
  in CSS, plain). Saved per browser in `localStorage` (`cc.glass`), applied before first paint. It is a
  display preference, so it is not stored in Supabase.
- Palette: warm stone with a sage-green accent (light), olive charcoal (dark). Token names are
  unchanged, so no page needed edits for colour. The old Stacko names stay defined.
- Backdrop photo: one Unsplash photo served from `public/backdrops/` (344 KB, credit in `CREDITS.md`);
  nothing is loaded from Unsplash at run time. If it fails, the soft-light backdrop is shown.
- Motion in CSS, not GSAP: blocks of a page rise in one after another on navigation, plan cards
  stagger, menus lift in; `prefers-reduced-motion` turns it all off. No new dependency.

## Consequences

- Text sits on translucent panels: very low opacity over the photo lowers contrast. The defaults
  (`opacity 0.42`) and the "Solid" preset keep text readable; the setting is the user's.
- `backdrop-filter` costs GPU time; only the four large sheets and floating layers blur.
- Branded output (posts, reels) is unaffected: the palette is the CRM's own, not a brand's.
