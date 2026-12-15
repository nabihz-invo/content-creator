# Deployment

How to run the pipeline in production (and against a real Supabase project
from a developer machine). Local development uses `scripts/local-stack`
instead — see `DEVELOPMENT.md`.

## 1. What runs where

| Piece | Where | Notes |
|-------|-------|-------|
| Database, Auth | Supabase project | `npx supabase db push` applies `supabase/migrations` (Storage is being replaced by R2, P8) |
| `api`, `telegram-webhook` | Supabase Edge Functions | Secrets: `supabase/functions/.env.example` |
| CRM (`apps/crm`) | Vercel (Root Directory `apps/crm`), or any static host that serves `index.html` for unknown paths | Build with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. The rewrite for direct links is in `apps/crm/vercel.json` |
| Company files | Cloudflare R2, bucket `stacko-content` | §6 "Company files on R2" |
| **Job runner** (`workers/job-runner`) | The owner's PC | `scripts/pipeline.ps1`; settings in `workers/.env` |
| Post sources, renders, brand kits | The owner's PC, `content/` | `scripts/html/*.mjs`, `scripts/r2/r2.mjs` |

Retired (ADR-0014): n8n, the preview server and its domain, and the creative/render worker
containers. Their settings (`N8N_BASE_URL`, `PREVIEW_ORIGIN`, `PREVIEW_SIGNING_SECRET`,
`CREATIVES_REPO_*`) can be removed from the function secrets and `workers/.env`.

## 2. Job runner (ADR-0010)

Picks up queued AI jobs (analysis, brief, script) and hands them to the `api` function, answers the
stages' model requests with Claude Code on this PC (ADR-0011), and calls the recovery endpoint every
minute. `workers/.env` needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `N8N_WEBHOOK_SECRET` (the
same value as the function secret; the name is kept from n8n), plus `CLAUDE_CODE_OAUTH_TOKEN` and
`CLAUDE_BIN` for the Claude Code relay.

```powershell
powershell -NoProfile -File scripts/pipeline.ps1            # start (restarts if running)
powershell -NoProfile -File scripts/pipeline.ps1 -Status    # state + last log lines
powershell -NoProfile -File scripts/pipeline.ps1 -Stop
```

## 3. Creative source (ADR-0012)

The creative worker (not run since ADR-0014) saved each version under
`content/clients/<company slug>/creatives/<project_id>/v<n>/`; the nightly backup of
`content/clients/` (P8-T27) covers it. No repository or token is needed.

## 4. Posts: publish and render on this PC

HTML posts go to the CRM with `scripts/html/publish-html.mjs` and, once approved, are rendered to
PNG/MP4 here with `scripts/html/render-approved.mjs` (see `CLAUDE.md` §3d). Needs Node 22+,
Playwright with Chromium (`NODE_PATH`) and FFmpeg for reels.

## 4a. Agent schedule (P8-T25, D10)

Both AIPHIN computers check the request queue every 30 minutes. A check only reads the database
(no Claude cost) and records itself (Admin → Companies shows "Agent schedule"); a Claude session
(`claude -p "/process-queue"`, the `process-queue` skill) starts only when there is work and no
other computer's session is still running. A lock stops ticks overlapping on one computer, and a
session is stopped after 120 minutes. Logs: `logs/agent/` (git-ignored).

| Computer | Install | Remove |
|---|---|---|
| Windows PC | `powershell -ExecutionPolicy Bypass -File scripts/agent/install-schedule.ps1` (Task Scheduler, "AIPHIN agent tick") | `… install-schedule.ps1 -Remove` |
| Mac | `bash scripts/agent/install-schedule.sh` (launchd, `me.aiphin.agent-tick`) | `bash scripts/agent/install-schedule.sh --remove` |

- Needs `workers/.env` (Supabase URL + service key, R2 keys) and Claude Code signed in as that user
  (`CLAUDE_BIN`, else `claude` on the PATH, else the VS Code extension's copy).
- Try it by hand first: `node --env-file=workers/.env scripts/agent/tick.mjs --dry-run`.
- It runs only while the user is logged in; a sleeping computer catches up when it wakes.

## 5. Retired services (ADR-0014)

n8n, the preview server (`workers/preview-server`) and the render worker's Dockerfile were removed.
The creative and render worker code stays in `workers/` (tests, the studio renderer) but no process
runs it; a script approval still queues a creative job that waits.

## 6. Edge Functions

```bash
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase secrets set --env-file supabase/functions/.env   # from .env.example
npx supabase functions deploy api
npx supabase functions deploy telegram-webhook
```

On the owner's PC: Docker doesn't run, so add `--use-api`; and the CLI's default login is another
Supabase account (a `403 … necessary privileges` error), so use this project's token from
`supabase/.env.local` for the one command (PowerShell, from `content-creation/`):

```powershell
$env:SUPABASE_ACCESS_TOKEN = ((Select-String -Path supabase\.env.local -Pattern '^SUPABASE_ACCESS_TOKEN=').Line -split '=', 2)[1].Trim('"')
npx supabase functions deploy api --use-api
Remove-Item Env:SUPABASE_ACCESS_TOKEN
```

### Emails (P8-T22, D9)

The database decides what is due (`email_enqueue_due`); the owner's computer sends it on every agent
tick (`scripts/agent/tick.mjs` → `scripts/email/send.mjs`), so nothing runs in Supabase for mail.

1. Create a Resend account, add and verify the sending domain (DNS records), make an API key with
   "Sending access" for that domain only.
2. In `workers/.env` on each computer that runs the tick: `RESEND_API_KEY=…`, `EMAIL_FROM=AIPHIN <posts@your-domain>`,
   `CRM_URL=https://<crm domain>` (type them yourself; never commit or paste them into chat).
3. Check: `node --env-file=workers/.env scripts/email/send.mjs --dry-run` lists what is queued;
   without `--dry-run` it sends. Each email is sent once (dedupe key per event and person; Resend
   idempotency key), in the person's language; unsent emails are skipped after 3 days.

### Company files on R2 (P8-T04, ADR-0013)

1. Function secrets (the second R2 token, scoped to the bucket), from `content-creation/` with this
   project's access token as above:
   `npx supabase secrets set R2_ENDPOINT=https://<account>.eu.r2.cloudflarestorage.com R2_BUCKET=stacko-content R2_ACCESS_KEY_ID=… R2_SECRET_ACCESS_KEY=…`
   (type the values in your own terminal; never paste them into chat or commit them). Redeploy `api`.
2. Bucket CORS (Cloudflare → R2 → stacko-content → Settings → CORS policy), so the browser can upload
   straight to R2:
   ```json
   [{ "AllowedOrigins": ["https://<crm domain>", "http://localhost:5173"],
      "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
   ```
3. Clean-up runs from the owner's PC: `node --env-file=workers/.env scripts/r2/r2.mjs clean --apply`
   (unfinished uploads, delivered files after 90 days, files of discarded posts). The agent tick
   (P8-T25) runs it daily.
4. Cloudflare billing alert (Manage account → Billing → notifications) at a few dollars.

### Company brand kits on this PC (P8-T16, D8)

After a company finishes its setup (or changes it), mirror its kit so the agent reads it locally:

```bash
node --env-file=workers/.env scripts/brand/mirror-kit.mjs <company slug>   # or --all; --dry-run, --prune
```

It writes `content/clients/<slug>/brand/company.json`, `<brand>/kit.json` and the logo, fonts and
screens under `<brand>/files/` (only changed files, checked by sha256, through the company guard).
`content/clients/` is git-ignored: customer files stay on this PC and in the nightly backup (P8-T27).
The ElevenLabs key is never written to disk; the agent asks for it with `company_secret()`.

### Nightly backup of the company folders (P8-T27)

`content/clients/` exists only on this PC, so the agent tick backs it up to R2 once a night
(between 01:00 and 06:00, or at the next tick when the last backup is older than 36 hours), and only
when a company's folder changed. Each company's folder is packed into `.tar.gz` parts of up to
55 MB (the backup cap is 60 MB) and saved as `backup` files of that company: never shown in the CRM,
not counted in the company's plan storage, but counted in the 9 GB bucket guard. The newest 3 sets
are kept per company. A single file above 55 MB is left out and logged (delivered videos are capped
at 60 MB and also kept as delivery files for 90 days).

```bash
node --env-file=workers/.env scripts/backup/backup.mjs run [--company <slug>] [--force] [--dry-run]
node --env-file=workers/.env scripts/backup/backup.mjs list <slug>
node --env-file=workers/.env scripts/backup/backup.mjs restore <slug> --out <new folder> [--set <stamp>]
node --env-file=workers/.env scripts/backup/backup.mjs verify <slug> <restored folder>
```

To restore after losing the PC: clone the repo, set `workers/.env`, then `restore` each company into
a new folder, check it, and move it to `content/clients/<slug>/`. `restore` checks every part's
sha256 and refuses entries outside the folder; it never writes into the live company folder.
Needs `tar` (built into macOS and Windows 10 and later).

## 7. Importing an existing content plan

```bash
pip install openpyxl
python3 -I scripts/import/content-plan-to-sql.py plan.xlsx plan.sql --email you@example.com --brand Stacko
```

A plan written outside the workbook can be given as JSON instead (`{ "workbook_key", "source_file", "content": [rows], "backlog": [rows] }`, same column names as the sheets); use a new `workbook_key` per plan so IDs never collide.

Before writing a new plan, export what already exists (`supabase/queries/export-existing-content.sql`, one JSON cell) and pass it with `--existing existing.json`: the generator refuses plan IDs that are already used and warns about repeated titles. A plan's `evidence` list adds research notes to existing posts instead of creating new ones. The full research workflow is the prompt in `docs/prompts/research-to-content-sql.md`.

Run `plan.sql` in the Supabase SQL editor. Each planned post and backlog idea
becomes a project (status `new`, tag `content-plan`, full row kept); running
it again creates nothing new. Posts already live: open the project → Idea tab
→ "Mark as published" with the link.

## 8. Order of operations

1. Supabase: link, `db push`, secrets, deploy functions.
2. R2: function secrets, bucket CORS (§6).
3. The owner's PC: `workers/.env`, then `scripts/pipeline.ps1` (job runner).
4. Optional: Telegram (`scripts/telegram-set-webhook.sh`).
