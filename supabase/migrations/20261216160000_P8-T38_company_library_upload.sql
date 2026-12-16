-- P8-T38: companies upload the pictures for their own library entries (owner, 2026-12-16).
-- Until now only the team could attach a made picture (brand_asset_attach, P8-T33). A company's admins and
-- editors can now upload the picture or sound for one of their brand's open entries themselves; since it is
-- their own file, the entry is approved at once and the agent can use it.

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
    if not (
         (p_kind in ('brand', 'report') and v_role in ('admin', 'editor')
          and (p_brand_id is null or private.has_brand_access(w.id, p_brand_id, array['admin', 'editor']::public.member_role[])))
         -- P8-T38: a company's admins and editors may upload the picture or sound for one of their own
         -- open library entries (named by its code), e.g. a picture they made from the agent's prompt
         or (p_kind in ('image', 'audio') and v_role in ('admin', 'editor') and p_brand_id is not null
             and private.has_brand_access(w.id, p_brand_id, array['admin', 'editor']::public.member_role[])
             and exists (select 1 from public.brand_library l
                         where l.workspace_id = w.id and l.brand_id = p_brand_id
                           and l.code = nullif(trim(p_code), '')
                           and l.status in ('proposed', 'to_make', 'uploaded')))
       ) then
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

create or replace function public.brand_asset_upload_own(p_asset_id uuid, p_file_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.brand_library;
  uid uuid := (select auth.uid());
begin
  select * into a from public.brand_library where id = p_asset_id for update;
  if a.id is null or not (private.has_brand_access(a.workspace_id, a.brand_id, array['admin', 'editor']::public.member_role[])
                          or private.is_platform_admin(uid)) then
    raise exception 'forbidden: only the company''s admins and editors add pictures to the library' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if a.status not in ('proposed', 'to_make', 'uploaded') then
    raise exception 'invalid_transition: the entry is %', a.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if not exists (select 1 from public.files f where f.id = p_file_id and f.brand_id = a.brand_id
                 and f.workspace_id = a.workspace_id and f.kind in ('image', 'audio') and f.status = 'ready') then
    raise exception 'validation_failed: the file is not a ready picture or sound of this brand' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.brand_library
     set file_id = p_file_id, status = 'approved', comment = null, decided_by = uid, decided_at = now()
   where id = a.id;
  return 'approved';
end;
$$;
revoke all on function public.brand_asset_upload_own(uuid, uuid) from public, anon;
grant execute on function public.brand_asset_upload_own(uuid, uuid) to authenticated, service_role;
