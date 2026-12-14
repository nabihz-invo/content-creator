# Backend API Contracts

Implemented as two Supabase Edge Functions (ADR-0005):

- `api` — Hono router; every path below lives under it:
  `https://<ref>.supabase.co/functions/v1/api/content-projects` etc.
- `telegram-webhook` — `https://<ref>.supabase.co/functions/v1/telegram-webhook`.

The CRM wraps them in `apps/crm/src/lib/api.ts`. Request schemas:
`packages/shared/schemas/api/*.schema.json`.

## Common rules

- **Auth:** `Authorization: Bearer <user JWT>` (except Telegram webhook, which
  uses `X-Telegram-Bot-Api-Secret-Token`).
- **Authorization:** role checked via `workspace_members`; see table below.
- **Validation:** request body validated against schemas in
  `packages/shared/schemas`; 422 with `{ error: { code, message, details } }` on failure.
- **Idempotency:** mutating endpoints accept `Idempotency-Key` header. Same key
  + same body → same stored response; same key + different body → 409.
- **Rate limits:** per user per endpoint (default 60/min; generation endpoints 10/min).
- **Errors:** `{ "error": { "code": "string", "message": "string", "details": {} } }`.
  Codes: `unauthorized`, `forbidden`, `validation_failed`, `not_found`,
  `invalid_transition`, `approval_required`, `hash_mismatch`, `duplicate`,
  `idempotency_conflict`, `rate_limited`, `internal`.

| Endpoint | Roles |
|----------|-------|
| POST /api/content-projects | admin, editor |
| POST /api/imports/csv | admin, editor |
| POST /api/webhooks/telegram | Telegram secret + linked `profiles.telegram_user_id` |
| POST /api/content-projects/{id}/analyze | admin, editor |
| POST /api/content-projects/{id}/questionnaire/submit | admin, editor |
| POST /api/content-projects/{id}/scripts/generate | admin, editor |
| POST /api/approvals | admin, editor, reviewer |
| POST /api/content-projects/{id}/creative/generate | admin, editor |
| POST /api/render-jobs | admin, editor |
| GET /api/render-jobs/{id} | any member |
| POST /api/publishing-jobs | admin, editor (with publish permission) |
| POST /api/telegram/link-code | any signed-in user |
| POST /api/content-projects/{id}/scripts | admin, editor |
| POST /api/internal/run-job, /api/internal/recover | job runner (HMAC, `N8N_WEBHOOK_SECRET`) |
| POST /api/internal/url-extract | signed internal call (HMAC `X-CC-Signature`) |

## Endpoints

### POST /api/content-projects  (implemented P1-T08)
Body (`create-project.request.schema.json`): `original_idea` and/or `source_url`, optional `workspace_id`, `title`, `brand_id`, `content_type`, `language`, `tags`, `allow_duplicate`, `auto_analyze` — i.e. the intake record (`CONTRACTS.md §1`) minus server fields.
`201 { project_id, status: "analyzing", duplicate_of: null }`;
`200 { project_id: <existing>, duplicate_of: <existing> }` when `dedupe_hash` matches and `allow_duplicate` is not set.

### POST /api/imports/csv  (implemented P1-T09)
`multipart/form-data`: `file` (≤ 5 MB, ≤ 1000 rows), `mapping` JSON
(`{ "idea": "Column A", "url": "Link", "brand": "Brand", "tags": "Tags" }`), `brand_id?`, `dry_run?`.
`200 { import_batch_id, dry_run, headers, totals: { rows, created, failed, duplicate, valid }, rows: [{ row, status: created|failed|duplicate|valid, project_id?, duplicate_of?, error? }] }`.
`row` is the spreadsheet row number (header = 1; blank rows skipped but counted).
Mapping keys: `idea`, `url`, `title`, `brand` (matched by name), `tags` (`,;|`-separated), `content_type`, `language`.
CSV cells are sanitized (leading `= + @` and `-`-before-non-digit stripped); UTF-8 (BOM ok) or Windows-1256.
Each row uses source key `csv:<batch>:<row>`. The file is stored at `imports/<workspace>/<batch>/<file>`.

### POST /telegram-webhook  (implemented P1-T10)
Telegram Update body; header `X-Telegram-Bot-Api-Secret-Token` must match.
Private chats only. The reply is the HTTP response (`{"method":"sendMessage",…}`).
- `/link <code>` (or `/start <code>`) links the Telegram account to a CRM user.
- Unlinked users get linking instructions; replies are Arabic when the profile locale is `ar`.
- Text → `telegram` intake; the first URL becomes `source_url`; a bare link → `url` intake.
- Photo with caption → caption is the idea, photo `file_id` kept in `source_metadata`.
- Voice/audio → "not supported yet" (Phase 5).
- Idempotency: `telegram:<update_id>`; a replay returns the same project.

### POST /api/telegram/link-code  (implemented P1-T10)
`200 { code, expires_in_seconds: 900, instructions }` — 8-char one-time code.

### POST /api/internal/url-extract  (implemented P1-T11)
Signed internal call (HMAC). HMAC-signed body `{ project_id }`. Fetches the
project's `source_url` with SSRF protection (public IPs only on every redirect,
10 s, 2 MB, HTML/text), stores `{ title, description, language, text,
truncated, final_url, fetched_at }` under `source_metadata.extracted`, and logs
`source.extracted` / `source.extract_failed`.

### POST /api/content-projects/{id}/analyze  (implemented P2-T07)
Re-queues analysis (allowed from `new`, `failed`, or to regenerate the questionnaire).
`202 { job_id, status: "analyzing" }`.

### POST /api/content-projects/{id}/questionnaire/submit
Body: `{ questionnaire_id, answers, draft: bool }`. Draft → saves only (`200`).
Final → validates required/conditional/validation rules server-side; `422 { missing: [question_id] }` if incomplete; else `202 { job_id, status: "validating_answers" }`.

### POST /api/content-projects/{id}/scripts/generate
Body: `{ brief_id?, regenerate_sections?: ["hook","scenes[2]"], instructions?: string }`.
Requires a `valid` brief. `202 { job_id }`. Manual edits use
`POST /api/content-projects/{id}/scripts` `{ base_script_id, content }` → new version `201 { script_id, version, content_hash }`.

### POST /api/approvals
Body: `{ artifact_type: script|creative_version|media_manifest|publishing_job, artifact_id, artifact_version, artifact_hash, decision: approved|changes_requested|rejected, comment?, return_to?: script|creative }`.
`201 { approval_id, project_status }`; `409 hash_mismatch` if the artifact changed; `409 invalid_transition` if not in review.

### POST /api/content-projects/{id}/creative/generate
Body: `{ script_id, template_id?, revision_notes? }`. Requires the script to be approved. `202 { job_id, creative_version: n }`.

### POST /api/render-jobs
Body: `{ creative_version_id, output_type: png|carousel|mp4, configuration? }` + `Idempotency-Key`.
Requires approved creative. `202 { render_job_id, status: "queued" }`.

### GET /api/render-jobs/{id}
`200 { id, status, progress, attempts, error_details, outputs: [media_asset], manifest? }`.

### POST /api/publishing-jobs
Body: publishing package (`CONTRACTS.md §9`). Requires `approval_id` to be an
approved media approval whose `manifest_hash` matches. Validates platform
constraints. Initial release: creates job with status `ready` and returns a
download bundle URL (manual publishing). Phase 6: submits to Buffer.
`202 { publishing_job_id, status }`.

## Phase 2 (implemented, ADR-0006)

All project endpoints check the caller's role in the project's workspace **before** validating input (404 for foreign projects).

- `POST /api/content-projects/{id}/analyze` → `202 { job_id, status, retried }`. Allowed for `new`, `awaiting_answers` (re-run), or `failed` during analysis (retries the failed job).
- `POST /api/content-projects/{id}/questionnaire/submit` — body `{ questionnaire_id, answers, draft? }` (`questionnaire-submit.request.schema.json`). `draft: true` saves only. Otherwise the shared `validateAnswers()` runs (visibility, required, options, `ai_decide` rules); errors → `422 { details.fields: { q_id: code } }`. Success records the **configuration approval** and returns `202 { answers_id, approval_id, job_id, status: "validating_answers", content_hash }`. Resubmitting an approved configuration supersedes the brief/scripts and cancels queued downstream jobs.
- `POST /api/content-projects/{id}/scripts/generate` — `{ instructions }` → new AI version from the one in review (`202`).
- `POST /api/content-projects/{id}/scripts` — `{ base_script_id, content }` manual edit → validated against the format schema and timing/slide checks → new version (`201`, `Idempotency-Key` supported).
- `POST /api/approvals` — `{ artifact_type: "script", artifact_id, artifact_version, artifact_hash, decision, comment? }`. Stale version/hash → `409 hash_mismatch`; `changes_requested` needs a comment and queues an AI revision; `approved` queues the creative job; `rejected` cancels the project. Reviewers may decide; only editors/admins edit.
- `POST /api/internal/run-job` (HMAC) — `{ job_id }`; runs analysis / brief / script stages (background on Supabase, `202`). Other stages → `{ accepted: false }`. Replays are no-ops.
- `POST /api/internal/recover` (HMAC) — Workflow R: `recover_jobs()` + re-dispatch queued jobs older than 2 minutes.

## Phase 3 (implemented, ADR-0007)

Creative generation is not an HTTP call: approving a script queues a
`creative_worker` job that the creative worker claims from Postgres.

- `POST /api/approvals` with `artifact_type: "creative_version"` — same body and
  errors as for scripts. `approved` → queues a `render_worker` job, project
  `rendering`; `changes_requested` (comment required) → revision job built on
  that version's committed source; `rejected` → a fresh direction from the
  approved script. Stale version / hash → `409 hash_mismatch`.
- The preview origin and `GET /api/creative-versions/{id}/preview` were retired (P8-T03, ADR-0014).
- `POST /api/approvals` with `artifact_type: "media_manifest"`, `artifact_id` = render job id, `artifact_version` = render version, `artifact_hash` = `manifest_hash`. `changes_requested` takes `return_to: "render"` (default; rerender the same creative) or `"creative"` (revise the creative with the comment as notes); `rejected` starts a fresh creative direction; `approved` → `ready_to_publish`.
- `POST /api/render-jobs` — `{ creative_version_id }` + **required** `Idempotency-Key`; editors; the creative must be approved and the project `rendering` (after a failed/cancelled render) or `media_in_review` (manual rerender, outdates the pending files). `202 { render_job_id, job_id, version, output_type, status: "queued", replayed }`.
- `GET /api/render-jobs/{id}` — members; `{ status, progress, attempts, error_details, manifest, manifest_hash, outputs: [media_asset] }`.
- `POST /api/publishing-jobs` — `{ project_id, approval_id, platform, caption, hashtags?, link? }` + **required** `Idempotency-Key`; editors. The approval must be an approved media manifest whose render is still current (`409 approval_required` otherwise). Platform rules (`packages/shared/src/platform-rules.ts`: output types, aspect ratios, item counts, caption length, hashtag count/shape, https link) → `422 { details.fields, details.issues }`. `201 { publishing_job_id, status: "ready" }`; a retry with the same key → `200` with the same id.
- `GET /api/publishing-jobs/{id}/bundle` — members; `application/zip`: `01-slide-01.png …` in manifest order (each file's sha256 is checked against the manifest first; a mismatch → `500`, nothing is sent), `caption.txt`, `hashtags.txt`, `link.txt`, `manifest.json`.
- `POST /api/publishing-jobs/{id}/mark-published` — `{ published_url }` (https); editors; job `ready → published`, project `ready_to_publish → published`.
- `POST /api/jobs/{id}/retry` · `POST /api/jobs/{id}/cancel` — workspace admins (workflow monitor). Retrying an AI job (kind `n8n`) puts it back in the queue for the job runner.
- `POST /api/content-projects/{id}/mark-published` — `{ published_url, published_at? (YYYY-MM-DD) }`; editors; **only** for projects imported from a content plan (`source_metadata.origin = "content_plan_import"`) that are still `new`: records the link in `source_metadata.published` and moves `new → published` (audited as `publishing.published_externally`). Anything else → `409`. (P4-T10)
  P5-T15: optional `language` (`en` | `ar` | `both`, default `both`) stores the link per version in `source_metadata.published_links`; a published project accepts the other language's link later. `release_storage: true` also releases the files of the versions that are now live (response gains `released: { released, bytes, storage }`).
- `POST /api/content-projects/{id}/imported-media/release` — body optional `{ language?: "en" | "ar" }`; editors. Removes the stored files of live versions; the `imported_media` rows keep the live link. `422` when the language has no live link. Returns `{ released, bytes, storage: { removed, failed, pending } }`. (P5-T15)
- `DELETE /api/imported-media/{id}` — editors. Deletes the finished file's row and its stored copy. (P5-T15)
- `POST /api/workspaces/{id}/clients` — `{ email, brand_ids: [uuid, …] }`; admins. Creates the client's account if it doesn't exist (confirmed, `app_metadata.stacko_client`, no personal workspace), adds it with role `client` and links the brands. `201 { user_id, created }`; `409 duplicate` if already in the workspace. (P5-T26)
- `POST /api/admin/companies/{id}/users` — `{ email, role: admin|editor|reviewer|viewer, display_name? }`; **platform admins only** (sign-up is off, D13). Creates a confirmed account if none exists (`app_metadata.company_member`; they sign in with the email link), then adds it to the company through `admin_add_member_as` (checks the caller again and the plan's seat limit; the audit log records the caller). `201 { user_id, created }`; `409 limit_reached` when the plan has no seat left. (P8-T14)
- `POST /api/files/uploads` — `{ workspace_id, kind: image|audio|brand|delivery|report, file_name, mime_type, size, brand_id?, project_id?, code?, language?, checksum? }`. The database checks the caller's role for that kind (images/audio: platform admin; brand kit and `report` files (P8-T31, need `brand_id`): company admin/editor), the type and size caps and the storage left (9 GB bucket, plan `storage_mb`). `201 { file, upload_url, expires_in }`: PUT the bytes to `upload_url` (15 min, `content-type` header). (P8-T04)
- `POST /api/files/{id}/complete` — uploader only; checks the stored size in R2 equals the request, marks the file ready. `{ file }`.
- `GET /api/files/{id}/url[?download=1]` — `{ url, expires_in, file }` for anyone who may see the file (same rule as RLS on `files`); `410 gone` for a delivered file past its 90 days.
- `POST /api/files/links` — `{ ids: uuid[] (1–500), thumbs?: boolean }` → `{ links: { id: url }, expires_in: 3600 }`: signed links for the files the caller may see (others are left out, no error). Used for a post page's pictures (`@@file:<id>@@` tokens, P8-T05); `thumbs: true` gives a file's small WebP copy (`code = thumb:<id>`) when it has one.
- `DELETE /api/files/{id}` — platform admin, a company admin/editor for brand kit files, or the uploader of an unfinished upload; removes the object, keeps the record as `deleted`.
- `POST /api/content-projects/{id}/client-review` — `{ decision: "approved" | "changes_requested", note? }` (note required for changes); client accounts only, on a post the team approved (ready to publish). Approve → `source_metadata.client_review`; request changes → also sends the post back to the team (`review.from = "client"`, status → `new`). Other roles get `403`. (P5-T26)
- `POST /api/content-projects/{id}/step-review` — `{ step: "idea" | "plan" | "visuals" | "post", decision: "approved" | "changes_requested" | "declined", comment? }` (comment required for changes). The company's decision on the step that waits for it (P8-T15, ADR-0015): `409 invalid_transition` when that step isn't waiting, `403 forbidden` for reviewers starting/stopping a post or viewers, `409 limit_reached` after 3 rounds of changes. Returns `{ project_id, step, state, status, revisions_left }`.
- `POST /api/content-projects/{id}/imported-review` — `{ decision: "approved" | "changes_requested", note? }` (note required for changes); reviewers, editors, admins. Stored in `source_metadata.review`; a changed or new file clears it. (P5-T17)
- `GET /api/content-projects/{id}/imported-media/bundle?language=en|ar` — approved posts only (`409 approval_required` otherwise); zip of the stored files (checksums verified) + captions + hashtags; records the download, which lets editors free that version's storage before it is live. (P5-T17)
- `POST /api/content-projects/{id}/discard` — `{ category?, reason? }`; editors; status `new` or `ready_to_publish`. `category` is one of `duplicate`, `not_useful`, `not_clear`, `design`, `screens`, `audience`, `missing_asset`, `on_hold`, `other` (P5-T27); `reason` is the comment, required for `other` or when no category is sent. Removes every finished file and its storage, cancels the project (history kept); the reason is stored in `source_metadata.discarded` and listed by the `discarded_posts` view. Returns `{ files, bytes, storage }`. (P5-T17)
- `POST /api/content-projects/{id}/decline` — `{ reason? }`; editors; pending ideas only (status `new`, no finished files). Cancels the idea with the reason (default "Declined in idea review"); history kept. Comments on ideas are plain inserts into `idea_comments` through RLS; the agent answers them with `address_idea_comment()` (service role, `scripts/ideas/feedback.mjs`). (P5-T20)
- Storage removal: rows queue their paths (`private.storage_deletions`); these endpoints remove them right away and `POST /api/internal/recover` retries any that failed (its response gains `storage`).

