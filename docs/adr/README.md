# Architecture Decision Records

One file per decision: `NNNN-short-title.md` with Status (proposed / accepted /
superseded), Context, Decision, Consequences. Never delete an ADR — supersede it.

| ADR | Title | Status |
|-----|-------|--------|
| 0001 | Monorepo layout, no Lovable | accepted |
| 0002 | Separate repository for generated creative source | superseded by 0012 |
| 0003 | Postgres-backed job queue | accepted |
| 0004 | Preview isolation | superseded by 0014 |
| 0005 | Edge Functions: direct Postgres access, own auth, inline Telegram replies | accepted |
| 0006 | AI-proposed production configuration, approved by the user | accepted |
| 0007 | Creative worker, git-traced source, isolated preview origin | not run since 0014 (source: 0012) |
| 0008 | Render worker, database-built media manifests, manual publishing package | not run since 0014 |
| 0009 | Studio engine as a brand template pack, brand asset library mounted read-only | accepted |
| 0010 | Pipeline on the owner's PC, job runner in place of n8n | accepted |
| 0011 | AI stages answered by Claude Code with the owner's subscription | accepted |
| 0012 | Creative source on the owner's PC under `content/clients/<company>/creatives/` (replaces 0002) | accepted |
| 0013 | Company files on Cloudflare R2 (signed links, `files` table, usage guard) | accepted |
| 0014 | Retire n8n, the preview origin and the creative/render worker stages | accepted |
| 0015 | Company steps derived (`post_step`), company decisions in `post_reviews` via `review_step` | accepted |
| 0016 | One agent request queue (`agent_requests`); the relay files `answer_stage`, idea notes file `revise` | accepted |
| 0017 | Reels are reviewed as their HTML page (files recorded at publish, mapped in the sandbox), no preview MP4 | accepted |
| 0018 | Glass layout and warm palette for the CRM (one shell for team, company and client apps; glass settings per browser) | accepted |
