-- P8-T07: a company is a workspace. Company profile and status, platform admins (AIPHIN) separate from
-- company roles, admin-only company management, and the read-only viewer role.
--
-- Company roles (workspace_members.role): admin (manages the company's users), editor (adds and requests
-- ideas), reviewer (approves, declines, comments), viewer (reads only). `client` stays for the brand-client
-- logins of P5-T26. Platform admins are not company members: they reach companies through the admin RPCs
-- below (and the service-role API), never through wider RLS, so company isolation (P8-T08) stays simple.

-- ---------------------------------------------------------------------------
-- Company profile on workspaces
-- ---------------------------------------------------------------------------
alter table public.workspaces
  add column slug text,
  add column kind text not null default 'customer' check (kind in ('internal', 'customer')),
  add column status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  add column legal_name text check (legal_name is null or length(trim(legal_name)) between 1 and 200),
  add column country text check (country is null or country ~ '^[A-Z]{2}$'),
  add column contact_email text check (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column contact_phone text check (contact_phone is null or length(trim(contact_phone)) between 3 and 40),
  add column status_changed_at timestamptz;

-- The slug names the company's local folder (content/clients/<slug>/) and its R2 prefix, so it is
-- lowercase, unique, and fixed once set (only the admin RPC sets it, at creation).
create or replace function private.slugify(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(trim(both '-' from left(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g'), 30)), '');
$$;

create or replace function private.workspace_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.slug is null then
    new.slug := coalesce(private.slugify(new.name), 'company') || '-' || left(replace(new.id::text, '-', ''), 6);
  end if;
  if tg_op = 'UPDATE' and old.slug is not null and new.slug is distinct from old.slug then
    raise exception 'validation_failed: a company slug never changes' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;
  return new;
end;
$$;

create trigger workspaces_defaults before insert or update on public.workspaces
  for each row execute function private.workspace_defaults();

-- Existing workspaces: the AIPHIN workspace ("Stacko") is internal and active; any other existing one
-- becomes an active customer so nothing that works today stops.
update public.workspaces set slug = null where slug is null; -- fires the trigger, fills the slug
update public.workspaces set kind = 'internal', status = 'active' where name = 'Stacko';
update public.workspaces set status = 'active' where status = 'pending';

alter table public.workspaces
  alter column slug set not null,
  add constraint workspaces_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$');
create unique index workspaces_slug_key on public.workspaces (slug);

-- Company admins may still rename their company (existing column grant on name only); slug, kind,
-- status and the profile fields change only through the admin RPCs.

-- ---------------------------------------------------------------------------
-- Platform admins (AIPHIN)
-- ---------------------------------------------------------------------------
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant select on public.platform_admins to authenticated;
-- A user can see whether they themselves are a platform admin (the CRM shows the admin menu).
create policy platform_admins_select_self on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function private.is_platform_admin(p_user uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins a where a.user_id = coalesce(p_user, (select auth.uid()))
  );
$$;
revoke all on function private.is_platform_admin(uuid) from public;
grant execute on function private.is_platform_admin(uuid) to authenticated, service_role;

-- Platform admin signed in, or the service role (the API acting for one, or the agent scripts).
create or replace function private.require_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return;
  end if;
  if (select auth.uid()) is null or not private.is_platform_admin((select auth.uid())) then
    raise exception 'forbidden: platform admins only' using errcode = 'P0001', hint = 'forbidden';
  end if;
end;
$$;
revoke all on function private.require_platform_admin() from public;
grant execute on function private.require_platform_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- New accounts
-- ---------------------------------------------------------------------------
-- Owner, 2026-11-28: no self sign-up. Sign-up is switched off in Supabase Auth, and as a second lock a
-- new account no longer gets a personal workspace: it belongs to nothing and sees nothing until a
-- platform admin adds it to a company (admin_set_member). Companies are created only by
-- admin_create_company.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
    values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Viewer: reads only. The one write policy that allowed any member (idea comments) now lists the roles.
-- (API routes and write RPCs already name their roles, so a viewer is refused there.)
-- ---------------------------------------------------------------------------
drop policy idea_comments_insert on public.idea_comments;
create policy idea_comments_insert on public.idea_comments for insert to authenticated
  with check (
    author_id = auth.uid() and status = 'open' and response is null and addressed_at is null
    and private.can_access_project(project_id, array['admin', 'editor', 'reviewer']::public.member_role[])
  );

-- ---------------------------------------------------------------------------
-- Admin RPCs (platform admins only)
-- ---------------------------------------------------------------------------
create or replace function public.admin_companies()
returns table (
  id uuid, name text, slug text, kind text, status text, legal_name text, country text,
  contact_email text, contact_phone text, members integer, brands integer,
  created_at timestamptz, status_changed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select w.id, w.name, w.slug, w.kind, w.status, w.legal_name, w.country, w.contact_email, w.contact_phone,
      (select count(*)::int from public.workspace_members m where m.workspace_id = w.id),
      (select count(*)::int from public.brands b where b.workspace_id = w.id),
      w.created_at, w.status_changed_at
    from public.workspaces w
    order by w.kind, w.name;
end;
$$;

create or replace function public.admin_create_company(
  p_name text,
  p_slug text default null,
  p_legal_name text default null,
  p_country text default null,
  p_contact_email text default null,
  p_contact_phone text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws_id uuid;
  s text := coalesce(nullif(trim(p_slug), ''), private.slugify(p_name));
begin
  perform private.require_platform_admin();
  if s is null or s !~ '^[a-z0-9][a-z0-9-]{1,39}$' then
    raise exception 'validation_failed: slug must be 2-40 lowercase letters, digits or dashes'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if exists (select 1 from public.workspaces w where w.slug = s) then
    raise exception 'duplicate: a company with slug % exists', s using errcode = 'P0001', hint = 'duplicate';
  end if;
  insert into public.workspaces (name, slug, kind, status, legal_name, country, contact_email, contact_phone, created_by)
    values (trim(p_name), s, 'customer', 'pending', nullif(trim(p_legal_name), ''), upper(nullif(trim(p_country), '')),
            nullif(trim(p_contact_email), ''), nullif(trim(p_contact_phone), ''), (select auth.uid()))
    returning id into ws_id;
  return ws_id;
end;
$$;

-- Changes the profile fields given in p_patch (name, legal_name, country, contact_email, contact_phone).
create or replace function public.admin_update_company(p_company_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  bad text;
begin
  perform private.require_platform_admin();
  select string_agg(k, ', ') into bad
    from jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) k
    where k not in ('name', 'legal_name', 'country', 'contact_email', 'contact_phone');
  if bad is not null then
    raise exception 'validation_failed: cannot change %', bad using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.workspaces w set
    name = case when p_patch ? 'name' then trim(p_patch ->> 'name') else w.name end,
    legal_name = case when p_patch ? 'legal_name' then nullif(trim(p_patch ->> 'legal_name'), '') else w.legal_name end,
    country = case when p_patch ? 'country' then upper(nullif(trim(p_patch ->> 'country'), '')) else w.country end,
    contact_email = case when p_patch ? 'contact_email' then nullif(trim(p_patch ->> 'contact_email'), '') else w.contact_email end,
    contact_phone = case when p_patch ? 'contact_phone' then nullif(trim(p_patch ->> 'contact_phone'), '') else w.contact_phone end
  where w.id = p_company_id;
  if not found then
    raise exception 'not_found: company %', p_company_id using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

create or replace function public.admin_set_company_status(p_company_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status not in ('pending', 'active', 'suspended') then
    raise exception 'validation_failed: status is pending, active or suspended' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.workspaces set status = p_status where id = p_company_id;
  if not found then
    raise exception 'not_found: company %', p_company_id using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

-- Adds a user to a company or changes their role (company roles only; clients go through
-- add_workspace_client). Removing uses admin_remove_member; the last-admin rule still applies.
create or replace function public.admin_set_member(p_company_id uuid, p_user_id uuid, p_role public.member_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_role::text not in ('admin', 'editor', 'reviewer', 'viewer') then
    raise exception 'validation_failed: role is admin, editor, reviewer or viewer' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_company_id) then
    raise exception 'not_found: company %', p_company_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'not_found: user %', p_user_id using errcode = 'P0001', hint = 'not_found';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role) values (p_company_id, p_user_id, p_role)
  on conflict (workspace_id, user_id) do update set role = excluded.role;
end;
$$;

create or replace function public.admin_remove_member(p_company_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  delete from public.brand_members bm
    using public.brands b
    where bm.brand_id = b.id and b.workspace_id = p_company_id and bm.user_id = p_user_id;
  delete from public.workspace_members where workspace_id = p_company_id and user_id = p_user_id;
end;
$$;

revoke all on function public.admin_companies() from public;
revoke all on function public.admin_create_company(text, text, text, text, text, text) from public;
revoke all on function public.admin_update_company(uuid, jsonb) from public;
revoke all on function public.admin_set_company_status(uuid, text) from public;
revoke all on function public.admin_set_member(uuid, uuid, public.member_role) from public;
revoke all on function public.admin_remove_member(uuid, uuid) from public;
grant execute on function public.admin_companies() to authenticated, service_role;
grant execute on function public.admin_create_company(text, text, text, text, text, text) to authenticated, service_role;
grant execute on function public.admin_update_company(uuid, jsonb) to authenticated, service_role;
grant execute on function public.admin_set_company_status(uuid, text) to authenticated, service_role;
grant execute on function public.admin_set_member(uuid, uuid, public.member_role) to authenticated, service_role;
grant execute on function public.admin_remove_member(uuid, uuid) to authenticated, service_role;
