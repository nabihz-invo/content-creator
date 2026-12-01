-- P8-T13: audit log for every admin and approval action: who, what, before and after.
--
-- One insert-only table filled by triggers, so no RPC, API route or script can change an audited table
-- without leaving a row (a forgotten log call in code is impossible). Audited:
--   companies (workspaces), members (workspace_members, brand_members), platform admins, brands,
--   AI settings, connected accounts, plans, subscriptions (periods), payments, approvals (every
--   decision) and the status of each post (approve / decline / send back / cancel).
-- Rows keep the company id without a foreign key, so the history outlives a deleted company or user.
-- Nobody reads the table directly: platform admins use public.admin_audit_log() (P8-T14 screen).

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,                       -- auth.uid(); null for the service role and for migrations/seeds
  actor_kind text not null check (actor_kind in ('platform_admin', 'user', 'service', 'system')),
  workspace_id uuid,                   -- the company the row belongs to; null for global rows (plans, platform admins)
  table_name text not null,
  row_id text,
  action text not null check (action in ('insert', 'update', 'delete')),
  before jsonb,                        -- update: only the changed fields; delete: the whole row
  after jsonb                          -- update: only the changed fields; insert: the whole row
);
create index audit_log_workspace_idx on public.audit_log (workspace_id, id desc);
create index audit_log_table_idx on public.audit_log (table_name, id desc);
create index audit_log_actor_idx on public.audit_log (actor_id, id desc);
create trigger audit_log_insert_only before update or delete on public.audit_log
  for each row execute function private.forbid_mutation();
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
-- (no policy and no grant: only the security definer trigger writes, only admin_audit_log() reads)

-- Values that must never be copied into the log (API keys, tokens). Applied to every audited row.
create or replace function private.audit_redact(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when p is null then null else coalesce((
    select jsonb_object_agg(k, case
      when k ~* '(secret|token|password|api_key|apikey|credential)' then to_jsonb('[redacted]'::text)
      when jsonb_typeof(v) = 'object' then private.audit_redact(v)
      else v end)
    from jsonb_each(p) e(k, v)), '{}'::jsonb) end;
$$;

-- Trigger arguments:
--   TG_ARGV[0]  how to find the company: 'id' (the row is the company), 'workspace_id', 'brand_id',
--               'project_id' or 'none' (global row)
--   TG_ARGV[1]  optional comma list of the only columns to log (e.g. a post's status, not its text)
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_scope text := tg_argv[0];
  v_keep text[] := case when tg_nargs > 1 then string_to_array(tg_argv[1], ',') end;
  v_ignore text[] := array['updated_at', 'search', 'settings_version'];
  v_before jsonb;
  v_after jsonb;
  v_ws uuid;
  v_uid uuid := (select auth.uid());
  v_kind text;
begin
  if v_keep is not null then
    v_old := (select jsonb_object_agg(k, v) from jsonb_each(v_old) e(k, v) where k = any (v_keep || array['id']));
    v_new := (select jsonb_object_agg(k, v) from jsonb_each(v_new) e(k, v) where k = any (v_keep || array['id']));
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k) into v_before, v_after
    from jsonb_object_keys(v_new) k
    where (v_new -> k) is distinct from (v_old -> k) and k <> all (v_ignore);
    if v_after is null then
      return null; -- nothing that matters changed (only updated_at, or a no-op update)
    end if;
  elsif tg_op = 'INSERT' then
    v_after := v_new;
  else
    v_before := v_old;
  end if;

  v_ws := case v_scope
    when 'id' then (v_row ->> 'id')::uuid
    when 'workspace_id' then (v_row ->> 'workspace_id')::uuid
    when 'brand_id' then (select b.workspace_id from public.brands b where b.id = (v_row ->> 'brand_id')::uuid)
    when 'project_id' then (select p.workspace_id from public.content_projects p where p.id = (v_row ->> 'project_id')::uuid)
    else null end;

  v_kind := case
    when coalesce(auth.role(), '') = 'service_role' then 'service'
    when v_uid is null then 'system'
    when private.is_platform_admin(v_uid) then 'platform_admin'
    else 'user' end;

  insert into public.audit_log (actor_id, actor_kind, workspace_id, table_name, row_id, action, before, after)
  values (v_uid, v_kind, v_ws, tg_table_name,
          coalesce(v_row ->> 'id', concat_ws(':', v_row ->> 'workspace_id', v_row ->> 'brand_id', v_row ->> 'user_id')),
          lower(tg_op), private.audit_redact(v_before), private.audit_redact(v_after));
  return null;
end;
$$;
revoke all on function private.audit_row() from public;
revoke all on function private.audit_redact(jsonb) from public;

create trigger audit_workspaces after insert or update or delete on public.workspaces
  for each row execute function private.audit_row('id');
create trigger audit_workspace_members after insert or update or delete on public.workspace_members
  for each row execute function private.audit_row('workspace_id');
create trigger audit_brand_members after insert or update or delete on public.brand_members
  for each row execute function private.audit_row('brand_id');
create trigger audit_platform_admins after insert or update or delete on public.platform_admins
  for each row execute function private.audit_row('none');
create trigger audit_brands after insert or update or delete on public.brands
  for each row execute function private.audit_row('workspace_id');
create trigger audit_ai_settings after insert or update or delete on public.ai_settings
  for each row execute function private.audit_row('workspace_id');
-- metadata may hold provider details: only who/which account/status is logged
create trigger audit_connected_accounts after insert or update or delete on public.connected_accounts
  for each row execute function private.audit_row('workspace_id', 'workspace_id,platform,provider,external_account_id,display_name,status');
create trigger audit_plans after insert or update or delete on public.plans
  for each row execute function private.audit_row('none');
create trigger audit_subscriptions after insert or update or delete on public.subscriptions
  for each row execute function private.audit_row('workspace_id');
create trigger audit_payments after insert or update or delete on public.payments
  for each row execute function private.audit_row('workspace_id');
create trigger audit_approvals after insert or update or delete on public.approvals
  for each row execute function private.audit_row('project_id');
-- A post: its status (approve, decline, send back, cancel, publish) and deletion, not its text
create trigger audit_content_projects after update of status or delete on public.content_projects
  for each row execute function private.audit_row('workspace_id', 'workspace_id,status,title');

-- ---------------------------------------------------------------------------
-- Reading the log (platform admins only)
-- ---------------------------------------------------------------------------
create or replace function public.admin_audit_log(
  p_company_id uuid default null,
  p_table text default null,
  p_actor_id uuid default null,
  p_before_id bigint default null,
  p_limit integer default 100
)
returns table (
  id bigint, at timestamptz, actor_id uuid, actor_kind text, actor_email text, actor_name text,
  workspace_id uuid, company_name text, table_name text, row_id text, action text, before jsonb, after jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select l.id, l.at, l.actor_id, l.actor_kind, u.email::text, pr.display_name,
           l.workspace_id, w.name, l.table_name, l.row_id, l.action, l.before, l.after
    from public.audit_log l
    left join auth.users u on u.id = l.actor_id
    left join public.profiles pr on pr.id = l.actor_id
    left join public.workspaces w on w.id = l.workspace_id
    where (p_company_id is null or l.workspace_id = p_company_id)
      and (p_table is null or l.table_name = p_table)
      and (p_actor_id is null or l.actor_id = p_actor_id)
      and (p_before_id is null or l.id < p_before_id)
    order by l.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke all on function public.admin_audit_log(uuid, text, uuid, bigint, integer) from public;
grant execute on function public.admin_audit_log(uuid, text, uuid, bigint, integer) to authenticated, service_role;
