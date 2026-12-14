# ADR-0016: One request queue for the agent

- Status: accepted (2026-12-15, P8-T23)
- Narrows: ADR-0011 (the relay's requests move into the queue; the job runner still answers them).

## Context

P8 rule 4: all agent work runs in Claude sessions on the AIPHIN PC, started on a schedule when there
is work (D10, P8-T25). Work used to arrive in three places: model requests of the pipeline stages
(`ai_requests`, the Claude Code relay), notes on ideas (`idea_comments`, read by
`scripts/ideas/feedback.mjs`), and nothing at all for the company's own asks (ideas on a topic, a month
plan). A session needs one list to work through, company by company (D11).

## Decision

- **`agent_requests`** is the one queue: company, brand, post, kind (`generate_ideas`, `make_plan`,
  `make_prompts`, `make_audio`, `make_post`, `revise`, `render_deliver`, `answer_stage`), status
  (`open → working → done / failed / cancelled`), payload, result, error, an idempotency key per
  company, and a lease (`locked_by`, `lease_until`). `agent_request_comments` holds the talk about a
  request (team, company, agent).
- **Who files what.** Company admins and editors ask for `generate_ideas`, `make_plan` and `revise`
  (`agent_request_create`; needs an active plan, and ideas count against the idea cap, D5). The
  platform admin and the system file the team's kinds. Nobody files `answer_stage` by hand.
- **One company at a time.** `agent_claim` hands out the oldest request, but while a worker still holds
  work for a company it only gets more from that company, and it is refused another company's. An
  expired lease (the PC slept, the session ended) makes the request claimable again.
- **The relay** files `answer_stage` requests instead of `ai_requests` rows; the job runner claims only
  that kind and answers it with Claude Code as before (`agent_done` wakes the job). `ai_requests`,
  `claim_ai_request` and `finish_ai_request` are dropped. Sessions never get `answer_stage` unless
  they ask for it, and the CRM never shows it (it holds prompts).
- **Idea notes stay** in `idea_comments`: they are the comment record the CRM, the inbox stages, the
  company steps (P8-T15) and the client review read, and rewriting those for no change in behaviour
  is churn. Each open note also files a `revise` request (key `idea-comment:<id>`), and answering the
  note (`address_idea_comment`, i.e. `feedback.mjs answer`) closes it. So the session reads only the
  queue.
- **`scripts/agent/queue.mjs`** is the session's tool: `list`, `show`, `claim`, `done`, `fail`
  (`--retry` puts it back), `comment`.

## Consequences

- Company users see their company's requests (RLS on `workspace_id`, not client logins); the platform
  admin reads them through admin functions, like every other company table.
- The job runner on the PC must run the new code after this migration (the old one calls the dropped
  `claim_ai_request`).
- The CRM screens that file requests come with their tasks (P8-T17 ideas, P8-T31 analysis, P8-T32 the
  month plan); the session runbook is P8-T24.
