-- P8-T32: one plan per brand per month.
--   * The company (admin/editor) or the team asks with an agent request of kind 'make_month_plan'
--     (payload: month, the company's note; the team's note when the platform admin files it).
--   * The Claude session writes the plan: dated posts (format, language, topic, key message) and the
--     pictures / audio each needs with prompts (new, or reused from the brand's library). It is saved
--     as a version of month_plans with its month_plan_items (month_plan_save, service role).
--   * The company approves the whole plan or post by post, declines posts, or asks for changes on a
--     post or the plan. "Request changes" closes the version and files a new make_month_plan request
--     with the comments, so the session writes the next version.
--   * An approved post becomes an idea (create_project, status new) and uses the idea cap (P8-T11).
--     Approving the whole plan checks that enough ideas are left first, so it is all or nothing.

alter table public.agent_requests drop constraint agent_requests_kind_check;
alter table public.agent_requests add constraint agent_requests_kind_check check (kind in (
  'generate_ideas', 'make_plan', 'make_prompts', 'make_audio', 'make_post', 'revise', 'render_deliver',
  'answer_stage', 'analyse_social', 'make_month_plan'));
alter table public.agent_requests add constraint agent_requests_month_plan_brand
  check (kind <> 'make_month_plan' or brand_id is not null);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.month_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brand_id uuid not null references public.brands (id) on delete cascade,
  request_id uuid references public.agent_requests (id) on delete set null,
  month date not null check (extract(day from month) = 1),
  version int not null check (version >= 1),
  -- in_review → approved (every post decided) | changes_requested (a new version follows) | superseded
  status text not null default 'in_review'
    check (status in ('in_review', 'approved', 'changes_requested', 'superseded')),
  summary text check (summary is null or length(summary) <= 4000),
  company_note text check (company_note is null or length(company_note) <= 4000),
  team_note text check (team_note is null or length(team_note) <= 4000),
  change_comment text check (change_comment is null or length(change_comment) <= 4000),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (brand_id, month, version)
);
create index month_plans_brand_idx on public.month_plans (brand_id, month desc, version desc);
create trigger month_plans_scope before insert or update on public.month_plans
  for each row execute function private.same_company_brand();

create table public.month_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.month_plans (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  position int not null check (position >= 1),
  post_date date not null,
  format text not null check (format in ('image', 'carousel', 'reel', 'story')),
  language text check (language is null or language in ('en', 'ar')), -- null: English and Arabic
  topic text not null check (length(topic) between 1 and 300),
  key_message text not null check (length(key_message) between 1 and 1000),
  notes text check (notes is null or length(notes) <= 2000),
  -- [{kind: image|background|music|voice|other, shows, prompt?, code?, reuse: bool}]
  assets jsonb not null default '[]' check (jsonb_typeof(assets) = 'array'),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'change_requested')),
  comment text check (comment is null or length(comment) <= 2000),
  project_id uuid references public.content_projects (id) on delete set null,
  from_item uuid references public.month_plan_items (id) on delete set null,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  unique (plan_id, position)
);
create index month_plan_items_plan_idx on public.month_plan_items (plan_id, position);

create or replace function private.month_plan_item_company()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select p.workspace_id into new.workspace_id from public.month_plans p where p.id = new.plan_id;
  return new;
end;
$$;
create trigger month_plan_items_company before insert or update of plan_id on public.month_plan_items
  for each row execute function private.month_plan_item_company();

alter table public.month_plans enable row level security;
alter table public.month_plan_items enable row level security;
revoke all on public.month_plans, public.month_plan_items from anon, authenticated;
grant select on public.month_plans, public.month_plan_items to authenticated;
grant select, insert, update, delete on public.month_plans, public.month_plan_items to service_role;
create policy month_plans_select on public.month_plans for select to authenticated
  using (private.has_brand_access(workspace_id, brand_id, null));
create policy month_plan_items_select on public.month_plan_items for select to authenticated
  using (exists (select 1 from public.month_plans p where p.id = plan_id
                 and private.has_brand_access(p.workspace_id, p.brand_id, null)));

-- ---------------------------------------------------------------------------
-- Asking: agent_request_create + make_month_plan
-- ---------------------------------------------------------------------------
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
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  rule text;
  since timestamptz;
  v_month date;
begin
  if p_kind = 'answer_stage' or p_kind is null then
    raise exception 'validation_failed: this kind of request is made by the pipeline' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not admin then
    if not private.is_member(p_workspace_id, array['admin', 'editor']::public.member_role[]) then
      raise exception 'forbidden: only the company''s admins and editors ask for work' using errcode = 'P0001', hint = 'forbidden';
    end if;
    if p_kind not in ('generate_ideas', 'make_plan', 'revise', 'analyse_social', 'make_month_plan') then
      raise exception 'forbidden: the team files % requests', p_kind using errcode = 'P0001', hint = 'forbidden';
    end if;
  end if;
  if p_key is not null then
    select id into v_id from public.agent_requests where workspace_id = p_workspace_id and key = p_key;
    if found then
      return v_id;
    end if;
  end if;
  if jsonb_typeof(v_payload) <> 'object' then
    raise exception 'validation_failed: the request details must be an object' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  perform private.company_gate(p_workspace_id);
  if p_kind = 'generate_ideas' then
    want := coalesce((v_payload ->> 'count')::int, 5);
    if want < 1 or want > 30 then
      raise exception 'validation_failed: ask for 1 to 30 ideas' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    left_ideas := (private.usage_summary(p_workspace_id) -> 'ideas' ->> 'left')::int;
    if left_ideas is not null and want > left_ideas then
      raise exception 'limit_reached: % ideas left this month', left_ideas using errcode = 'P0001', hint = 'limit_reached';
    end if;
  end if;

  if p_kind in ('analyse_social', 'make_month_plan') then
    if p_brand_id is null or not exists (select 1 from public.brands b where b.id = p_brand_id
                                         and b.workspace_id = p_workspace_id and b.archived_at is null) then
      raise exception 'validation_failed: choose one of the company''s brands' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if not admin and not private.has_brand_access(p_workspace_id, p_brand_id, array['admin', 'editor']::public.member_role[]) then
      raise exception 'forbidden: you don''t work on this brand' using errcode = 'P0001', hint = 'forbidden';
    end if;
  end if;

  if p_kind = 'analyse_social' then
    rule := private.social_analysis_rule(p_workspace_id);
    if not admin then
      if exists (select 1 from public.agent_requests r where r.brand_id = p_brand_id and r.kind = 'analyse_social'
                 and r.status in ('open', 'working')) then
        raise exception 'conflict: an analysis of this brand is already on its way' using errcode = 'P0001', hint = 'conflict';
      end if;
      if rule = 'none' then
        raise exception 'plan_required: the plan has no social media analysis' using errcode = 'P0001', hint = 'plan_required';
      elsif rule = 'once' and exists (select 1 from public.agent_requests r where r.brand_id = p_brand_id
                                      and r.kind = 'analyse_social' and r.status = 'done') then
        raise exception 'limit_reached: the plan has one analysis, at the start' using errcode = 'P0001', hint = 'limit_reached';
      elsif rule in ('monthly', 'monthly_competitors') and exists (
              select 1 from public.agent_requests r where r.brand_id = p_brand_id and r.kind = 'analyse_social'
              and r.status = 'done' and r.created_at >= date_trunc('month', now())) then
        raise exception 'limit_reached: one analysis a month; the next one from %',
          to_char(date_trunc('month', now()) + interval '1 month', 'YYYY-MM-DD') using errcode = 'P0001', hint = 'limit_reached';
      end if;
    end if;
    if not exists (select 1 from public.brand_social_links l where l.brand_id = p_brand_id and not l.competitor) then
      raise exception 'validation_failed: add the brand''s own pages first' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    select max(r.created_at) into since from public.agent_requests r
      where r.brand_id = p_brand_id and r.kind = 'analyse_social' and r.status = 'done';
    v_payload := jsonb_build_object(
      'note', left(coalesce(v_payload ->> 'note', ''), 2000),
      'period', to_char(date_trunc('month', now()), 'YYYY-MM-DD'),
      'competitors', rule = 'monthly_competitors',
      'links', coalesce((select jsonb_agg(jsonb_build_object('platform', l.platform, 'url', l.url, 'label', l.label,
                                                              'competitor', l.competitor) order by l.competitor, l.created_at)
                         from public.brand_social_links l
                         where l.brand_id = p_brand_id and (not l.competitor or rule = 'monthly_competitors')), '[]'),
      'file_ids', coalesce((select jsonb_agg(f.id order by f.created_at)
                            from (select f.id, f.created_at from public.files f
                                  where f.brand_id = p_brand_id and f.kind = 'report' and f.status = 'ready'
                                    and (since is null or f.created_at > since)
                                  order by f.created_at desc limit 50) f), '[]'));
  end if;

  if p_kind = 'make_month_plan' then
    begin
      v_month := date_trunc('month', (v_payload ->> 'month')::date)::date;
    exception when others then
      v_month := null;
    end;
    if v_month is null or v_month < date_trunc('month', now())::date
       or v_month > (date_trunc('month', now()) + interval '3 months')::date then
      raise exception 'validation_failed: choose this month or one of the next three' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if exists (select 1 from public.agent_requests r where r.brand_id = p_brand_id and r.kind = 'make_month_plan'
               and r.status in ('open', 'working') and r.payload ->> 'month' = v_month::text) then
      raise exception 'conflict: the plan for this month is already being written' using errcode = 'P0001', hint = 'conflict';
    end if;
    if not admin and exists (select 1 from public.month_plans p where p.brand_id = p_brand_id and p.month = v_month
                             and p.status in ('in_review', 'approved')) then
      raise exception 'conflict: this month already has a plan; ask for changes on it instead' using errcode = 'P0001', hint = 'conflict';
    end if;
    -- the database builds the payload: notes by who wrote them, and the version it revises
    v_payload := jsonb_strip_nulls(jsonb_build_object(
      'month', v_month::text,
      'company_note', case when not admin then nullif(left(coalesce(v_payload ->> 'note', ''), 4000), '')
                           else nullif(left(coalesce(v_payload ->> 'company_note', ''), 4000), '') end,
      'team_note', case when admin then nullif(left(coalesce(v_payload ->> 'team_note', v_payload ->> 'note', ''), 4000), '') end,
      'revise_of', case when admin then v_payload -> 'revise_of' end));
  end if;

  insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by)
  values (p_workspace_id, p_brand_id, p_project_id, p_kind, v_payload, p_key, uid)
  on conflict (workspace_id, key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.agent_requests where workspace_id = p_workspace_id and key = p_key;
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- The agent saves a version (service role)
-- p_plan: {summary, items: [{post_date, format, language?, topic, key_message, notes?, assets?, from_item?}]}
-- ---------------------------------------------------------------------------
create or replace function public.month_plan_save(p_request_id uuid, p_plan jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
  v_month date;
  v_id uuid;
  it jsonb;
  pos int := 0;
  old public.month_plan_items;
  d date;
begin
  select * into r from public.agent_requests where id = p_request_id for update;
  if r.id is null or r.kind <> 'make_month_plan' then
    raise exception 'not_found: month plan request %', p_request_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if r.status <> 'working' then
    raise exception 'invalid_transition: the request is %; claim it first', r.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if jsonb_typeof(p_plan -> 'items') <> 'array' or jsonb_array_length(p_plan -> 'items') not between 1 and 60 then
    raise exception 'validation_failed: a plan has 1 to 60 posts' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  v_month := (r.payload ->> 'month')::date;

  -- the version under review (if any) is replaced
  update public.month_plans set status = 'superseded'
  where brand_id = r.brand_id and month = v_month and status = 'in_review';

  insert into public.month_plans (workspace_id, brand_id, request_id, month, version, summary, company_note, team_note)
  values (r.workspace_id, r.brand_id, r.id, v_month,
          coalesce((select max(p.version) from public.month_plans p where p.brand_id = r.brand_id and p.month = v_month), 0) + 1,
          nullif(left(trim(coalesce(p_plan ->> 'summary', '')), 4000), ''),
          r.payload ->> 'company_note', r.payload ->> 'team_note')
  returning id into v_id;

  for it in select * from jsonb_array_elements(p_plan -> 'items') loop
    pos := pos + 1;
    d := (it ->> 'post_date')::date;
    if d is null or date_trunc('month', d)::date <> v_month then
      raise exception 'validation_failed: post % is not dated in %', pos, to_char(v_month, 'YYYY-MM')
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if jsonb_typeof(coalesce(it -> 'assets', '[]')) <> 'array' then
      raise exception 'validation_failed: post % assets must be a list', pos using errcode = 'P0001', hint = 'validation_failed';
    end if;
    old := null;
    if it ->> 'from_item' is not null then
      select i.* into old from public.month_plan_items i join public.month_plans p on p.id = i.plan_id
      where i.id = (it ->> 'from_item')::uuid and p.brand_id = r.brand_id and p.month = v_month;
    end if;
    -- a post already approved (an idea exists) keeps its decision and its idea
    insert into public.month_plan_items (plan_id, position, post_date, format, language, topic, key_message, notes,
                                         assets, status, project_id, from_item, decided_by, decided_at)
    values (v_id, pos, d, it ->> 'format', nullif(it ->> 'language', ''), trim(it ->> 'topic'),
            trim(it ->> 'key_message'), nullif(trim(coalesce(it ->> 'notes', '')), ''), coalesce(it -> 'assets', '[]'),
            case when old.status = 'approved' then 'approved' else 'pending' end,
            case when old.status = 'approved' then old.project_id end, old.id,
            case when old.status = 'approved' then old.decided_by end,
            case when old.status = 'approved' then old.decided_at end);
  end loop;
  perform private.month_plan_settle(v_id);
  return v_id;
end;
$$;

-- When no post is pending or waiting for a change any more, the version is approved.
create or replace function private.month_plan_settle(p_plan_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.month_plans p set status = 'approved', decided_at = coalesce(p.decided_at, now())
  where p.id = p_plan_id and p.status = 'in_review'
    and not exists (select 1 from public.month_plan_items i where i.plan_id = p.id and i.status in ('pending', 'change_requested'))
    and exists (select 1 from public.month_plan_items i where i.plan_id = p.id and i.status = 'approved');
$$;

-- ---------------------------------------------------------------------------
-- The company decides
-- ---------------------------------------------------------------------------
create or replace function private.month_plan_reviewer(p public.month_plans)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if p.id is null or not private.has_brand_access(p.workspace_id, p.brand_id, array['admin', 'editor']::public.member_role[]) then
    raise exception 'forbidden: only the company''s admins and editors decide on the plan' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if p.status <> 'in_review' then
    raise exception 'invalid_transition: this version is %', p.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  return uid;
end;
$$;

-- An approved post becomes an idea (status new) for the brand; the idea cap applies.
create or replace function private.month_plan_item_to_idea(i public.month_plan_items, p public.month_plans, p_actor uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  res jsonb;
  pid uuid;
  ctype text := case i.format when 'image' then 'static' when 'carousel' then 'carousel' else 'video' end;
begin
  res := public.create_project(
    p.workspace_id, p_actor,
    jsonb_build_object(
      'title', left(i.topic, 200),
      'original_idea', i.key_message || coalesce(E'\n\n' || i.notes, ''),
      'brand_id', p.brand_id,
      'input_source', 'manual',
      'content_type', ctype,
      'language', i.language,
      'source_metadata', jsonb_build_object('origin', 'month_plan', 'month_plan_id', p.id, 'item_id', i.id,
                                            'format', i.format, 'preferred_date', i.post_date, 'assets', i.assets)),
    encode(sha256(convert_to(i.topic || E'\n' || i.key_message || E'\n' || i.post_date::text, 'UTF8')), 'hex'),
    true, 'month-plan-item:' || coalesce(i.from_item, i.id)::text, false);
  pid := (res ->> 'project_id')::uuid;
  update public.content_projects set post_format = i.format where id = pid and post_format is null;
  return pid;
end;
$$;

-- p_decision: approve | decline | change (a comment for the next version)
create or replace function public.month_plan_item_review(p_item_id uuid, p_decision text, p_comment text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.month_plan_items;
  p public.month_plans;
  uid uuid;
  note text := nullif(left(trim(coalesce(p_comment, '')), 2000), '');
begin
  select * into i from public.month_plan_items where id = p_item_id for update;
  select * into p from public.month_plans where id = i.plan_id for update;
  uid := private.month_plan_reviewer(p);
  if i.status = 'approved' then
    raise exception 'invalid_transition: this post is already an idea' using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if p_decision = 'approve' then
    i.project_id := private.month_plan_item_to_idea(i, p, uid);
    update public.month_plan_items set status = 'approved', comment = note, project_id = i.project_id,
      decided_by = uid, decided_at = now() where id = i.id;
  elsif p_decision = 'decline' then
    update public.month_plan_items set status = 'declined', comment = note, decided_by = uid, decided_at = now() where id = i.id;
  elsif p_decision = 'change' then
    if note is null then
      raise exception 'validation_failed: say what to change' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    update public.month_plan_items set status = 'change_requested', comment = note, decided_by = uid, decided_at = now() where id = i.id;
  else
    raise exception 'validation_failed: approve, decline or change' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  perform private.month_plan_settle(p.id);
  return jsonb_build_object('item_id', i.id, 'status', (select status from public.month_plan_items where id = i.id),
                            'project_id', i.project_id);
end;
$$;

-- p_decision: approve (every pending post becomes an idea; all or nothing) | request_changes (closes the
-- version and asks for the next one with the comment and the posts' change notes)
create or replace function public.month_plan_review(p_plan_id uuid, p_decision text, p_comment text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.month_plans;
  uid uuid;
  i public.month_plan_items;
  want int;
  left_ideas int;
  note text := nullif(left(trim(coalesce(p_comment, '')), 4000), '');
  req uuid;
begin
  select * into p from public.month_plans where id = p_plan_id for update;
  uid := private.month_plan_reviewer(p);
  if p_decision = 'approve' then
    select count(*) into want from public.month_plan_items where plan_id = p.id and status in ('pending', 'change_requested');
    left_ideas := (private.usage_summary(p.workspace_id) -> 'ideas' ->> 'left')::int;
    if left_ideas is not null and want > left_ideas then
      raise exception 'limit_reached: % posts to approve but % ideas left this month; approve them one by one', want, left_ideas
        using errcode = 'P0001', hint = 'limit_reached';
    end if;
    for i in select * from public.month_plan_items where plan_id = p.id and status in ('pending', 'change_requested')
             order by position for update loop
      update public.month_plan_items set status = 'approved', project_id = private.month_plan_item_to_idea(i, p, uid),
        decided_by = uid, decided_at = now() where id = i.id;
    end loop;
    update public.month_plans set status = 'approved', decided_by = uid, decided_at = now(), change_comment = note where id = p.id;
  elsif p_decision = 'request_changes' then
    if note is null and not exists (select 1 from public.month_plan_items where plan_id = p.id and status = 'change_requested') then
      raise exception 'validation_failed: say what to change' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    update public.month_plans set status = 'changes_requested', decided_by = uid, decided_at = now(), change_comment = note
    where id = p.id;
    insert into public.agent_requests (workspace_id, brand_id, kind, payload, key, requested_by)
    values (p.workspace_id, p.brand_id, 'make_month_plan',
            jsonb_strip_nulls(jsonb_build_object('month', p.month::text, 'revise_of', p.id, 'company_note', note,
                                                 'team_note', p.team_note)),
            'month-plan-changes:' || p.id, uid)
    on conflict (workspace_id, key) do nothing
    returning id into req;
  else
    raise exception 'validation_failed: approve or request_changes' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  return jsonb_build_object('plan_id', p.id, 'status', (select status from public.month_plans where id = p.id), 'request_id', req);
end;
$$;

revoke all on function private.month_plan_item_company() from public;
revoke all on function private.month_plan_settle(uuid) from public;
revoke all on function private.month_plan_reviewer(public.month_plans) from public;
revoke all on function private.month_plan_item_to_idea(public.month_plan_items, public.month_plans, uuid) from public;
revoke all on function public.month_plan_save(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.month_plan_item_review(uuid, text, text) from public, anon;
revoke all on function public.month_plan_review(uuid, text, text) from public, anon;
grant execute on function public.month_plan_save(uuid, jsonb) to service_role;
grant execute on function public.month_plan_item_review(uuid, text, text) to authenticated, service_role;
grant execute on function public.month_plan_review(uuid, text, text) to authenticated, service_role;
