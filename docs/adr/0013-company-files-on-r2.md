# ADR-0013: Company files on Cloudflare R2

- Status: accepted (2026-12-01, P8-T04)
- Supersedes: Supabase Storage for new files (D1). Existing Storage files stay until P8-T01/T06.

## Context

The CRM becomes a product for several companies (P8). Files (images and audio the owner uploads,
brand kits, delivered posts, backups) must stay private to one company, cost little, and not eat
Supabase's egress quota. The owner chose Cloudflare R2 (free 10 GB, no egress fees), bucket
`stacko-content` in the EU jurisdiction.

## Decision

- **One private bucket**, keys `companies/<company_id>/<kind>/<file_id>/<safe-name>`. A database
  check (`files_key_in_company`) and `scripts/lib/company-scope.mjs` refuse any key outside the
  company's prefix.
- **`public.files` is the record** (company, brand, post, kind, code, language, size, checksum,
  status pending → ready → deleted / expired). RLS lets a member read the rows they may see
  (`private.file_visible`: brand access, clients only delivered files of posts shown to them,
  backups nobody).
- **The database decides, the API signs.** `file_request_upload`, `file_mark_ready`,
  `file_for_download` and `file_delete` (service role only, the API passes the caller) check the role,
  the company, the file type and the limits. The API (`files-routes.ts`) then returns a link signed
  for one object, one method and 15 minutes (`_shared/r2.ts`, SigV4 with WebCrypto, no SDK). The
  browser never sees a key or a credential.
- **Who uploads (D3, D4):** the platform admin uploads images and audio; company admins/editors
  upload their brand kit; only the agent/owner (service role) uploads delivered posts and backups.
- **Limits (P8-T30):** images 10 MB, audio 20 MB, video 60 MB, fonts/PDF/zip 20 MB (zip/backup 60 MB);
  the bucket stays under 9 GB (90 % of the free tier); a customer company stays under its plan's
  `storage_mb`. A transaction lock serialises the checks.
- **Clean-up** is our job, not a bucket rule: `r2.mjs clean` removes unfinished uploads after a day,
  delivered files after 90 days (record kept as `expired`, links answer 410) and images/audio of
  discarded posts. The bucket keeps Cloudflare's default "abort multipart uploads after 7 days"
  rule.
- **Two R2 tokens:** `workers/.env` (owner's PC: `r2.mjs`, `check.mjs`) and the Supabase function
  secrets (`api`). Both are scoped to this one bucket.

## Consequences

- Uploads go browser → R2 directly, so the bucket needs a CORS rule for the CRM origin.
- Everything that shows a file asks the API for a fresh link; links in stored HTML are replaced at
  view time (P8-T05).
- Deleting a company's files is a list of keys under one prefix.
