# ADR-0012: Creative source on the owner's PC, not in GitHub

- Status: accepted (2026-12-01, P8-T02)
- Supersedes: ADR-0002 (separate GitHub repository for generated source) and the Git part of ADR-0007.

## Context

ADR-0002 kept every generated creative in a separate GitHub repository, one commit per version, and
the render worker checked out that exact commit. Since ADR-0010 the whole pipeline runs on the
owner's PC, and the product now serves several companies (P8), where one company's files must never
reach another (D11). A shared Git repository mixes every company in one history, needs a GitHub token
on the PC, and was only ever used through a local test repository (`.creatives.git`).

## Decision

- Each creative version is a **folder in its company's own area on the PC**:
  `content/clients/<company slug>/creatives/<project_id>/v<version>/` (D8's company folder). Only the
  source files are kept (no vendored fonts or tooling), exactly as they were committed before.
- `creative_versions.source_path` holds that path relative to `content/`; `content_hash` (the tree
  hash) identifies the files. The render reloads the folder and **refuses it when the hash differs**
  from the approved one, as it did with commits, so approved source still can't change silently.
- `repository_url` and `commit_sha` are optional and kept only as history for versions made with the
  Git store. Those old versions can't be revised or rendered again; they are regenerated.
- Company walls, three times: `save_creative_version` refuses a path that is not the project's own
  company folder; a table check refuses a path outside `clients/<slug>/creatives/<project_id>/v<n>`;
  the workers resolve every path through `scripts/lib/company-scope.mjs` (no `..`, no link into
  another company's folder).
- A version is written to a temporary folder and swapped in, so a crash never leaves half a version.

## Consequences

- No GitHub token or creatives repository is needed; `CREATIVES_REPO_URL` and
  `CREATIVES_REPO_DISPLAY_URL` are gone. `CONTENT_DIR` points the workers at another `content/` folder
  if needed.
- The source lives on one PC, so it is only as safe as that PC: the nightly backup of
  `content/clients/` (P8-T27) covers it.
- The CRM shows the source hash instead of a commit link.
