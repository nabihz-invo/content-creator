-- P8-T19: a customer company's "request changes" on a finished post (post step) goes to the agent's
-- queue as a revise request (ADR-0016), with the comment (it includes the per-slide notes the CRM
-- adds as "Slide N (EN): …" lines). The session changes the pages, publishes again (the review starts
-- over) and finishes the request. Internal companies keep the owner's "sent back for changes" list
-- (feedback.mjs, CLAUDE.md §3a), so they are not queued twice.
create or replace function private.queue_post_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.content_projects;
begin
  if new.decision <> 'changes_requested' or new.step <> 'post' then
    return new;
  end if;
  select * into p from public.content_projects where id = new.project_id;
  if (select w.kind from public.workspaces w where w.id = p.workspace_id) <> 'customer' then
    return new;
  end if;
  insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by)
  values (p.workspace_id, p.brand_id, p.id, 'revise',
          jsonb_build_object('target', 'post', 'review_id', new.id, 'note', new.comment),
          'post-review:' || new.id, new.actor_id)
  on conflict (workspace_id, key) do nothing;
  return new;
end;
$$;
revoke all on function private.queue_post_changes() from public;
create trigger post_reviews_queue_changes after insert on public.post_reviews
  for each row execute function private.queue_post_changes();

-- P8-T19: finished pages may be saved on any post of a customer company (publish-html --project);
-- for internal companies the rule stays: only posts imported from a content plan (P5-T17).
create or replace function public.save_imported_media(p_project_id uuid, p_items jsonb, p_finished jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.content_projects;
  it jsonb;
  cur public.imported_media;
  lang text;
  live text;
  stored boolean;
  n_new integer := 0;
  n_replaced integer := 0;
  n_same integer := 0;
  n_link_only integer := 0;
begin
  select * into proj from public.content_projects where id = p_project_id for update;
  if proj.id is null then
    raise exception 'not_found: project not found' using errcode = 'P0001', hint = 'not_found';
  end if;
  -- P8-T19: a customer company's posts are made by the agent too (ideas, month plans, the company's own)
  if coalesce(proj.source_metadata ->> 'origin', '') <> 'content_plan_import'
     and (select w.kind from public.workspaces w where w.id = proj.workspace_id) <> 'customer' then
    raise exception 'validation_failed: finished media can only be attached to imported content'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' then
    raise exception 'validation_failed: items must be an array' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    lang := nullif(it ->> 'language', '');
    if it ->> 'storage_path' is not null and split_part(it ->> 'storage_path', '/', 1) <> proj.id::text then
      raise exception 'validation_failed: % must be stored under the project folder', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if it ->> 'html' is not null and (it ->> 'kind' <> 'html' or it ->> 'storage_path' is not null) then
      raise exception 'validation_failed: % : only an html page is stored as text, and not also as a file', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    -- a page's files must be files of this project's company and brand (P8-T08)
    if jsonb_typeof(it -> 'metadata' -> 'files') = 'array' and exists (
      select 1 from jsonb_array_elements_text(it -> 'metadata' -> 'files') x(fid)
      where not exists (
        select 1 from public.files f
        where f.id::text = x.fid and f.workspace_id = proj.workspace_id and f.brand_id = proj.brand_id
          and f.kind = 'asset' and f.status = 'ready')) then
      raise exception 'validation_failed: % uses a file that is not a ready file of this brand', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    stored := it ->> 'storage_path' is not null or it ->> 'html' is not null;
    live := private.imported_live_url(proj.source_metadata, lang);
    if not stored and live is null then
      raise exception 'validation_failed: % was not uploaded and its version has no live link', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;

    select * into cur from public.imported_media m
    where m.project_id = proj.id and coalesce(m.language, '') = coalesce(lang, '')
      and m.kind = it ->> 'kind' and coalesce(m.slide_index, 0) = coalesce((it ->> 'slide_index')::int, 0);

    -- same page, already stored the same way: nothing to do
    if cur.id is not null and cur.checksum = it ->> 'checksum'
       and (cur.html is not null) = (it ->> 'html' is not null) then
      n_same := n_same + 1;
      continue;
    end if;

    if cur.id is null then
      insert into public.imported_media (project_id, language, kind, slide_index, file_name, storage_path, html, mime_type,
        file_size, width, height, duration, checksum, metadata, live_url, released_at)
      values (proj.id, lang, it ->> 'kind', (it ->> 'slide_index')::int, it ->> 'file_name', it ->> 'storage_path',
        it ->> 'html', it ->> 'mime_type', (it ->> 'file_size')::bigint, (it ->> 'width')::int, (it ->> 'height')::int,
        (it ->> 'duration')::numeric, it ->> 'checksum', coalesce(it -> 'metadata', '{}'::jsonb),
        live, case when not stored then now() end);
      n_new := n_new + 1;
    else
      update public.imported_media set
        file_name = it ->> 'file_name', storage_path = it ->> 'storage_path', html = it ->> 'html',
        mime_type = it ->> 'mime_type',
        file_size = (it ->> 'file_size')::bigint, width = (it ->> 'width')::int, height = (it ->> 'height')::int,
        duration = (it ->> 'duration')::numeric, checksum = it ->> 'checksum',
        metadata = coalesce(it -> 'metadata', '{}'::jsonb), live_url = live,
        released_at = case when not stored then now() end
      where id = cur.id;
      n_replaced := n_replaced + 1;
    end if;
    if not stored then
      n_link_only := n_link_only + 1;
    end if;
  end loop;

  if p_finished is not null then
    update public.content_projects
    set source_metadata = source_metadata || jsonb_build_object('finished',
      coalesce(source_metadata -> 'finished', '{}'::jsonb) || p_finished)
    where id = proj.id;
  end if;
  if n_new + n_replaced > 0 then
    perform public.log_event(proj.id, 'imported_media.saved',
      jsonb_build_object('new', n_new, 'replaced', n_replaced, 'link_only', n_link_only), null);
  end if;
  return jsonb_build_object('project_id', proj.id, 'new', n_new, 'replaced', n_replaced,
    'unchanged', n_same, 'link_only', n_link_only);
end;
$$;


-- The same for the review of those pages (P5-T17/T26 rule, widened for customer companies).
create or replace function public.review_imported_post(
  p_actor_id uuid,
  p_project_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.content_projects;
  review jsonb;
begin
  proj := private.require_role(p_project_id, p_actor_id, array['admin', 'editor', 'reviewer']::public.member_role[]);
  if coalesce(proj.source_metadata ->> 'origin', '') <> 'content_plan_import'
     and (select w.kind from public.workspaces w where w.id = proj.workspace_id) <> 'customer' then
    raise exception 'validation_failed: only imported content is reviewed here' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'validation_failed: decision must be approved or changes_requested' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_decision = 'changes_requested' and length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'validation_failed: say what should change' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not exists (select 1 from public.imported_media where project_id = proj.id) then
    raise exception 'validation_failed: there are no finished files to review' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if proj.status not in ('new', 'ready_to_publish') then
    raise exception 'invalid_transition: this post is % and can no longer be reviewed', proj.status
      using errcode = 'P0001', hint = 'invalid_transition';
  end if;

  review := jsonb_build_object('status', p_decision, 'note', nullif(trim(coalesce(p_note, '')), ''),
    'by', p_actor_id, 'at', now(), 'downloaded', '{}'::jsonb);
  update public.content_projects
  set source_metadata = case when p_decision = 'approved' then source_metadata - 'client_review' else source_metadata end
                        || jsonb_build_object('review', review)
  where id = proj.id;
  if p_decision = 'approved' and proj.status = 'new' then
    perform public.transition_project(proj.id, 'ready_to_publish', p_actor_id,
      jsonb_build_object('imported_review', 'approved'), 'new');
  elsif p_decision = 'changes_requested' and proj.status = 'ready_to_publish' then
    perform public.transition_project(proj.id, 'new', p_actor_id,
      jsonb_build_object('imported_review', 'changes_requested'), 'ready_to_publish');
  end if;
  perform public.log_event(proj.id, 'imported_review.' || p_decision,
    jsonb_build_object('note', review -> 'note'), p_actor_id);
  return jsonb_build_object('project_id', proj.id, 'review', review);
end;
$$;

