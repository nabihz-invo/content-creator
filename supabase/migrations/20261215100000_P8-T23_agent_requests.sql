-- P8-T23 (ADR-0016): one request queue for the agent.
--
-- Every piece of work for a Claude session on the AIPHIN PC is a row in `agent_requests`: a company
-- asks for ideas or a plan, a note on an idea asks for a revision, a pipeline stage waits for a model
-- reply. The session (P8-T24, `scripts/agent/queue.mjs`) works through it oldest first, one company at
-- a time. It replaces `ai_requests` (the Claude Code relay, ADR-0011): a stage's model request is now
-- an `answer_stage` request. Idea notes (`idea_comments`) stay the comment record the CRM shows; each
-- open note also puts a `revise` request in the queue, and answering the note closes it.

create table public.agent_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  brand_id uuid references public.brands (id) on delete restrict,
  project_id uuid references public.content_projects (id) on delete cascade,
  job_id uuid references public.workflow_jobs (id) on delete cascade,
  kind text not null check (kind in (
    'generate_ideas',  -- ideas on a topic (P8-T17)
    'make_plan',       -- a month plan (P8-T32) or a post's plan
    'make_prompts',    -- picture / background prompts for a post (P8-T18)
    'make_audio',      -- voice-over / music (D4)
    'make_post',       -- the post's HTML pages
    'revise',          -- change something after a note or "request changes"
    'render_deliver',  -- render the approved post and deliver it (P8-T26)
    'answer_stage'     -- a pipeline stage waiting for a model reply (was ai_requests)
  )),
  status text not null default 'open' check (status in ('open', 'working', 'done', 'failed', 'cancelled')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 200000),
  result jsonb,
  error text check (error is null or length(error) <= 2000),
  -- idempotency: the same key in the same company is the same request (a retry never duplicates it)
  key text check (key is null or length(key) between 1 and 200),
  requested_by uuid references auth.users (id) on delete set null,
  locked_by text,
  lease_until timestamptz,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz,
  unique (workspace_id, key),
  check ((status in ('done', 'failed', 'cancelled')) = (done_at is not null)),
  check ((status = 'working') = (locked_by is not null)),
  check (kind <> 'answer_stage' or (job_id is not null and key is not null))
);
create index agent_requests_open on public.agent_requests (created_at) where status in ('open', 'working');
create index agent_requests_company on public.agent_requests (workspace_id, created_at desc);
create index agent_requests_project on public.agent_requests (project_id) where project_id is not null;
create index agent_requests_job on public.agent_requests (job_id) where job_id is not null;

create trigger agent_requests_updated_at before update on public.agent_requests
  for each row execute function private.set_updated_at();

-- The brand and the project must belong to the request's company (D11).
create or replace function private.agent_request_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.brand_id is not null
     and not exists (select 1 from public.brands b where b.id = new.brand_id and b.workspace_id = new.workspace_id) then
    raise exception 'forbidden: the brand belongs to another company' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if new.project_id is not null
     and not exists (select 1 from public.content_projects p where p.id = new.project_id and p.workspace_id = new.workspace_id) then
    raise exception 'forbidden: the post belongs to another company' using errcode = 'P0001', hint = 'forbidden';
  end if;
  return new;
end;
$$;
create trigger agent_requests_scope before insert or update of workspace_id, brand_id, project_id on public.agent_requests
  for each row execute function private.agent_request_scope();

-- Comments on a request: the team, the company and the agent talk about the work.
create table public.agent_request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.agent_requests (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete restrict,  -- always the request's
  author_id uuid references auth.users (id) on delete set null,
  author_kind text not null check (author_kind in ('team', 'company', 'agent')),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index agent_request_comments_request on public.agent_request_comments (request_id, created_at);

create or replace function private.agent_comment_company()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.workspace_id := (select r.workspace_id from public.agent_requests r where r.id = new.request_id);
  return new;
end;
$$;
create trigger agent_request_comments_company before insert or update on public.agent_request_comments
  for each row execute function private.agent_comment_company();

alter table public.agent_requests enable row level security;
alter table public.agent_request_comments enable row level security;
-- Company members (not client logins) see their company's requests; the platform admin goes through
-- admin functions like everywhere else (D11). A stage's model request holds prompts, not something to
-- show, so it stays out of the CRM.
create policy agent_requests_select on public.agent_requests for select to authenticated
  using (kind <> 'answer_stage' and private.is_member(workspace_id));
create policy agent_request_comments_select on public.agent_request_comments for select to authenticated
  using (private.is_member(workspace_id)
         and exists (select 1 from public.agent_requests r where r.id = request_id and r.kind <> 'answer_stage'));
revoke all on public.agent_requests, public.agent_request_comments from anon, authenticated;
grant select on public.agent_requests, public.agent_request_comments to authenticated;
grant select, insert, update on public.agent_requests, public.agent_request_comments to service_role;

-- Every request and its end are in the post's history when it is about a post.
create or replace function private.log_agent_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.project_id is null or new.kind = 'answer_stage' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform public.log_event(new.project_id, 'agent.requested',
      jsonb_build_object('request_id', new.id, 'kind', new.kind), new.requested_by);
  elsif new.status is distinct from old.status and new.status in ('done', 'failed', 'cancelled') then
    perform public.log_event(new.project_id, 'agent.' || new.status,
      jsonb_build_object('request_id', new.id, 'kind', new.kind, 'error', new.error));
  end if;
  return null;
end;
$$;
create trigger agent_requests_log after insert or update of status on public.agent_requests
  for each row execute function private.log_agent_request();

-- ---------------------------------------------------------------------------
-- From the CRM
-- ---------------------------------------------------------------------------
-- A company admin or editor asks for ideas, a plan or a revision; the platform admin can file any
-- kind except a stage's model request. New work needs an active plan (company_gate); asking for
-- ideas needs room under the idea cap (D5). The same p_key returns the existing request.
create or replace function public.agent_request_create(
  p_workspace_id uuid,
  p_kind text,
  p_payload jsonb default '{}'::jsonb,
  p_brand_id uuid default null,
  p_project_id uuid default null,
  p_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  admin boolean := coalesce(auth.role(), '') = 'service_role' or private.is_platform_admin(uid);
  v_id uuid;
  left_ideas int;
  want int;
begin
  if p_kind = 'answer_stage' or p_kind is null then
    raise exception 'validation_failed: this kind of request is made by the pipeline' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not admin then
    if not private.is_member(p_workspace_id, array['admin', 'editor']::public.member_role[]) then
      raise exception 'forbidden: only the company''s admins and editors ask for work' using errcode = 'P0001', hint = 'forbidden';
    end if;
    if p_kind not in ('generate_ideas', 'make_plan', 'revise') then
      raise exception 'forbidden: the team files % requests', p_kind using errcode = 'P0001', hint = 'forbidden';
    end if;
  end if;
  if p_key is not null then
    select id into v_id from public.agent_requests where workspace_id = p_workspace_id and key = p_key;
    if found then
      return v_id;
    end if;
  end if;
  if jsonb_typeof(coalesce(p_payload, '{}'::jsonb)) <> 'object' then
    raise exception 'validation_failed: the request details must be an object' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  perform private.company_gate(p_workspace_id);
  if p_kind = 'generate_ideas' then
    want := coalesce((p_payload ->> 'count')::int, 5);
    if want < 1 or want > 30 then
      raise exception 'validation_failed: ask for 1 to 30 ideas' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    left_ideas := (private.usage_summary(p_workspace_id) -> 'ideas' ->> 'left')::int;
    if left_ideas is not null and want > left_ideas then
      raise exception 'limit_reached: % ideas left this month', left_ideas using errcode = 'P0001', hint = 'limit_reached';
    end if;
  end if;

  insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by)
  values (p_workspace_id, p_brand_id, p_project_id, p_kind, coalesce(p_payload, '{}'::jsonb), p_key, uid)
  on conflict (workspace_id, key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.agent_requests where workspace_id = p_workspace_id and key = p_key;
  end if;
  return v_id;
end;
$$;

-- Cancel an open request: the person who asked, a company admin or the platform admin.
create or replace function public.agent_request_cancel(p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
  uid uuid := (select auth.uid());
begin
  select * into r from public.agent_requests where id = p_id and kind <> 'answer_stage' for update;
  if not found then
    raise exception 'not_found: request %', p_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if not (r.requested_by = uid and private.is_member(r.workspace_id)
          or private.is_member(r.workspace_id, array['admin']::public.member_role[])
          or private.is_platform_admin(uid)) then
    raise exception 'forbidden: you cannot cancel this request' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if r.status <> 'open' then
    raise exception 'invalid_transition: the request is % and can no longer be cancelled', r.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  update public.agent_requests
  set status = 'cancelled', done_at = now(), error = left(nullif(trim(coalesce(p_reason, '')), ''), 2000)
  where id = r.id;
end;
$$;

-- Comment on a request (company members and the platform admin).
create or replace function public.agent_request_comment(p_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
  uid uuid := (select auth.uid());
  v_kind text;
  v_id uuid;
begin
  select * into r from public.agent_requests where id = p_id and kind <> 'answer_stage';
  if not found then
    raise exception 'not_found: request %', p_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if private.is_platform_admin(uid) then
    v_kind := 'team';
  elsif private.is_member(r.workspace_id) then
    v_kind := case when (select w.kind from public.workspaces w where w.id = r.workspace_id) = 'internal' then 'team' else 'company' end;
  else
    raise exception 'forbidden: not your company''s request' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 or length(p_body) > 4000 then
    raise exception 'validation_failed: write 1 to 4000 characters' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  insert into public.agent_request_comments (request_id, workspace_id, author_id, author_kind, body)
  values (r.id, r.workspace_id, uid, v_kind, trim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- For the agent (service role only)
-- ---------------------------------------------------------------------------
-- The oldest open request, one company at a time: while this worker holds work for a company it
-- only gets more from that company; p_workspace_id narrows it to one company, p_kinds to some kinds.
-- A request left `working` past its lease (the PC slept, the session ended) is taken again.
create or replace function public.agent_claim(
  p_worker text,
  p_workspace_id uuid default null,
  p_kinds text[] default null,
  p_lease_minutes integer default 30
)
returns setof public.agent_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  held uuid;
begin
  if coalesce(trim(p_worker), '') = '' then
    raise exception 'validation_failed: worker name required' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  select workspace_id into held from public.agent_requests
    where status = 'working' and locked_by = p_worker and lease_until > now()
    order by updated_at desc limit 1;
  if held is not null and p_workspace_id is not null and held <> p_workspace_id then
    raise exception 'forbidden: finish this worker''s requests for the other company first' using errcode = 'P0001', hint = 'forbidden';
  end if;
  return query
  update public.agent_requests r
  set status = 'working', locked_by = p_worker, attempts = r.attempts + 1,
      lease_until = now() + make_interval(mins => greatest(1, least(p_lease_minutes, 240)))
  where r.id = (
    select id from public.agent_requests x
    where (x.status = 'open' or (x.status = 'working' and x.lease_until < now()))
      and x.workspace_id = coalesce(p_workspace_id, held, x.workspace_id)
      and (p_kinds is null or x.kind = any (p_kinds))
    order by x.created_at
    limit 1
    for update skip locked)
  returning r.*;
end;
$$;

-- Finish a request with its result. A stage's model reply wakes the parked job so the stage replays.
create or replace function public.agent_done(p_id uuid, p_worker text, p_result jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
begin
  update public.agent_requests
  set status = 'done', result = coalesce(p_result, '{}'::jsonb), error = null, done_at = now(),
      locked_by = null, lease_until = null
  where id = p_id and status = 'working' and locked_by = p_worker
  returning * into r;
  if not found then
    raise exception 'invalid_transition: request % is not being worked on by %', p_id, p_worker using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if r.job_id is not null then
    update public.workflow_jobs set next_run_at = now() where id = r.job_id and status = 'queued';
  end if;
end;
$$;

-- Give up on a request (p_retry: put it back in the queue instead, e.g. the session ran out of time).
create or replace function public.agent_fail(p_id uuid, p_worker text, p_error text, p_retry boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
begin
  if p_retry then
    update public.agent_requests
    set status = 'open', locked_by = null, lease_until = null, error = left(p_error, 2000)
    where id = p_id and status = 'working' and locked_by = p_worker
    returning * into r;
  else
    update public.agent_requests
    set status = 'failed', error = left(coalesce(p_error, 'failed'), 2000), done_at = now(),
        locked_by = null, lease_until = null
    where id = p_id and status = 'working' and locked_by = p_worker
    returning * into r;
  end if;
  if not found then
    raise exception 'invalid_transition: request % is not being worked on by %', p_id, p_worker using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if not p_retry and r.job_id is not null then
    update public.workflow_jobs set next_run_at = now() where id = r.job_id and status = 'queued';
  end if;
end;
$$;

-- The agent's note on a request (what it did, a question for the company).
create or replace function public.agent_comment(p_id uuid, p_body text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.agent_request_comments (request_id, workspace_id, author_kind, body)
  select r.id, r.workspace_id, 'agent', trim(p_body) from public.agent_requests r where r.id = p_id
  returning id;
$$;

revoke all on function private.agent_request_scope() from public;
revoke all on function private.agent_comment_company() from public;
revoke all on function private.log_agent_request() from public;
revoke all on function public.agent_request_create(uuid, text, jsonb, uuid, uuid, text) from public, anon;
revoke all on function public.agent_request_cancel(uuid, text) from public, anon;
revoke all on function public.agent_request_comment(uuid, text) from public, anon;
grant execute on function public.agent_request_create(uuid, text, jsonb, uuid, uuid, text) to authenticated, service_role;
grant execute on function public.agent_request_cancel(uuid, text) to authenticated, service_role;
grant execute on function public.agent_request_comment(uuid, text) to authenticated, service_role;
revoke all on function public.agent_claim(text, uuid, text[], integer) from public, anon, authenticated;
revoke all on function public.agent_done(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.agent_fail(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.agent_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.agent_claim(text, uuid, text[], integer) to service_role;
grant execute on function public.agent_done(uuid, text, jsonb) to service_role;
grant execute on function public.agent_fail(uuid, text, text, boolean) to service_role;
grant execute on function public.agent_comment(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Idea notes put a `revise` request in the queue; answering the note closes it
-- ---------------------------------------------------------------------------
create or replace function private.queue_idea_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.content_projects;
begin
  select * into p from public.content_projects where id = new.project_id;
  insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by)
  values (p.workspace_id, p.brand_id, p.id, 'revise',
          jsonb_build_object('target', 'idea', 'comment_id', new.id, 'note', new.body),
          'idea-comment:' || new.id, new.author_id)
  on conflict (workspace_id, key) do nothing;
  return null;
end;
$$;
create trigger idea_comments_queue after insert on public.idea_comments
  for each row when (new.status = 'open') execute function private.queue_idea_comment();

create or replace function private.close_idea_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.agent_requests r
  set status = 'done', done_at = now(), locked_by = null, lease_until = null,
      result = jsonb_build_object('response', new.response)
  where r.workspace_id = (select p.workspace_id from public.content_projects p where p.id = new.project_id)
    and r.key = 'idea-comment:' || new.id
    and r.status in ('open', 'working');
  return null;
end;
$$;
create trigger idea_comments_close after update of status on public.idea_comments
  for each row when (new.status = 'addressed' and old.status = 'open') execute function private.close_idea_request();
revoke all on function private.queue_idea_comment() from public;
revoke all on function private.close_idea_request() from public;

-- Notes still open today go in the queue too.
insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by, created_at)
select p.workspace_id, p.brand_id, p.id, 'revise',
       jsonb_build_object('target', 'idea', 'comment_id', c.id, 'note', c.body),
       'idea-comment:' || c.id, c.author_id, c.created_at
from public.idea_comments c join public.content_projects p on p.id = c.project_id
where c.status = 'open'
on conflict (workspace_id, key) do nothing;

-- ---------------------------------------------------------------------------
-- The relay's requests move into the queue
-- ---------------------------------------------------------------------------
-- Open model requests become answer_stage requests (none are open on the hosted database today).
insert into public.agent_requests (workspace_id, project_id, job_id, kind, payload, key, created_at)
select p.workspace_id, j.project_id, a.job_id, 'answer_stage',
       jsonb_build_object('stage', a.stage, 'params', a.params), a.key, a.created_at
from public.ai_requests a
join public.workflow_jobs j on j.id = a.job_id
join public.content_projects p on p.id = j.project_id
where a.status in ('pending', 'running')
on conflict (workspace_id, key) do nothing;

drop function public.claim_ai_request(text);
drop function public.finish_ai_request(uuid, jsonb, text);
drop table public.ai_requests;
