# Progress Log

Newest entry first. Append one entry per finished (or blocked) task.

Template:

```
## YYYY-MM-DD — <TASK-ID> <task title> — <done | blocked>
- Agent/branch: <session or branch>
- Changes: <files / migrations / workflows added or changed>
- Verification: <tests run, results, manual checks>
- Notes / follow-ups: <new tasks added, open questions, blockers>
```

---

## 2026-12-01 — P8-T04 Company files on R2 — done (P8-T30 stays in progress)
- Agent/branch: local Claude Code (main)
- Changes: none to the code since the last entry except the delete fix (`1d40730`: the API's delete runs in one transaction, so a refused R2 delete leaves the record unchanged). Owner pushed `20261201100000`, set the R2 function secrets (first `R2_BUCKET` was wrong, fixed), added the bucket CORS rule on `stacko-content` and deployed `api`.
- Verification: end-to-end test as the owner through the live API: upload link (no R2 key returned), CORS preflight from `http://localhost:5173` (204), PUT straight to R2, not viewable before confirming, confirm (size read from R2), view link returns the same bytes, download name, 11 MB image and unknown type refused (422), delete, old link 404, no new link for a deleted file — 13/13. `r2.mjs` put/ls/get/usage/rm/clean passed earlier. Nothing left in the bucket.
- Open (T30): 7 GB warning email with T22; Cloudflare billing alert (owner); daily `r2.mjs clean` with T25. Add the production CRM address to the bucket CORS rule when it exists.

## 2026-12-01 — P8-T04 + P8-T30 Company files on R2 and the usage guard — in progress (waits for push, secrets, CORS, deploy)
- Agent/branch: local Claude Code (main, uncommitted)
- Changes: migration `20261201100000_P8-T04_files.sql`: `public.files` (key `companies/<company>/<kind>/<file>/<name>`, check constraint keeps it in the company), RLS via `private.file_visible` (brand access; clients only delivered files of posts shown to them; backups nobody), service-role functions with the caller passed in (`private.act_as` so auth.uid() and the audit log see them): `file_request_upload` (who uploads which kind, type and size caps, 9 GB bucket cap, plan `storage_mb`), `file_mark_ready` (real size must match), `file_for_download` (410 after 90 days), `file_delete`, `files_to_clean`, `file_mark_removed`; `admin_storage_usage()`; audit trigger. API `api/files-routes.ts` (uploads, complete, url, delete) and `_shared/r2.ts` (SigV4 presign + signed calls, WebCrypto); error codes `conflict`, `gone`; schema `file-upload.request`. Owner tool `scripts/r2/r2.mjs` (put, get, ls, rm, clean, usage) on `scripts/r2/s3.mjs`. CRM `lib/files.ts` (upload with checksum → PUT → complete, links, delete) and the storage bar on Platform → Companies. ADR-0013, API.md, DEPLOYMENT.md (secrets, bucket CORS, clean-up, billing alert).
- Verification: `32_files` 32/32 and `28_company_isolation` 34/34 (with a files row for company A and `admin_storage_usage` reviewed), `30_audit_log` 30/30, all on hosted in rolled-back transactions. Live bucket: `_shared/r2.ts` PUT/GET through signed links, size, download name, a link edited to another key refused (403), delete; `scripts/r2/s3.mjs` put/size/get/remove. `deno check` + lint clean; CRM tsc clean, vitest 26/26.
- Found: Deno's fetch drops content-length on HEAD, so the size check uses a 1-byte ranged GET.
- Open: owner pushes the migration, sets the R2 function secrets, adds the bucket CORS rule and deploys `api`; then an end-to-end upload from the CRM and `r2.mjs put/ls/clean`. 7 GB email with T22; daily `clean` with the agent tick (T25).

## 2026-11-30 — P8-T14 Admin app (platform admin) — done (P8-T07 closed with it)
- Agent/branch: local Claude Code (main, uncommitted)
- Changes: migration `20261130110000_P8-T14_admin_app.sql`: `admin_company_cards()` (plan, period, usage summary per company), `admin_company_members/brands/posts(company)` (read-only "view as company": titles and statuses only), `admin_add_member_as(actor, company, user, role)` (service role only; acts as the caller so the audit log names them), D13: `add_workspace_member` now platform admins only. API `POST /api/admin/companies/:id/users` (`supabase/functions/api/admin-routes.ts`, `users.createMember`, schema `add-member.request`). CRM `src/features/admin/`: Companies (cards, new company), Company page (plan + extra posts this month, assign/renew/cancel, payments record/void with invoice number, users + new logins, brands, profile + status, ElevenLabs placeholder, posts, history), Plans editor, Payments ledger, Activity log (filters, older pages); "Platform" menu only for platform admins (`useWorkspace().isPlatformAdmin`); Team card: company admins add only client logins; `viewer` role in the UI; EN + AR strings.
- Verification: pgTAP `31_admin_app` 19/19 plus 22, 24, 28 with the migration (hosted, rolled back); 27–30 pass on the live schema after the T09/T11/T13 push. `deno check api/index.ts` + lint clean (deno via `npx deno@2.5.6`). CRM `tsc` clean, vitest 26/26 (new Team card test for D13), `vite build` ok. Not browser-checked: no local stack (Docker), and the migration and API route aren't live yet.
- Live: owner pushed `20261130110000` and deployed `api` (first try 403: the CLI's default login is another account; fixed with this project's token + `--use-api`, now in `docs/DEPLOYMENT.md`). Browser check against hosted as the owner (one-time sign-in link, read only, desktop + phone): Companies, Company page, Plans, Payments, Activity log render with no console/HTTP errors; fixed the plan start date showing yesterday (UTC vs local). Route check: no sign-in 401, owner + unknown company 404 (passes the platform admin check), bad body 422; nothing created.
- Open: Upload queue waits for R2 files (T04/T18); ElevenLabs key status for T16. Company admins still add client logins themselves (they don't use a seat).

## 2026-11-30 — P8-T13 Audit log — in progress (waits for db push)
- Agent/branch: local Claude Code (main, uncommitted)
- Changes: migration `20261130100000_P8-T13_audit_log.sql`: `public.audit_log` (who: actor id + kind platform_admin/user/service/system; company; table, row, action; before/after, changed fields only on update; no-op updates skipped), insert-only, RLS on with no grants; one generic trigger `private.audit_row()` on workspaces, workspace_members, brand_members, platform_admins, brands, ai_settings, connected_accounts (no metadata), plans, subscriptions, payments, approvals and content_projects (status/title only, not the text); `private.audit_redact()` blanks keys/tokens/secrets (nested too); `public.admin_audit_log(company, table, actor, before_id, limit)` for platform admins, with actor email/name and company name. Test 28's reviewed-function list now includes `admin_audit_log`.
- Why triggers: no RPC, API route or script can change an audited table without a row, so a forgotten log call is impossible; the company id is kept without a foreign key so history outlives a deleted company.
- Verification: hosted, rolled back with the pending T09/T11 migrations: `30_audit_log` 30/30 (company create/status, members/roles, plan, assign/pay/void with status history, brand members, a reviewer declining a post, an approval decision, redaction, company users and even platform admins can't read the table directly, filters, rows can't be changed); full suite rerun (see below).
- Open: owner runs `db push` (T09, T11, T13 migrations). The admin screen (T14) shows it.

## 2026-11-29 — P8-T09…T12 Plans, monthly periods, usage limits, payments — in progress (waits for db push)
- Agent/branch: local Claude Code (main, uncommitted)
- Changes: migration `20261129100000` (`plans` catalog, admin-only; `subscriptions` = one row per company per month with `plan_snapshot` + `overrides`, pending_payment → active → cancelled, expiry = period ended; `payments` with invoice INV-YYYY-NNNN, recording one activates, voiding the last valid one pauses a paid plan; company members see their periods, company admins their payments; RPCs `admin_plans/save_plan/assign_plan/set_overrides/renew_subscription/cancel_subscription/record_payment/void_payment/subscriptions/payments`; plan `internal` (unlimited, free)). Migration `20261129100100` (`content_projects.post_format` image/carousel/reel/story; `usage_entries` ledger; triggers: new idea needs an active company + current paid period and a free idea place (cap = total post quota, cancelled don't count); leaving `new` reserves one unit per language per format (EN + AR = 2) or refuses with `limit_reached`; cancel releases; `deliver_post` (service role) consumes; seats (clients not counted) and brands per plan; `company_usage` / `admin_company_usage` summary with state internal / active / payment_pending / expired / no_plan / suspended / pending_company). API error codes `plan_required` (402) and `limit_reached` (409). Test helpers make internal (unlimited) workspaces so older tests are unaffected; test 27 gives its customer company the free plan.
- Verification: on hosted in rolled-back transactions with both migrations: `29_plans_usage` 48/48 (pay → limits per format and language → cancel/restart → overrides → delivery → seats/brands → void → expiry read-only → renewal from zero → suspension → internal unlimited); full suite 01–28 pass (only the known `19_visual_library` collision); `28` extended (billing tables scoped, new RPCs reviewed) 34/34; nothing persisted. API `deno check` not run (Deno not installed).
- Open: owner runs `db push`; the 3-revisions cap goes with the review flow (P8-T19); the existing Stacko company is internal, so nothing changes for it.

## 2026-11-29 — P8-T08 Company isolation — done (wiring into later scripts tracked in T04/T05/T16/T23)
- Agent/branch: local Claude Code (main, uncommitted)
- Why: owner D11, the most important rule: one company never sees, and the agent never uses, another company's data.
- Changes: pgTAP `28_company_isolation` (32): company A with a row in every company table, company B with admin/editor/reviewer/viewer/client plus an outsider, anon and a non-member platform admin; generic per-table read/update/delete probe (row → company resolved without RLS, writes rolled back inside the probe), insert attempts into A for every table with an insert policy, the browser-callable RPCs against A's ids; coverage guards: every public table is scoped (workspace/brand/project/job link, or listed global/private), RLS on everywhere, views are `security_invoker`, anon calls only 3 table-free helpers, the browser-callable function list equals the reviewed list. `scripts/lib/company-scope.{mjs,test.mjs}`: company folder (`content/clients/<slug>`, follows links/junctions), R2 keys (`companies/<id>/…`), same-company records, foreign references in HTML pages.
- Decision: no `company_id` column on every table; each table reaches its company through `workspace_id`/`brand_id`/`project_id`/`job_id` and the coverage guard fails on a table that doesn't.
- API audit: every route with an id checks the role on that project/workspace (route or RPC: `require_role`, `create_project` brand check, `client_review_post`); `/internal/*` are HMAC-signed.
- Verification: full suite 01–28 on hosted (live schema, rolled back): all pass except `19_visual_library` (known fixture collision); planted leak (permissive tags policy) makes `28` fail for all 7 user kinds; nothing persisted. `node --test scripts/lib/company-scope.test.mjs` 5/5 (junction test ran).
- Open: use the guard in `queue.mjs claim` (T23), `publish-html` (T05), signed R2 links (T04); ElevenLabs keys service-role only (T16). Company admins can still add existing accounts to their own company (`add_workspace_member`, Team card): restrict to platform admins with the admin API (T07, D13).

## 2026-11-29 — P8-T07 Companies, platform admin, no self sign-up — in progress
- Agent/branch: local Claude Code (main, uncommitted)
- Changes: migrations `20261128200000` (enum `viewer`, alone) and `20261128200100` (workspaces: slug (fixed, unique), kind internal/customer, status pending/active/suspended, legal name, country, contact; `platform_admins` + `private.is_platform_admin` / `require_platform_admin`; `handle_new_user` makes only the profile (no personal workspace); `idea_comments_insert` lists admin/editor/reviewer; RPCs `admin_companies`, `admin_create_company`, `admin_update_company`, `admin_set_company_status`, `admin_set_member`, `admin_remove_member`); seed `supabase/seed/platform-admin.sql`; `config.toml` sign-up off; test helpers (`tests.create_user` makes the old test workspace, new `tests.create_account`; Deno `createUser` likewise); pgTAP `27_companies` (35).
- Verification: owner pushed the migrations and ran the seed (1 platform admin; Stacko = internal, active, slug `stacko-286f34`); `27` 35/35 on the live schema. Deno tests not run (no Docker, no Deno on this PC).
- Open: owner turns off "Allow new users to sign up" in the hosted Auth settings; admin API route that creates a company user's login (`app_metadata.company_member`) with the admin dashboard (T14); restrict `add_workspace_member` to platform admins (D13).

---

## 2026-11-28 — P5-T28 Thumbnails for CRM grids — in progress
- Agent/branch: local Claude Code (main, uncommitted)
- Why: Supabase egress over the Free plan (5.95 GB, almost all storage downloads from the CRM grids loading originals); grace period ends 13 Dec 2026.
- Changes: `scripts/thumbs/{lib,thumbs}.mjs`; thumbnail upload in `library.mjs`, `sync-kit.mjs`, `publish-html.mjs`, `finished-posts.mjs` (rollback removes it too); CRM `useThumbUrls`/`isThumbUrl` (`lib/queries.ts`), `lib/thumbs.ts` (browser uploads), Visual library, Media library, Inbox, MediaPanel, FinishedMedia, HtmlPage (cards use asset thumbnails), BrandDetailPage; migration `20261128100000` (deletions queue the thumbnail); pgTAP `26_thumbnails` (5), `14`/`15` counts adjusted.
- Verification: on hosted in rolled-back transactions with the migration: `14`, `15`, `23`, `26` pass, nothing persisted; `19_visual_library` fails at line 29 with or without it (live row collides with its fixture, as before). CRM typecheck, ESLint, Prettier, vitest (25) pass. Backfill ran: 354 thumbnails (~4 MB) made, 47.6 MB downloaded (the rest read from local copies by checksum); a second dry run finds none missing.
- Open: owner runs `db push`; push for the CRM (Vercel) and check the grids load `.thumb.webp` in the browser; watch daily egress. Next: cacheable URLs, free storage after publishing, fewer repeated downloads.

---

## 2026-11-12 — P5-T27 Discard reasons from a list — in progress
- Agent/branch: local Claude Code (main, uncommitted)
- Why: owner: when deleting a post, a select box of reasons with the comment under it, to analyse the reasons later.
- Changes: migration `20261112110000` (`discard_categories()`, `discard_imported_post` with an optional category, earlier discards sorted into the list, view `discarded_posts`); pgTAP `25_discard_reasons` (9); API `discard` route + schema (`category`, optional `reason`; the 3-argument call is kept when no category is sent, so deploy order doesn't matter); CRM discard dialog (reason select + comment, comment required for "Other"), EN/AR.
- Verification: on hosted in a rolled-back transaction: the 111 earlier discards sort into not_useful 39, duplicate 31, not_clear 25, design 5, screens 4, on_hold 3, audience 2, missing_asset 1, other 1 ("no body reply"); `25_discard_reasons` 9/9; `15_imported_review` 20/20 with the new function; nothing persisted. API `deno check`, CRM typecheck, ESLint and vitest (25) pass.
- Open: owner runs `db push`; deploy `api`; push for the CRM; check one discard live.

---

## 2026-11-12 — P5-T26 Client accounts and publishing calendar — in progress
- Agent/branch: local Claude Code (main, uncommitted)
- Why: owner: a login for the client with strict permission to view posts and approve, decline or comment, nothing else, in a calendar of publish dates. Owner chose: the client sees a post only after the team approved it; client logins are created from Settings → Team.
- Changes: migrations `20261112100000` (enum value `client`, alone) and `20261112100100` (clients left out of every "any member" check; client-only policies and storage reads; `client_visible`, `client_posts`, `client_review_post`, `add_workspace_client`; `review_imported_post` drops the client's decision when the team approves again; `handle_new_user` skips the personal workspace for `app_metadata.stacko_client`; profiles: a client sees only their own); pgTAP `24_client_review` (34). API: `client-routes.ts` (`POST /workspaces/:id/clients`, `POST /content-projects/:id/client-review`), `_shared/users.ts` (account creation port), `Role` + `addClient` schema. CRM: `features/calendar/` (`ClientApp`, `ClientPostDialog`, `CalendarMonth`, `CalendarPage`, `calendar.ts`), role-based router in `App.tsx`, `/calendar` replaces the placeholder, Team card adds clients with brands, client decision on the post's review box, EN/AR strings. `feedback.mjs` marks client notes and change requests.
- Verification: full pgTAP suite 01–23 on hosted with both migrations in rolled-back transactions: all pass except `19_visual_library`, which fails at the same line without these migrations (a live row collides with its fixture, as noted for P5-T24); nothing persisted (enum still admin/editor/reviewer). `24_client_review` can only run once `client` is committed (a new enum value can't be used in the transaction that adds it). API `deno check` passes. CRM typecheck, ESLint, Prettier, vitest (25, incl. calendar grid, calendar render, client invite) and production build pass. Run the CRM tests from `C:\…` (a lowercase `c:\` cwd loads React twice and every render test fails with "Invalid hook call").
- Deployed 2026-11-12: owner ran `db push` (both migrations applied); `api` deployed with `supabase functions deploy api --use-api` (no Docker needed; token from `supabase/.env.local`), `/health` 200 and the new route answers 401 without a token. `24_client_review` on hosted in a rolled-back transaction: 34/34; nothing persisted.
- Open: deploy the CRM, add a test client and check it live (only approved posts, approve / request changes / comment work, no other page or data). Mark done after that.

---

## 2026-11-11 — P5-T25 HTML thumbnails in the inbox; Idea review page removed — in progress
- Agent/branch: local Claude Code (main)
- Why: owner: HTML posts showed on the project page but not on the inbox cards; remove the Idea review page.
- Changes: `useCardHtml` (first HTML page per project, EN first) and the inbox `ProjectCard` shows it scaled in the card when there is no image; removed `/ideas` (route, nav item, `IdeaReviewPage`, `usePendingIdeas`, `useIdeaComments`, `needs-review` + its test). CLAUDE.md §3a updated (notes no longer come from that page).
- Verification: CRM typecheck, ESLint, vitest (17) and build pass.

---

## 2026-11-10 — P5-T25 Finished posts reviewed as HTML — in progress
- Agent/branch: local Claude Code (main, uncommitted)
- Why: storage is full (972 MiB of ~1 GB) because every finished post goes up as PNG/MP4 and is downloaded and deleted after approval. The owner asked to upload HTML instead, review it in the CRM and render the PNGs locally once approved.
- Changes: migration `20261110100000` (`imported_media` kind `html` with a slide number; `html_assets` for page files not already in the brand library, delete trigger queues their storage; `unused_html_assets()`); pgTAP `23_html_posts`; `scripts/html/lib.mjs` (bundler: inlines CSS/JS, `@@asset:<path>@@` tokens, CSP meta), `publish-html.mjs` (pages + shared files + captions, removes the post's old PNG/MP4 rows and storage; reels as half-size preview MP4s), `render-approved.mjs` (approved pages → `<post>/final/en|ar/slide-NN.png`, reels → full MP4 after checking `reel.html` is unchanged); CRM `HtmlPage` (downloads the page, signs its assets, shows it in `SandboxedPreview` with `srcDoc`), FinishedMedia + viewer + Idea review card, approved hint for HTML posts, i18n EN/AR; `.gitignore` `final/`; CLAUDE.md §3d, `content/CLAUDE.md`, `stacko-post-design` skill.
- Verification: bundled pages of IDEA-054 (1 slide) and IDEA-075 (5 slides) EN+AR rendered through a local server are pixel-identical to the PNGs from `studio/post/render.mjs` (24/24 identical); page sizes 12–97 KB vs ~1 MB per PNG. CRM typecheck, ESLint, vitest (21) and production build pass. pgTAP on a local container: 23/23 files pass (`23_html_posts` 13 assertions). Signed brand-assets URLs answer with `Access-Control-Allow-Origin: *` and the right content type (font/woff2, image/svg+xml), so fonts load inside the opaque-origin sandbox. 2026-11-11: migrations `20261109110000` (P5-T24) and `20261110100000` applied to hosted with `supabase db push --db-url` (pooler connection from `supabase/.env.local`; a migrations-only `--workdir` because CLI 2.109 rejects `orioledb_version` in `config.toml`). Published NOV-11, then 131 more posts with source HTML (610 pages, 13 new shared files 3.9 MB, every other file reused from the brand library); NOV-11 rendered from storage through signed URLs under the page CSP is pixel-identical to `studio/post/render.mjs` (EN + AR). 15 reels published as preview MP4s.
- Open: deploy the CRM (the live build does not show HTML pages yet); then `publish-html.mjs` for posts with source HTML and a check in the live CRM (render, approve, `render-approved`). Posts without source HTML (21 footage/D30 posts, the 63 legacy-template posts until they are rebuilt) keep `finished-posts.mjs`. List thumbnails (`card-images`) do not show HTML posts yet.

---

## 2026-11-09 — P5-T24 Users linked to brands — in progress
- Agent/branch: local Claude Code (main)
- Why: Aiphin is now a second brand; the owner wants each user tied to their brand so brands can't conflict. Owner chose strict enforcement, one or several brands per user, admins see all.
- Changes: migration `20261109110000` (`brand_members`, `has_brand_access`, RLS, storage, `require_role`, `library_role`, `create_project`, `list_workspace_members`, `add_workspace_member`); pgTAP `22_brand_members`; `_helpers.sql` gives tests a default brand; `requireProjectRole`, CSV import and the Telegram reply follow brand access; duplicates are detected per brand; Settings → Team and brands (`TeamCard`); the CRM prefers the team workspace over the personal one every sign-up gets.
- Verification: full pgTAP suite on hosted in rolled-back transactions, nothing persisted. `14` and `19` only pass after clearing live rows that collide with their fixtures (the real storage-deletion queue, Stacko's BG-60/61), so they need a clean database. CRM typecheck, ESLint and vitest pass. Deno API tests not run (no Deno on this PC).
- Open: owner runs `db push`, deploys `api` and `telegram-webhook` and the CRM, then checks the Team section live. Tags and connected social accounts are still workspace-wide. Leave status `in-progress` until then.

---

## 2026-11-09 — CRM pages 404 when opened directly — in progress
- Agent/branch: local Claude Code (main)
- Why: opening any CRM page in a new tab (or reloading it) gave Vercel's 404; only `/` worked. The rewrite added in 40a50bd sits in the repo-root `vercel.json`, and the deployed commit contains it but the live site does not apply it, so the Vercel project builds from `apps/crm`, where that file is not read.
- Changes: moved the rewrite to `apps/crm/vercel.json`; removed the root file.
- Verification: reproduced on content-creator-crm.vercel.app before the change (`/` and `/favicon.svg` 200; `/inbox` and `/projects/<id>` 404). The file is valid JSON.
- Not verified: the live site after deploying; Vercel's Root Directory setting was inferred, not read.

## 2026-11-09 — Project page downloads every language in one click — in progress
- Agent/branch: local Claude Code (main)
- Why: the Download button only fetched the language tab that was open, usually Arabic.
- Changes: `FinishedMedia` always asks for the all-languages zip (`en/`, `ar/` folders plus captions and hashtags; the bundle route already supported it, so no backend change) and labels it "Download all" when a post has several versions. The button stays visible on a tab whose files were already freed, while another version is still stored. Freeing storage is still one language at a time.
- Verification: CRM typecheck, ESLint, Prettier, unit tests, production build. Largest stored post is 19.7 MB across both languages, so the zip fits in the function's memory.
- Not verified: the button in a browser against the live API.

## 2026-11-09 — P5-T23 Idea inbox stage cards — in progress
- Agent/branch: local Claude Code (main)
- Why: owner found the inbox statuses confusing and wants a faster page: six stages as cards, ideas shown on click.
- Changes: migration `20261109100000` (`inbox_stage`, `inbox_stage_counts`); pgTAP `21_inbox_stages`; `features/inbox/StageCards.tsx`, `stages.ts`; `InboxPage` shows the cards first and loads a stage's list when opened (`?stage=`; Overview's `?group=` links still work); `useStageCounts`; cards show the stage instead of the status; Analyze only on New and failed; EN/AR texts.
- Verification: pgTAP 21 on hosted in a rolled-back transaction: 16/16, nothing persisted; live split then: 147 new, 203 content, 1 media, 1 declined, 1 ready, 4 cancelled; the count query took about 14 ms; `db push --dry-run` lists only this migration. CRM typecheck, ESLint, Prettier, 19/19 tests. Headless Edge against mocked API data: cards, open a stage, back, search, reload on a stage, 375 px and Arabic RTL, no horizontal overflow, no `content_projects` request on the cards view.
- Open: owner to run `db push` before the CRM deploys (the list selects `inbox_stage`); not yet checked against the live API. Stages only group existing work: nothing was changed in how the AI redoes declined content or when storage is freed.

## 2026-11-09 — P5-T23 Overview uses the inbox stages — in progress
- Agent/branch: local Claude Code (main)
- Why: Overview still counted pipeline statuses (349 "awaiting analysis") while the inbox showed the six stages.
- Changes: `OverviewPage` shows `StageCards`, and Recent ideas show the stage badge; `useStatusCounts` removed. The inbox's `?group=` links still work for old bookmarks.
- Not verified: the page in a browser.

## 2026-11-09 — P5-T23 "Needs revision" stage and agent queue — in progress
- Agent/branch: local Claude Code (main)
- Why: owner wants commented ideas in their own stage for the agent to redo. They already landed in the computed `declined` stage, but the name clashed with the Decline button (which cancels) and `feedback.mjs list` never showed posts sent back with Request changes.
- Changes: stage shown as "Needs revision" (EN/AR; key stays `declined`, so no migration); `feedback.mjs list` also lists posts sent back (`--json` is now `{ notes, posts_sent_back }`); CLAUDE.md §3a.
- Not verified: the stage card in a browser.

## 2026-11-08 — P5-T20 Idea review shows only what waits for the owner — in progress
- Agent/branch: local Claude Code (main)
- Why: owner wants approved or commented ideas off the page. A note and a post's review both leave the status `new`, so those cards came back on reload.
- Changes: `needsReview()` filters `usePendingIdeas` (no open note, no post review); sending a note closes the dialog and removes the card from the cached list, so it returns once the agent answers; badges for the excluded states removed; EN/AR texts.
- Not verified: the page in a browser.

## 2026-11-08 — Content kit moved into the repo — done
- Why: owner works from several PCs and wants posts and reels made from one repo.
- Changes: `content/` moved in (tools, assets, plans, post sources; rendered PNG/MP4 ignored, about 398 MB tracked); skills to `.claude/skills/` (with `viral-motion-editor`); older tools to `content/tools/legacy/`; agent notes to `content/docs/agent-memory/`; `docs/HANDOFF_CONTENT.md`; `scripts/sql.sh`; lint and format skip `content/`.
- Verification: a post rendered from the new location; secret scan of the text files and workbooks found nothing.

## 2026-11-08 — P5-T22 image batch (content bank) — in progress
- Agent/branch: local Claude Code (main)
- Changes: migration `20261108100000` (SC/OB/SE codes for post images); pgTAP `20_library_scene_codes`; CRM form accepts the new prefixes (EN + AR help text); `library-to-sql.py` regex; new `scripts/import/image-batch.py`.
- Data (hosted): BG-56…61 added as approved with their files (renamed from the batch's BG-01…06); 88 content-bank ideas imported as `new` (IDEA-001…088, batch `content-bank-2026-11`); first posts built and attached as finished: IDEA-002, IDEA-025, IDEA-001 (EN + AR).
- Verification: pgTAP 20 on hosted in a rolled-back transaction: 4/4, nothing persisted; image copies checked by sha256 before removing the originals from `assets/IMG/`.
- Owner pushed the migration (2026-11-08); SC-01…08, OB-01…06, SE-01…04 added as approved and uploaded: all 24 batch entries have their file (`library.mjs list --usable`).
- Owner approved the first batch; UI-01…03 + PR-01 added after the second push (all 70 batch images in the library with files). Batch 2 built and attached as finished: IDEA-046, IDEA-026 (2-frame story), IDEA-038 (real phone map capture as a screen card). First week complete; next: the week of 15 Nov.
- Rounds 2 and 3 (same day): importer reads the later workbook layouts (sheet and column aliases) and keeps undated ideas' "When" hint; migration `20261108120000` adds UI-xx / PR-xx codes (pgTAP 20 now 5 tests, 5/5 on hosted rolled back). Round 2: OB-07…32 (26) + IDEA-089…140 (52). Round 3 (prompts + new ideas only): OB-33…40, SC-09…16 uploaded; UI-01…03, PR-01 copied to assets, waiting for the push; IDEA-141…187 (47). BG-01…06 in both rounds' ideas rewritten to BG-56…61. Originals removed from the round folders after sha256 checks.

## 2026-11-07 — P5-T21 visual library in the CRM — in progress
- Agent/branch: local Claude Code (main)
- Changes: migration `20261107100000` (`library_items` + RLS/column grants, `attach_library_file`, `delete_library_file`, `delete_library_item`, code index on `brand_assets`); pgTAP `19_visual_library`; `scripts/import/library-to-sql.py` + `supabase/seed/library-items.sql`; CRM `/visuals` page (grid with type tabs, status filter, search; entry dialog with files, viewer, upload final/raw, status, prompt copy, edit, delete; new-entry form with the next free code; EN + AR); `useSignedUrls` accepts the `brand-assets` bucket; `scripts/library/library.mjs` (list/show/get/upload/status); CLAUDE.md §3b.
- Verification: pgTAP 19 on hosted in a rolled-back transaction: 15/15, nothing persisted. Import trial in a rolled-back transaction (applied twice, idempotent): backgrounds 38 generated (34 with prompts, all with files), graphics 11 ready, post images 6 generated with files + 38 to generate. CRM `tsc`, ESLint, Prettier clean.
- Not verified: the page in a browser (needs the migration + import applied).
- Next: owner runs `npx supabase db push --linked`, then the import (`psql … -f supabase/seed/library-items.sql`), then checks the page.

## 2026-11-06 — P5-T20 idea review slider — in progress
- Agent/branch: local Claude Code (main)
- Why: owner wants an easy way to go through pending ideas: one card at a time with approve / decline / details / comment, and comments the agent picks up next session.
- Changes: migration `20261106100000` (`idea_comments` with RLS: members read and add notes as themselves, cannot close them; history event per note; `decline_idea()`; `address_idea_comment()` for the agent, optionally revising title/text with the old text kept in `workflow_events`); API `POST /content-projects/:id/decline` + schema; CRM page `/ideas` "Idea review" (nav item, swipe/arrow-key slider, progress bar, 4 round buttons per card, details / note / decline dialogs, EN + AR, history labels); `scripts/ideas/feedback.mjs` (list / answer); CLAUDE.md §3a tells every agent session to check open notes first.
- Verification: pgTAP `18_idea_review` on hosted inside a rolled-back transaction: 16/16, nothing persisted; pending-ideas filter/sort checked read-only against hosted data (44 ideas); CRM `tsc` clean, ESLint clean, Prettier, vitest 12/12.
- Follow-up (owner): finished imported posts (120 of 164 pending) were left out — now included: media preview on the card (signed URLs only for cards near the one in view), full-size viewer reused from the project page (`MediaViewer` exported), per-language switch; approve/decline use the imported review / discard endpoints for them. CLAUDE.md §3a covers notes on finished posts. `tsc`, ESLint clean; slider query checked read-only on hosted (164 items, WHAT-1 with EN + AR images).
- Not verified: `deno check` (Deno not installed here; the route mirrors `/discard`); the page in a browser against the live DB (needs the migration pushed and `api` deployed).
- Next: owner runs `npx supabase db push --linked` and `powershell -File scripts/sb.ps1 deploy api`, then tries the page; mark P5-T20 done after a check in the browser.

## 2026-11-01 — P5-T18 imported posts ready to publish + page layout · P5-T19 Claude Code relay — in progress
- Agent/branch: local Claude Code (main)
- Why: the API credit ran out on the first creative; the owner wants the CRM as the workspace and every AI step done by Claude Code on their subscription. EDU-26 stayed "new" after approval; downloads were all named `post.zip` (CORS hid the file name).
- Changes: migration `20261101130000` (new ⇄ ready_to_publish for imported posts, back-fill of approved posts, discard/mark-published from ready_to_publish, `set_publish_date`); API `POST /content-projects/:id/publish-date`, downloads named `<date>_<ID>_<LANG>_<part>`, CORS exposes content-disposition; CRM: the pipeline steps are the tabs (+ History), details/tags/editable publish date in the right card, finished files as a slider card and the content plan card on the right. Migration `20261101140000` (`ai_requests`, `defer_job`, `claim_ai_request`, `finish_ai_request`); `_shared/relay.ts` + `AI_PROVIDER=claude-code`; executor parks jobs waiting for Claude Code; job runner answers requests with Claude Code (`claude-code.ts`, `CLAUDE_CODE_OAUTH_TOKEN`); creative worker uses the token instead of the API key. EDU-22 remade (3D hook, animated roles/ledger/chat) and re-imported; end-card endorsement no longer covers the CTA.
- Verification: all 17 pgTAP files on hosted with both migrations, rolled back: 317/317 (new `16_imported_ready` 11, `17_claude_code_relay` 10); nothing persisted. `deno check` API, `llm.test.ts` 6/6, job-runner tests 3/3, worker + CRM typecheck, ESLint, Prettier.
- Next: owner pushes the two migrations and runs `claude setup-token` → deploy `api`, set `AI_PROVIDER=claude-code`, add the token to workers/.env, restart the pipeline, retry DEC-02's creative and verify one stage end to end.

## 2026-11-01 — Pipeline running on the owner's PC (ADR-0010)
- Agent/branch: local Claude Code (main)
- Found: 132 projects all `new`, no job had ever run — no n8n, workers never configured or started, start only via the Inbox bulk action.
- Changes: `workers/job-runner` (pulls queued AI jobs → signed `/internal/run-job`; `/internal/recover` every minute); `scripts/pipeline.ps1` (start / `-Status` / `-Stop`, logs in `tmp/pipeline/`); CRM "Start pipeline" button on new projects (not on imported posts with finished files); `llm.ts` falls back to the schema in the prompt when the API rejects a structured-output grammar as too large (the analysis schema did), remembered per stage; render worker no longer drops `mp4` from `RENDER_OUTPUT_TYPES`; creative worker on Windows: native `claude.exe`, Windows env for Claude Code (SystemRoot, profile/temp in the workspace home, Git Bash), `SystemRoot` for git, `file:///C:/…` repo URLs; `sb.ps1 secrets-set` now sends names with digits (`N8N_WEBHOOK_SECRET` had never been set). Settings: workers/.env filled (database pooler, service key, Anthropic key, claude-code with $3 per creative, mp4, preview secret), hosted secrets `N8N_WEBHOOK_SECRET`, `PREVIEW_SIGNING_SECRET`, `PREVIEW_ORIGIN`; local creatives repo `.creatives.git/` (git-ignored). Claude Code 2.1.316 installed globally.
- Verification: D30-02 analysis ran through the job runner on the hosted API (first try failed on the grammar size → fixed, `llm.test.ts` 6/6 incl. the fallback) → project `awaiting_answers`. All four processes start; typecheck of the workers and CRM, ESLint, Prettier clean; `deno check` on the API.
- Open: creative and render stages not yet run end to end on this PC (they start after the owner answers the questions and approves the script); Telegram notifications not sent without n8n.

## 2026-11-01 — P5-T02 3D in the studio engine — done; worker machine setup
- Agent/branch: local Claude Code (main)
- Changes: `templates/studio/engine/sm-three.js` (`three(scene, setup, o)`: a Three.js layer drawn by an engine driver, so frames stay exact; above the scene background and under its text; `bg:'night'` brand gradient, bloom, env reflections, async setup holds `__ready`; `BRAND` colours); studio workspaces get Three.js 0.187 + addons under `studio/vendor/` (always while writing, in previews/renders only when the page uses it, to keep preview storage small); addons + GLTFLoader, SVGLoader, RoomEnvironment, BufferGeometryUtils, SkeletonUtils; studio renderer launches Chromium with SwiftShader WebGL; ENGINE.md §10 + workspace rule; `workers/render-worker/src/local.ts` (`pnpm render:local <page> --out DIR`: same workspace, checker and renderer, no DB or storage). Finished-posts import retries network errors. CRM: finished files open in a viewer (image, video player, prev/next) and show on the Media tab.
- Machine: Playwright 1.64.1 installed globally (Chromium 1248 already present), `NODE_PATH` set in `workers/.env`; brand library pulled to `.brand-assets/` (139 files, git-ignored) and `BRAND_ASSETS_DIR` set; `.env.example` documents both and `ELEVENLABS_API_KEY`.
- Verification: a 3D test reel (Dot core as an instanced cube of dots assembling into the iso view, bloom, engine text, end card) rendered in EN and AR through `local.ts`: no page errors, contact sheets checked (3D under the text, Night background, Arabic RTL). Render speed on this CPU ≈ 2 frames/s for full-frame 3D with bloom. Typecheck both workers; render-worker tests 5/5; creative-worker `test:render` 10/10. Archive import: 92 posts, 758 files, 534 MB; rows and storage objects match (0 orphans, 0 missing).
- Open: 4 creative-worker unit tests fail on Windows only, before and after this change (symlink needs admin; a shell-script stub for `claude` can't be spawned). The `claude` CLI is not installed here and `CREATIVE_GENERATOR=template`, so the automated pipeline writes template pages, not Claude-written ones. ElevenLabs key still lacks user_read / voices_read / models_read.

## 2026-11-01 — P5-T17 review of imported posts — in progress
- Agent/branch: local Claude Code (main)
- Changes: migration `20261101120000` (review, download record, release after approval + download, discard, link back-fill, review reset on file change); P5-T15 migration (not yet applied anywhere) no longer requires a live link on released rows; API review / bundle / discard; CRM review bar (approve, request changes with a note, delete post with a reason), per-language Download and Free storage, "downloaded; link to add" tiles; EN/AR strings.
- Verification: all 15 pgTAP files on the hosted schema with both migrations, rolled back: 296/296 (new `15_imported_review`: 20). `deno check`, CRM typecheck, ESLint, Prettier clean.
- Next: owner pushes both migrations → deploy `api` → run `finished-posts.mjs` on the archive (all files, 534 MB) → review in the CRM.

## 2026-11-01 — P5-T09 asset library synced — done; P5-T15 finished posts + storage rules — in progress
- Agent/branch: local Claude Code (main)
- Changes: P5-T09: library synced to the hosted `brand-assets` bucket (139 files, rows with catalog metadata); brand seed re-applied (settings v2 with `studio`). P5-T15: migration `20261101110000` (`imported_media`, storage cleanup queue + triggers, `save/release/delete_imported_media`, per-language `mark_imported_published`); API (`mark-published` language + `release_storage`, release endpoint, `DELETE /imported-media/:id`, `purgeStorage()` also run by `/internal/recover`, `StoragePort.remove`, CORS allows DELETE); CRM imported card (links per language, finished files per language with thumbnails, free storage, delete with confirmation, EN/AR strings); `scripts/import/finished-posts.mjs`; `sync-kit.mjs` deletes the superseded version and empties the queue. Storage rules recorded in PLAN.
- Verification: all 14 pgTAP files against the hosted schema with the new migration, rolled back: 276/276 (new `14_imported_media`: 24); checked nothing persisted. `deno check` on the API and test helpers; workspace typecheck; ESLint/Prettier clean. `finished-posts.mjs --dry-run` on the archive: 92 posts, 758 files, 534 MB (videos 291 MB, slides 210 MB, covers 22 MB, images 11 MB); 11 folders skipped (no project for PLB-*; empty stories).
- Not done: migration push (owner); the real import (waits for the owner's choice on what to upload, given the size); Deno API tests and the e2e smoke need the local stack (Docker not available here).

## 2026-11-01 — P5-T12 verified on hosted · P5-T13 UI sound pack — in progress
- Agent/branch: local Claude Code (main)
- Changes: `scripts/brand/make-sfx.mjs` (the 12 allowlisted UI sounds generated with ElevenLabs Sound Effects, trimmed at 40 dB under each clip's peak, 10 ms fade-out, peak −6 dBFS; the synthesized originals kept in `audio/sfx/raw/synth/`, ElevenLabs originals in `audio/sfx/raw/`); kit `assets/audio/sfx/` now holds the new pack; `sync-kit.mjs` skips `placeholder*` tracks; test 13 compares the manifest duration numerically (`numeric(…,3)` stores 12.400).
- Verification: Docker cannot run here (WSL: `HCS_E_HYPERV_NOT_INSTALLED`, the Virtual Machine Platform / BIOS virtualization is off), so all 13 pgTAP files were run against the hosted schema with psql, each inside one transaction that applies both new migrations and is rolled back: 252/252 pass; checked afterwards that nothing persisted. `db push --dry-run` lists exactly the two migrations. `sync-kit.mjs push --dry-run` with a runtime-fetched key: 140 files. Dots demo re-rendered with the new pack: EN + AR MP4s valid, `assemble` cue dropped.
- Not done: `db push` (classifier requires the owner to run it), then the real asset sync and re-applying `seed/stacko-organization.sql` (the sync needs the new asset types); ElevenLabs voice-over with timestamps.

## 2026-11-01 — P5-T01 timeline contract · P5-T10 studio engine — done; P5-T03/T09/T12/T13 — in progress
- Agent/branch: local Claude Code (main)
- Changes: ADR-0009; `docs/CONTRACTS.md §10` (window.__render contract); `templates/studio/` (vendored engine byte-identical with the kit, `bridge.js`, starter pages, docs, workspace `CLAUDE.md` with the house rules and the 14 approval checks); creative worker: studio workspaces (`studio/` + `assets/` trusted, never committed; full library while writing, only referenced assets for previews/renders), validator rules for studio pages and media under `assets/`, per-language capture, Range-capable static server, brand id + studio settings in the spec and creative configuration; render worker: `studio-render.ts` (per-language frames via `__render.seek`, FFmpeg H.264 + AAC, audio mix ported from the kit with UI-sound allowlist, ducking, −16 LUFS), `mp4.ts` probe/checks, `FFMPEG_PATH`, mp4 claimed by default; migrations `20261101100000` (language versions: `media_assets.language`, per-language slide uniqueness, `queue_render` records languages, `save_render` requires one complete set per language, manifest lists languages) and `20261101100100` (brand asset types for the library); pgTAP `13_language_versions`; `scripts/brand/sync-kit.mjs` (push kit → storage + rows + mirror, pull storage → mirror; dedupes identical `_final` copies, skips raw images); Stacko brand settings gain `studio` (engine, languages, UI sounds, MU → track map); `sync:edge` entry check fixed for Windows.
- Verification: kit demo reel, dots demo and demo carousel through assemble → validate (231 files with the full library, ~30 referenced) → capture in EN and AR, no page errors, no network; dots demo rendered to `video_EN.mp4` / `video_AR.mp4` (10.4 s, 1080×1920, 30 fps, H.264 + AAC, −15.8 LUFS, the non-UI `assemble` cue dropped). typecheck, lint, format clean; shared tests 59/60 and creative-worker 4/8 (the failures are the known Windows-only ones: `unzip`, symlink rights, shell-script stub CLI).
- Not verified yet: pgTAP for the two new migrations (Docker Desktop's engine did not start on this machine); migrations not applied to the hosted project; asset sync not run (needs the service-role key); ElevenLabs (no key yet).
- Next: run `scripts/db.sh test`, apply migrations, run `sync-kit.mjs push`, then P5-T11 (catalog in prompts) and P5-T13 (ElevenLabs voice + UI SFX).

## 2026-10-31 — P5-T08 Stacko brand · P5-T14 content plan import — done
- Agent/branch: local Claude Code (main)
- Changes: `supabase/seed/stacko-organization.sql` (Stacko brand with full brand_settings from the Stacko brand guide: palette, Night gradient, typography incl. Arabic, logo versions LG-xx, voice, audiences, platform rules incl. safe zones / one theme per carousel / two language versions / music-driven transitions, CTA + contact, claims, stage labels EN/AR, demo warehouses). The script never creates workspaces or memberships: the owner created workspace "Stacko" with nabihzanaty@gmail.com as admin. PLAN.md gained P5-T08…T14 (Stacko studio migration from `../content/Stacko_Studio_Kit`).
- Verification (hosted project tkyvfgdefhvxjwvmxzoe): one workspace "Stacko", owner `admin`, brand "Stacko" settings v1 (14 top-level keys, Arabic stored as valid UTF-8). The owner had already imported the workbook (batch 17fae091…: 127 projects, status `new`) before the brand existed; the batch and its 127 projects were linked to the Stacko brand.
- Notes / follow-ups: the first run of the seed also inserted the owner's `profiles` row (display name "Nabih"), which was missing because the account predates the migrations. Next: P5-T10 (studio engine template pack), P5-T09 (asset library).

## 2026-10-31 — P4-T10 Import the existing content plan; close imported content with its link — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Why: the owner's existing plan (Stacko_Content_Studio.xlsx — 47 planned posts NOV-01…D30-30, 80 backlog ideas EDU-01…) must live in the CRM so later analysis can check what already exists and avoid duplicates; posts made outside the pipeline are closed with their live link.
- Changes: `scripts/import/content-plan-to-sql.py` (workbook → one idempotent SQL file via `create_project()`, tags `content-plan` / `plan-YYYY-MM` / format / pillar / `backlog`, full row in `source_metadata.content_plan`, dedupe hash identical to the app's); migration `20261031110000` (`new → published` transition + `mark_imported_published()`, imports only); status machine mirror + sync test reads "ADDED TRANSITIONS" blocks; API `POST /api/content-projects/{id}/mark-published`; CRM `ImportedContentCard` (Idea tab; Publishing tab once published); history labels for Phase 4 events.
- Verification: generated SQL run twice on the local DB → 127 created, then 0 created / 127 already imported; pgTAP 12 files (238 assertions); Deno media suite 3 tests; `pnpm verify` clean; browser e2e 65/65 (imported card, mark published with link), screenshot 21.
- Notes: the generated SQL is not committed (it is the owner's content and regenerable); 26 backlog ideas have formats that are not reel/carousel/static, so `content_type` is left for the AI analysis to propose.

## 2026-10-31 — Handoff: deployment guide, work continues locally in Claude Code
- Agent/branch: claude/sweet-rubin-5q9utc → merged into `main`
- Changes: `docs/DEPLOYMENT.md` (what runs where; creatives repository token — fine-grained, that repository only, Contents read/write, set only as `CREATIVES_REPO_URL` in the workers' environment; how to run the creative worker, render worker and preview origin; Supabase secrets; order of operations); `workers/.env.example`; `supabase/functions/.env.example` gained `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `PREVIEW_ORIGIN`, `PREVIEW_SIGNING_SECRET`; CLAUDE.md doc map links the guide.
- State: Phases 0–4 done (initial release). P3-T08 in progress — the owner created the creatives repository; token and deployment pending (follow `docs/DEPLOYMENT.md`).
- For the next agent (local Claude Code):
  1. Read `CLAUDE.md`, then `PLAN.md`. The current phase is **P5 (video rendering)**; start with `P5-T01`.
  2. Run everything locally with `docs/DEVELOPMENT.md` (`pnpm stack:up`, `pnpm verify`, `scripts/db.sh test`, Deno tests, worker tests, `pnpm e2e`). The Docker daemon must be running.
  3. Real Claude in the local stack: `AI_PROVIDER=anthropic ANTHROPIC_API_KEY=… CREATIVE_GENERATOR=claude-code pnpm stack:up` (needs the `claude` CLI on PATH). Never commit keys or tokens; `.env` files are git-ignored.
  4. Open items: P5 tasks; P2-T12 (scene-level comments, optional); verify the render-worker Dockerfile build, real n8n notifications, and real Claude Code generation once keys are available.

## 2026-10-31 — Phase 4 (P4-T01…T09, P4-VERIFY) rendering, final media approval, publishing preparation — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Design: ADR-0008 — `workers/render-worker` renders the approved creative from its exact Git commit (tree hash must equal the approved `content_hash`), in Chromium with every non-local request aborted, at the exact configured size; PNGs are decoded and validated (dimensions, not blank, ≤ 8 MB, carousel slides 1…n, none identical) before upload. Postgres builds the media manifest and its sha256 hash in `save_render()`; final approval names render version + manifest hash. Publishing packages (manual posting) are checked against platform rules and downloaded as a zip whose files are re-verified against the manifest checksums. Video (mp4) renders queue for the Phase 5 worker.
- Changes: migration `20261031100000` (render versions/manifests, frozen renders, workflow→render status sync, `queue_render`, `claim_render_job`, `save_render`, `request_render`, media decisions in `record_approval` with `return_to`, outdated cascade on new creatives/renders, `create_publishing_job`, `mark_published_manually`) + pgTAP `11_render_media`; `workers/render-worker` (renderer, PNG decoder, validator, loop with progress, Dockerfile, README); creative-worker package exports + signed `notify` webhook (creative_ready, media_ready, needs_attention) and n8n messages; shared `platform-rules.ts`, `zip.ts`; API `render-jobs`, `publishing-jobs` (+ bundle, mark-published), `jobs/:id/retry|cancel`, approvals `return_to`; CRM Media tab, Publishing tab, Media library, Workflow monitor (en/ar); local stack + CI run the render worker.
- Verification: `pnpm verify` clean (shared 60 tests, CRM 12, render worker 5, creative worker 8, preview server 2, n8n 5); pgTAP 11 files / 230 assertions; Deno 24 tests / 55 steps; creative worker render 10 + integration 2; render worker integration 2 (real Chromium carousel + static renders against the DB, tampered source refused); browser e2e 63/63 checks, zero console errors; screenshots 17–20.
- Blueprint §13 acceptance (initial system):
  - Every intake channel creates a project — dashboard/CSV/Telegram/URL (P1 Deno tests + e2e). ✅
  - CSV imports report created / failed / duplicate rows (Deno + e2e). ✅
  - The AI produces a valid questionnaire with the brand's settings (P2 tests, brand accent locked). ✅
  - The project waits for submitted answers; missing required answers block progression (pgTAP 08, e2e "approval is blocked…"). ✅
  - Script versions are edited and approved independently (pgTAP, e2e v1→v3). ✅
  - Creative source is traceable to its Git revision (commit per version; render manifest carries `commit_sha`; render refuses a source whose hash differs). ✅
  - The CRM shows the preview and the media assets (sandboxed preview; Media tab shows the actual PNGs). ✅
  - PNGs and carousel slides render at the configured dimensions (decoded PNG checks in the worker, `save_render` re-checks, e2e reads 1080×1350 from the image). ✅
  - Rendered files are validated before final approval (worker validator + DB checks; failures are permanent and visible). ✅
  - Approved artifacts cannot change silently (immutability triggers on scripts/creatives/renders/media; pgTAP 42501 checks). ✅
  - Publishing cannot proceed without the required approval (`create_publishing_job` + publishing guard trigger; pgTAP, Deno 409, e2e). ✅
  - A failed job can be retried without duplicate projects or posts (idempotency keys on projects, renders, publishing packages; retry_job; Deno + e2e monitor). ✅
  - Critical transitions and approval decisions are auditable (`workflow_events`, insert-only `approvals`; History tab). ✅
  - Credentials and generated code are isolated (service role server-side only; preview origin + sandbox; render network off; Claude Code tool allow-list). ✅
- Bugs found while testing: none in the new code paths beyond fixture gaps (creative fixtures without format/dimensions are now refused by `queue_render`, which is the intended behaviour).
- Not verified here: building/running `workers/render-worker/Dockerfile` (Docker Hub is rate-limited in this sandbox), real n8n delivery of the new notifications (the local shim logs them), and real Claude Code generation (no API key).
- Owner actions still open: P3-T08 (creatives repository + token, deploy the creative worker, preview origin and render worker).
- Next: Phase 5 (video rendering: `mp4` output type in the render worker, FFmpeg validation, resumable renders).

## 2026-10-30 — Phase 3 (P3-T01…T07, P3-VERIFY) creative worker, Git-traced source, isolated preview — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Design: ADR-0007 — a Node worker claims `creative_worker` jobs from Postgres, assembles a workspace (starter template + trusted runtime + fonts + vendored Three.js + `spec.js` + workspace `CLAUDE.md` + `check.mjs`), runs a generator (`template`, or **Claude Code** headless with a whitelisted tool set, no web tools, private HOME and a budget cap), validates the output (one Claude fix-up round), restores the trusted runtime, renders stills offline in Playwright with the network blocked, commits each version to Git at `projects/<id>/v<n>`, uploads the preview bundle, and records it with `save_creative_version`.
- Changes: `packages/shared` (`buildContentSpec`, colour resolution/contrast, preview tokens + CSP); `templates/` (static post, carousel, deterministic 3D motion with `window.__render.seek(t)`, five visual styles, Arabic/RTL); migration `20261030100300` (creative RPCs; creative approvals → render job / revision / fresh direction; script approval queues the worker) + pgTAP `10_creative`; `workers/creative-worker`; `workers/preview-server` (separate origin, signed paths, strict CSP); API `GET /creative-versions/:id/preview` and creative approvals; CRM creative tab (sandboxed preview scaled to fit, versions, slides, stills, commit, checks, revision notes, approve / request changes / new direction) and Creative studio page; stack + CI run the worker suites.
- Verification: `pnpm verify` clean; pgTAP 10 files (189 assertions); Deno 22 tests / 45 steps; worker unit 8, template renders 10 (every template × style × language, offline), integration 2 (full job + revision against the DB); preview server 2; browser e2e all checks pass including the Phase 3 flow (sandbox attribute, separate origin, CSP, forged token 403, creative cannot touch the CRM document, v2 revision from v1 source, approval → rendering, studio list), zero console errors. Screenshots 14–16.
- Bugs found and fixed by e2e: module scripts/fonts in the opaque-origin sandbox were CORS-blocked (preview origin now sends `Access-Control-Allow-Origin: *`; access is still token-gated); worker crashed initializing the repo when its work dir did not exist yet; `stack.sh` never stopped old worker/preview processes (relative launch path); creative list stayed empty after the worker finished (not refreshed on status change); approving the creative jumped to the Idea tab.
- Not verified here: the `claude-code` generator against the real CLI (no API key in the sandbox; the invocation contract is tested with a stub CLI) and pushing to GitHub.
- Owner action (P3-T08): create the creatives repository and a fine-grained token, set `CREATIVES_REPO_URL`, deploy the worker and the preview origin.
- Next: P4-T01.

## 2026-10-30 — Phase 2 (P2-T01…T11, P2-VERIFY) AI configuration → brief → script → approvals — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Design: ADR-0006 — the AI analyzes each idea and **proposes a complete production configuration** (catalog of stable questions built around the 3D motion-graphics prompt architecture: format, aspect ratio, visual style, 3–5 beats, accent colour, camera, post-FX, text density, voiceover, duration…); the user reviews/edits/approves it (recorded as a `config` approval); only then the brief and script are written. The creative prompt for Claude Code is rendered deterministically from the approved config + brand + script.
- Changes: `packages/shared` (config catalog, questionnaire validator, strict AI schemas + `toApiSchema`, `composeQuestionnaire`/`enforceApprovedConfig`/`checkScript`, versioned prompt templates with untrusted wrapping, `buildCreativePrompt`, fake AI provider); migrations `20261030100000–100200` (stage RPCs, approvals, outdated cascade, notification target); Edge Functions (`llm.ts` with official SDK, structured outputs, effort, `fallbacks: "default"`, validation retry; stage executors; Phase 2 endpoints; run-job/recover); n8n stage-runner + recovery exports with Code-node tests; local n8n shim; CRM configuration review, brief, script reviewer (versions, edit, regenerate, approve/request changes/reject, history), creative prompt view, inbox bulk analyze; `docs/examples/` rendered prompts.
- Verification: `pnpm verify` (lint, format, typecheck, unit tests: shared 46, CRM 12, n8n 5); pgTAP 9 files / 169 assertions; Deno 20 tests / 42 steps (full pipeline through HTTP incl. clarification, stale hash, replay, recovery); browser e2e 37/37 checks against the local stack, zero console errors.
- Bugs found and fixed while testing: authorization ran after validation (reviewer got 422 instead of 403); AI accent suggestion overrode the brand accent (brand identity now locked); Prettier rewrote generated files (now ignored); jobs card went stale after status changes.
- Not verified here: real Claude calls (no API key in the sandbox; the request shape is unit-tested against the SDK types) and a real n8n instance (Docker Hub rate-limited; workflow Code nodes are executed in tests).
- Next: P3-T01 (creative source repository) — or P2-T12 if inline scene comments are wanted first.

## 2026-10-29 — P1-T13…T17, P1-VERIFY CRM + Phase 1 verification — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Changes: `apps/crm` (Vite + React 19 + TS + Tailwind v4 + hand-vendored shadcn-style components, TanStack Query, react-router 7): magic-link auth, app shell with sidebar/mobile drawer, light/dark theme, full en/ar i18n with RTL (preference saved to the profile); Overview (status groups, recent ideas, attention list); Idea inbox (search, status/source/brand/tag filters, pagination, desktop table + mobile cards, duplicate badges); New-idea dialog (idempotency key per draft, duplicate prompt with "create anyway"); CSV import dialog (client preview, EN/AR header auto-mapping, dry-run check, report); Project page (pipeline stepper, idea + extracted link content, audit timeline, jobs, inline title edit); Brand manager (identity, voice, palette, typography, audiences, platform rules, CTA/claims, checksummed versioned asset uploads, settings history); Settings (profile, language, Telegram link code). `scripts/local-stack` (Postgres + GoTrue + PostgREST + Storage + gateway + Deno functions) and `scripts/e2e/crm-smoke.mjs`; `docs/DEVELOPMENT.md`; CI e2e job.
- Verification: `pnpm lint/format:check/typecheck` clean; unit tests 23 (shared) + 12 (crm); Deno 12 tests / 32 steps; pgTAP 7 files / 124 assertions; e2e smoke 20/20 checks in Chromium against the full local stack, zero console errors; screenshots in `docs/screenshots/`.
- Bugs found and fixed by e2e: vendor chunk split broke React load order; ambiguous accessible names on the asset upload; CSV dry-run didn't predict duplicates (now checks existing projects and in-file repeats); header language toggle wasn't persisted to the profile; `stack.sh` didn't stop old Deno processes.
- Notes / follow-ups: shadcn registry is blocked by the sandbox network, so UI primitives are vendored by hand (same API). Inbox bulk "analyze" moved to P2-T04 (needs the analyze endpoint). Phase 1 acceptance (blueprint §13 intake items) met: every intake channel creates exactly one project; CSV reports created/failed/duplicate. Next: P2-T01.

## 2026-10-29 — P1-T01…T12 Database + intake backend — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Changes: migrations `20261029100000`–`100600` (tenancy, brands + settings history + storage, projects + DB-enforced status machine, Postgres job queue RPCs, immutable artifact tables, `create_project`, rate limits + Telegram link codes); pgTAP suite `supabase/tests/01–07`; Edge Functions `api` (content-projects, imports/csv, telegram/link-code, internal/url-extract) and `telegram-webhook`, with `_shared` (auth, db, validate, idempotency, rate limit, n8n HMAC, intake, CSV, SSRF-safe extraction); JSON Schemas for intake and API requests; ADR-0005; `scripts/telegram-set-webhook.sh`; CI runs pgTAP + Deno tests on one DB.
- Verification: `pnpm db:test` → 7/7 files, 124 assertions; `deno task check` (typecheck + lint) clean; `deno task test` → 12 tests / 32 steps pass (create/dedupe/idempotency/roles, CSV created-duplicate-failed report + re-import + dry run, Telegram link/intake/replay/Arabic/roles, SSRF block list + redirects + size caps); `pnpm lint`, `format:check`, `typecheck`, `test` (23) pass.
- Notes / follow-ups: n8n Workflow A is folded into Edge Functions (ADR-0005). Workflow R must re-dispatch `queued` n8n jobs whose dispatch was lost (noted in WORKFLOW.md for P2-T12). CSV row numbers are spreadsheet rows (blank rows counted). Next: P1-T13 (CRM scaffold).

## 2026-10-29 — P0 Foundation (P0-T01…T05, P0-VERIFY) — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Changes: pnpm monorepo (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint flat config, Prettier, `.editorconfig`, `.gitignore`), CI (`.github/workflows/ci.yml`: node, database, edge-functions, gitleaks); `packages/shared` with status machine (`src/status.ts`) and canonical hashing / dedupe helpers (`src/hash.ts`); `supabase/config.toml` + `scripts/db.sh` harness (official `supabase/postgres:17` image, migrations, seed, pgTAP runner); `n8n/README.md` (credential names, HMAC calling convention); ADR-0001 accepted: no Lovable, Vite CRM in `apps/crm`.
- Verification: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (20 tests) pass; `scripts/db.sh reset` boots Postgres 17.6 with auth/storage schemas.
- Notes / follow-ups: WORKFLOW.md §3 gained two transitions (`awaiting_answers → analyzing` for re-analysis, `ready_to_publish → published` for manual publication in the initial release). The full `supabase start` stack can't pull images in the cloud sandbox; the harness covers DB work. Next: P1-T01.

## 2026-10-29 — PLAN — Project planning documents — done
- Agent/branch: claude/sweet-rubin-5q9utc
- Changes: CLAUDE.md, AGENTS.md, README.md, PLAN.md, docs/ (BLUEPRINT, ARCHITECTURE, DATA_MODEL, WORKFLOW, CONTRACTS, API, SECURITY, CONVENTIONS, adr/0001–0004).
- Verification: n/a (documentation only).
- Notes / follow-ups: P0-T03 needs a decision from the user on the Lovable repo layout. Next task: P0-T01.
