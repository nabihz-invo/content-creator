-- Fix (P8-T15): a company declining at the Post step failed with "only imported content can be
-- discarded here". review_step() called discard_imported_post(), which only accepts posts imported
-- from a content plan (origin content_plan_import); company posts have origin 'company' or
-- 'month_plan'. The discard work now lives in private.discard_post() with no origin check:
--   * discard_imported_post() (the owner's Discard) keeps its import-only rule and calls it;
--   * review_step() calls it directly, so a company can decline any finished post of its own
--     (review_step already limits declining to company admins and editors).

create or replace function private.discard_post(p_actor_id uuid, p_project_id uuid, p_reason text, p_category text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.content_projects;
  n integer;
  bytes bigint;
  note text := nullif(trim(coalesce(p_reason, '')), '');
begin
  proj := private.require_role(p_project_id, p_actor_id, array['admin', 'editor']::public.member_role[]);
  if p_category is not null and not (p_category = any (public.discard_categories())) then
    raise exception 'validation_failed: unknown reason %', p_category using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if (p_category is null or p_category = 'other') and length(coalesce(note, '')) < 3 then
    raise exception 'validation_failed: give a reason' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if proj.status not in ('new', 'ready_to_publish', 'cancelled') then
    raise exception 'invalid_transition: this post is % and cannot be discarded', proj.status
      using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  with gone as (
    delete from public.imported_media where project_id = proj.id
    returning coalesce(case when storage_path is not null then file_size end, 0) as stored
  )
  select count(*), coalesce(sum(stored), 0) into n, bytes from gone;

  update public.content_projects
  set source_metadata = (source_metadata - 'review' - 'finished' - 'client_review')
    || jsonb_build_object('discarded', jsonb_build_object('category', coalesce(p_category, 'other'), 'reason', note,
                                                          'by', p_actor_id, 'at', now()))
  where id = proj.id;
  if proj.status in ('new', 'ready_to_publish') then
    perform public.transition_project(proj.id, 'cancelled', p_actor_id,
      jsonb_build_object('reason', note, 'category', coalesce(p_category, 'other'), 'discarded', true), proj.status);
  end if;
  perform public.log_event(proj.id, 'imported_post.discarded',
    jsonb_build_object('category', coalesce(p_category, 'other'), 'reason', note, 'files', n, 'bytes', bytes), p_actor_id);
  return jsonb_build_object('project_id', proj.id, 'files', n, 'bytes', bytes, 'status', 'cancelled');
end;
$$;
revoke all on function private.discard_post(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function private.discard_post(uuid, uuid, text, text) to service_role;

-- The owner's Discard: unchanged behaviour (imported posts only).
create or replace function public.discard_imported_post(p_actor_id uuid, p_project_id uuid, p_reason text, p_category text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.content_projects;
begin
  proj := private.require_role(p_project_id, p_actor_id, array['admin', 'editor']::public.member_role[]);
  if coalesce(proj.source_metadata ->> 'origin', '') <> 'content_plan_import' then
    raise exception 'validation_failed: only imported content can be discarded here' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  return private.discard_post(p_actor_id, p_project_id, p_reason, p_category);
end;
$$;

-- review_step(): as in P8-T15, except a decline at the Post step uses private.discard_post().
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
      perform private.discard_post(p_actor_id, proj.id, coalesce(note, 'Declined by the company'), 'other');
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
