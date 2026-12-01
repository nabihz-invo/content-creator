-- P8-T15: the company sees five plain steps per post: Idea → Plan → Visuals → Post → Ready.
--
-- The step is not stored. Like inbox_stage (P5-T23) it is worked out from what already exists, so it
-- can never disagree with the project:
--   idea     a pending idea (status new, no finished files yet)
--   plan     analysis, questions, brief and script (the technical stages, shown as one "Plan" step)
--   visuals  the pictures/creative (generating_creative, creative_in_review; P8-T18 fills it in)
--   post     finished files waiting for approval (an HTML post, or rendering / media review)
--   ready    approved (ready to publish, scheduled, publishing, published)
-- plus `cancelled`. A failed project shows the step it failed in.
--
-- Whose turn it is (post_step_state): your_turn (the company decides), working (AIPHIN is working on
-- it), done, stopped.
--
-- Company decisions go through review_step(): approve / request changes (comment) / decline. Each
-- decision is a row in post_reviews (insert-only), then the existing action runs: start the idea
-- (request_analysis, which also reserves the plan units, P8-T11), the script or creative approval
-- (record_approval), the HTML post review (review_imported_post), or cancel. A post allows 3 rounds
-- of changes after the idea (D5); the 4th request is refused with limit_reached.

-- ---------------------------------------------------------------------------
-- Steps
-- ---------------------------------------------------------------------------
create or replace function private.status_step(p_status public.project_status, p_has_files boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_status = 'cancelled' then 'cancelled'
    when p_status in ('ready_to_publish', 'scheduled', 'publishing', 'published') then 'ready'
    when p_status = 'new' then case when p_has_files then 'post' else 'idea' end
    when p_status in ('analyzing', 'awaiting_answers', 'validating_answers', 'needs_clarification',
                      'generating_script', 'script_in_review') then 'plan'
    when p_status in ('generating_creative', 'creative_in_review') then 'visuals'
    when p_status in ('rendering', 'media_in_review') then 'post'
    else 'plan'
  end;
$$;

create or replace function public.post_step(p public.content_projects)
returns text
language sql
stable
set search_path = ''
as $$
  select private.status_step(
    case when p.status = 'failed' then coalesce(p.failed_from_status, 'new') else p.status end,
    exists (select 1 from public.imported_media m where m.project_id = p.id));
$$;

create or replace function public.post_step_state(p public.content_projects)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p.status = 'cancelled' then 'stopped'
    when p.status in ('ready_to_publish', 'scheduled', 'publishing', 'published') then 'done'
    when p.status = 'failed' then 'working'
    when p.status = 'new' and not exists (select 1 from public.imported_media m where m.project_id = p.id) then
      -- An idea with an open note waits for the agent to revise it.
      case when exists (select 1 from public.idea_comments c where c.project_id = p.id and c.status = 'open')
           then 'working' else 'your_turn' end
    when p.status = 'new' then
      case when coalesce(p.source_metadata -> 'review' ->> 'status', '') = 'changes_requested'
           then 'working' else 'your_turn' end
    when p.status in ('script_in_review', 'creative_in_review') then 'your_turn'
    else 'working'
  end;
$$;

-- ---------------------------------------------------------------------------
-- Company decisions (insert-only history)
-- ---------------------------------------------------------------------------
create table public.post_reviews (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.content_projects (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  step text not null check (step in ('idea', 'plan', 'visuals', 'post')),
  decision text not null check (decision in ('approved', 'changes_requested', 'declined')),
  comment text check (comment is null or length(comment) <= 4000),
  actor_id uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  check (decision <> 'changes_requested' or length(trim(coalesce(comment, ''))) >= 3)
);
create index post_reviews_project_idx on public.post_reviews (project_id, created_at);
create trigger post_reviews_immutable before update or delete on public.post_reviews
  for each row execute function private.forbid_mutation();
create trigger post_reviews_audit after insert on public.post_reviews
  for each row execute function private.audit_row('workspace_id');

alter table public.post_reviews enable row level security;
revoke all on public.post_reviews from public, anon, authenticated;
grant select on public.post_reviews to authenticated;
grant all on public.post_reviews to service_role;
-- Team and company members with access to the post's brand (clients are not "any member").
create policy post_reviews_select on public.post_reviews for select to authenticated
  using (exists (
    select 1 from public.content_projects p
    where p.id = post_reviews.project_id
      and private.has_brand_access(p.workspace_id, p.brand_id)
  ));

-- Rounds of changes left on a post (3 per post, D5; ideas don't count).
create or replace function private.revisions_used(p_project_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.post_reviews
  where project_id = p_project_id and decision = 'changes_requested' and step <> 'idea';
$$;
revoke all on function private.revisions_used(uuid) from public;

create or replace function public.post_revisions_left(p public.content_projects)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(0, 3 - private.revisions_used(p.id));
$$;

-- review_step: the company's approve / request changes / decline on the step that waits for it.
-- Service role only; the API passes the caller (like every other decision RPC).
create or replace function public.review_step(
  p_actor_id uuid,
  p_project_id uuid,
  p_step text,
  p_decision text,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.content_projects;
  r public.member_role;
  step text;
  note text := nullif(trim(coalesce(p_comment, '')), '');
  art record;
  j record;
begin
  proj := private.require_role(p_project_id, p_actor_id, array['admin', 'editor', 'reviewer']::public.member_role[]);
  r := private.member_role(proj.workspace_id, p_actor_id);
  if p_decision not in ('approved', 'changes_requested', 'declined') then
    raise exception 'validation_failed: decision must be approved, changes_requested or declined'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_decision = 'changes_requested' and length(coalesce(note, '')) < 3 then
    raise exception 'validation_failed: say what should change' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  step := public.post_step(proj);
  if step is distinct from p_step or public.post_step_state(proj) <> 'your_turn' then
    raise exception 'invalid_transition: this post is not waiting for your % decision (it is at %)', p_step, step
      using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  -- Starting or stopping a post uses the company's quota: company admins and editors only.
  if (step = 'idea' or p_decision = 'declined') and r not in ('admin', 'editor') then
    raise exception 'forbidden: only company admins and editors can start or stop a post'
      using errcode = 'P0001', hint = 'forbidden';
  end if;
  if p_decision = 'changes_requested' and step <> 'idea' and private.revisions_used(proj.id) >= 3 then
    raise exception 'limit_reached: this post has used its 3 rounds of changes'
      using errcode = 'P0001', hint = 'limit_reached';
  end if;

  insert into public.post_reviews (project_id, workspace_id, step, decision, comment, actor_id)
  values (proj.id, proj.workspace_id, step, p_decision, left(note, 4000), p_actor_id);

  if p_decision = 'declined' then
    if step = 'post' then
      perform public.discard_imported_post(p_actor_id, proj.id, coalesce(note, 'Declined by the company'), 'other');
    elsif step = 'idea' then
      perform public.decline_idea(p_actor_id, proj.id, coalesce(note, 'Declined by the company'));
    else
      for j in select id from public.workflow_jobs where project_id = proj.id and status in ('queued', 'running', 'failed', 'needs_attention') loop
        perform public.cancel_job(j.id, p_actor_id);
      end loop;
      perform public.transition_project(proj.id, 'cancelled', p_actor_id,
        jsonb_build_object('reason', coalesce(note, 'Declined by the company'), 'declined', true, 'step', step), proj.status);
    end if;
  elsif step = 'idea' then
    if p_decision = 'approved' then
      perform public.request_analysis(proj.id, p_actor_id);
    else
      insert into public.idea_comments (project_id, author_id, body) values (proj.id, p_actor_id, note);
    end if;
  elsif step = 'plan' then
    select id, version, content_hash into art from public.scripts
    where project_id = proj.id and status = 'in_review' order by version desc limit 1;
    if art.id is null then
      raise exception 'invalid_transition: there is no plan to review' using errcode = 'P0001', hint = 'invalid_transition';
    end if;
    perform public.record_approval(p_actor_id, 'script', art.id, art.version, art.content_hash,
      p_decision::public.approval_decision, note);
  elsif step = 'visuals' then
    select id, version, content_hash into art from public.creative_versions
    where project_id = proj.id and status = 'in_review' order by version desc limit 1;
    if art.id is null then
      raise exception 'invalid_transition: there are no visuals to review' using errcode = 'P0001', hint = 'invalid_transition';
    end if;
    perform public.record_approval(p_actor_id, 'creative_version', art.id, art.version, art.content_hash,
      p_decision::public.approval_decision, note);
  else
    perform public.review_imported_post(p_actor_id, proj.id, p_decision, note);
  end if;

  perform public.log_event(proj.id, 'company_review.' || p_decision,
    jsonb_build_object('step', step, 'comment', note), p_actor_id);
  select * into proj from public.content_projects where id = proj.id;
  return jsonb_build_object('project_id', proj.id, 'step', public.post_step(proj),
    'state', public.post_step_state(proj), 'status', proj.status,
    'revisions_left', public.post_revisions_left(proj));
end;
$$;

revoke all on function private.status_step(public.project_status, boolean) from public;
revoke all on function public.post_step(public.content_projects) from public, anon;
revoke all on function public.post_step_state(public.content_projects) from public, anon;
revoke all on function public.post_revisions_left(public.content_projects) from public, anon;
revoke all on function public.review_step(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function private.status_step(public.project_status, boolean) to authenticated, service_role;
grant execute on function private.revisions_used(uuid) to authenticated, service_role;
grant execute on function public.post_step(public.content_projects) to authenticated, service_role;
grant execute on function public.post_step_state(public.content_projects) to authenticated, service_role;
grant execute on function public.post_revisions_left(public.content_projects) to authenticated, service_role;
grant execute on function public.review_step(uuid, uuid, text, text, text) to service_role;
