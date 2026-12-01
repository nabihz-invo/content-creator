-- P8-T04 + P8-T30: company files on Cloudflare R2 (D1) and the usage guard.
--
-- The bytes live in the private R2 bucket under companies/<company_id>/<kind>/<file_id>/<name>; this
-- table is the record. Nobody gets R2 keys: the API (or the owner's scripts/r2/r2.mjs with the
-- service role) asks these functions first, then hands out a short signed link for that one object.
-- Who uploads (D3, D4): the platform admin uploads images and audio; company admins/editors upload
-- their brand kit; only the agent/owner uploads delivered posts and backups.
-- Limits (P8-T30): images 10 MB, audio 20 MB, video 60 MB, fonts/PDF/zip 20 MB; the whole bucket
-- stays under 9 GB (90 % of the free 10 GB); a customer company stays under its plan's storage.
-- Delivered files are kept 90 days, then removed by `r2.mjs clean` (the record stays as "expired").

create table public.files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete restrict,
  brand_id uuid references public.brands (id) on delete restrict,
  project_id uuid references public.content_projects (id) on delete restrict,
  kind text not null check (kind in ('image', 'audio', 'brand', 'delivery', 'backup')),
  code text check (code is null or length(code) <= 80),
  language text check (language is null or language in ('en', 'ar')),
  file_name text not null check (length(file_name) between 1 and 200),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  checksum text check (checksum is null or checksum ~ '^[0-9a-f]{64}$'),
  r2_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'ready', 'deleted', 'expired')),
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  removed_at timestamptz,
  constraint files_key_in_company check (r2_key like 'companies/' || workspace_id::text || '/%')
);
create index files_workspace_idx on public.files (workspace_id, created_at desc);
create index files_project_idx on public.files (project_id) where project_id is not null;
create index files_brand_idx on public.files (brand_id) where brand_id is not null;
create index files_live_idx on public.files (status) where status in ('pending', 'ready');

-- ---------------------------------------------------------------------------
-- Who sees a file (RLS and the download check use the same rule)
-- ---------------------------------------------------------------------------
create or replace function private.file_visible(f public.files)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select f.status in ('ready', 'expired') and case
    when f.kind = 'backup' then false
    -- a client sees only the delivered files of posts shown to clients
    when private.member_role(f.workspace_id, (select auth.uid())) = 'client' then
      f.kind = 'delivery' and f.project_id is not null and private.client_can_see(f.project_id)
    when f.project_id is not null then private.can_access_project(f.project_id, null)
    when f.brand_id is not null then private.has_brand_access(f.workspace_id, f.brand_id, null)
    else private.is_member(f.workspace_id, array['admin', 'editor', 'reviewer', 'viewer']::public.member_role[])
  end;
$$;
revoke all on function private.file_visible(public.files) from public;
grant execute on function private.file_visible(public.files) to authenticated, service_role;

alter table public.files enable row level security;
revoke all on public.files from anon, authenticated;
grant select on public.files to authenticated;
create policy files_select_visible on public.files for select to authenticated
  using (private.file_visible(files));

-- The API connects as the database owner and passes the signed-in user: act as them for this
-- transaction, so auth.uid(), the visibility rule and the audit log all see the real caller.
create or replace function private.act_as(p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_actor is null then
    perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claim.role', 'service_role', true);
  else
    perform set_config('request.jwt.claims', jsonb_build_object('sub', p_actor, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_actor::text, true);
    perform set_config('request.jwt.claim.role', 'authenticated', true);
  end if;
end;
$$;
revoke all on function private.act_as(uuid) from public;

-- ---------------------------------------------------------------------------
-- Limits (P8-T30)
-- ---------------------------------------------------------------------------
create or replace function private.file_cap(p_kind text, p_mime text)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_mime in ('image/png', 'image/jpeg', 'image/webp', 'image/gif') then 10485760
    when p_mime = 'image/svg+xml' and p_kind = 'brand' then 2097152
    when p_mime in ('audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/aac', 'audio/ogg') then 20971520
    when p_mime in ('video/mp4', 'video/webm', 'video/quicktime') then 62914560
    when p_mime in ('font/ttf', 'font/otf', 'font/woff', 'font/woff2', 'application/pdf') then 20971520
    when p_mime = 'application/zip' and p_kind in ('delivery', 'backup') then 62914560
    when p_mime = 'application/gzip' and p_kind = 'backup' then 62914560
  end;
$$;

-- 9 GB: 90 % of R2's free 10 GB
create or replace function private.r2_cap_bytes()
returns bigint language sql immutable set search_path = '' as $$ select 9::bigint * 1024 * 1024 * 1024 $$;

create or replace function private.r2_used_bytes(p_workspace_id uuid default null)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(size_bytes), 0)::bigint from public.files
  where status in ('pending', 'ready') and (p_workspace_id is null or workspace_id = p_workspace_id);
$$;
revoke all on function private.r2_used_bytes(uuid) from public;

-- ---------------------------------------------------------------------------
-- Upload: 1) request (checks + record, status pending) 2) PUT to the signed link 3) mark ready
-- ---------------------------------------------------------------------------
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

  -- who may upload what (p_actor null = service role: the agent / owner's scripts)
  if p_actor is not null and not v_admin then
    v_role := private.member_role(w.id, p_actor);
    if not (p_kind = 'brand' and v_role in ('admin', 'editor')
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

-- After the PUT: the API checks the object's real size in R2 and passes it here.
create or replace function public.file_mark_ready(p_actor uuid, p_file_id uuid, p_actual_size bigint)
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
  if f.id is null or (p_actor is not null and f.created_by is distinct from p_actor) then
    raise exception 'not_found: file' using errcode = 'P0001', hint = 'not_found';
  end if;
  if f.status <> 'pending' then
    raise exception 'conflict: the file is %', f.status using errcode = 'P0001', hint = 'conflict';
  end if;
  if p_actual_size is distinct from f.size_bytes then
    raise exception 'validation_failed: uploaded % bytes, expected %', coalesce(p_actual_size, 0), f.size_bytes
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.files set status = 'ready', ready_at = now() where id = f.id returning * into f;
  return f;
end;
$$;

-- Download: the record when the caller may see it (platform admins and the service role see all).
create or replace function public.file_for_download(p_actor uuid, p_file_id uuid)
returns public.files
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.files;
begin
  perform private.act_as(p_actor);
  select * into f from public.files where id = p_file_id;
  if f.id is null or not (p_actor is null or private.is_platform_admin(p_actor) or private.file_visible(f)) then
    raise exception 'not_found: file' using errcode = 'P0001', hint = 'not_found';
  end if;
  if f.status = 'expired' then
    raise exception 'gone: this file was kept 90 days and has been removed' using errcode = 'P0001', hint = 'gone';
  end if;
  if f.status <> 'ready' then
    raise exception 'not_found: file' using errcode = 'P0001', hint = 'not_found';
  end if;
  return f;
end;
$$;

-- Delete: the record is kept (status deleted); the API removes the object with the returned key.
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
          or (f.kind = 'brand' and private.member_role(f.workspace_id, p_actor) in ('admin', 'editor')
              and private.file_visible(f))
          or (f.status = 'pending' and f.created_by = p_actor)) then
    raise exception 'forbidden: you can''t delete this file' using errcode = 'P0001', hint = 'forbidden';
  end if;
  update public.files set status = 'deleted', removed_at = now() where id = f.id returning * into f;
  return f;
end;
$$;

-- For `r2.mjs clean` (service role): unfinished uploads older than a day, delivered files past 90
-- days, and images/audio of cancelled (discarded) posts.
create or replace function public.files_to_clean()
returns table (id uuid, r2_key text, reason text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.r2_key, 'unfinished_upload' from public.files f
    where f.status = 'pending' and f.created_at < now() - interval '1 day'
  union all
  select f.id, f.r2_key, 'delivery_expired' from public.files f
    where f.status = 'ready' and f.expires_at is not null and f.expires_at < now()
  union all
  select f.id, f.r2_key, 'post_discarded' from public.files f
    join public.content_projects p on p.id = f.project_id
    where f.status in ('pending', 'ready') and f.kind in ('image', 'audio') and p.status = 'cancelled';
$$;

create or replace function public.file_mark_removed(p_file_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('deleted', 'expired') then
    raise exception 'validation_failed: status' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.files set status = p_status, removed_at = now() where id = p_file_id and status in ('pending', 'ready');
end;
$$;

-- Admin dashboard bar (P8-T30): bucket use against the 9 GB cap, per company.
create or replace function public.admin_storage_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'used_bytes', private.r2_used_bytes(),
    'cap_bytes', private.r2_cap_bytes(),
    'warn_bytes', 7::bigint * 1024 * 1024 * 1024,
    'companies', coalesce((
      select jsonb_agg(jsonb_build_object('workspace_id', x.workspace_id, 'name', w.name, 'used_bytes', x.used,
                                          'files', x.n) order by x.used desc)
      from (select workspace_id, sum(size_bytes)::bigint used, count(*)::int n from public.files
            where status in ('pending', 'ready') group by workspace_id) x
      join public.workspaces w on w.id = x.workspace_id), '[]'::jsonb));
end;
$$;

-- Service role only (the API and the owner's scripts pass the caller); admins read through the dashboard.
do $$
declare f text;
begin
  foreach f in array array[
    'public.file_request_upload(uuid, uuid, text, text, text, bigint, uuid, uuid, text, text, text)',
    'public.file_mark_ready(uuid, uuid, bigint)', 'public.file_for_download(uuid, uuid)',
    'public.file_delete(uuid, uuid)', 'public.files_to_clean()', 'public.file_mark_removed(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke all on function public.admin_storage_usage() from public;
grant execute on function public.admin_storage_usage() to authenticated, service_role;

create trigger audit_files after insert or update of status or delete on public.files
  for each row execute function private.audit_row('workspace_id', 'workspace_id,kind,code,file_name,size_bytes,project_id,brand_id,status');
