-- P8-T11: plan limits enforced in the database (owner decisions D5, D7, 2026-11-28).
--
-- Counting rules for a customer company (kind 'customer'; the internal company has no limits):
-- * Nothing can be added or started unless the company is active and has a current, active (paid)
--   period. An expired period = read-only: posts and comments stay, nothing new can be requested.
-- * Ideas: ideas created in the period (any source: typed, AI-suggested, imported), not counting
--   cancelled/declined ones, can't exceed the period's total post quota (30 posts → 30 ideas).
-- * Posts: one unit per language version (EN + AR = 2), per format (image, carousel, reel, story).
--   Units are reserved when work on the idea starts (it leaves 'new'), consumed when the post is
--   delivered (deliver_post, P8-T26), and released when it is cancelled before delivery. Starting is
--   refused when reserved + delivered units of that format would pass the quota.
-- * Seats and brands: a company can't have more members (clients not counted) or brands than its plan.

-- ---------------------------------------------------------------------------
-- Post format on ideas
-- ---------------------------------------------------------------------------
alter table public.content_projects
  add column post_format text check (post_format is null or post_format in ('image', 'carousel', 'reel', 'story'));

create or replace function private.project_format(p public.content_projects)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(p.post_format, case p.content_type::text when 'static' then 'image' when 'carousel' then 'carousel'
                                                        when 'video' then 'reel' end);
$$;

create or replace function private.project_languages(p public.content_projects)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case lower(coalesce(p.language, '')) when 'en' then array['en'] when 'ar' then array['ar'] else array['en', 'ar'] end;
$$;

-- ---------------------------------------------------------------------------
-- Usage ledger
-- ---------------------------------------------------------------------------
create table public.usage_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  subscription_id uuid not null references public.subscriptions (id) on delete cascade,
  project_id uuid not null references public.content_projects (id) on delete cascade,
  format text not null check (format in ('image', 'carousel', 'reel', 'story')),
  language text not null check (language in ('en', 'ar')),
  status text not null default 'reserved' check (status in ('reserved', 'consumed', 'released')),
  reserved_at timestamptz not null default now(),
  consumed_at timestamptz,
  released_at timestamptz,
  check ((status = 'consumed') = (consumed_at is not null)),
  check ((status = 'released') = (released_at is not null))
);
create unique index usage_entries_live_key on public.usage_entries (project_id, language) where status <> 'released';
create index usage_entries_period_idx on public.usage_entries (subscription_id, format) where status <> 'released';

alter table public.usage_entries enable row level security;
revoke all on public.usage_entries from anon, authenticated;
grant select on public.usage_entries to authenticated;
create policy usage_entries_select_member on public.usage_entries for select to authenticated
  using (private.is_member(workspace_id));

-- ---------------------------------------------------------------------------
-- Gate: the period a customer company's request counts against
-- ---------------------------------------------------------------------------
-- Returns the current period, locked for update (so two requests can't both take the last unit), or
-- null when no limits apply (internal company, unlimited plan). Raises when nothing may be requested.
create or replace function private.company_gate(p_workspace_id uuid)
returns public.subscriptions
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.workspaces;
  s public.subscriptions;
begin
  select * into w from public.workspaces where id = p_workspace_id;
  if w.kind = 'internal' then
    return null;
  end if;
  if w.status <> 'active' then
    raise exception 'plan_required: this company is % — new requests are paused', w.status
      using errcode = 'P0001', hint = 'plan_required';
  end if;
  select * into s from public.subscriptions x
    where x.workspace_id = p_workspace_id and x.status = 'active'
      and x.period_start <= current_date and current_date < x.period_end
    order by x.period_start desc limit 1
    for update;
  if s.id is null then
    raise exception 'plan_required: no active plan (payment pending or the month has ended)'
      using errcode = 'P0001', hint = 'plan_required';
  end if;
  if coalesce((s.plan_snapshot ->> 'unlimited')::boolean, false) then
    return null;
  end if;
  return s;
end;
$$;
revoke all on function private.company_gate(uuid) from public;

create or replace function private.quota_total(s public.subscriptions)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(e.value::int), 0)::int from jsonb_each_text(private.effective_limits(s) -> 'quotas') e;
$$;

create or replace function private.ideas_used(s public.subscriptions)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.content_projects p
  where p.workspace_id = s.workspace_id and p.status <> 'cancelled'
    and p.created_at >= s.period_start::timestamptz and p.created_at < s.period_end::timestamptz;
$$;

-- New idea: needs an active period and a free idea place.
create or replace function private.enforce_idea_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
begin
  s := private.company_gate(new.workspace_id);
  if s.id is not null and private.ideas_used(s) >= private.quota_total(s) then
    raise exception 'limit_reached: this month''s % ideas are used', private.quota_total(s)
      using errcode = 'P0001', hint = 'limit_reached';
  end if;
  return new;
end;
$$;
create trigger content_projects_idea_limit before insert on public.content_projects
  for each row execute function private.enforce_idea_limit();

-- Starting work reserves one unit per language; cancelling releases what was not delivered.
create or replace function private.track_usage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
  fmt text;
  langs text[];
  quota integer;
  used integer;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.usage_entries set status = 'released', released_at = now()
      where project_id = new.id and status = 'reserved';
    return new;
  end if;
  if old.status <> 'new' or new.status in ('new', 'cancelled', 'failed') then
    return new;
  end if;
  if exists (select 1 from public.usage_entries u where u.project_id = new.id and u.status <> 'released') then
    return new; -- already counted (e.g. sent back to 'new' for changes and started again)
  end if;
  s := private.company_gate(new.workspace_id);
  if s.id is null then
    return new;
  end if;
  fmt := private.project_format(new);
  if fmt is null then
    raise exception 'validation_failed: choose the post format (image, carousel, reel or story) before starting'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  langs := private.project_languages(new);
  quota := coalesce((private.effective_limits(s) -> 'quotas' ->> fmt)::int, 0);
  select count(*)::int into used from public.usage_entries u
    where u.subscription_id = s.id and u.format = fmt and u.status <> 'released';
  if used + cardinality(langs) > quota then
    raise exception 'limit_reached: % of % % posts used this month; this one needs %', used, quota, fmt, cardinality(langs)
      using errcode = 'P0001', hint = 'limit_reached';
  end if;
  insert into public.usage_entries (workspace_id, subscription_id, project_id, format, language)
    select new.workspace_id, s.id, new.id, fmt, l from unnest(langs) l;
  return new;
end;
$$;
create trigger content_projects_track_usage after update of status on public.content_projects
  for each row execute function private.track_usage();

-- Delivery (P8-T26 calls this after the final files are on R2): the reserved unit becomes consumed.
create or replace function public.deliver_post(p_project_id uuid, p_language text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.content_projects;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden: service role only' using errcode = 'P0001', hint = 'forbidden';
  end if;
  select * into p from public.content_projects where id = p_project_id;
  if p.id is null then
    raise exception 'not_found: project %', p_project_id using errcode = 'P0001', hint = 'not_found';
  end if;
  update public.usage_entries set status = 'consumed', consumed_at = now()
    where project_id = p_project_id and language = p_language and status = 'reserved';
end;
$$;
revoke all on function public.deliver_post(uuid, text) from public;
grant execute on function public.deliver_post(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Seats and brands
-- ---------------------------------------------------------------------------
-- Limits of the company's latest open period (a company being set up has none yet: no limit).
create or replace function private.latest_limits(p_workspace_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.effective_limits(s) from public.subscriptions s
  join public.workspaces w on w.id = s.workspace_id and w.kind = 'customer'
  where s.workspace_id = p_workspace_id and s.status <> 'cancelled'
  order by s.period_start desc limit 1;
$$;

create or replace function private.enforce_seats()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim jsonb := private.latest_limits(new.workspace_id);
begin
  if lim is not null and new.role::text <> 'client' and (lim ->> 'max_seats') is not null
     and (select count(*) from public.workspace_members m
          where m.workspace_id = new.workspace_id and m.role::text <> 'client') >= (lim ->> 'max_seats')::int then
    raise exception 'limit_reached: the plan allows % users', lim ->> 'max_seats' using errcode = 'P0001', hint = 'limit_reached';
  end if;
  return new;
end;
$$;
create trigger workspace_members_seat_limit before insert on public.workspace_members
  for each row execute function private.enforce_seats();

create or replace function private.enforce_brands()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim jsonb := private.latest_limits(new.workspace_id);
begin
  if lim is not null and (lim ->> 'max_brands') is not null
     and (select count(*) from public.brands b where b.workspace_id = new.workspace_id and b.archived_at is null)
         >= (lim ->> 'max_brands')::int then
    raise exception 'limit_reached: the plan allows % brands', lim ->> 'max_brands' using errcode = 'P0001', hint = 'limit_reached';
  end if;
  return new;
end;
$$;
create trigger brands_brand_limit before insert on public.brands
  for each row execute function private.enforce_brands();

-- ---------------------------------------------------------------------------
-- Usage for the company's usage card and the admin dashboard
-- ---------------------------------------------------------------------------
-- {state, can_request, message, plan, period_start, period_end, unlimited,
--  formats: {image: {limit, in_progress, delivered, left}, …}, ideas: {limit, used, left}, revision_rounds,
--  max_seats, max_brands}
-- state: internal | active | payment_pending | expired | no_plan | suspended | pending_company
create or replace function private.usage_summary(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  w public.workspaces;
  s public.subscriptions;
  latest public.subscriptions;
  lim jsonb;
  formats jsonb := '{}';
  f text;
  q integer;
  prog integer;
  done integer;
  st text;
begin
  select * into w from public.workspaces where id = p_workspace_id;
  if w.id is null then
    return null;
  end if;
  if w.kind = 'internal' then
    return jsonb_build_object('state', 'internal', 'can_request', true, 'unlimited', true);
  end if;
  s := private.current_subscription(p_workspace_id);
  select * into latest from public.subscriptions x where x.workspace_id = p_workspace_id and x.status <> 'cancelled'
    order by x.period_start desc limit 1;
  st := case
    when w.status = 'suspended' then 'suspended'
    when w.status = 'pending' then 'pending_company'
    when s.id is not null then 'active'
    when latest.id is not null and latest.status = 'pending_payment' and current_date < latest.period_end then 'payment_pending'
    when latest.id is not null then 'expired'
    else 'no_plan' end;
  if s.id is null then
    return jsonb_build_object('state', st, 'can_request', false,
      'plan', latest.plan_snapshot ->> 'name', 'period_start', latest.period_start, 'period_end', latest.period_end);
  end if;
  lim := private.effective_limits(s);
  if coalesce((lim ->> 'unlimited')::boolean, false) then
    return jsonb_build_object('state', st, 'can_request', st = 'active', 'unlimited', true, 'plan', lim ->> 'name',
      'period_start', s.period_start, 'period_end', s.period_end);
  end if;
  foreach f in array array['image', 'carousel', 'reel', 'story'] loop
    q := coalesce((lim -> 'quotas' ->> f)::int, 0);
    select count(*) filter (where u.status = 'reserved')::int, count(*) filter (where u.status = 'consumed')::int
      into prog, done
      from public.usage_entries u where u.subscription_id = s.id and u.format = f;
    if q > 0 or prog + done > 0 then
      formats := formats || jsonb_build_object(f, jsonb_build_object(
        'limit', q, 'in_progress', prog, 'delivered', done, 'left', greatest(q - prog - done, 0)));
    end if;
  end loop;
  return jsonb_build_object(
    'state', st, 'can_request', st = 'active' and private.ideas_used(s) < private.quota_total(s),
    'plan', lim ->> 'name', 'unlimited', false, 'period_start', s.period_start, 'period_end', s.period_end,
    'formats', formats,
    'ideas', jsonb_build_object('limit', private.quota_total(s), 'used', private.ideas_used(s),
                                'left', greatest(private.quota_total(s) - private.ideas_used(s), 0)),
    'revision_rounds', (lim ->> 'revision_rounds')::int,
    'max_seats', (lim ->> 'max_seats')::int, 'max_brands', (lim ->> 'max_brands')::int);
end;
$$;
revoke all on function private.usage_summary(uuid) from public;

-- For company members (not clients).
create or replace function public.company_usage(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_member(p_workspace_id) then
    raise exception 'forbidden: not a member of this company' using errcode = 'P0001', hint = 'forbidden';
  end if;
  return private.usage_summary(p_workspace_id);
end;
$$;

create or replace function public.admin_company_usage(p_company_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return private.usage_summary(p_company_id);
end;
$$;

revoke all on function public.company_usage(uuid) from public;
revoke all on function public.admin_company_usage(uuid) from public;
grant execute on function public.company_usage(uuid) to authenticated, service_role;
grant execute on function public.admin_company_usage(uuid) to authenticated, service_role;
