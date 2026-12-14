# Data Model

Postgres in Supabase is the system of record. Migrations live in
`supabase/migrations/`; enums and the transition table are mirrored in
`packages/shared/src/status.ts` and must stay in sync.

## 1. Conventions

- Primary keys: `id uuid primary key default gen_random_uuid()`.
- Every table has `created_at timestamptz not null default now()`. Mutable
  tables also have `updated_at` maintained by a shared `set_updated_at()`
  trigger.
- Foreign keys use `on delete restrict` for artifacts (history must survive)
  and `on delete cascade` only for pure child rows (e.g. answers of a draft).
- JSONB columns that hold AI/contract data are validated in the API layer
  against `packages/shared/schemas`; the DB adds `jsonb_typeof` checks.
- Versioned artifacts have `unique (project_id, version)` and a
  `content_hash text not null` (SHA-256 of canonical JSON / file bytes).
- Binary files live in Storage. Rows hold `storage_path`, `mime_type`,
  `file_size`, `checksum`.
- Every row that belongs to a project carries `project_id` for RLS.

## 2. Supporting tables (added beyond the blueprint)

These are needed to implement the blueprint's roles, multi-user readiness,
CSV reporting, and idempotency.

| Table | Purpose |
|-------|---------|
| `profiles` | `id = auth.users.id`, display_name, locale, telegram_user_id |
| `workspaces` | tenant boundary (one row for personal use; enables teams later) |
| `workspace_members` | `workspace_id, user_id, role` (`admin` · `editor` · `reviewer`) |
| `connected_accounts` | publishing accounts: platform, external account id, display name, status. Tokens are **not** stored here (server-side secrets). |
| `import_batches` | CSV import: file path, field mapping, totals (`created`, `failed`, `duplicate`), row-level report JSONB |
| `idempotency_keys` | `key, scope, request_hash, response JSONB, created_at` — dedupes API retries |
| `ai_settings` | per-workspace model + prompt version per stage (admin-managed) |
| `tags`, `project_tags` | inbox tagging |
| `company_secrets` | P8-T16: a company's ElevenLabs key: Vault secret id + last 4 characters; no grants, read through `company_secret_status()` (admins) and `company_secret()` (service role) |
| `post_reviews` | P8-T15: a company's decisions per post (step idea/plan/visuals/post, approved/changes_requested/declined, comment, actor); insert-only, audited; counts the 3 rounds of changes (ADR-0015) |
| `agent_requests` | P8-T23 (ADR-0016): the agent's one queue: company, brand, post, job, kind (generate_ideas, make_plan, make_prompts, make_audio, make_post, revise, render_deliver, answer_stage, analyse_social, make_month_plan), status open → working → done/failed/cancelled, payload, result, error, idempotency key per company, lease (`locked_by`, `lease_until`). Replaces `ai_requests` (the relay files `answer_stage`); an open idea note files a `revise` request. Members read their company's (not `answer_stage`) |
| `brand_social_links` | P8-T31: a brand's pages and competitors' pages (platform, https link, name, competitor flag; up to 30 per brand). Read by the brand's users; changed through `social_link_save` / `social_link_delete` (company admin/editor). |
| `social_reports` | P8-T31: a social media analysis of one brand: month (`period`), `version` per month, title, summary, the page as HTML text (≤ 2 MB; pictures are R2 files by `@@file:<id>@@`, listed in `metadata.files`, fonts in `metadata.fonts`), the `analyse_social` request it answers. Read by the brand's users (not client logins); saved only by the agent (`social_report_save`). Comments go on the request (`agent_request_comments`). The plan's `social_analysis` (none / once / monthly / monthly_competitors) limits how often a company asks (`agent_request_create`, `social_analysis_status`). Files of kind `report` hold the company's screenshots and insights exports (images, PDF, CSV, XLSX). |
| `month_plans` | P8-T32: one brand's plan for one month, in versions (`version` per brand+month): status in_review → approved / changes_requested / superseded, summary, the company's and the team's notes, the comment when changes were asked, the `make_month_plan` request that wrote it. Read by the brand's users; written only by the agent (`month_plan_save`); decided by company admins/editors (`month_plan_review`: approve all (checks the ideas left first, all or nothing) or request changes (files the next request)). |
| `month_plan_items` | P8-T32: the plan's posts: date in the month, format, language (null = both), topic, key message, notes, `assets` [{kind, shows, prompt, code, reuse}], status pending / approved / declined / change_requested with comment, `project_id` of the idea made on approval (`month_plan_item_review`, `create_project` → idea cap), `from_item` (same post in the previous version; an approved one keeps its idea). |
| `brand_library` | P8-T33: a customer brand's asset library (not the older Storage table `brand_assets`): code per kind (IMG-, BG-, MU-, VO-, OT-), kind, title (what it shows), prompt, where to use, licence/source, status proposed → to_make → uploaded → approved (or retired), the company's comment, the R2 file (`files` kind image/audio), the post and month plan item it was made for. Read by the brand's users; written by the agent / platform admin (`brand_asset_save`, `brand_asset_attach`, `brand_asset_retire`, `admin_brand_assets`); decided by company admins/editors (`brand_asset_review`: OK a prompt → to_make; approve a file → approved; a comment on a prompt files a `revise` request, on a file sends it back to to_make). Month plans may reuse only approved codes; an approved plan post turns its new assets into to_make entries. |
| `email_outbox` | P8-T22: emails to send (review waiting, post ready, 80 % of the quota, plan ending, R2 above 7 GB), one row per event and person with a unique dedupe key, the person's language, status pending → sending → sent / failed (retried up to 5 times) / skipped (not sent within 3 days). Service role only (no browser access): `email_enqueue_due`, `email_claim`, `email_mark`, `email_prune`; sent by `scripts/email/send.mjs` on the owner's computer. |
| `agent_request_comments` | P8-T23: comments on a request (team, company, agent), with the request's company |

`brands` and `content_projects` get a `workspace_id` column.

## 3. Blueprint tables

### brands
`id, workspace_id, name, description, default_language, brand_settings jsonb, settings_version int, created_at, updated_at`

`brand_settings` holds voice/tone, palette, typography rules, audience
profiles, platform design rules, CTA preferences, claims
(`permitted` / `prohibited` / `requires_verification`). Every change bumps
`settings_version` and inserts a snapshot into `brand_settings_history`
(`brand_id, version, settings jsonb`) so a creative can reference the exact
brand version it was built with.

### brand_assets
`id, brand_id, asset_type (logo|font|reference_image|template|other), storage_path, metadata jsonb, version, created_at`

### content_projects
`id, workspace_id, brand_id, owner_id, title, original_idea, input_source (manual|telegram|csv|url), source_url, source_metadata jsonb, content_type (static|carousel|video), objective, audience, language, status, current_stage, dedupe_hash, import_batch_id, created_at, updated_at`

- `dedupe_hash` = SHA-256 of normalized idea text + source_url; unique per
  workspace (partial index excluding cancelled) → duplicate detection.
- `status` and `current_stage` use enums from `docs/WORKFLOW.md §2`.
- The analysis result is stored in `project_analyses (id, project_id, version, analysis jsonb, created_at)`.

### questionnaires
`id, project_id, version, questions jsonb, status (draft|awaiting_answers|answered|superseded), created_at`

### questionnaire_answers
`id, project_id, questionnaire_id, answers jsonb, is_draft bool, submitted_by, submitted_at`

### content_briefs
`id, project_id, version, brief jsonb, validation_status (valid|needs_clarification|invalid), created_at`

### scripts
`id, project_id, brief_id, version, content jsonb, content_hash, status (draft|in_review|changes_requested|approved|rejected|superseded), parent_script_id, created_at, created_by`

### creative_versions
`id, project_id, script_id, brand_settings_version, version, repository_url, commit_sha, source_path, preview_path, configuration jsonb, content_hash, status (generating|in_review|changes_requested|approved|rejected|superseded|failed), created_at`

### render_jobs
`id, project_id, creative_version_id, output_type (png|carousel|mp4), configuration jsonb, status (queued|running|succeeded|failed|cancelled|outdated), progress int 0–100, attempts, idempotency_key unique, error_details jsonb, started_at, completed_at`

### media_assets
`id, project_id, render_job_id, creative_version_id, asset_type (png|carousel_slide|mp4|thumbnail|contact_sheet|manifest), slide_index, storage_path, mime_type, file_size, width, height, duration, checksum, metadata jsonb, status (pending_review|approved|rejected|outdated), created_at`

Carousel order: `slide_index` + a `manifest` asset (see `CONTRACTS.md §8`).

### approvals
`id, project_id, stage (script|creative|media|publish), artifact_type, artifact_id, artifact_version, artifact_hash, decision (approved|changes_requested|rejected), comment, reviewer_id, created_at`

- Insert-only (no UPDATE/DELETE policy; trigger rejects updates).
- `artifact_hash` must equal the artifact's current `content_hash`
  (checked in the `record_approval` RPC) — protects against approving a
  version that changed underneath.

### publishing_jobs
`id, project_id, media_manifest jsonb, approval_id, platform, connected_account_id, caption, hashtags text[], link, scheduled_at, status (draft|ready|scheduled|publishing|published|failed|cancelled), idempotency_key unique, external_post_id, published_url, published_at, provider_response jsonb, error_details jsonb, created_at, updated_at`

`approval_id` must reference an `approved` media approval for the same
manifest — enforced by constraint trigger.

### workflow_jobs
`id, project_id, stage, kind (n8n = run by the api function via the job runner, ADR-0014 | creative_worker | render_worker | publish), idempotency_key unique, status (queued|running|succeeded|failed|needs_attention|cancelled), attempts, max_attempts default 3, locked_by, lease_expires_at, next_run_at, input_reference jsonb, output_reference jsonb, error_details jsonb, started_at, completed_at, created_at`

### workflow_events
`id, project_id, workflow_job_id, event_type, event_data jsonb, actor_id (null = system), created_at` — insert-only audit log.

## 4. Key indexes

- `content_projects (workspace_id, status)`, `(workspace_id, created_at desc)`, unique `(workspace_id, dedupe_hash)` where status <> 'cancelled'.
- `(project_id, version)` unique on every versioned table.
- `workflow_jobs (kind, status, next_run_at)` for claiming; `(project_id)`.
- `render_jobs (creative_version_id)`, `media_assets (render_job_id)`, `approvals (artifact_type, artifact_id)`.
- `publishing_jobs (status, scheduled_at)`.
- Full-text: `content_projects` GIN on `to_tsvector('simple', title || ' ' || original_idea)`.

## 5. RPCs (security definer, called by the API / job runner / workers)

| Function | Caller | Purpose |
|----------|--------|---------|
| `transition_project(project_id, to_status, actor, event_data)` | API | Validates against transition table, updates status, writes event. Only path that changes `status`. |
| `record_approval(...)` | API | Checks role, artifact hash, stage; inserts approval; transitions project; marks superseded/outdated downstream. |
| `create_job(project_id, stage, kind, idempotency_key, input)` | API | Insert-or-return-existing by idempotency key. |
| `claim_job(kind, worker_id, lease_seconds)` | workers | `FOR UPDATE SKIP LOCKED`, sets lease, increments attempts. |
| `heartbeat_job(job_id, worker_id, progress)` | workers | Extends lease. |
| `complete_job(job_id, output)` / `fail_job(job_id, error, retryable)` | API, workers | Final state; retryable failures get `next_run_at` with backoff; over `max_attempts` → `needs_attention`. |
| `mark_downstream_outdated(artifact_type, artifact_id)` | internal | Cascade rule from `WORKFLOW.md §5`. (P2-T08) |
| `create_project(workspace, actor, record, dedupe_hash, allow_duplicate, source_key, auto_analyze, import_batch)` | API | Atomic intake: role check, source-key replay, advisory-locked dedupe, insert, `analysis` job, `new → analyzing`. Returns `{project_id, created, replayed, duplicate_of, status, job_id}`. |
| `cancel_job(job, actor)` / `retry_job(job, actor)` | API (monitor) | Cancel; or requeue a `needs_attention` job and return a `failed` project to `failed_from_status`. |
| `recover_jobs()` | API `/internal/recover` (job runner, every minute) | Requeue expired leases, escalate exhausted ones. |
| `log_event(project, type, data, actor, job)` | API | Append to `workflow_events`. |
| `post_step(project)` / `post_step_state(project)` / `post_revisions_left(project)` | CRM (computed columns) | P8-T15: the company's step (idea, plan, visuals, post, ready, cancelled), whose turn (your_turn, working, done, stopped) and rounds of changes left. |
| `company_update_profile(company, profile)` · `company_save_brand_kit(company, brand, kit)` · `company_finish_onboarding(company)` | CRM (company admin) | P8-T16: profile (not slug/kind/status), brand kit merged into `brand_settings` (languages, audiences, products, voice tone/dont, palette, typography; other keys kept), finish when there is a contact email and a brand. |
| `company_set_secret` / `company_clear_secret` / `company_secret_status(company)` / `company_secret(company, kind)` | CRM (company admin, platform admin) / agent | P8-T16: ElevenLabs key in Vault; status shows the last 4 only; the value only for the service role. |
| `review_step(actor, project, step, decision, comment)` | API | P8-T15: the company's approve / request changes / decline; checks step, role and the 3 rounds, records `post_reviews`, then runs the existing action (ADR-0015). |
| `agent_request_create(company, kind, payload, brand, project, key)` · `agent_request_cancel(id, reason)` · `agent_request_comment(id, body)` | CRM | P8-T23: company admins/editors ask for generate_ideas, make_plan, revise (active plan, idea cap); the platform admin any kind but answer_stage; same key → same request. |
| `agent_claim(worker, company?, kinds?, lease_minutes)` · `agent_done(id, worker, result)` · `agent_fail(id, worker, error, retry)` · `agent_comment(id, body)` | agent (service role) | P8-T23: oldest first, one company at a time per worker, expired leases taken again; done/fail wake a parked job. `scripts/agent/queue.mjs`. |

All of the above are `security definer`, `search_path = ''`, executable by
`service_role` only (Edge Functions authorize the user first). User-callable
RPCs (e.g. `record_approval`) derive the actor from `auth.uid()`.

### Phase 2 RPCs (P2-T04, all service-role only; the API passes the verified user)
`start_job` (claim a specific delivered job) · `request_analysis` · `save_analysis` · `save_answers_draft` · `submit_answers` (inserts the `config` approval) · `save_brief` (valid → script job; needs_clarification → clarification questionnaire) · `save_script` (`ai` / `manual_edit`) · `request_script_regeneration` · `record_approval` (scripts) · `mark_downstream_outdated` · `notification_target`. Each `save_*` completes its job in the same transaction. `approval_stage` gained `config`; `questionnaire_answers.content_hash`; briefs/scripts record `model` and `prompt_version`.

### Phase 3 RPCs (P3-T04, ADR-0007)
`save_creative_version` (worker; supersedes earlier creatives, outdates their renders/media, completes the job) · `record_approval` for `creative_version` (approve → `queue_render`; changes → revision job from that version; reject → fresh direction). `creative_versions` gained `workflow_job_id`, `generator`.

### Phase 4 RPCs (P4, ADR-0008)
- `render_jobs` gained `version` (per project, unique), `manifest`, `manifest_hash`. Open renders (`queued/running/failed/cancelled`) may change; a `succeeded` render is frozen except `status → outdated`. A trigger on `workflow_jobs` mirrors claim / progress / retry / failure / cancel onto the render job.
- `queue_render(project, creative_version, actor, key)` — approved creative only; output type from the creative's format; expected width/height/slide count in `configuration`; creates the `render_worker` job. Idempotent by key.
- `claim_render_job(worker, lease, output_types[])` — like `claim_job`, filtered by output type (Phase 4 workers: `png`, `carousel`).
- `save_render(job, worker, render_job, assets[])` — checks paths, sizes, slide numbering/count; inserts `media_assets`; builds the manifest (`CONTRACTS.md §8`) and `manifest_hash = sha256(manifest::text)`; outdates older renders; `rendering → media_in_review`; completes the job.
- `request_render(actor, creative_version, key)` — editors; from `rendering` (after a failed/cancelled render) or `media_in_review` (manual rerender).
- `record_approval(..., p_return_to)` — `media_manifest` decisions: approve → assets `approved`, `ready_to_publish`; changes + `render` → `queue_render`; changes + `creative` → creative revision job; reject → fresh creative direction.
- `create_publishing_job(actor, project, approval, platform, caption, hashtags, link, key)` — editors; needs the approved, still-current manifest; status `ready`; idempotent.
- `mark_published_manually(actor, publishing_job, url)` — https URL; `ready → published`; `ready_to_publish → published`.

### Content-plan imports (P4-T10)
Rows from an existing content plan are created with `create_project()` (status `new`, `input_source = csv`, `source_idempotency_key = content-plan:<workbook>:<ID>`), with `source_metadata = { origin: "content_plan_import", source_file, sheet, plan_id, plan_status, publish_date, format, content_plan: { every non-empty column } }`. `mark_imported_published(actor, project, url, at, language)` is the only caller of the `new → published` transition and refuses anything that is not such an import; `language` (`en`/`ar`/`both`) stores the link in `source_metadata.published_links.<language>` (P5-T15), and a published import accepts the other language's link later.

### Finished files of imported content and the storage rules (P5-T15)
- `imported_media` — one row per finished file: `project_id` (cascade), `language` (`en`/`ar`/null), `kind` (`image`, `carousel_slide` + `slide_index`, `video`, `cover`, `document`), `file_name`, `mime_type`, `file_size`, `width`, `height`, `duration`, `checksum`, `metadata` (`needs_native_review`), and either `storage_path` (`media/<project>/imported/<language|x>/<checksum8>-<file>`) or `live_url` + `released_at`. One row per slot `(project, language, kind, slide_index)`. Members read (RLS); writes only through the functions below.
- `save_imported_media(project, items, finished)` (service role) — registers files; a version that is already live is recorded with its link and no file; an unchanged checksum is a no-op; a changed file replaces the slot. `finished` (captions per language, hashtags) goes to `source_metadata.finished`.
- `release_imported_media(actor, project, language?)` — editors; files of live versions are released (row keeps `live_url`). `delete_imported_media(actor, id)` — editors.
- `private.storage_deletions` — the cleanup queue. Trigger `private.queue_row_storage_delete(bucket)` on `imported_media` (delete, path change) and `brand_assets` (delete) queues the old path. `claim_storage_deletions(limit)` / `finish_storage_deletions(done, failed)` (service role) are used by the API's `purgeStorage()` and `scripts/brand/sync-kit.mjs`; Supabase forbids deleting storage objects from SQL.
- Brand assets: a changed file becomes a new version and the previous version's row (and file) is deleted.
- Review (P5-T17): `source_metadata.review = { status: approved | changes_requested, note, by, at, downloaded: { en|ar|all: at } }`, written by `review_imported_post()` and `record_imported_download()`; trigger `private.reset_imported_review()` clears it when a file is added or its checksum changes. `release_imported_media()` frees a version that is live, or approved and downloaded (rows get `metadata.kept_locally`, and trigger `private.fill_released_links()` copies the live link onto them when it is added). `discard_imported_post(actor, project, reason)` deletes every file (storage queued) and cancels the project (`source_metadata.discarded`).

### Implemented details (P1)
- `content_projects.failed_from_status` — admin retry may only return there.
- `content_projects.source_idempotency_key` (unique) — `telegram:<update_id>`,
  `csv:<batch>:<row>`; replays return the existing project.
- A trigger rejects any change to `status` / `current_stage` outside
  `transition_project()` (it sets the transaction-local flag `cc.in_transition`).
- `private.guard_immutable(mutable_cols, open_statuses)` freezes version rows;
  `private.guard_status_flow()` keeps approved → superseded/outdated only.
- `questionnaires.kind` (`initial` / `clarification`), `scripts.origin`
  (`ai` / `manual_edit` / `section_regeneration`), `scripts.parent_script_id`.
- `creative_versions` cannot leave `generating` without `source_path`,
  `content_hash`, `preview_path` (traceability, blueprint §13). Without a `commit_sha` (every version
  since ADR-0012) `source_path` must be `clients/<company slug>/creatives/<project_id>/v<version>`, and
  `save_creative_version` checks the slug is the project's own company.
- `publishing_jobs` insert requires an `approved` `media` approval of a
  `media_manifest` whose hash equals `manifest_hash`; manifest is frozen after.

## 6. RLS summary

- Helpers `is_member(workspace_id, roles[])` and `has_brand_access(workspace_id, brand_id, roles[])` (P5-T24).
- Brand separation (`brand_members`): admins reach every brand in their workspace; editors and reviewers reach only the brands they are linked to (one or several). A project with no brand is admin-only. RPCs enforce the same through `require_role` and `library_role`.
- `select`: a member of the project's workspace with access to its brand.
- `insert/update` on editable drafts: `admin`, `editor`.
- `approvals insert`: only via `record_approval` (RPC) — direct insert denied.
- `brands`, `ai_settings`, `connected_accounts` write: `admin` only.
- `workflow_jobs`, `workflow_events`: read for members; write only service role / RPCs.
- Storage buckets, read limited to the brand as above: `brand-assets` (members read, admin write), `imports` (editor write), `previews` (members read via signed URL, worker write), `media` (members read via signed URL, worker write).

## 7. Storage layout

```
brand-assets/<brand_id>/<asset_type>/<version>/<filename>
imports/<workspace_id>/<import_batch_id>/<filename>.csv
previews/<project_id>/creative-v<version>/...
media/<project_id>/render-<render_job_id>/<filename>
```
