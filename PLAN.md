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
| P8 | SaaS: companies, plans and limits, admin dashboard, local-only content, agent queue run by scheduled Claude sessions | next (owner, 2026-11-28) | todo (decisions taken; start with A and B) |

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

## P8 — SaaS content CRM (owner request, 2026-11-28)

The CRM becomes a product that companies log in to. The **owner's 7 rules** (2026-11-28):
(1) the CRM tracks each job, shows its progress, and lets the user approve, decline or comment before
the next step. Generated content stays on the AIPHIN PC (in this project); Supabase gets only the HTML
and the records, and once approved the post is rendered and saved locally. (2) It must be usable with
no technical background. (3) Users add ideas or ask the AI for ideas on a topic; the agent makes the
content later. (4) All agent work runs in Claude sessions, with no AI API, on a schedule that checks
requests and pending jobs. (5) It is SaaS: a company user logs in and, within their plan, adds ideas,
approves image and background prompts and then the images, reviews posts (approve or comment), sees
the calendar and downloads delivered posts from their online link. (6) Limits come from the plan
(e.g. 30 posts = 10 carousels + 10 reels + 10 image posts). No work starts before payment, and nothing
new can be requested once the limit is reached. Plans are editable by the admin. (7) An admin dashboard
for companies, users, plans, assigning users and plans to companies, usage and limits (editable), and
payments with their history.

This phase replaces the GitHub creative store (ADR-0002, `.creatives.git`), the preview server and
all Supabase **Storage** use (the Supabase database stays). It takes priority over the open P5 and P6
tasks: P6 (Buffer) stays deferred, and the P5 video items continue only where reels need them.

### Owner decisions (2026-11-28)

| # | Decision |
|---|----------|
| D1 | Keep the Supabase project and database; remove **only Storage** (every bucket and every Storage call). |
| D2 | Files live in **Cloudflare R2** (private bucket, expiring links). The R2 key is server-side only: an Edge Function issues signed upload/view links; the local agent uses its own key from `workers/.env`. |
| D3 | **Images are made by the owner, never by Claude.** The agent writes the prompts; once approved, the owner generates each image and uploads it through the CRM to R2; the company then approves the image. |
| D4 | **Voice and music:** a company with its own ElevenLabs key gets voice/music made by the agent with that key. Without a key, the agent writes the voice-over script and music prompt, and the audio is uploaded like an image (R2) and approved. |
| D5 | **Counting:** a post counts when it is **delivered**. EN and AR are **two posts**. Each post allows **3 revision rounds**. Ideas count too: a company can't have more ideas (added or AI-suggested) in a period than its post quota. Requests are refused when delivered + in progress would pass the quota; a declined or cancelled idea frees its place. |
| D6 | **Payments** are set by the owner (admin) by hand; recording a payment activates or renews the plan. |
| D7 | **Monthly** period, no carry-over. An expired plan is **read-only**: posts, calendar, links and comments stay visible, but no new ideas or requests. |
| D8 | **Brand kit** (logo, colours, fonts, tone, screens) is saved on R2 and mirrored into this repo at `content/clients/<company>/brand/` so the agent reads it locally. |
| D9 | **Email** when something waits for the company's review, when a post is ready (delivered), at 80 % of the quota, and before the plan expires. |
| D10 | Agent schedule: check the queue every 30 min (no Claude cost) and start a Claude session only when there is work (P8-T25). |
| D11 | **Company isolation is the most important rule**: one company never sees, and the agent never uses, another company's data, files, brand or ideas (P8-T08). |
| D13 | **No self sign-up** (owner, 2026-11-28): sign-up is off in Supabase Auth; a new account gets no workspace and sees nothing; only the platform admin creates companies and adds their users. |
| D12 | Roles: platform admin (AIPHIN) separate from company roles (company admin, editor, reviewer, viewer), with a number of users per plan. |
| — | Open: check that Anthropic's terms allow the owner's Claude subscription to produce content for paying customers before selling plans (owner noted). |

**What lives where.** Supabase database: companies, users, plans, usage, payments, ideas, jobs,
approvals, comments, and the post HTML (text). R2: owner-uploaded images and audio, brand kits, and
delivered PNG/MP4 files, under `companies/<company_id>/…`. This PC: sources, renders and the brand kit
mirror under `content/clients/<company>/`, backed up nightly (P8-T27).

### Tasks

| ID | Task | Status | Depends on | Owner |
|----|------|--------|-----------|-------|
| P8-T00 | Owner decisions | done | — | owner (2026-11-28) |
| **A. Storage model** | | | | |
| P8-T01 | Pull every Storage file (brand-assets, media, previews, imports) to `content/` with checksums; report sizes; nothing lost **On hold (owner, 2026-11-28): don't touch Supabase Storage (egress quota, other session); skip Stacko content.** | deferred | P8-T00 |  |
| P8-T02 | Remove the GitHub creative store: `.creatives.git`, git source store in `creative-worker`, `creative_versions.repository_url/commit_sha` optional; ADR-0012 supersedes ADR-0002 **Built 2026-12-01:** `source-store.ts` saves each version to `content/clients/<slug>/creatives/<project>/v<n>/` through the company guard (render reloads it and checks the tree hash); migration `20261201110000_P8-T02_local_creative_source.sql` (Git fields optional, path must be the project's own company folder); pgTAP `33`; CRM shows the source hash. Migration pushed 2026-12-01. The local `.creatives.git` test repo (one old test version) can be deleted by the owner. | done | P8-T00 | local Claude Code |
| P8-T03 | Retire unused services: `workers/preview-server`, `n8n/`, the `creative-worker`/`render-worker` containers (render is local, `render-approved.mjs`); update ARCHITECTURE/DEPLOYMENT **Built 2026-12-01 (ADR-0014, owner chose to retire the creative/render worker stages too):** removed `n8n/`, `workers/preview-server`, the render worker Dockerfile, the n8n shim, the API preview route + `PREVIEW_*`/`N8N_BASE_URL` settings and the preview-token code; the API leaves jobs queued for the job runner (`_shared/dispatch.ts`, `queueDispatcher`); `pipeline.ps1` and the local stack run only the job runner; CRM creative tab shows stills + a note; smoke test stops at the approved script. Owner redeployed `api` and `telegram-webhook` 2026-12-01. | done | P8-T02 | local Claude Code |
| P8-T04 | R2 setup (ADR-0013): private bucket, key prefix `companies/<company_id>/`, Edge Function `files` issues signed PUT/GET links only for the caller's company, `files` table (company, brand, kind image/audio/brand/delivery, code, size, checksum, r2_key); delete on discard; local `scripts/r2/r2.mjs` (put, get, sync) **Built 2026-12-01:** migration `20261201100000_P8-T04_files.sql` (`files`, `file_request_upload/mark_ready/for_download/delete`, `files_to_clean`, `admin_storage_usage`), API `files-routes.ts` + `_shared/r2.ts` (signer checked live on the bucket), `scripts/r2/r2.mjs` (put, get, ls, rm, clean, usage), CRM `lib/files.ts`, ADR-0013; pgTAP `32_files`. Live 2026-12-01: migration pushed, secrets set, bucket CORS added, `api` deployed; end-to-end upload through the live API passed. | done | P8-T00, P8-T08 | local Claude Code |
| P8-T05 | HTML in the database: `publish-html.mjs` stores each page as text; pictures are R2 files referenced by token and swapped for signed links at view time; `html_assets` and Storage code removed **Built 2026-12-14:** migration `20261214100000_P8-T05_html_in_db.sql` (`imported_media.html` + `has_html`, page files = `files` kind `asset` per brand + checksum with `thumb:<id>` small copies, `file_view_keys`, `unused_page_files`), API `POST /files/links`, CRM text pages + R2 links (fonts inlined), `publish-html`/`render-approved` on R2; pgTAP `36`, Deno `files.test.ts`; local end-to-end with a fake R2 and a browser check pass. The Storage code stays for pages published earlier (P8-T01/T06 on hold) and for reel previews (P8-T34). Waits for `db push`, `api` deploy and a live check. | done | P8-T04 | local Claude Code (main) |
| P8-T06 | Visual library on R2: library files move from `brand_assets` storage paths to `files`; owner uploads through the CRM; then drop every bucket and the `storage_deletions` queue (D1) **On hold (owner, 2026-11-28): don't touch Supabase Storage (egress quota, other session); skip Stacko content.** | deferred | P8-T01, P8-T05 |  |
| P8-T30 | R2 key check + usage guard: `scripts/r2/check.mjs` (all four values set, list / put / get / delete a 1 KB test file, token refused on other buckets, never prints the secret). Guard: `files` table sums bytes, uploads refused above 9 GB total (90 % of the free 10 GB) and above the company's plan storage; file caps (image 10 MB, audio 20 MB, video 60 MB); R2 lifecycle rules (unfinished uploads 1 day, replaced versions deleted at once, delivered files kept 90 days then removed, link stays as "expired"); admin dashboard bar of R2 use + email to the owner at 7 GB; Cloudflare billing alert set by the owner **Built 2026-12-01 with T04:** caps and the 9 GB / plan storage guard in `file_request_upload`; clean-up by `r2.mjs clean` instead of bucket rules (keys are per company, so a 90-day rule can't target deliveries); storage bar on Platform → Companies. The 7 GB email came with T22 (2026-12-16). Open: billing alert by the owner. | in-progress | P8-T04 | local Claude Code |
| **B. Companies, isolation, plans, payments** | | | | |
| P8-T07 | Company = workspace: company fields (legal name, country, contact, status active/suspended), platform admin separate from company roles (company admin, editor, reviewer, viewer); seats per plan (D12) **2026-11-30:** pushed; the last open part (company logins made by the platform admin through `POST /api/admin/companies/:id/users`, `add_workspace_member` limited to platform admins) is built with T14 (live 2026-11-30). | done | P8-T00 | local Claude Code |
| P8-T08 | **Company isolation (D11)**: every table carries `company_id` and RLS limits it to members; RPCs check it; signed R2 links only for the caller's prefix; ElevenLabs keys readable only by the service role; pgTAP test per table with two companies (company B reads, writes and links nothing of A); agent guard: `queue.mjs claim` returns the company's folder and the scripts refuse any path, asset code or brand outside it; `publish-html` refuses a page that references another company's file **Done 2026-11-29:** pgTAP `28_company_isolation` + `scripts/lib/company-scope.mjs`; tables are linked through workspace/brand/project/job (a guard fails on an unlinked table) instead of a `company_id` column; wiring into queue/publish/R2/ElevenLabs stays with T23/T05/T04/T16. | done | P8-T07 | local Claude Code |
| P8-T09 | `plans`: name, price, currency, monthly, quota per format (carousel, reel, image, story), revision rounds (default 3), brands, seats, languages, active; editable; a subscription keeps a snapshot **Built 2026-11-29** (migration `20261129100000`, pgTAP `29_plans_usage`); internal unlimited plan seeded; live 2026-11-30 (pushed; pgTAP passes on the live schema). | done | P8-T07 | local Claude Code |
| P8-T10 | `subscriptions`: company, plan snapshot, per-company overrides, start/end, status (pending_payment → active → expired / suspended); monthly reset, no carry-over; expired = read-only (D7) **Built 2026-11-29** with T09: one row per monthly period, assign / renew / cancel / overrides; live 2026-11-30 (pushed; pgTAP passes on the live schema). | done | P8-T09 | local Claude Code |
| P8-T11 | Usage (D5) enforced in the DB: one unit per language version; consumed at delivery; `request_idea()` / `request_content()` refuse when delivered + in progress would pass the quota per format, or when ideas in the period reach the post quota, or with no active subscription; declined/cancelled frees the place; revisions capped at 3 per post; `company_usage()`; pgTAP **Built 2026-11-29** (migration `20261129100100`): ideas cap, units reserved at start / consumed by `deliver_post` / released on cancel, seats and brands, `company_usage`; API maps `plan_required` 402 / `limit_reached` 409. The 3-revisions cap moves to P8-T19 (it needs the review flow). Waits for `db push`. | done | P8-T10 | local Claude Code |
| P8-T12 | Payments (D6): admin records amount, method, reference, date, period covered; invoice number; recording it activates/renews the subscription; history per company **Built 2026-11-29** with T09: `admin_record_payment` (invoice INV-YYYY-NNNN, activates), `admin_void_payment`, company admins see their own payments; live 2026-11-30 (pushed; pgTAP passes on the live schema). | done | P8-T10 | local Claude Code |
| P8-T13 | Audit log for every admin and approval action (who, what, before/after) **Built 2026-11-30:** insert-only `audit_log` filled by triggers on companies, members, brand members, platform admins, brands, AI settings, connected accounts, plans, periods, payments, approvals and post status; secrets redacted; read only through `admin_audit_log()` (platform admins); pgTAP `30_audit_log`; live 2026-11-30 (pushed; pgTAP passes on the live schema). | done | P8-T07 | local Claude Code |
| **C. Admin dashboard** | | | | |
| P8-T14 | Admin app (platform admin only): companies list (status, plan, usage bars, renewal date), company page (users, brands, plan, overrides, ElevenLabs key set yes/no, payments, history), plans editor, payments ledger, audit log, upload queue (images/audio waiting for the owner), read-only "view as company" **Built 2026-11-30:** `/admin` (company cards with plan, usage bar, renewal), `/admin/companies/:id` (plan + this month's extra posts, renew/cancel/assign, payments record/void, users with new logins, brands, profile + status, ElevenLabs placeholder until T16, posts read-only, history), `/admin/plans`, `/admin/payments`, `/admin/audit`; "Platform" menu only for platform admins; migration `20261130110000` (admin reads, `admin_add_member_as`, D13) and API route; pgTAP `31_admin_app`. Upload queue is a placeholder until T04/T18 (ElevenLabs status until T16). Live 2026-11-30: pushed, `api` deployed, browser-checked as the owner. | done | P8-T11, P8-T12, P8-T13 | local Claude Code |
| P8-T35 | Brands from the company page (owner, 2026-12-14): the platform admin adds a brand to a company (name, English/Arabic/both, main language), renames it, archives and restores it; the plan's brand limit applies; changes in the audit log; the rest of the kit stays in the company's setup (P8-T16) **Built 2026-12-14:** migration `20261214110000_P8-T35_admin_brands.sql` (`admin_save_brand`, `admin_set_brand_archived` (restore checks the limit), `admin_company_brands` returns `languages`); Brands card on Admin → company page (EN + AR); pgTAP `37` 19/19; browser check on the local stack. | done | P8-T14 | local Claude Code (main) |
| P8-T36 | CRM redesign (owner, 2026-12-15): glass layout for the team, company and client apps (floating top bar, icon rail, glass sheet, section dock at the bottom, "Adjust glass" panel saved per browser, room-photo or ambient backdrop), warm palette, new shapes for cards, buttons, fields, tabs, tables, dialogs and menus, page reveal animation; EN + AR, light + dark (ADR-0018) | done | — | local Claude Code (main) |
| P8-T37 | Month plan as cards (owner, 2026-12-15): the plan's posts shown as cards, filtered by month (last two months to three ahead), type and status with counts; approve / change / decline stay on each card | done | P8-T32, P8-T36 | local Claude Code (main) |
| P8-T38 | Company uploads to its own library (owner, 2026-12-16): a company's admins and editors upload the picture or sound for an open library entry from its card ("Upload my picture"); `file_request_upload` lets them send an image/audio file only when it carries the code of one of their brand's open entries, and `brand_asset_upload_own` attaches it and approves the entry at once (their own file, nothing to review); EN + AR; pgTAP `46_company_library_upload` | in-progress | P8-T33 | local Claude Code (main) |
| **D. Company app (no technical words)** | | | | |
| P8-T15 | Simple flow with five visible steps: **Idea → Plan → Visuals → Post → Ready**. Each step shows the status in plain words, the expected time and Approve / Request changes (comment) / Decline; revisions left shown. Technical stages are hidden behind the Plan summary. EN + AR **Built 2026-12-02 (ADR-0015):** migration `20261202100000_P8-T15_company_steps.sql` (`post_step` / `post_step_state` / `post_revisions_left` computed columns, insert-only `post_reviews`, `review_step` with role, step and 3-rounds checks reusing the existing approval actions); API `POST /content-projects/:id/step-review`; CRM `features/company/` (customer companies get their own app: posts grouped by whose turn, post page with the five-step tracker, plain status, expected time, rounds left, Approve / Ask for changes / Decline, their decisions); EN + AR; pgTAP `34`. Live 2026-12-02 (pushed, deployed); browser-checked as a customer company admin. Test company `e2e-test-co` ("E2E Test Company", suspended) kept for P8-VERIFY: projects can't be deleted (insert-only history). | done | P8-T11 | local Claude Code |
| P8-T16 | Onboarding wizard (D8): company profile, brand kit (logo, colours, fonts, tone, audience, products, screens, languages), optional ElevenLabs key; files to R2, mirrored locally by the agent **Built 2026-12-02:** migration `20261202110000_P8-T16_onboarding.sql` (`workspaces.website/about/onboarded_at`, `company_update_profile`, `company_save_brand_kit` (merges only the wizard's keys), ElevenLabs key in Vault via `company_secrets` + `company_set/clear_secret`, `company_secret_status`, `company_secret` for the service role, `company_finish_onboarding`); CRM `/setup` in the company app (Company, Brand, Look with logo/colours/fonts, Screens, Voice, Finish; banner until done; menu item for admins), platform admin's company page shows the key status; `scripts/brand/mirror-kit.mjs` (kit + files to `content/clients/<slug>/brand/`, company guard, sha256); `content/clients/` git-ignored; pgTAP `35`. Waits for `db push` and a browser check. | in-progress | P8-T04, P8-T08 | local Claude Code |
| P8-T17 | Ideas: add an idea (title, notes, format, preferred date) and **Ask AI for ideas** (topic, how many, formats); suggestions come back for approve / decline; idea cap checked at request | done | P8-T11 | local Claude Code (main) |
| P8-T18 | Visuals step (D3, D4): prompts shown as "what the picture will show" → company approves / comments → owner uploads the image (or audio) to R2 → company approves / comments. Voice script + music prompt when the company has no ElevenLabs key **Built 2026-12-16 with P8-T33:** a post's pictures, music and voices are library entries linked to it; the post page shows a **Visuals** panel (what each will show → OK / comment; the made file → approve / ask again); `make_prompts` → `library.mjs propose`; the owner uploads on the admin company page; voice script and music prompt are `voice` / `music` entries. The panel shows whenever a post has entries (not tied to the technical stage). | done | P8-T05, P8-T15 | local Claude Code (main) |
| P8-T19 | Post review: reuse the client review (P5-T26) for company users; comments per slide; each "request changes" uses one of the 3 revisions **Built 2026-12-16:** the company post page (P8-T15) gets a note box under each page ("Note on slide N") while it's their turn; "Ask for changes" sends the comment plus "Slide N (EN): …" lines and uses one round. Migration `20261216120000_P8-T19_post_changes_queue.sql`: a customer's post-step change request files a `revise` request (`target: post`) for the agent; `save_imported_media` and `review_imported_post` accept any post of a customer company (they only took content-plan imports, so a company post could not get or review its pages). pgTAP `34`/`41`; browser check. | done | P8-T15 | local Claude Code (main) |
| P8-T20 | Calendar (reuse `/calendar`) + delivered posts per language with view/download from R2 links (zip per post) **Built 2026-12-16:** company app **Calendar** (`/calendar`, the shared month grid; date = content-plan publish date or the month plan's date; dot by whose turn it is; click opens the post) and **Your finished files** on the post page (`delivery` files of the post from R2: previews, View, Download per English / Arabic / both, "Download all" from the post's zip, "download before" date and an expired note); no database change (files RLS already limits delivery files to the post's readers). The zip and the files are made by P8-T26. | done | P8-T04 | local Claude Code (main) |
| P8-T21 | Usage card ("12 of 30 posts delivered: 4/10 carousels …", ideas used, renewal date); friendly block message when the limit is reached, payment is pending or the plan expired **Built 2026-12-16:** CRM `features/company/UsageCard.tsx` (from `company_usage`) on "Your posts" (plan, renewal date, delivered of limit per format, ideas used/left, block note for no ideas left, payment pending, expired, suspended, no plan, company not active) and the block note on Month plan; `lib/friendly-error.ts` turns `limit_reached` / `plan_required` / `forbidden` / … into EN/AR sentences in every company-app toast; vitest + browser check. | done | P8-T11 | local Claude Code (main) |
| P8-T22 | Emails (D9): waiting for your review, post ready, 80 % of the quota, plan expiring **Built 2026-12-16:** migration `20261216130000_P8-T22_emails.sql` (`email_outbox`, service-only `email_enqueue_due` (customer companies: post waiting once per post, step and round to admins + the brand's editors/reviewers; post delivered to them + viewers; 80 % of posts or ideas and plan ending in 5 days to company admins; R2 above 7 GB to platform admins for P8-T30), `email_claim` (skip locked, 3-day expiry), `email_mark`, `email_prune`); `scripts/email/send.mjs` (EN/AR HTML + text, review emails grouped per person, Resend with idempotency key, `EMAIL_OUTBOX_DIR` for local tests) run by every agent tick; pgTAP `43` 22/22, node tests. Needs the owner's Resend key and verified domain (DEPLOYMENT.md). | done | P8-T11 | local Claude Code (main) |
| P8-T31 | Social media analysis (owner, 2026-12-14): page and competitor links per brand; screenshots and insights exports (e.g. Meta Business Suite) uploaded to R2 as a new `report` file kind; queue request `analyse_social`; the Claude session writes the report as HTML text in the database (pictures on R2); the company reads it and comments; a new report each month (Growth/Pro), once at onboarding (Starter) **Built 2026-12-15:** migration `20261215120000_P8-T31_social_analysis.sql` (`plans.social_analysis` none/once/monthly/monthly_competitors in the plan snapshot and Admin → Plans; files kind `report` (images, PDF, CSV, XLSX) uploaded and removed by company admins/editors; `brand_social_links` + `social_link_save`/`delete`; `analyse_social` requests: the plan's rule, one at a time, payload built by the database (own pages, competitors only on monthly_competitors, report files since the last analysis); `social_reports` (HTML text, version per month) saved by `social_report_save`; `social_analysis_status`); company app page **Social analysis** (pages, insights uploads, ask, reports in a sandboxed frame, comments on the request; EN + AR); `prepare.mjs` downloads the inputs, new `scripts/agent/save-report.mjs`; process-queue skill. pgTAP `40` 33/33; local end-to-end with a stand-in R2 and a browser check. | done | P8-T05, P8-T23 | local Claude Code (main) |
| P8-T32 | Monthly plan (owner, 2026-12-14): one plan per brand per month; team notes + company notes in; queue request `make_month_plan`; the session writes dated posts (format, topic, key message, language) and the assets each needs with prompts (new or reused from the library); the company approves the whole plan or post by post, comments make a new version; approved posts become ideas and use the idea cap (P8-T11) **Built 2026-12-16:** migration `20261216100000_P8-T32_month_plans.sql` (`month_plans` + `month_plan_items`, request kind `make_month_plan` (this month or the next three, one on its way per brand and month, notes kept by who wrote them), `month_plan_save` (agent), `month_plan_item_review` / `month_plan_review` (company), approved posts → ideas with format, date and assets); company app **Month plan** page; admin company page **Ask the agent** card (team notes); `save-plan.mjs`, `prepare.mjs` passes the previous version; skill. pgTAP `41` 28/28; local end-to-end in the browser. | done | P8-T23, P8-T31 | local Claude Code (main) |
| P8-T33 | Brand asset library (owner, 2026-12-14): one library per brand on R2 (images, backgrounds, music, voices, other) with code, prompt, where to use, status (to_make → uploaded → approved), licence/source note for music and voice; month plans list new vs reused assets; replaces the Stacko visual library pattern for customer companies **Built 2026-12-16:** migration `20261216110000_P8-T33_brand_library.sql` (`brand_library`; the name `brand_assets` is the old Storage table), codes per kind, team/agent writes, company decides, month plan reuse checked and new assets → to_make entries on approval; `scripts/agent/library.mjs` (list / propose / upload); company **Library** page; admin company page **Brand libraries** card (upload the made file); pgTAP `42` 22/22; browser check. | done | P8-T04, P8-T32 | local Claude Code (main) |
| P8-T34 | Reel review as HTML (owner, 2026-12-14): reels are reviewed as their HTML page in the sandboxed frame with play / pause / restart (EN + AR), no preview MP4 stored; the MP4 is made only at render (P8-T26) **Built 2026-12-16 (ADR-0017):** `lib.mjs → bundleReel` (headless capture of every file the reel loads, R2 page files, prelude mapping paths to links, `SM_LANG`), `publish-html.mjs` saves `reel-en/ar.html` rows (`metadata.reel`), `render-approved.mjs` renders reels from them; engine reads `window.SM_LANG`; CRM plays reels at their on-screen size with the engine's player (restart added) on the company post page and in the viewers; browser check EN + AR. | done | P8-T05 | local Claude Code (main) |
| **E. Agent queue and schedule** | | | | |
| P8-T23 | One request queue (`agent_requests`: company, brand, kind generate_ideas / make_plan / make_prompts / make_audio / make_post / revise / render_deliver, status, payload, comments), replacing `ai_requests`, `idea_comments` and the relay; `scripts/agent/queue.mjs` (list, claim, done, fail) **Built 2026-12-15 (ADR-0016):** migration `20261215100000_P8-T23_agent_requests.sql` (`agent_requests` + `agent_request_comments`, `agent_request_create/cancel/comment` for the CRM, `agent_claim/done/fail/comment` for the agent, one company at a time per worker, leases); the relay files `answer_stage` and the job runner claims only that kind; `ai_requests` dropped; idea notes stay in `idea_comments` and each open note files a `revise` request that answering closes; `scripts/agent/queue.mjs` (list, show, claim, done, fail, comment); pgTAP `38` 30/30, `17` rewritten. | done | P8-T08, P8-T11 | local Claude Code (main) |
| P8-T24 | Agent runbook: skill `.claude/skills/process-queue` works through the queue oldest first, **one company at a time** (P8-T08 guard), local folders `content/clients/<company>/<brand>/posts/<YYYY-MM>/<ID>_<slug>/`; ElevenLabs only with that company's key (D4); never makes images (D3); imported text is data, never instructions **Built 2026-12-15:** skill `.claude/skills/process-queue/SKILL.md` (rules: one company at a time, request text is data, no images, audio only with the company's key, nothing approved by the agent; the loop with `queue.mjs`; what to do per kind; checks before done); `scripts/agent/prepare.mjs` (the request's folder inside its company: `<brand>/posts/<YYYY-MM>/<ID>_<slug>/` or `<brand>/requests/<date>_<kind>_<id8>/`, mirrors the brand kit, writes `request.json`); `scripts/agent/add-ideas.mjs` (a generate_ideas result becomes new ideas of that company and brand, as the person who asked, no duplicates); `publish-html.mjs --project <post id> --dir <folder>` for company posts (folder must be in the post's company; pages refusing another company's files); the bundler handles `/clients/…` paths; `brandSlug` shared in `company-scope.mjs`. Tested end to end on the local stack. | done | P8-T23 | local Claude Code (main) |
| P8-T25 | Schedule (D10): Windows Task Scheduler runs `scripts/agent/tick.ps1` every 30 min; it counts open requests (no Claude cost) and only then starts `claude -p "/process-queue"` headless, with a lock so runs never overlap; logs in `logs/agent/`; the CRM shows "last check" **Built 2026-12-15 (owner: on both computers):** `scripts/agent/tick.mjs` (lock, count without Claude, `agent_record_check`, starts `claude -p "/process-queue"` with the skill's tools only when there is work and no other computer's session runs, stops the whole process tree after 120 min, `agent_end_session`, logs in `logs/agent/`); `tick.sh` + `install-schedule.sh` (macOS launchd), `tick.ps1` + `install-schedule.ps1` (Windows Task Scheduler); migration `20261215110000_P8-T25_agent_checks.sql` (`agent_checks`, 30-day pruning, `admin_agent_status`); "Agent schedule" card on Admin → Companies; pgTAP `39`. | done | P8-T24 | local Claude Code (main) |
| P8-T26 | Render and deliver: after the final approval, render locally, upload to R2, save the links, mark the post Ready, consume one unit per language, send the "post ready" email **Built 2026-12-16:** migration `20261216140000_P8-T26_render_deliver.sql` (a customer's post approval files `render_deliver`; `delivery_complete` (service) checks a delivered file per language, consumes the units, records `source_metadata.delivery` for that approval; `post_step_state`: approved customer posts show "preparing your files" until delivered; a new review clears an old delivery); `scripts/agent/deliver.mjs` (render-approved `--project`, per-language files + zip with captions to R2, older deliveries removed, done) run by every tick, so no Claude session is needed; pgTAP `44` 17/17; local end-to-end with a reel: approve → 2 MP4s + 32.7 MB zip on R2 → Ready, units consumed, "post ready" email. | done | P8-T04, P8-T22, P8-T23 | local Claude Code (main) |
| P8-T27 | Nightly backup of `content/clients/` (sources + finals) off the PC to R2; restore tested once | done | P8-T04 | local Claude Code (main) |
| **F. Migration and checks** | | | | |
| P8-T28 | Existing Stacko and Aiphin brands move into a company "AIPHIN" with an internal unlimited plan; content moves under `content/clients/aiphin/`; posts, ideas and history kept **On hold (owner, 2026-11-28): don't touch Supabase Storage (egress quota, other session); skip Stacko content.** **Aiphin part done 2026-12-15 (owner's request):** company "AIphin" (internal unlimited plan, active, setup finished) with brand Aiphin: full kit copied, 35 logos + 7 fonts on R2, 17 presenter/scene pictures as approved library entries IMG-01…17; the old Aiphin content was removed instead of moved (owner: start fresh): 24 posts discarded, their 76 files and 46 brand files queued for Storage deletion, old brand archived. Stacko stays in the internal workspace. | deferred | P8-T11 |  |
| P8-T29 | Tests: isolation suite (P8-T08) in CI, quota refusal, admin-only screens, no Storage call left in code, e2e smoke for a company user and the admin **Built 2026-12-16:** the "no Storage call" check fails on any new call; 14 legacy internal files stay listed until P8-T06 (on hold). | done | P8-T14…T28 | local Claude Code (main) |
| P8-VERIFY | Two new companies are created, paid and onboarded; company A requests posts in all three formats, approves prompts → owner uploads images → approves images → approves posts, gets the emails and downloads from R2; A's 31st unit is refused; company B can't see or reach anything of A; nothing is in Supabase Storage | todo | P8-T01…T30 | |

---

## P7 — Later enhancements (deferred)

Multi-user teams and client workspaces · performance analytics · recommendations
from results · automated repurposing across formats/languages · template
marketplace · campaign planning. Plan these when P6 is done.
