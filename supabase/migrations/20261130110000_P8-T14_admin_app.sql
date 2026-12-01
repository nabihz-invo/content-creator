-- P8-T14: what the admin app needs from the database (platform admins only), and D13: only the platform
-- admin adds people to a company.

-- ---------------------------------------------------------------------------
-- D13: company admins no longer add people (the owner creates the company and its users).
-- add_workspace_member keeps its signature for the Team card, but only a platform admin may call it.
-- Client logins (P5-T26) are still added by the company's admin; they don't use a seat.
-- ---------------------------------------------------------------------------
create or replace function public.add_workspace_member(p_workspace_id uuid, p_email text, p_role public.member_role)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  perform private.require_platform_admin();
  if p_role = 'client' then
    raise exception 'validation_failed: clients are added with their brands' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  select u.id into uid from auth.users u where lower(u.email) = lower(trim(p_email));
  if uid is null then
    raise exception 'no_account: % has no account yet', trim(p_email) using errcode = 'P0001', hint = 'not_found';
  end if;
  if exists (select 1 from public.workspace_members m where m.workspace_id = p_workspace_id and m.user_id = uid) then
    raise exception 'already_member: % is already in this company', trim(p_email) using errcode = 'P0001', hint = 'duplicate';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role) values (p_workspace_id, uid, p_role);
  return uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Company login created by the API (POST /api/admin/companies/:id/users). The API connects as the
-- database owner, so the caller is passed in and checked here; the audit log records that caller.
-- ---------------------------------------------------------------------------
create or replace function public.admin_add_member_as(p_actor_id uuid, p_company_id uuid, p_user_id uuid, p_role public.member_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor_id is null or not private.is_platform_admin(p_actor_id) then
    raise exception 'forbidden: platform admins only' using errcode = 'P0001', hint = 'forbidden';
  end if;
  -- act as the caller for this transaction: auth.uid() in the audit trigger and in admin_set_member
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_actor_id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform public.admin_set_member(p_company_id, p_user_id, p_role);
end;
$$;
revoke all on function public.admin_add_member_as(uuid, uuid, uuid, public.member_role) from public, anon, authenticated;
grant execute on function public.admin_add_member_as(uuid, uuid, uuid, public.member_role) to service_role;

-- ---------------------------------------------------------------------------
-- Reads for the admin screens
-- ---------------------------------------------------------------------------
-- Companies list: one row per company with its current or latest period and the usage summary.
create or replace function public.admin_company_cards()
returns table (
  id uuid, name text, slug text, kind text, status text, country text, members integer, brands integer,
  plan_name text, period_status text, period_start date, period_end date, usage jsonb, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select w.id, w.name, w.slug, w.kind, w.status, w.country,
      (select count(*)::int from public.workspace_members m where m.workspace_id = w.id and m.role <> 'client'),
      (select count(*)::int from public.brands b where b.workspace_id = w.id and b.archived_at is null),
      s.plan_snapshot ->> 'name', s.status, s.period_start, s.period_end,
      private.usage_summary(w.id), w.created_at
    from public.workspaces w
    left join lateral (
      select x.* from public.subscriptions x where x.workspace_id = w.id and x.status <> 'cancelled'
      order by (x.status = 'active' and current_date >= x.period_start and current_date < x.period_end) desc,
               x.period_start desc
      limit 1) s on true
    order by w.kind desc, w.name;
end;
$$;

create or replace function public.admin_company_members(p_company_id uuid)
returns table (user_id uuid, email text, display_name text, role public.member_role, joined_at timestamptz,
               last_sign_in_at timestamptz, brand_ids uuid[])
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select m.user_id, u.email::text, p.display_name, m.role, m.created_at, u.last_sign_in_at,
      coalesce((select array_agg(bm.brand_id) from public.brand_members bm join public.brands b on b.id = bm.brand_id
                where bm.user_id = m.user_id and b.workspace_id = p_company_id), '{}')
    from public.workspace_members m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.workspace_id = p_company_id
    order by m.role, u.email;
end;
$$;

create or replace function public.admin_company_brands(p_company_id uuid)
returns table (id uuid, name text, default_language text, archived_at timestamptz, posts integer, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select b.id, b.name, b.default_language::text, b.archived_at,
      (select count(*)::int from public.content_projects p where p.brand_id = b.id), b.created_at
    from public.brands b where b.workspace_id = p_company_id
    order by b.archived_at nulls first, b.name;
end;
$$;

-- "View as company", read only: the company's posts as its users see them in the list (no content).
create or replace function public.admin_company_posts(p_company_id uuid, p_limit integer default 50)
returns table (id uuid, title text, status public.project_status, post_format text, language text,
               brand_name text, created_at timestamptz, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select p.id, p.title, p.status, coalesce(p.post_format, private.project_format(p)), p.language::text, b.name,
      p.created_at, p.updated_at
    from public.content_projects p
    left join public.brands b on b.id = p.brand_id
    where p.workspace_id = p_company_id
    order by p.updated_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_company_cards()', 'public.admin_company_members(uuid)', 'public.admin_company_brands(uuid)',
    'public.admin_company_posts(uuid, integer)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
