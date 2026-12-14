-- P8-T31: social media analysis per brand.
--   * A brand lists its own pages and (Pro) its competitors' pages: brand_social_links.
--   * The company uploads screenshots and insights exports (e.g. Meta Business Suite) as R2 files of
--     the new kind 'report' (images, PDF, CSV, XLSX).
--   * It asks for an analysis: an agent request of kind 'analyse_social'. The plan says how often:
--     plans.social_analysis = none | once (Starter: once at the start) | monthly (Growth) |
--     monthly_competitors (Pro: monthly, competitors included). The request carries the links and the
--     files uploaded since the last analysis.
--   * The Claude session writes the report as one HTML page; it is saved as text in social_reports
--     (pictures are page files on R2, like posts, P8-T05). The company reads it and comments on the
--     request (agent_request_comments).

-- ---------------------------------------------------------------------------
-- Plans: how often a company may ask for an analysis
-- ---------------------------------------------------------------------------
alter table public.plans add column social_analysis text not null default 'monthly'
  check (social_analysis in ('none', 'once', 'monthly', 'monthly_competitors'));
update public.plans set social_analysis = case code
  when 'starter' then 'once' when 'growth' then 'monthly' else 'monthly_competitors' end;

create or replace function private.plan_snapshot(p public.plans)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'code', p.code, 'name', p.name, 'price', p.price, 'currency', p.currency, 'period', p.period,
    'unlimited', p.unlimited, 'quotas', p.quotas, 'revision_rounds', p.revision_rounds,
    'max_brands', p.max_brands, 'max_seats', p.max_seats, 'languages', to_jsonb(p.languages),
    'storage_mb', p.storage_mb, 'social_analysis', p.social_analysis);
$$;

-- Periods assigned before this change: freeze the plan's value now.
update public.subscriptions s set plan_snapshot = s.plan_snapshot || jsonb_build_object('social_analysis', p.social_analysis)
from public.plans p where p.id = s.plan_id and not s.plan_snapshot ? 'social_analysis';

create or replace function public.admin_save_plan(p_plan jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  bad text;
  pid uuid := nullif(p_plan ->> 'id', '')::uuid;
begin
  perform private.require_platform_admin();
  select string_agg(k, ', ') into bad from jsonb_object_keys(coalesce(p_plan, '{}'::jsonb)) k
    where k not in ('id', 'code', 'name', 'description', 'price', 'currency', 'unlimited', 'quotas',
                    'revision_rounds', 'max_brands', 'max_seats', 'languages', 'storage_mb', 'active',
                    'social_analysis');
  if bad is not null then
    raise exception 'validation_failed: unknown plan field %', bad using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_plan ? 'quotas' and not private.valid_quotas(p_plan -> 'quotas') then
    raise exception 'validation_failed: quotas are whole numbers for image, carousel, reel, story'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_plan ? 'social_analysis'
     and coalesce(p_plan ->> 'social_analysis', '') not in ('none', 'once', 'monthly', 'monthly_competitors') then
    raise exception 'validation_failed: social analysis is none, once, monthly or monthly_competitors'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if pid is null then
    insert into public.plans (code, name, description, price, currency, unlimited, quotas, revision_rounds,
                              max_brands, max_seats, languages, storage_mb, active, social_analysis)
    values (p_plan ->> 'code', p_plan ->> 'name', p_plan ->> 'description',
            coalesce((p_plan ->> 'price')::numeric, 0), upper(coalesce(p_plan ->> 'currency', 'USD')),
            coalesce((p_plan ->> 'unlimited')::boolean, false), coalesce(p_plan -> 'quotas', '{}'),
            coalesce((p_plan ->> 'revision_rounds')::int, 3), coalesce((p_plan ->> 'max_brands')::int, 1),
            coalesce((p_plan ->> 'max_seats')::int, 3),
            case when p_plan ? 'languages' then array(select jsonb_array_elements_text(p_plan -> 'languages'))
                 else array['en', 'ar'] end,
            coalesce((p_plan ->> 'storage_mb')::int, 2048), coalesce((p_plan ->> 'active')::boolean, true),
            coalesce(p_plan ->> 'social_analysis', 'monthly'))
    returning id into pid;
  else
    update public.plans p set
      code = coalesce(p_plan ->> 'code', p.code),
      name = coalesce(p_plan ->> 'name', p.name),
      description = case when p_plan ? 'description' then p_plan ->> 'description' else p.description end,
      price = coalesce((p_plan ->> 'price')::numeric, p.price),
      currency = upper(coalesce(p_plan ->> 'currency', p.currency)),
      unlimited = coalesce((p_plan ->> 'unlimited')::boolean, p.unlimited),
      quotas = coalesce(p_plan -> 'quotas', p.quotas),
      revision_rounds = coalesce((p_plan ->> 'revision_rounds')::int, p.revision_rounds),
      max_brands = coalesce((p_plan ->> 'max_brands')::int, p.max_brands),
      max_seats = coalesce((p_plan ->> 'max_seats')::int, p.max_seats),
      languages = case when p_plan ? 'languages' then array(select jsonb_array_elements_text(p_plan -> 'languages')) else p.languages end,
      storage_mb = coalesce((p_plan ->> 'storage_mb')::int, p.storage_mb),
      active = coalesce((p_plan ->> 'active')::boolean, p.active),
      social_analysis = coalesce(p_plan ->> 'social_analysis', p.social_analysis)
    where p.id = pid;
    if not found then
      raise exception 'not_found: plan %', pid using errcode = 'P0001', hint = 'not_found';
    end if;
  end if;
  return pid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Files: kind 'report' (the company's screenshots and insights exports)
-- ---------------------------------------------------------------------------
alter table public.files drop constraint files_kind_check;
alter table public.files add constraint files_kind_check
  check (kind in ('image', 'audio', 'brand', 'delivery', 'backup', 'asset', 'report'));
alter table public.files add constraint files_report_brand check (kind <> 'report' or brand_id is not null);

create or replace function private.file_cap(p_kind text, p_mime text)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_mime in ('image/png', 'image/jpeg', 'image/webp', 'image/gif') then 10485760
    when p_mime = 'image/svg+xml' and p_kind in ('brand', 'asset') then 2097152
    when p_mime = 'application/json' and p_kind = 'asset' then 2097152
    when p_mime in ('audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/aac', 'audio/ogg') then 20971520
    when p_mime in ('video/mp4', 'video/webm', 'video/quicktime') then 62914560
    when p_mime in ('font/ttf', 'font/otf', 'font/woff', 'font/woff2', 'application/pdf') then 20971520
    when p_mime = 'application/zip' and p_kind in ('delivery', 'backup') then 62914560
    when p_mime = 'application/gzip' and p_kind = 'backup' then 62914560
    when p_mime in ('text/csv', 'application/vnd.ms-excel',
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') and p_kind = 'report' then 20971520
  end;
$$;

-- Same as P8-T04, plus: company admins and editors upload 'report' files for a brand they work on.
create or replace function public.file_request_upload(
  p_actor uuid, p_workspace_id uuid, p_kind text, p_file_name text, p_mime_type text, p_size bigint,
  p_brand_id uuid default null, p_project_id uuid default null, p_code text default null,
  p_language text default null, p_checksum text default null
)
returns public.files
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.workspaces;
  v_admin boolean := p_actor is not null and private.is_platform_admin(p_actor);
  v_role public.member_role;
  v_cap bigint;
  v_limits jsonb;
  v_id uuid := gen_random_uuid();
  v_name text;
  f public.files;
begin
  perform private.act_as(p_actor);
  select * into w from public.workspaces where id = p_workspace_id;
  if w.id is null then
    raise exception 'not_found: company' using errcode = 'P0001', hint = 'not_found';
  end if;
  if p_brand_id is not null and not exists (select 1 from public.brands b where b.id = p_brand_id and b.workspace_id = w.id) then
    raise exception 'validation_failed: brand is not in this company' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_project_id is not null and not exists (select 1 from public.content_projects p where p.id = p_project_id and p.workspace_id = w.id) then
    raise exception 'validation_failed: post is not in this company' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_kind = 'report' and p_brand_id is null then
    raise exception 'validation_failed: a report file belongs to a brand' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  -- who may upload what (p_actor null = service role: the agent / owner's scripts)
  if p_actor is not null and not v_admin then
    v_role := private.member_role(w.id, p_actor);
    if not (p_kind in ('brand', 'report') and v_role in ('admin', 'editor')
            and (p_brand_id is null or private.has_brand_access(w.id, p_brand_id, array['admin', 'editor']::public.member_role[]))) then
      raise exception 'forbidden: this kind of file is uploaded by AIPHIN' using errcode = 'P0001', hint = 'forbidden';
    end if;
  end if;
  if p_kind = 'backup' and p_actor is not null then
    raise exception 'forbidden: backups are made by the agent' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if w.status = 'suspended' and not v_admin and p_actor is not null then
    raise exception 'plan_required: the company is suspended' using errcode = 'P0001', hint = 'plan_required';
  end if;

  v_cap := private.file_cap(p_kind, lower(p_mime_type));
  if v_cap is null then
    raise exception 'validation_failed: file type % is not accepted here', p_mime_type using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_size is null or p_size <= 0 or p_size > v_cap then
    raise exception 'validation_failed: the file is too large (max % MB)', v_cap / 1048576 using errcode = 'P0001', hint = 'validation_failed';
  end if;

  -- usage guard: the whole bucket, then the company's plan (customers only; backups don't count)
  perform pg_advisory_xact_lock(hashtext('r2-usage'));
  if private.r2_used_bytes() + p_size > private.r2_cap_bytes() then
    raise exception 'limit_reached: file storage is full (9 GB); ask AIPHIN' using errcode = 'P0001', hint = 'limit_reached';
  end if;
  v_limits := private.latest_limits(w.id);
  if p_kind <> 'backup' and v_limits is not null and (v_limits ->> 'storage_mb') is not null
     and (select coalesce(sum(size_bytes), 0) from public.files x
          where x.workspace_id = w.id and x.status in ('pending', 'ready') and x.kind <> 'backup')
         + p_size > (v_limits ->> 'storage_mb')::bigint * 1048576 then
    raise exception 'limit_reached: the plan''s storage (% MB) is full', v_limits ->> 'storage_mb' using errcode = 'P0001', hint = 'limit_reached';
  end if;

  v_name := left(regexp_replace(lower(trim(p_file_name)), '[^a-z0-9._-]+', '-', 'g'), 100);
  v_name := trim(both '-.' from v_name);
  if v_name = '' then v_name := 'file'; end if;

  insert into public.files (id, workspace_id, brand_id, project_id, kind, code, language, file_name, mime_type,
                            size_bytes, checksum, r2_key, expires_at, created_by)
  values (v_id, w.id, p_brand_id, p_project_id, p_kind, nullif(trim(p_code), ''), p_language, trim(p_file_name),
          lower(p_mime_type), p_size, lower(p_checksum),
          format('companies/%s/%s/%s/%s', w.id, p_kind, v_id, v_name),
          case when p_kind = 'delivery' then now() + interval '90 days' end, p_actor)
  returning * into f;
  return f;
end;
$$;

-- Company admins and editors also remove report files they can see (same as brand files).
create or replace function public.file_delete(p_actor uuid, p_file_id uuid)
returns public.files
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.files;
begin
  perform private.act_as(p_actor);
  select * into f from public.files where id = p_file_id for update;
  if f.id is null or f.status in ('deleted', 'expired') then
    raise exception 'not_found: file' using errcode = 'P0001', hint = 'not_found';
  end if;
  if not (p_actor is null or private.is_platform_admin(p_actor)
          or (f.kind in ('brand', 'report') and private.member_role(f.workspace_id, p_actor) in ('admin', 'editor')
              and private.file_visible(f))
          or (f.status = 'pending' and f.created_by = p_actor)) then
    raise exception 'forbidden: you can''t delete this file' using errcode = 'P0001', hint = 'forbidden';
  end if;
  update public.files set status = 'deleted', removed_at = now() where id = f.id returning * into f;
  return f;
end;
$$;

-- ---------------------------------------------------------------------------
-- Agent requests: kind 'analyse_social'
-- ---------------------------------------------------------------------------
alter table public.agent_requests drop constraint agent_requests_kind_check;
alter table public.agent_requests add constraint agent_requests_kind_check check (kind in (
  'generate_ideas', 'make_plan', 'make_prompts', 'make_audio', 'make_post', 'revise', 'render_deliver',
  'answer_stage', 'analyse_social'));
alter table public.agent_requests add constraint agent_requests_analyse_brand
  check (kind <> 'analyse_social' or brand_id is not null);

-- ---------------------------------------------------------------------------
-- A brand's pages and competitors' pages
-- ---------------------------------------------------------------------------
create table public.brand_social_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brand_id uuid not null references public.brands (id) on delete cascade,
  platform text not null check (platform in (
    'instagram', 'facebook', 'tiktok', 'linkedin', 'x', 'youtube', 'snapchat', 'website', 'other')),
  url text not null check (url ~* '^https?://[^\s]+$' and length(url) <= 500),
  label text check (label is null or length(label) <= 100),
  competitor boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, url)
);
create index brand_social_links_brand_idx on public.brand_social_links (brand_id, competitor, created_at);
create trigger brand_social_links_updated_at before update on public.brand_social_links
  for each row execute function private.set_updated_at();

-- The brand must belong to the row's company.
create or replace function private.same_company_brand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.brands b where b.id = new.brand_id and b.workspace_id = new.workspace_id) then
    raise exception 'validation_failed: brand is not in this company' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  return new;
end;
$$;
create trigger brand_social_links_scope before insert or update on public.brand_social_links
  for each row execute function private.same_company_brand();

alter table public.brand_social_links enable row level security;
revoke all on public.brand_social_links from anon, authenticated;
grant select on public.brand_social_links to authenticated;
grant select, insert, update, delete on public.brand_social_links to service_role;
create policy brand_social_links_select on public.brand_social_links for select to authenticated
  using (private.has_brand_access(workspace_id, brand_id, null));

-- Add or change a link (company admins and editors of the brand, or the platform admin).
create or replace function public.social_link_save(
  p_brand_id uuid, p_platform text, p_url text, p_label text default null, p_competitor boolean default false,
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.brands;
  uid uuid := (select auth.uid());
  v_id uuid;
  v_url text := trim(coalesce(p_url, ''));
begin
  select * into b from public.brands where id = p_brand_id and archived_at is null;
  if b.id is null then
    raise exception 'not_found: brand' using errcode = 'P0001', hint = 'not_found';
  end if;
  if not (private.is_platform_admin(uid)
          or private.has_brand_access(b.workspace_id, b.id, array['admin', 'editor']::public.member_role[])) then
    raise exception 'forbidden: only the company''s admins and editors change its pages' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if v_url !~* '^https?://[^\s]+$' or length(v_url) > 500 then
    raise exception 'validation_failed: give the full link, starting with https://' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_id is null then
    if (select count(*) from public.brand_social_links l where l.brand_id = b.id) >= 30 then
      raise exception 'limit_reached: a brand keeps up to 30 links' using errcode = 'P0001', hint = 'limit_reached';
    end if;
    if exists (select 1 from public.brand_social_links l where l.brand_id = b.id and lower(l.url) = lower(v_url)) then
      raise exception 'conflict: this link is already in the list' using errcode = 'P0001', hint = 'conflict';
    end if;
    insert into public.brand_social_links (workspace_id, brand_id, platform, url, label, competitor, created_by)
    values (b.workspace_id, b.id, p_platform, v_url, nullif(trim(p_label), ''), coalesce(p_competitor, false), uid)
    returning id into v_id;
  else
    update public.brand_social_links l set platform = p_platform, url = v_url, label = nullif(trim(p_label), ''),
      competitor = coalesce(p_competitor, false)
    where l.id = p_id and l.brand_id = b.id
    returning l.id into v_id;
    if v_id is null then
      raise exception 'not_found: link' using errcode = 'P0001', hint = 'not_found';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.social_link_delete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.brand_social_links;
begin
  select * into l from public.brand_social_links where id = p_id;
  if l.id is null then
    raise exception 'not_found: link' using errcode = 'P0001', hint = 'not_found';
  end if;
  if not (private.is_platform_admin((select auth.uid()))
          or private.has_brand_access(l.workspace_id, l.brand_id, array['admin', 'editor']::public.member_role[])) then
    raise exception 'forbidden: only the company''s admins and editors change its pages' using errcode = 'P0001', hint = 'forbidden';
  end if;
  delete from public.brand_social_links where id = l.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create table public.social_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brand_id uuid not null references public.brands (id) on delete cascade,
  request_id uuid references public.agent_requests (id) on delete set null,
  period date not null check (extract(day from period) = 1),
  version int not null default 1 check (version >= 1),
  title text not null check (length(title) between 1 and 200),
  summary text check (summary is null or length(summary) <= 2000),
  html text not null check (length(html) between 1 and 2000000),
  -- files: the page files (@@file:<id>@@) the page uses; fonts: those to inline (no origin in the frame)
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  unique (brand_id, period, version)
);
create index social_reports_brand_idx on public.social_reports (brand_id, period desc, version desc);
create trigger social_reports_scope before insert or update on public.social_reports
  for each row execute function private.same_company_brand();

alter table public.social_reports enable row level security;
revoke all on public.social_reports from anon, authenticated;
grant select on public.social_reports to authenticated;
grant select, insert, update, delete on public.social_reports to service_role;
-- The company's own users who work on the brand (not client logins).
create policy social_reports_select on public.social_reports for select to authenticated
  using (private.has_brand_access(workspace_id, brand_id, null));

-- How often the company's plan allows an analysis: none | once | monthly | monthly_competitors.
-- No plan row (internal companies) = monthly with competitors.
create or replace function private.social_analysis_rule(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when l is null or coalesce((l ->> 'unlimited')::boolean, false) then 'monthly_competitors'
    else coalesce(l ->> 'social_analysis', 'monthly') end
  from (select private.latest_limits(p_workspace_id) as l) x;
$$;

-- ---------------------------------------------------------------------------
-- agent_request_create: + analyse_social (company admins and editors; the plan's rule; the request
-- carries the brand's links and the report files uploaded since the last analysis)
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
begin
  if p_kind = 'answer_stage' or p_kind is null then
    raise exception 'validation_failed: this kind of request is made by the pipeline' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not admin then
    if not private.is_member(p_workspace_id, array['admin', 'editor']::public.member_role[]) then
      raise exception 'forbidden: only the company''s admins and editors ask for work' using errcode = 'P0001', hint = 'forbidden';
    end if;
    if p_kind not in ('generate_ideas', 'make_plan', 'revise', 'analyse_social') then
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

  if p_kind = 'analyse_social' then
    if p_brand_id is null or not exists (select 1 from public.brands b where b.id = p_brand_id
                                         and b.workspace_id = p_workspace_id and b.archived_at is null) then
      raise exception 'validation_failed: choose one of the company''s brands' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if not admin and not private.has_brand_access(p_workspace_id, p_brand_id, array['admin', 'editor']::public.member_role[]) then
      raise exception 'forbidden: you don''t work on this brand' using errcode = 'P0001', hint = 'forbidden';
    end if;
    rule := private.social_analysis_rule(p_workspace_id);
    if not admin then
      -- one open analysis at a time, then the plan's rule (the platform admin may always ask)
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

-- What the company may do now, for the page: the plan's rule and whether a request would pass.
create or replace function public.social_analysis_status(p_brand_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  b public.brands;
  rule text;
  busy boolean;
  last_done timestamptz;
  next_from date;
begin
  select * into b from public.brands where id = p_brand_id;
  if b.id is null or not (private.has_brand_access(b.workspace_id, b.id, null) or private.is_platform_admin((select auth.uid()))) then
    raise exception 'not_found: brand' using errcode = 'P0001', hint = 'not_found';
  end if;
  rule := private.social_analysis_rule(b.workspace_id);
  busy := exists (select 1 from public.agent_requests r where r.brand_id = b.id and r.kind = 'analyse_social'
                  and r.status in ('open', 'working'));
  select max(r.created_at) into last_done from public.agent_requests r
    where r.brand_id = b.id and r.kind = 'analyse_social' and r.status = 'done';
  if rule in ('monthly', 'monthly_competitors') and last_done >= date_trunc('month', now()) then
    next_from := (date_trunc('month', now()) + interval '1 month')::date;
  end if;
  return jsonb_build_object(
    'rule', rule,
    'busy', busy,
    'last_done', last_done,
    'next_from', next_from,
    'can_ask', not busy and rule <> 'none' and not (rule = 'once' and last_done is not null) and next_from is null);
end;
$$;

-- ---------------------------------------------------------------------------
-- The agent saves the report (service role): one HTML page, text in the row, pictures on R2
-- ---------------------------------------------------------------------------
create or replace function public.social_report_save(
  p_request_id uuid, p_title text, p_html text, p_summary text default null, p_fonts uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.agent_requests;
  v_files uuid[];
  v_period date;
  v_id uuid;
begin
  select * into r from public.agent_requests where id = p_request_id for update;
  if r.id is null or r.kind <> 'analyse_social' then
    raise exception 'not_found: analysis request %', p_request_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if r.status <> 'working' then
    raise exception 'invalid_transition: the request is %; claim it first', r.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if length(coalesce(p_html, '')) = 0 or length(p_html) > 2000000 then
    raise exception 'validation_failed: the page is empty or over 2 MB' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  select coalesce(array_agg(distinct m[1]::uuid), '{}') into v_files
    from regexp_matches(p_html, '@@file:([0-9a-f-]{36})@@', 'g') m;
  -- every picture is a ready page file of this brand (a report never points at another company's files)
  if exists (select 1 from unnest(v_files) as x(fid) where not exists (
               select 1 from public.files f where f.id = x.fid and f.workspace_id = r.workspace_id
               and f.brand_id = r.brand_id and f.kind in ('asset', 'report') and f.status = 'ready')) then
    raise exception 'validation_failed: the page uses a file that is not one of this brand''s ready files'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  v_period := coalesce((r.payload ->> 'period')::date, date_trunc('month', r.created_at)::date);
  insert into public.social_reports (workspace_id, brand_id, request_id, period, version, title, summary, html, metadata)
  values (r.workspace_id, r.brand_id, r.id, v_period,
          coalesce((select max(x.version) from public.social_reports x where x.brand_id = r.brand_id and x.period = v_period), 0) + 1,
          left(trim(p_title), 200), nullif(left(trim(coalesce(p_summary, '')), 2000), ''), p_html,
          jsonb_build_object('files', to_jsonb(v_files),
                             'fonts', to_jsonb(array(select unnest(coalesce(p_fonts, '{}')) intersect select unnest(v_files)))))
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function private.same_company_brand() from public;
revoke all on function private.social_analysis_rule(uuid) from public;
revoke all on function public.social_link_save(uuid, text, text, text, boolean, uuid) from public, anon;
revoke all on function public.social_link_delete(uuid) from public, anon;
revoke all on function public.social_analysis_status(uuid) from public, anon;
revoke all on function public.social_report_save(uuid, text, text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.social_link_save(uuid, text, text, text, boolean, uuid) to authenticated, service_role;
grant execute on function public.social_link_delete(uuid) to authenticated, service_role;
grant execute on function public.social_analysis_status(uuid) to authenticated, service_role;
grant execute on function public.social_report_save(uuid, text, text, text, uuid[]) to service_role;
