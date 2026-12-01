# ADR-0015: Company steps are derived; company decisions are their own record

- Status: accepted (2026-12-02, P8-T15)

## Context

Customer companies should see a post as five plain steps (Idea → Plan → Visuals → Post → Ready) and
decide on each with Approve / Request changes / Decline, with 3 rounds of changes per post (D5). The
pipeline underneath has 17 statuses, several kinds of artifacts (scripts, creative versions, HTML
posts) and their own approval RPCs.

## Decision

- **The step is computed, not stored**: `post_step(project)` and `post_step_state(project)`
  (your_turn / working / done / stopped) are worked out from the status, the finished files, open idea
  notes and the post review, like `inbox_stage` (P5-T23). PostgREST exposes them as columns. A stored
  step could drift from the pipeline; a computed one can't.
- **One entry point for company decisions**: `review_step(actor, project, step, decision, comment)`,
  called by `POST /api/content-projects/:id/step-review`. It checks that the step is the one waiting for
  the company, the role (admins/editors start and stop posts because that uses the quota; reviewers
  approve and ask for changes after the idea; viewers only look), and the 3 rounds. Then it runs the
  existing action, so approvals keep their exact-version-and-hash rule: `request_analysis`,
  `decline_idea`, an idea note (`idea_comments`, which the agent already answers), `record_approval` on
  the latest script or creative version, `review_imported_post`, `discard_imported_post`, or a cancel.
- **`post_reviews` is the company's own history** (insert-only, audited): it counts the rounds and
  shows "Your decisions" without reading the team's internal approvals or notes.
- **Customer companies get their own app** (`CompanyApp`) when `workspaces.kind = 'customer'` and the
  user isn't a platform admin; AIPHIN keeps the full CRM and clients keep the calendar.

## Consequences

- New pipeline stages only need a line in `private.status_step` to appear in the right step.
- Visuals has no company artifact yet (P8-T18), and approving a plan still queues the retired creative
  worker job until the agent queue (P8-T23) takes over that hand-off.
