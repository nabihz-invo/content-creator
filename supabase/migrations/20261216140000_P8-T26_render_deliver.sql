-- P8-T26: render and deliver a customer company's approved post.
--
-- 1. The company approves the finished post (post step) → a render_deliver request in the agent queue
--    (one per approval). Internal companies keep the owner's render-approved flow (CLAUDE.md §3d).
-- 2. scripts/agent/deliver.mjs (run by the agent tick, no Claude session) renders the approved pages /
--    reels on the owner's computer, uploads the finished files per language and a zip of the post to
--    R2 (files kind 'delivery'), then calls delivery_complete.
-- 3. delivery_complete consumes one unit per language (deliver_post, D5) and records the delivery
--    against the approval it delivers. Only then is the post "Ready" for the company (until then it
--    shows "we're preparing your files"), and the "post ready" email goes out (P8-T22).

-- ---------------------------------------------------------------------------
-- The company's step state: an approved customer post is Ready once its files are delivered
-- ---------------------------------------------------------------------------
create or replace function private.delivered_for_review(p public.content_projects)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p.source_metadata -> 'delivery' ->> 'review_at' is not null
     and p.source_metadata -> 'delivery' ->> 'review_at' = p.source_metadata -> 'review' ->> 'at';
$$;
revoke all on function private.delivered_for_review(public.content_projects) from public;
grant execute on function private.delivered_for_review(public.content_projects) to authenticated, service_role;

create or replace function public.post_step_state(p public.content_projects)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p.status = 'cancelled' then 'stopped'
    -- P8-T26: a customer company's approved post is Ready when its finished files are delivered
    when p.status = 'ready_to_publish'
         and exists (select 1 from public.workspaces w where w.id = p.workspace_id and w.kind = 'customer')
         and not private.delivered_for_review(p) then 'working'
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

-- A new review (pages published again, approved again) needs a new delivery: the old record goes.
create or replace function private.clear_stale_delivery()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source_metadata ? 'delivery'
     and (new.source_metadata -> 'review') is distinct from (old.source_metadata -> 'review')
     and (new.source_metadata -> 'delivery') is not distinct from (old.source_metadata -> 'delivery') then
    new.source_metadata := new.source_metadata - 'delivery';
  end if;
  return new;
end;
$$;
revoke all on function private.clear_stale_delivery() from public;
create trigger content_projects_clear_stale_delivery before update of source_metadata on public.content_projects
  for each row execute function private.clear_stale_delivery();

-- ---------------------------------------------------------------------------
-- The approval files the render_deliver request
-- ---------------------------------------------------------------------------
create or replace function private.queue_post_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.content_projects;
begin
  if new.decision <> 'approved' or new.step <> 'post' then
    return new;
  end if;
  select * into p from public.content_projects where id = new.project_id;
  if (select w.kind from public.workspaces w where w.id = p.workspace_id) <> 'customer' then
    return new;
  end if;
  insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by)
  values (p.workspace_id, p.brand_id, p.id, 'render_deliver',
          jsonb_build_object('review_id', new.id), 'deliver:' || new.id, new.actor_id)
  on conflict (workspace_id, key) do nothing;
  return new;
end;
$$;
revoke all on function private.queue_post_delivery() from public;
create trigger post_reviews_queue_delivery after insert on public.post_reviews
  for each row execute function private.queue_post_delivery();

-- ---------------------------------------------------------------------------
-- The delivery is done (service role: deliver.mjs)
-- ---------------------------------------------------------------------------
create or replace function public.delivery_complete(p_request_id uuid, p_languages text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
  p public.content_projects;
  l text;
  langs text[];
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden: service role only' using errcode = 'P0001', hint = 'forbidden';
  end if;
  select * into r from public.agent_requests where id = p_request_id;
  if r.id is null or r.kind <> 'render_deliver' or r.status <> 'working' then
    raise exception 'invalid_transition: % is not a render_deliver request being worked on', p_request_id
      using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  select * into p from public.content_projects where id = r.project_id for update;
  if p.status <> 'ready_to_publish' or coalesce(p.source_metadata -> 'review' ->> 'status', '') <> 'approved' then
    raise exception 'invalid_transition: the post is not approved (it is %)', p.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  select array_agg(distinct x order by x) into langs from unnest(p_languages) x where x in ('en', 'ar');
  if coalesce(cardinality(langs), 0) = 0 then
    raise exception 'validation_failed: no language delivered' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  foreach l in array langs loop
    if not exists (select 1 from public.files f where f.project_id = p.id and f.kind = 'delivery'
                   and f.status = 'ready' and f.language = l) then
      raise exception 'validation_failed: no finished % file was uploaded', l using errcode = 'P0001', hint = 'validation_failed';
    end if;
    perform public.deliver_post(p.id, l);
  end loop;
  update public.content_projects
  set source_metadata = source_metadata || jsonb_build_object('delivery', jsonb_build_object(
        'at', now(), 'languages', to_jsonb(langs), 'request_id', r.id,
        'review_at', source_metadata -> 'review' ->> 'at'))
  where id = p.id;
  perform public.log_event(p.id, 'delivery.complete', jsonb_build_object('languages', to_jsonb(langs), 'request_id', r.id), null);
  return jsonb_build_object('project_id', p.id, 'languages', to_jsonb(langs));
end;
$$;
revoke all on function public.delivery_complete(uuid, text[]) from public, anon, authenticated;
grant execute on function public.delivery_complete(uuid, text[]) to service_role;
