# ADR-0014: Retire n8n, the preview origin and the creative/render worker stages

- Status: accepted (2026-12-01, P8-T03, owner's choice)
- Supersedes: ADR-0004 (isolated preview origin). Narrows ADR-0007 and ADR-0008 (worker code kept, not run).

## Context

Since ADR-0010 everything runs on the owner's PC: the job runner hands queued AI jobs to the `api`
function, and n8n is not used. Real posts are made as HTML pages (P5-T25): they are reviewed in the
CRM's sandboxed frame (`srcdoc`, no separate origin) and rendered locally with
`scripts/html/render-approved.mjs`. The creative worker → preview origin → render worker path made one
test creative (2026-11-01) and nothing since; its previews and renders live in Supabase Storage, which
P8 removes (D1).

## Decision

- **Removed:** `n8n/` (workflows, build script), the local n8n stand-in, `workers/preview-server`,
  the render worker's Dockerfile, the API's `GET /creative-versions/:id/preview` and the
  `PREVIEW_ORIGIN` / `PREVIEW_SIGNING_SECRET` / `N8N_BASE_URL` settings, and the preview-token code.
- **Jobs stay queued.** The API's dispatcher no longer pushes anywhere (`queueDispatcher`); the job
  runner picks AI jobs up and calls `/internal/run-job` and `/internal/recover`, signed as before.
- **Legacy names kept:** the signing secret is still `N8N_WEBHOOK_SECRET` and AI jobs still have kind
  `'n8n'` (meaning "run by the api function"). Renaming them would need a migration and a secrets
  change on a live system for no gain.
- **Not run any more:** `scripts/pipeline.ps1` starts only the job runner. The creative and render
  worker code stays in the repository (tests, the studio renderer used locally) until P8 decides the
  content-request flow (T15–T27). A script approval still queues a creative job, which waits; no live
  project is in those stages.
- The CRM's creative tab shows the stored stills and a note instead of the live preview.

## Consequences

- No public preview domain, no n8n host, no worker containers to run or secure.
- Old creative versions show their stills only.
- `scripts/e2e/crm-smoke.mjs` stops at the approved script; the render/publish walk is gone with the
  stages.
