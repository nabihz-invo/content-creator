# Implementation Plan

This is the single tracker for **what to build and what is already built**.
Agents: follow the procedure in `CLAUDE.md §3`. Update the `Status` and
`Owner` columns here, and log finished work in `docs/PROGRESS_LOG.md`.

**Status values:** `todo` · `in-progress` · `done` · `blocked` · `deferred`
**Rule:** finish and test a phase (its last `…-VERIFY` task is `done`) before
starting the next one (blueprint §14).

## Phase board

| Phase | Goal | Release | Status |
|-------|------|---------|--------|
| P0 | Foundation: repo, tooling, shared package, decisions | initial | done |
| P1 | Database, auth, brand settings, dashboard, intake | initial | done |
| P2 | AI configuration (approved by user), brief, script generation, approvals | initial | done |
| P3 | GitHub + Claude Code creative worker, isolated preview, creative versioning | initial | done (P3-T08 is an owner action) |
| P4 | PNG + carousel rendering, media library, final approval, manual publishing prep | initial | done |
| P5 | Video rendering, FFmpeg validation, resumable renders, voice notes | second | todo |
| P6 | Buffer publishing, scheduling, calendar, retries, monitoring | second | todo |
| P7 | Later enhancements (teams, analytics, repurposing, …) | later | deferred |

---

## P0 — Foundation

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P0-T01 | Monorepo scaffold and CI | done | — | claude/sweet-rubin-5q9utc |
| P0-T02 | Shared package skeleton (status enums, transitions, hashing) | done | P0-T01 | claude/sweet-rubin-5q9utc |
| P0-T03 | Decide frontend repo layout (ADR-0001) | done | — | claude/sweet-rubin-5q9utc |
| P0-T04 | Local Supabase project init | done | P0-T01 | claude/sweet-rubin-5q9utc |
| P0-T05 | n8n integration conventions + credentials inventory | done | — | claude/sweet-rubin-5q9utc |
| P0-VERIFY | Phase 0 verification | done | P0-T01…T05 | claude/sweet-rubin-5q9utc |

**P0-T01 Monorepo scaffold and CI**
- Deliverables: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint/Prettier config, `.gitignore` (env, media, node_modules), `.editorconfig`, `.github/workflows/ci.yml` (install, lint, typecheck, test, secret scan).
- Acceptance: `pnpm install && pnpm lint && pnpm typecheck && pnpm test` pass on an empty workspace; CI green.
- Refs: `docs/ARCHITECTURE.md §3`, `docs/CONVENTIONS.md`.

**P0-T02 Shared package skeleton**
- Deliverables: `packages/shared/src/status.ts` (project status enum, stage keys, transition table from `WORKFLOW.md §3`, `canTransition()`), `src/hash.ts` (canonical JSON + SHA-256), `schemas/` folder with README, Vitest tests.
- Acceptance: tests cover every allowed transition and reject a sample of disallowed ones; hash is stable regardless of key order.
- Refs: `docs/WORKFLOW.md §2–3`, `docs/CONTRACTS.md`.

**P0-T03 Decide frontend repo layout**
- Decision: no Lovable; Vite CRM in `apps/crm/` built by agents. See `docs/adr/0001-monorepo-layout.md` (accepted).

**P0-T04 Local Supabase project init**
- Deliverables: `supabase/config.toml`, `supabase/seed.sql` (empty placeholder), `supabase/README.md` (start/reset/test commands), root scripts `db:start`, `db:reset`, `db:test`.
- Acceptance: `supabase start` + `supabase db reset` succeed locally.

**P0-T05 n8n integration conventions**
- Deliverables: `n8n/README.md` — how to import/export workflows, credential names (no values), webhook URL pattern, HMAC signing scheme (`X-Signature: sha256=<hmac(body)>`, timestamp header, 5-min window), environment variables.
- Acceptance: document reviewed; Edge Function and n8n sides can be implemented from it independently.
- Refs: `docs/ARCHITECTURE.md §4, §6`.

**P0-VERIFY** — all P0 acceptance criteria re-checked; phase board updated.

---

## P1 — Database, auth, brand settings, dashboard, intake

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P1-T01 | Migration: tenancy, profiles, roles, helpers | done | P0-T04 | claude/sweet-rubin-5q9utc |
| P1-T02 | Migration: brands, brand history, brand assets, storage buckets | done | P1-T01 | claude/sweet-rubin-5q9utc |
| P1-T03 | Migration: content_projects, analyses, tags, import_batches | done | P1-T02 | claude/sweet-rubin-5q9utc |
| P1-T04 | Migration: workflow_jobs/events, idempotency, job + transition RPCs | done | P1-T03, P0-T02 | claude/sweet-rubin-5q9utc |
| P1-T05 | Migration: artifact tables (questionnaires → publishing_jobs, approvals) + immutability triggers | done | P1-T04 | claude/sweet-rubin-5q9utc |
| P1-T06 | RLS policies + pgTAP tests | done | P1-T05 | claude/sweet-rubin-5q9utc |
| P1-T07 | Edge Functions shared lib | done | P1-T04, P0-T05 | claude/sweet-rubin-5q9utc |
| P1-T08 | `POST /api/content-projects` with dedupe | done | P1-T07 | claude/sweet-rubin-5q9utc |
| P1-T09 | `POST /api/imports/csv` | done | P1-T08 | claude/sweet-rubin-5q9utc |
| P1-T10 | `POST /api/webhooks/telegram` (text + URL) | done | P1-T08 | claude/sweet-rubin-5q9utc |
| P1-T11 | Safe URL fetch + text extraction | done | P1-T07 | claude/sweet-rubin-5q9utc |
| P1-T12 | Intake replies + Telegram webhook setup (Workflow A folded into Edge Functions, ADR-0005) | done | P1-T10, P1-T11 | claude/sweet-rubin-5q9utc |
| P1-T13 | CRM scaffold: auth, layout, i18n/RTL, API client | done | P0-T03, P1-T06 | claude/sweet-rubin-5q9utc |
| P1-T14 | CRM Brand manager | done | P1-T13 | claude/sweet-rubin-5q9utc |
| P1-T15 | CRM Idea inbox (manual, CSV mapping, list/search/tags, duplicates) | done | P1-T13, P1-T09 | claude/sweet-rubin-5q9utc |
| P1-T16 | CRM Overview dashboard | done | P1-T13 | claude/sweet-rubin-5q9utc |
| P1-T17 | CRM Project detail shell + event timeline | done | P1-T13 | claude/sweet-rubin-5q9utc |
| P1-VERIFY | Phase 1 end-to-end verification | done | P1-T01…T17 | claude/sweet-rubin-5q9utc |

**P1-T01** — `profiles`, `workspaces`, `workspace_members` (role enum admin/editor/reviewer), `set_updated_at()` trigger, `is_member(workspace_id, roles[])`, auto-create profile + personal workspace on signup. Acceptance: new user gets a workspace with role admin. Refs: `DATA_MODEL.md §2, §6`.

**P1-T02** — `brands` (+`settings_version`), `brand_settings_history`, `brand_assets`, Storage buckets `brand-assets`, `imports`, `previews`, `media` with policies. Acceptance: updating `brand_settings` bumps version and writes history row (trigger). Refs: `DATA_MODEL.md §3, §7`.

**P1-T03** — `content_projects` with status/stage enums, `dedupe_hash` unique partial index, full-text index; `project_analyses`; `tags`, `project_tags`; `import_batches`. Refs: `DATA_MODEL.md §3–4`, `WORKFLOW.md §2`.

**P1-T04** — `workflow_jobs`, `workflow_events`, `idempotency_keys`; RPCs `transition_project`, `create_job`, `claim_job`, `heartbeat_job`, `complete_job`, `fail_job`. Transition table in SQL must match `packages/shared/src/status.ts` (add a test that compares them). Acceptance: pgTAP — invalid transition raises; duplicate idempotency key returns existing job; two concurrent claims never get the same job; failed retryable job gets backoff `next_run_at`. Refs: `DATA_MODEL.md §5`, `ADR-0003`.

**P1-T05** — `questionnaires`, `questionnaire_answers`, `content_briefs`, `scripts`, `creative_versions`, `render_jobs`, `media_assets`, `approvals`, `publishing_jobs`, `connected_accounts`, `ai_settings`. Unique `(project_id, version)`; triggers: block content updates on approved rows, block UPDATE/DELETE on `approvals` and `workflow_events`. Acceptance: pgTAP proves immutability. Refs: `DATA_MODEL.md §3`.

**P1-T06** — RLS on all tables per `DATA_MODEL.md §6`. pgTAP tests per role (admin/editor/reviewer/non-member). Acceptance: non-member sees nothing; reviewer cannot write brands or drafts; nobody can insert approvals directly.

**P1-T07** — `supabase/functions/_shared/`: JWT auth + role lookup, schema validation (ajv with `packages/shared/schemas`), error envelope, idempotency middleware, rate limiter, signed n8n webhook client. Acceptance: unit tests for each middleware. Refs: `API.md` common rules.

**P1-T08** — create project from manual idea: normalize, compute `dedupe_hash`, insert, create `analysis` job, event, call n8n. Duplicate → return existing. Acceptance: Deno tests for create, duplicate, validation error, unauthorized. Refs: `API.md`, `CONTRACTS.md §1`.

**P1-T09** — CSV import with mapping, dry-run, formula-injection sanitizing, per-row report, idempotency by `batch_id:row`. Acceptance: fixture CSV with valid, invalid, duplicate rows yields correct totals; re-running the same batch creates no new projects (blueprint §13).

**P1-T10** — verify Telegram secret header, map `from.id` → `profiles.telegram_user_id`, text/URL → project via same service as T08, idempotency key `telegram:<update_id>`. Voice → reply "not yet supported" (Phase 5). Acceptance: replayed update does not duplicate.

**P1-T11** — server-side fetcher: http/https only, DNS-resolve + block private ranges, 10 s timeout, 2 MB cap, readability-style text extraction, stores `fetched_title`, `extracted_text` in `source_metadata`. Acceptance: tests for SSRF block list, oversize, non-HTML. Refs: `SECURITY.md`.

**P1-T12** — Superseded by ADR-0005: the `telegram-webhook` function replies inline with the project link; `scripts/telegram-set-webhook.sh` registers the webhook. No n8n Workflow A. Acceptance: Telegram text and URL each create a project (blueprint §13) — covered by `supabase/functions/tests/telegram.test.ts`.

**P1-T13** — Vite + React app (`apps/crm`): Supabase auth (email magic link), app shell with nav for all modules A–J (placeholders ok), `en`/`ar` i18n, RTL switching, `lib/api.ts`, generated DB types. Acceptance: login works; switching to Arabic flips layout.

**P1-T14** — Brand manager: CRUD brand, settings form (voice, palette, typography, audiences, platform rules, CTA, claims), asset upload (logos, fonts, references) with versioning. Acceptance: settings history visible; assets stored under correct path.

**P1-T15** — Idea inbox: manual form, URL submission, CSV upload with column-mapping UI and import report, list with search/filter by status/source/brand/tag, tagging, duplicate badge, bulk "analyze".

**P1-T16** — Overview: counts per status group (blueprint §4A) via a SQL view `project_status_counts`; failed/attention list.

**P1-T17** — Project page shell: header (status, stage, brand), tabs for Idea / Questionnaire / Brief / Scripts / Creative / Media / Publishing / History; History renders `workflow_events`.

**P1-VERIFY** — Manual + automated: an idea from dashboard, CSV, Telegram text, and Telegram URL each creates exactly one project; CSV report correct; all tests green; RLS tests green.

---

## P2 — AI configuration, brief, script, approvals (ADR-0006)

Flow: idea → **AI analysis proposes a filled configuration** → user reviews,
edits and **approves the configuration** → AI brief (asks for clarification
only if essential facts are missing) → AI script → script approval. The
approved configuration also drives the deterministic creative prompt for
Phase 3 (3D motion graphics / HTML).

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P2-T01 | Configuration catalog, JSON schemas, shared answer validator | done | P0-T02 | claude/sweet-rubin-5q9utc |
| P2-T02 | Prompt templates v1 (analysis, brief, script) + renderer + `ai_settings` defaults | done | P2-T01 | claude/sweet-rubin-5q9utc |
| P2-T03 | Creative prompt builder (motion graphics + HTML) from approved config/script | done | P2-T01 | claude/sweet-rubin-5q9utc |
| P2-T04 | DB: stage RPCs, config approval, `record_approval`, outdated cascade + pgTAP | done | P1-T05 | claude/sweet-rubin-5q9utc |
| P2-T05 | LLM client (Anthropic SDK, structured outputs, fallbacks, validation retry) + fake provider | done | P2-T01 | claude/sweet-rubin-5q9utc |
| P2-T06 | Stage executors + `/internal/run-job` + `/internal/recover` | done | P2-T02, P2-T04, P2-T05 | claude/sweet-rubin-5q9utc |
| P2-T07 | API: analyze, questionnaire submit (draft/approve), scripts generate/edit, approvals | done | P2-T04 | claude/sweet-rubin-5q9utc |
| P2-T08 | n8n workflow exports (stage runner, notify, recovery) + local n8n shim | done | P2-T06 | claude/sweet-rubin-5q9utc |
| P2-T09 | CRM: AI configuration review + analysis summary + brief view | done | P2-T07 | claude/sweet-rubin-5q9utc |
| P2-T10 | CRM: script review, versions, edit, regenerate, approvals, creative prompt preview | done | P2-T07, P2-T03 | claude/sweet-rubin-5q9utc |
| P2-T11 | Inbox bulk "analyze" + overview wording | done | P2-T07 | claude/sweet-rubin-5q9utc |
| P2-T12 | Scene-level inline comments + section regeneration | todo | P2-T10 | |
| P2-VERIFY | Phase 2 end-to-end verification | done | P2-T01…T11 | claude/sweet-rubin-5q9utc |

**P2-T01** — `packages/shared/src/config-catalog.ts` (stable question IDs, bilingual labels, options, `show_if` per format, brand-default mapping); schemas `analysis-stage.output`, `questionnaire`, `answers`, `brief-stage.output`, `script.{video,carousel,static}`; `validateAnswers()` (visibility, required, options, validation) shared by API and CRM. Acceptance: unit tests for conditional visibility, required checks, option validation, AI-decide.

**P2-T02** — `packages/shared/prompts/*.v1.md` → generated `templates.generated.ts`; renderer with `<untrusted_source>` wrapping; analysis prompt selects/pre-fills the catalog; brief prompt detects contradictions and asks only essential clarifications; script prompt per format (video = scene plan with timestamps, camera, overlays). Acceptance: render tests; injection text stays inside the untrusted block.

**P2-T03** — `buildCreativePrompt({config, brief, script, brand})`: motion-graphics architect instruction (deterministic `t`, resolution from aspect ratio, style/shader system, camera keyframes from scenes, 2D overlay with RTL Arabic support, post-processing, self-verification) and HTML/CSS instruction for static/carousel. Acceptance: snapshot-style tests for each format.

**P2-T04** — migration: `start_job`, `save_analysis`, `save_answers_draft`, `submit_answers` (config approval row), `save_brief` (clarification path), `save_script`, `record_approval`, `mark_downstream_outdated`; `approvals.stage` gains `config`. Acceptance (pgTAP): script job never exists while answers are unsubmitted; stale hash → error; resubmitting answers supersedes downstream scripts; approval of v2 leaves v1 untouched; reviewer can approve, cannot edit.

**P2-T05** — `_shared/llm.ts`: SDK client, `output_config.format` with a strict-compatible schema, `effort` per stage, `fallbacks: "default"`, refusal/max_tokens handling, ajv validation + one retry with errors; `fake` provider. Acceptance: Deno tests with a mocked SDK response path and the fake provider.

**P2-T06** — executors for `analysis`, `brief`, `script` stages; background execution; complete/fail with retry classification; dispatch next job; `/internal/recover` re-dispatches lost jobs. Acceptance: Deno tests run the whole chain with the fake provider; replayed run-job is a no-op.

**P2-T07** — endpoints per `docs/API.md`. Acceptance: missing required answer → 422 and status unchanged; reviewer cannot submit config or edit scripts; approval with stale hash → 409.

**P2-T08** — `n8n/workflows/*.json` (thin: webhook → HMAC → run-job; notify; recovery cron) + `scripts/local-stack/n8n-shim.mjs` so the local stack runs the pipeline without n8n.

**P2-T09** — questionnaire tab becomes "AI configuration": analysis summary (topic, proposed format and why, missing info, claims to verify), grouped form pre-filled with AI suggestions (badge + rationale + confidence), brand defaults, "Let AI decide", conditional fields, save draft, approve; clarification round; brief tab.

**P2-T10** — script tab: version list, per-format view (scene timeline / slides / post), edit → new version, regenerate with instructions, approve / request changes / reject (bound to version + hash), approval history; creative prompt preview for the approved script.

**P2-T11** — inbox bulk-select "Analyze" for `new`/`failed` projects; overview "Configurations awaiting review".

**P2-T12** (follow-up, todo) — Inline comments on individual scenes/slides and per-section regeneration (blueprint §4F); P2 ships whole-script comments and regeneration.

**P2-VERIFY** — e2e: idea → AI configuration → edit + approve → brief → script v1 → changes requested → v2 → approved → creative prompt visible; audit trail complete; recovery re-dispatch works; all suites green.

---

## P3 — Creative generation (Claude Code worker), git-traced source, isolated preview (ADR-0007)

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P3-T01 | Content spec builder (shared) | done | P2-VERIFY | claude/sweet-rubin-5q9utc |
| P3-T02 | Starter templates: static post, carousel, 3D motion (Three.js) + workspace rules | done | P3-T01 | claude/sweet-rubin-5q9utc |
| P3-T03 | Generated-code validator | done | P3-T02 | claude/sweet-rubin-5q9utc |
| P3-T04 | DB: creative RPCs, creative approvals, worker job kind + pgTAP | done | P2-T04 | claude/sweet-rubin-5q9utc |
| P3-T05 | `workers/creative-worker`: job loop, workspace, generators (template / Claude Code), git source store, preview bundle, thumbnails, upload | done | P3-T01…T04 | claude/sweet-rubin-5q9utc |
| P3-T06 | `workers/preview-server` (separate origin, signed URLs, CSP) + API preview-url and creative approvals | done | P3-T04 | claude/sweet-rubin-5q9utc |
| P3-T07 | CRM creative studio (sandboxed preview, versions, slides, thumbnails, approve / request changes / regenerate) | done | P3-T05, P3-T06 | claude/sweet-rubin-5q9utc |
| P3-T08 | Creatives GitHub repository + production deployment notes (needs the owner: create repo, token) | in-progress | P3-T05 | owner (repo created; token + deploy pending) |
| P3-VERIFY | Phase 3 verification | done | P3-T01…T07 | claude/sweet-rubin-5q9utc |

**P3-T01** — `buildContentSpec({ project, brief, script, brand, version, revisionNotes })`: dimensions, fps/duration, direction, palette roles, fonts, copy, units (scenes/slides/post). Acceptance: unit tests per format.

**P3-T02** — `templates/_common` (runtime: spec loading, fonts, readiness, seeded PRNG, easing, RTL text fitting), `templates/static-post`, `templates/carousel` (`?slide=N`), `templates/motion` (Three.js, deterministic `window.__render.seek(t)`, camera keyframes from scenes, 2D overlay, style-specific materials, bloom/grain per post-FX). Workspace `CLAUDE.md`. Acceptance: each template renders every visual style in headless Chromium without errors, Arabic and English.

**P3-T03** — validator: file types/sizes/count, forbidden APIs (network, eval, storage, parent/top access, `Math.random`), remote URLs, required readiness hooks. Acceptance: malicious fixtures rejected; templates pass.

**P3-T04** — `save_creative_version`, creative `record_approval` (approve → render job; changes requested → revision job; rejected → regenerate from scratch), script approval queues a `creative_worker` job. Acceptance (pgTAP): traceability fields required; stale hash refused; approval of v2 leaves v1 intact.

**P3-T05** — worker per ADR-0007. Acceptance: integration test runs a job end to end against the local stack (git commit exists, thumbnails uploaded, version in review); replay/cancel safe; Claude Code invocation contract tested with a stub CLI.

**P3-T06** — preview server + `GET /api/creative-versions/:id/preview`. Acceptance: expired/forged tokens refused; CSP blocks network; iframe cannot reach the CRM.

**P3-T07** — creative tab: sandboxed live preview scaled to fit, slide picker, version list, thumbnails, files and commit, validation report, approve / request changes / regenerate; global "Creative studio" list of creatives awaiting review. e2e.

**P3-T08** — owner action (step-by-step: `docs/DEPLOYMENT.md` §2–7; the owner created the repository on 2026-10-31): create the `content-creatives` repository, a fine-grained token (contents:write on that repo only), set `CREATIVES_REPO_URL`; deploy worker and preview server.

## P4 — PNG & carousel rendering, media library, final approval

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P4-T01 | render-worker container + sandbox | done | P3-T02 | claude/sweet-rubin-5q9utc |
| P4-T02 | PNG renderer + validation | done | P4-T01 | claude/sweet-rubin-5q9utc |
| P4-T03 | Carousel renderer + manifest | done | P4-T02 | claude/sweet-rubin-5q9utc |
| P4-T04 | `render-jobs` endpoints + n8n Workflow F | done | P4-T03, P3-VERIFY | claude/sweet-rubin-5q9utc |
| P4-T05 | Media manifest approval + outdated marking | done | P4-T04, P2-T08 | claude/sweet-rubin-5q9utc |
| P4-T06 | CRM Media library | done | P4-T04 | claude/sweet-rubin-5q9utc |
| P4-T07 | CRM final media review | done | P4-T05 | claude/sweet-rubin-5q9utc |
| P4-T08 | Manual publishing preparation (`publishing-jobs`, download bundle) | done | P4-T05 | claude/sweet-rubin-5q9utc |
| P4-T09 | CRM Workflow monitor (retry / cancel) | done | P2-VERIFY | claude/sweet-rubin-5q9utc |
| P4-T10 | Import an existing content plan (spreadsheet → projects) + close imported content with its published link | done | P4-T08 | claude/sweet-rubin-5q9utc |
| P4-VERIFY | Initial release acceptance (blueprint §13) | done | P4-T01…T09 | claude/sweet-rubin-5q9utc |

**P4-T01** — `workers/render-worker/Dockerfile` (Node 20, Playwright Chromium, FFmpeg, non-root), network disabled for the browser (local static server only), per-job temp dir cleanup, concurrency + timeout config.

**P4-T02** — checkout creative at `commit_sha`, serve locally, wait for `document.fonts.ready` + images + `window.__ready`, screenshot at exact dimensions, validate (dimensions, non-blank via pixel variance, size), checksum, upload, `media_assets` rows. Acceptance: output dimensions match config (blueprint §13).

**P4-T03** — render each slide independently, consistent dimensions, order check, `manifest` asset per `CONTRACTS.md §8`.

**P4-T04** — `POST /api/render-jobs` (requires approved creative, idempotency key), `GET /api/render-jobs/{id}`; Workflow F. Acceptance: retrying same key creates no second job. *(Done per ADR-0008: Workflow F is folded into the render worker + RPCs, like E.)*

**P4-T05** — approval of `media_manifest` by `manifest_hash`; rerender / return to creative / reject paths; new creative version marks old renders `outdated`.

**P4-T06** — grid/list of assets with filters (type, project, status), dimensions, size, version, approval state, preview + signed download links.

**P4-T07** — shows actual rendered files (not HTML), slide-by-slide, checksum/dimension info, approve / rerender / back to creative / reject / download.

**P4-T08** — `POST /api/publishing-jobs` validates approval + manifest hash + platform constraints; creates job `ready`; generates zip (media in order + `caption.txt` + hashtags) for manual posting; "mark as posted manually" records URL. Acceptance: no package possible without approved media (blueprint §13).

**P4-T09** — list of `workflow_jobs` / `render_jobs` with stage, times, attempts, last error, related versions; retry/cancel for admin. *(Dependency corrected from P2-T12 — scene comments — to P2-VERIFY; the monitor needs only the job queue.)*

**P4-T10** (added 2026-10-31) — `scripts/import/content-plan-to-sql.py` turns the content-plan workbook (sheets Content + Backlog) into one idempotent SQL file that calls `create_project()` per row (status `new`, tags, full row in `source_metadata.content_plan`, source key per plan ID). Migration `20261031110000` adds `mark_imported_published()` (imported rows only, https link, `new → published`, audited); API `POST /api/content-projects/{id}/mark-published`; CRM card on the Idea/Publishing tab. Acceptance: re-running the import creates nothing; normal ideas cannot skip the pipeline (pgTAP 12, Deno, e2e).

**P4-VERIFY** — run the full blueprint §13 checklist; record results in `docs/PROGRESS_LOG.md`. Initial release ready for production testing.

---

## P5 — Video rendering (second release)

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P5-T01 | Deterministic timeline contract (`window.__render.seek(t)`) | done | P4-VERIFY | local Claude Code |
| P5-T02 | Three.js / animated video template (studio: `engine/sm-three.js`, ENGINE.md §10) | done | P5-T01 | local Claude Code |
| P5-T03 | Frame capture + FFmpeg MP4 encode (+ audio track) | in-progress | P5-T01 | local Claude Code |
| P5-T04 | ffprobe validation, thumbnail, contact sheet | todo | P5-T03 | |
| P5-T05 | Resumable render jobs (frame-chunk checkpoints) | todo | P5-T03 | |
| P5-T06 | CRM video preview / playback | todo | P5-T04 | |
| P5-T07 | Telegram voice-note transcription | todo | P4-VERIFY | |
| P5-T08 | Stacko organization: workspace, admin (nabihzanaty@gmail.com), Stacko brand settings | done | P4-VERIFY | local Claude Code |
| P5-T09 | Brand asset library: new asset types, catalog codes, kit → `brand-assets` sync | done | P5-T08 | local Claude Code |
| P5-T10 | Studio engine as a brand template pack (`templates/studio/`), `__render` adapter, worker workspace | done | P5-T01 | local Claude Code |
| P5-T11 | Creative catalog (RC/HK/OP/TX/TR/CM/AN/CP/EC/LG/MU/CL), variety rules, approval checks in prompts | todo | P5-T10 | |
| P5-T12 | Two language versions per project (EN + AR outputs from one page) | in-progress | P5-T10 | local Claude Code |
| P5-T13 | Audio: ElevenLabs voice with timestamps, real UI SFX, music by MU code, beat-synced silent cuts | in-progress | P5-T03 | local Claude Code |
| P5-T14 | Import the Stacko content plan (workbook → projects) | done | P5-T08 | owner + local Claude Code |
| P5-T15 | Finished posts for imported content (files per language, live links per language) + storage rules (deletes remove files, release after publishing) | in-progress | P4-T10, P5-T12 | local Claude Code |
| P5-T17 | Review imported posts: approve → download → free storage; request changes → re-upload; delete with all files | in-progress | P5-T15 | local Claude Code |
| P5-T18 | Imported posts: approved → ready to publish, publish date, dated download names, project page layout | in-progress | P5-T17 | local Claude Code |
| P5-T19 | AI stages by Claude Code on the owner's subscription (relay, ADR-0011) | in-progress | P5-T13 | local Claude Code |
| P5-T20 | Idea review: slider of pending ideas with approve / decline / details / notes for the agent | in-progress | P5-T19 | local Claude Code |
| P5-T21 | Visual library in the CRM: backgrounds / graphics / post images with prompt, usage, status and files; agent script | in-progress | P5-T09 | local Claude Code |
| P5-T22 | Image batches: scene / concept / seasonal codes (SC/OB/SE) and `image-batch.py` (folder of images + workbooks → library, assets, ideas) | in-progress | P5-T21 | local Claude Code |
| P5-T23 | Idea inbox opens on six stage cards with counts; a stage's ideas load when it is opened | in-progress | P5-T20 | local Claude Code |
| P5-T24 | Each user linked to one or several brands, enforced in the database; Team section in Settings | in-progress | P5-T08 | local Claude Code |
| P5-T25 | Finished posts reviewed as HTML (pages + shared assets), PNG/MP4 rendered locally after approval | in-progress | P5-T18 | local Claude Code |
| P5-T26 | Client accounts: the brand's client reviews the team-approved posts in a calendar (approve, request changes, comment), nothing else; team publishing calendar | in-progress | P5-T24, P5-T25 | local Claude Code |
| P5-T27 | Discarding a post asks a reason from a fixed list plus an optional comment; `discarded_posts` view for analysis | in-progress | P5-T17 | local Claude Code |
| P5-T28 | Thumbnails: CRM grids load a small WebP of each image/video instead of the original (Supabase egress) | in-progress | P5-T25 | local Claude Code |
| P5-T16 | Storage rules for pipeline renders: release `media_assets` files once the post is live (keep the manifest and the live link) | todo | P5-T15 | |
| P5-VERIFY | Phase 5 verification | todo | P5-T01…T17 | |

Key acceptance: same creative + commit renders byte-identical frames; MP4 duration/fps/dimensions/audio validated; a killed render resumes from last checkpoint; voice note creates a project from its transcript.

**Stacko studio migration (P5-T08…T14).** Source: `../content/Stacko_Studio_Kit/Stacko-Studio` (kit of 27 Oct 2026; `_archive/` is never used). The kit's HTML motion engine (`sm-core`, `sm-components`, `sm-app`, map elements) already renders every frame from `seek(t)`, so it becomes the video and carousel template system for P5-T01…T03. Rules carried over from the kit (enforced in prompts, validators and checks): every video is an HTML page before it is rendered; one page renders an English and an Arabic version, never both languages in one frame or caption file; product moments show the recreated, animated app, never a screenshot alone; at least three visual sources per post; a dot moment in every reel; one theme per carousel; stage label on screen whenever a feature is shown; no invented numbers, customers or quotes; Instagram safe zone. Sound decision (owner, 2026-10-31): transitions are **music-driven** — cuts land on the music beat, no transition sound effects; only small UI sounds come from components. The old synthesized SFX set and placeholder music are replaced (P5-T13).

**P5-T08** — idempotent SQL `supabase/seed/stacko-organization.sql`: profile for the owner, workspace "Stacko", the owner as `admin`, brand "Stacko" with `brand_settings` from the Stacko brand guide (palette, typography, voice, taglines, logo rules, claims, CTA, stage labels, demo data, languages en + ar). Acceptance: rerunning changes nothing; the owner sees the Stacko workspace and brand in the CRM.

**P5-T09** — migration adds asset types (`background`, `post_image`, `screen`, `graphic`, `map_elements`, `presenter`, `music`, `sfx`, `voice`, `engine`); `metadata` holds the catalog code (BG-01, PI-14, SCR-01, LG-05, MU-01, …), aspect, usage notes and, for music, BPM; `scripts/brand/sync-kit.mjs` uploads the kit's `assets/` with checksums (re-runs upload only changed files). Acceptance: every kit asset is in `brand-assets/<brand_id>/…` with a `brand_assets` row; nothing from `_archive/`.

**P5-T10** — `templates/studio/` vendors the engine; an adapter maps `SM_SEEK`/`SM_META`/`SM_READY` to `window.__render`/`window.__ready`; the creative worker builds the workspace with the engine and the brand's assets (local files, no network), and the validator treats vendored engine files as trusted. Acceptance: the kit's three demo reels and the demo carousel render through the pipeline unchanged.

**P5-T11** — the workbook's Options sheet becomes a versioned catalog in `packages/shared` (code, meaning, engine call); the AI configuration proposes codes from it and respects the variety rules (recipe ≠ last 4, hook ≠ last 3, opener ≠ last 4, end card ≠ last 2); the creative prompt and workspace `CLAUDE.md` carry the kit's rules, recipes and the 14 approval checks; the checker reports each check.

**P5-T12** — one creative renders `en` and `ar` (`?lang=`); media manifests list both versions; captions per language; approval covers both.

**P5-T13** — audio provider in the render worker: ElevenLabs voice-over with timestamps per language (captions from the alignment), UI SFX library generated once with ElevenLabs Sound Effects into the brand library, music from the owner's ElevenLabs tracks by MU code; transitions muted in the engine, `R.beats(bpm)` cuts use the track's BPM; mix with ducking and −16 LUFS. `ELEVENLABS_API_KEY` is a worker secret.

**P5-T14** — run `scripts/import/content-plan-to-sql.py` on the workbook (owner email, brand Stacko) and apply it. Acceptance: one project per Content and Backlog row, rerun creates nothing new.

**Storage rules (owner, 2026-11-01).** (1) Upload as little as possible: only files the pipeline or the CRM needs; sources (HTML, JSON, logs, voice takes) stay local. (2) Deleting a row deletes its stored file. (3) Once a post is live, its files can be released: removed from storage, the row keeps the live post's link. Supabase does not allow deleting storage objects from SQL, so rows queue their paths in `private.storage_deletions` (trigger on delete / path change) and the API removes them with the Storage API right away; the recovery cron retries failures.

**P5-T15** — table `imported_media` (project, language, kind image/carousel_slide/video/cover/document, slide index, size, checksum, `storage_path` or `live_url` + `released_at`); `save_imported_media()` (service role; a version that is already live is recorded with its link only, an unchanged file is a no-op, a changed one replaces the slot), `release_imported_media()`, `delete_imported_media()`; `mark_imported_published()` takes a language (`en`/`ar`/`both`) and can add the second language's link to a published project; API: `mark-published` gets `language` + `release_storage`, `POST …/imported-media/release`, `DELETE /api/imported-media/:id`; CRM: the imported card lists the finished files per language, links per language, "Free storage", delete with confirmation; `scripts/import/finished-posts.mjs` reads post folders (`en/`, `ar/`, `png-en/`, `ar-needs-native-review/`, `video.mp4`, `cover*.png`, captions, `links.txt`). Acceptance: pgTAP `14_imported_media`; the archive's finished posts imported with no duplicate uploads; releasing a version removes its files from the bucket.

**P5-T17** — owner's flow for cleaning the imported archive (2026-11-01): import everything, then review each post in the CRM. Approve → download a zip per language (files + captions) → free that version's storage (rows are marked kept locally; the live link fills them in later). Request changes → a note says what to fix; re-uploading changed files clears the review. Delete → every file and its storage are removed and the project is cancelled with the reason (history kept). `review_imported_post()`, `record_imported_download()`, `discard_imported_post()`; `release_imported_media()` also accepts an approved + downloaded version; API `POST …/imported-review`, `GET …/imported-media/bundle?language=`, `POST …/discard`. Acceptance: pgTAP `15_imported_review`; the three paths work in the CRM.

**P5-T20** — owner request (2026-11-06): a simple page to go through pending ideas (status `new`, not imported posts with finished files) one card at a time. Each card has four buttons: **Approve** (green; starts the pipeline, same as "Start pipeline"), **Decline** (red; `decline_idea()` cancels it with an optional reason, history kept so it is not proposed again), **Details** (full idea, tags, notes, link to the page), **Comment** (a note in `idea_comments` for the agent). The agent lists open notes at the start of each session (`scripts/ideas/feedback.mjs`, CLAUDE.md §3a), revises the idea and answers with `address_idea_comment()`. Finished imported posts are in the slider too (owner, same day): the card previews their files (cover/first slide or video, per language) and opens them full size; Approve = imported review approved (→ ready to publish), Decline = discard (post and files deleted). Acceptance: pgTAP `18_idea_review`; the four actions work in the CRM in EN and AR.

**P5-T21** — owner request (2026-11-07): the backgrounds and post images are in storage, but their prompts, usage and statuses were only in the workbooks. Table `library_items` (code BG/GFX/PI, kind, status to_generate → generated → approved/ready → retired, prompt, negative prompt, reference, placeholders, where/when to use, fits posts, story, text space, on-image text, notes); files stay in `brand_assets` (metadata `code`, `variant` final/raw, `library_path`), attached with `attach_library_file()` (replaces the previous final/raw; graphics keep one file per path; queues the old file's storage deletion); `delete_library_file()`, `delete_library_item()`. One-time import `scripts/import/library-to-sql.py` → `supabase/seed/library-items.sql` (93 entries incl. stored codes missing from the sheets). CRM page `/visuals`; agent script `scripts/library/library.mjs` (CLAUDE.md §3b); `sync-kit.mjs pull` mirrors uploads for the workers. Acceptance: pgTAP `19_visual_library`; add → upload → approve works in the CRM.

**P5-T22** — owner request (2026-11-08): a folder of new images (`content/assets/IMG/`) with two workbooks (images: what / where / when / prompt; ideas: 88 post ideas using them). Migration `20261108100000` lets `post_image` entries use SC-xx (scenes), OB-xx (concepts) and SE-xx (seasonal) codes besides PI-xx; the CRM form accepts them. `scripts/import/image-batch.py <folder> --remap OLD=NEW --apply` renames clashing codes (BG-01…06 → BG-56…61), copies the images to `content/assets/backgrounds|post-images/final/`, writes the library SQL and an ideas plan JSON (imported with `content-plan-to-sql.py`), and rewrites the codes in both workbooks. Owner-made batches enter as `approved`. Acceptance: pgTAP `20_library_scene_codes`; the next folder imports with the same command.

**P5-T23** — owner request (2026-11-09): the inbox statuses were confusing and the page slow. The inbox opens on six cards (New, Preparing content, Making media, Declined, Ready to publish, Published) with counts, plus small links for failed and cancelled; clicking one lists its ideas. The stage is computed, not stored: `public.inbox_stage(content_projects)` (computed column) and `public.inbox_stage_counts(workspace)`, migration `20261109100000`. A `new` project with finished files counts as Preparing content; an open note, a post sent back, or a regeneration after changes requested counts as Declined. Acceptance: pgTAP `21_inbox_stages`; no idea list is requested until a stage is opened; EN + AR.

**P5-T24** — owner request (2026-11-09): brands must not conflict. New table `brand_members`; admins see every brand, editors and reviewers only their linked brands (RLS, RPC checks, storage, API). A project with no brand is admin-only. An editor's idea takes their only brand automatically; with several they must choose. Duplicates are detected within a brand. Settings → Team and brands adds people by email, sets roles and ticks brands. Acceptance: pgTAP `22_brand_members` and the full suite pass; owner runs `db push` and deploys `api` and `telegram-webhook`; Team section checked in the live CRM.

**P5-T25** — owner request (2026-11-10): storage is full (≈1 GB) because every finished post is uploaded as PNG/MP4, then downloaded and deleted after approval. New flow: the agent uploads each post as small self-contained HTML pages (`imported_media` kind `html`, one per language and slide), the CRM shows them live in a sandboxed frame (`srcdoc`, `sandbox="allow-scripts"`, page CSP) and, once approved, the agent renders the PNG/MP4 locally (`scripts/html/render-approved.mjs`). Pictures and fonts are shared per brand: a brand-library file with the same checksum is reused, any other is stored once in `html_assets` (`brand-assets/<brand>/html-assets/<sha256>/<name>`); pages point at them with `@@asset:<path>@@` tokens swapped for signed URLs. Motion reels can't run in the sandbox (the engine loads files at run time), so they go up as a half-size preview MP4 per language and the full video is rendered locally from the same `reel.html` (checksum kept). Migration `20261110100000`; `scripts/html/{lib,publish-html,render-approved}.mjs`; CRM `HtmlPage`, `SandboxedPreview` (`srcDoc`, `fill`), FinishedMedia + Idea review. Posts with no source HTML (footage videos, legacy-template posts) keep `finished-posts.mjs`. Acceptance: pgTAP `23_html_posts`; a published post renders in the CRM pixel-identical to `studio/post/render.mjs`; approve → `render-approved` writes the PNGs; the post's PNGs are gone from storage.

**P5-T26** — owner request (2026-11-12): a login for the client with strict permissions: see the posts, approve, decline (request changes) or comment, nothing else, from a calendar of publish dates. Owner chose: the client sees a post only after the team approved it; client logins are created from Settings → Team. New role `client` (`member_role`, migration `20261112100000`, alone so the enum value is committed first). Migration `20261112100100`: every "any member" check (`is_member`, `has_brand_access`, `can_access_workspace_text` without a role list) leaves clients out, so all existing policies and RPCs refuse them; client-only policies open their brand, their own membership/profile, the pages and files of visible posts (`client_visible()`: team-approved and ready/scheduled/published, or sent back by the client and not yet re-uploaded), storage reads for those pages and their brand's shared files, and comments clients wrote. Post rows are not readable; `client_posts(workspace)` returns only title, date, status, captions, hashtags and the client's decision. `client_review_post()` (service role, via `POST /api/content-projects/:id/client-review`): approve → `source_metadata.client_review`; request changes → also `review` = changes_requested `from: client` and ready_to_publish → new, so the agent picks it up like the owner's. The team's next approval drops `client_review` (the client is asked again). `add_workspace_client()` + `POST /api/workspaces/:id/clients` (admins) create the account (`app_metadata.stacko_client`, no personal workspace) and link brands. CRM: a client gets `ClientApp` (one calendar page, "waiting for you" list, post window with pages per language, caption, approve / request changes, comments); the team gets `/calendar` (all dated posts, coloured by team and client state) and the client's decision on the post page; Team card adds clients with their brands. `feedback.mjs` marks client notes and change requests. Acceptance: pgTAP `24_client_review` and the full suite pass; a client login checked live (sees only approved posts, approve and request changes work, nothing else reachable).

**P5-T27** — owner request (2026-11-12): when deleting a post, choose the reason from a list with a comment under it, so the reasons can be analysed later. List from the 109 earlier free-text reasons: duplicate, not_useful, not_clear, design (empty space / layout), screens (bad screenshots or map), audience (not our audience / market), missing_asset, on_hold, other (comment required). Migration `20261112110000`: `discard_categories()`, `discard_imported_post(actor, project, reason, category default null)` (null = old free-text call, still works), `source_metadata.discarded.category`, the history event carries it; earlier discards sorted into the list once (text kept as the comment); view `discarded_posts` (security_invoker: brand, plan ID, title, format, category, comment, date). API `discard` takes `{ category, reason? }`; CRM discard dialog has the reason select and the comment under it. Acceptance: pgTAP `25_discard_reasons`; a discard from the CRM shows in `discarded_posts` with its reason.

**P5-T28** — owner request (2026-11-28): Supabase warned the org went over the Free plan's egress (5.95 GB of 5 GB, 98% storage downloads, peak 1.5 GB on 10 Nov); grace period ends 13 Dec. The CRM grids loaded every original (1–5 MB PNGs) at thumbnail size, and HTML post cards loaded full-size brand pictures. Every stored image or video over 100 KB now gets `<path>.thumb.webp` next to it (same folder, so the same storage policies; fit 512×512, WebP q72, ~30 KB; videos: frame at 0.5 s). `scripts/thumbs/lib.mjs` (`putThumb`, ffmpeg) after each upload in `library.mjs`, `sync-kit.mjs`, `publish-html.mjs`, `finished-posts.mjs`; CRM uploads (Visual library, brand assets) make it in the browser (`lib/thumbs.ts`); `scripts/thumbs/thumbs.mjs` backfills missing ones (reads local copies by checksum first) and removes orphans. CRM `useThumbUrls` (thumbnail, else the original) in the Visual library grid and strip, Media library, Inbox cards, project media strip, Finished media tile (videos show the thumbnail instead of loading the video); `HtmlPage` cards (non-interactive) use the assets' thumbnails; viewers and downloads still use originals. Migration `20261128100000`: `queue_storage_delete` also queues the thumbnail, so storage rule 2 holds. Not covered: render-worker and creative-worker uploads (pipeline not in use; the grids fall back to the original). Acceptance: pgTAP `26_thumbnails` and the queue tests pass; backfill leaves nothing missing; grids in the browser load `.thumb.webp`; daily egress drops on the Usage page.

**P5-T16** — the same release for pipeline renders: after `mark_published_manually` (or the publishing integration) confirms the live URL, `media_assets` files can be released; the immutable manifest, checksums and approvals stay, and the CRM shows the live post instead of the file.

---

## P6 — Publishing (second release)

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P6-T01 | Connected accounts management + Buffer credentials in n8n | todo | P4-VERIFY | |
| P6-T02 | Platform constraint validators (dimensions, types, caption limits) | todo | P6-T01 | |
| P6-T03 | n8n Workflow G: submit / schedule via Buffer | todo | P6-T02 | |
| P6-T04 | Confirmation (poll/webhook); `published` only on provider confirm | todo | P6-T03 | |
| P6-T05 | Publishing error handling + retries + idempotency | todo | P6-T03 | |
| P6-T06 | CRM Publishing calendar | todo | P6-T03 | |
| P6-T07 | Additional platform integrations / direct APIs | deferred | P6-VERIFY | |
| P6-VERIFY | Phase 6 verification | todo | P6-T01…T06 | |

Key acceptance: publishing impossible without media approval; retrying a publish never double-posts; external post ID + URL + actual time stored; failures visible in calendar and monitor.

---

## P7 — Later enhancements (deferred)

Multi-user teams and client workspaces · performance analytics · recommendations
from results · automated repurposing across formats/languages · template
marketplace · campaign planning. Plan these when P6 is done.
