# Architecture

## 1. Principles

1. **Supabase owns state.** Every project, version, job, approval, and event is
   a Postgres row. Anything else (job runner logs, worker logs, local files) is
   secondary and reconstructible from the database.
2. **Stages are small, durable steps.** Each stage reads its inputs from the
   database, writes a new versioned output, and moves the project to the next
   status. Any stage can be retried in isolation.
3. **Producers vs. deciders.** AI models, Claude Code, and the render worker
   *produce* artifacts. Only authenticated humans (through the CRM / API)
   *decide* (approve, reject, publish).
4. **Untrusted by default.** Imported text, AI output, and generated code are
   validated against schemas and executed only inside sandboxes.

## 2. Component diagram

Since ADR-0010 and ADR-0014 the pipeline runs on the owner's PC; n8n, the preview origin and the
creative/render worker stages are retired. Posts are HTML pages (P5-T25), reviewed in the CRM's
sandboxed frame and rendered locally.

```
        Telegram bot            CRM (Vite / React, sandboxed srcdoc frames for posts)
              │                 │  supabase-js (anon key + JWT) · /api/* · signed R2 links
              ▼                 ▼
   ┌──────────────────────────── Supabase ─────────────────────────────┐
   │  Edge Functions (/api/*)  ── validate, authorize, write rows,       │
   │                              enqueue; sign R2 links (ADR-0013)      │
   │  Postgres (system of record, RLS) ◄── workflow_jobs queue           │
   │  Auth (users, roles)                                                │
   └──────────▲───────────────────────────────────▲─────────────────────┘
              │ /internal/run-job, /recover        │ service role (scripts)
              │ (HMAC-signed)                      │
   ┌──────────┴─────────── owner's PC ───────────────┴──────────────────┐
   │  job runner (workers/job-runner): picks up queued AI jobs,          │
   │    answers model requests with Claude Code (ADR-0011)               │
   │  content/: post sources, brand kits, clients/<company>/…            │
   │  scripts/html/publish-html.mjs → CRM · render-approved.mjs → PNG/MP4│
   │  scripts/r2/r2.mjs ↔ Cloudflare R2 (company files, ADR-0013)        │
   └─────────────────────────────────────────────────────────────────────┘
```

## 3. Repository layout

This repository is a monorepo. Paths are fixed so agents can find things.

```
.
├── CLAUDE.md / AGENTS.md / README.md / PLAN.md
├── docs/                         planning + reference docs, ADRs, progress log
├── apps/
│   └── crm/                      Vite app (React + TS + shadcn/ui + Tailwind)    
│       ├── src/
│       │   ├── pages/            Overview, Inbox, Projects, ProjectDetail, Brands,
│       │   │                     Questionnaire, ScriptEditor, CreativeStudio,
│       │   │                     MediaLibrary, Calendar, WorkflowMonitor, Settings
│       │   ├── components/       shared UI (status badges, version picker, approval bar)
│       │   ├── features/         feature modules (one folder per dashboard module)
│       │   ├── lib/              supabase client, api client, i18n, rtl helpers
│       │   └── types/            re-exports from packages/shared
│       └── package.json
├── supabase/
│   ├── config.toml
│   ├── migrations/               timestamped SQL: tables, enums, indexes, RLS, RPCs
│   ├── functions/                Edge Functions (ADR-0005)
│   │   ├── _shared/              auth, db, validation, idempotency, rate limit, job dispatch,
│   │   │                         intake, csv-import, url-extract, vendor/ (synced from packages/shared)
│   │   ├── api/                  Hono router for every /api/* endpoint (app.ts + index.ts)
│   │   ├── telegram-webhook/     Telegram intake with inline replies
│   │   └── tests/                Deno tests against the local database
│   ├── seed.sql                  demo brand + admin role
│   └── tests/                    pgTAP tests for RLS, constraints, state transitions
├── workers/
│   ├── job-runner/               picks up queued AI jobs on the owner's PC (ADR-0010)
│   ├── creative-worker/          Claude Code generation worker (not run since ADR-0014)
│   └── render-worker/            studio renderer; the job loop is not run since ADR-0014
├── packages/
│   └── shared/
│       ├── schemas/              JSON Schemas (analysis, questionnaire, answers,
│       │                         brief, script.{video,carousel,static}, content-spec,
│       │                         worker-job, worker-result, media-manifest, publish-package)
│       ├── src/                  TS types generated from schemas, status enums,
│       │                         transition table, validators (ajv / zod)
│       └── prompts/              versioned prompt templates for every AI stage
├── templates/                    approved reusable creative templates (HTML/CSS/Three.js)
└── .github/workflows/            CI: lint, typecheck, unit tests, SQL tests
```

> The CRM is written directly by agents — no Lovable (see
> `docs/adr/0001-monorepo-layout.md`).

### Creative source folders (ADR-0012, replaced the GitHub repo of ADR-0002)

Generated creative source is saved on the owner's PC, in the company's own folder, so generated code
never mixes with platform code or with another company's work:

```
content/clients/<company slug>/creatives/<project_id>/v<creative_version>/
  content-spec.json
  script.json
  scenes/
  src/index.html  styles.css  main.js
  assets/          (small assets only; large media → Storage)
  render/render.js validate.js
  package.json
```

Each creative version = one folder; `creative_versions.source_path` + `content_hash` (tree hash)
record it, and the render refuses a folder whose hash changed. See
`docs/adr/0012-creative-source-on-the-pc.md`.

## 4. Request and job flow

1. **Client action** (CRM button, Telegram message, CSV upload) calls an Edge
   Function (`api` or `telegram-webhook`).
2. The Edge Function authenticates the user, validates the payload against
   `packages/shared/schemas`, checks the transition is allowed, writes rows in
   one transaction (including a `workflow_jobs` row with an
   `idempotency_key`) and a `workflow_events` row. The job stays `queued`.
3. The **job runner** on the owner's PC polls the queue and hands each AI job
   to `POST /api/internal/run-job` (HMAC-signed, `N8N_WEBHOOK_SECRET`); the
   `api` function runs the stage (AI calls through Claude Code, ADR-0011, or
   the API key) and writes outputs through RPCs.
4. Every minute the runner calls `/internal/recover`, which requeues jobs
   whose lease expired and escalates jobs that exceeded `max_attempts` to
   `needs_attention`.

See `docs/adr/0003-job-queue.md`.

## 5. Preview isolation

- HTML posts are shown in the CRM as `<iframe sandbox="allow-scripts" srcdoc=…>`
  (`SandboxedPreview`): **no** `allow-same-origin`, so the page gets an opaque
  origin and can't reach the CRM's document, storage or session.
- The CRM never `eval`s or injects generated HTML into its own DOM.
- The separate preview origin of ADR-0004 was retired with the creative worker
  stage (ADR-0014).

## 6. Environments and secrets

| Secret | Lives in | Never in |
|--------|----------|----------|
| Supabase anon key | CRM env (public by design) | — |
| Supabase service-role key | Edge Function secrets, `workers/.env` on the owner's PC | browser, creatives, git |
| Job runner HMAC secret (`N8N_WEBHOOK_SECRET`) | Edge Function secrets, `workers/.env` | browser |
| AI model API keys / Claude Code token | Edge Function secrets, `workers/.env` | everywhere else |
| Anthropic key for Claude Code | creative-worker env only | generated workspace env |
| Telegram bot token + webhook secret | Edge Function secrets | browser |
| R2 keys (ADR-0013) | Edge Function secrets, `workers/.env` | browser, git |
| A company's ElevenLabs key (P8-T16) | Supabase Vault (`company_secrets`); read by the agent with `company_secret()` (service role) | browser (only the last 4 are shown), disk, git |

Each component ships an `.env.example` listing variable **names** only.
