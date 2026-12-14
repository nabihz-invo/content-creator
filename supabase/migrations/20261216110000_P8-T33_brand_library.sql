-- P8-T33: one asset library per brand (images, backgrounds, music, voices, other), files on R2.
-- Each entry: code (IMG-01, BG-01, MU-01, VO-01, OT-01 per brand), title (what it shows), prompt, where
-- to use it, licence / source note (music, voice), the file, and a status:
--   proposed  a prompt waiting for the company's OK (P8-T18: "what the picture will show")
--   to_make   the prompt is agreed; AIPHIN makes the file (the owner makes images, D3)
--   uploaded  the file is there; the company approves it or asks for it again
--   approved  usable in posts (month plans reuse it by code)
--   retired   no longer used
-- The agent and the platform admin write entries; the company decides. A month plan's approved post
-- turns its new assets into to_make entries (linked to the post); reused ones must be approved entries.

create table public.brand_library (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  brand_id uuid not null references public.brands (id) on delete cascade,
  code text not null check (code ~ '^(IMG|BG|MU|VO|OT)-[0-9]{2,4}$'),
  kind text not null check (kind in ('image', 'background', 'music', 'voice', 'other')),
  title text not null check (length(title) between 1 and 300),
  prompt text check (prompt is null or length(prompt) <= 6000),
  where_to_use text check (where_to_use is null or length(where_to_use) <= 1000),
  licence text check (licence is null or length(licence) <= 1000),
  status text not null default 'proposed' check (status in ('proposed', 'to_make', 'uploaded', 'approved', 'retired')),
  comment text check (comment is null or length(comment) <= 2000),
  file_id uuid references public.files (id) on delete set null,
  project_id uuid references public.content_projects (id) on delete set null,
  plan_item_id uuid references public.month_plan_items (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (brand_id, code),
  check (status not in ('uploaded', 'approved') or file_id is not null)
);
create index brand_library_brand_idx on public.brand_library (brand_id, kind, code);
create index brand_library_project_idx on public.brand_library (project_id) where project_id is not null;
create trigger brand_library_updated_at before update on public.brand_library
  for each row execute function private.set_updated_at();
create trigger brand_library_scope before insert or update on public.brand_library
  for each row execute function private.same_company_brand();

alter table public.brand_library enable row level security;
revoke all on public.brand_library from anon, authenticated;
grant select on public.brand_library to authenticated;
grant select, insert, update, delete on public.brand_library to service_role;
create policy brand_library_select on public.brand_library for select to authenticated
  using (private.has_brand_access(workspace_id, brand_id, null));

-- The next free code for a kind in a brand.
create or replace function private.next_asset_code(p_brand_id uuid, p_kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefix text := case p_kind when 'image' then 'IMG' when 'background' then 'BG' when 'music' then 'MU'
                             when 'voice' then 'VO' else 'OT' end;
  n int;
begin
  perform pg_advisory_xact_lock(hashtextextended('brand-asset:' || p_brand_id || ':' || prefix, 0));
  select coalesce(max(split_part(code, '-', 2)::int), 0) + 1 into n
  from public.brand_library where brand_id = p_brand_id and code like prefix || '-%';
  return prefix || '-' || lpad(n::text, 2, '0');
end;
$$;

create or replace function private.require_team()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return null;
  end if;
  if not private.is_platform_admin((select auth.uid())) then
    raise exception 'forbidden: AIPHIN manages the library entries' using errcode = 'P0001', hint = 'forbidden';
  end if;
  return (select auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- Team / agent
-- ---------------------------------------------------------------------------
-- New entry (p_id null) or a change to an entry not yet approved. p_status: proposed (default) or to_make.
-- A changed prompt goes back to the company (proposed) unless p_status says to_make.
create or replace function public.brand_asset_save(
  p_brand_id uuid, p_kind text, p_title text, p_prompt text default null, p_where text default null,
  p_licence text default null, p_project_id uuid default null, p_status text default 'proposed',
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_team();
  b public.brands;
  a public.brand_library;
  v_id uuid;
begin
  select * into b from public.brands where id = p_brand_id;
  if b.id is null then
    raise exception 'not_found: brand' using errcode = 'P0001', hint = 'not_found';
  end if;
  if p_project_id is not null and not exists (select 1 from public.content_projects p where p.id = p_project_id and p.brand_id = b.id) then
    raise exception 'validation_failed: the post is not this brand''s' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if coalesce(p_status, 'proposed') not in ('proposed', 'to_make') then
    raise exception 'validation_failed: a new or changed entry is proposed or to_make' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_id is null then
    insert into public.brand_library (workspace_id, brand_id, code, kind, title, prompt, where_to_use, licence, status,
                                     project_id, created_by)
    values (b.workspace_id, b.id, private.next_asset_code(b.id, p_kind), p_kind, trim(p_title), nullif(trim(coalesce(p_prompt, '')), ''),
            nullif(trim(coalesce(p_where, '')), ''), nullif(trim(coalesce(p_licence, '')), ''), coalesce(p_status, 'proposed'),
            p_project_id, uid)
    returning id into v_id;
  else
    select * into a from public.brand_library where id = p_id and brand_id = b.id for update;
    if a.id is null then
      raise exception 'not_found: library entry' using errcode = 'P0001', hint = 'not_found';
    end if;
    if a.status in ('approved', 'retired') then
      raise exception 'invalid_transition: an approved entry is not changed; add a new one' using errcode = 'P0001', hint = 'invalid_transition';
    end if;
    update public.brand_library set title = trim(p_title), prompt = nullif(trim(coalesce(p_prompt, '')), ''),
      where_to_use = nullif(trim(coalesce(p_where, '')), ''), licence = nullif(trim(coalesce(p_licence, '')), ''),
      status = case when a.status = 'uploaded' then 'uploaded' else coalesce(p_status, 'proposed') end
    where id = a.id returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- The made file (a ready R2 file of the brand, kind image or audio) → uploaded, for the company to approve.
create or replace function public.brand_asset_attach(p_asset_id uuid, p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.brand_library;
begin
  perform private.require_team();
  select * into a from public.brand_library where id = p_asset_id for update;
  if a.id is null then
    raise exception 'not_found: library entry' using errcode = 'P0001', hint = 'not_found';
  end if;
  if a.status not in ('to_make', 'uploaded', 'proposed') then
    raise exception 'invalid_transition: the entry is %', a.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  if not exists (select 1 from public.files f where f.id = p_file_id and f.brand_id = a.brand_id
                 and f.workspace_id = a.workspace_id and f.kind in ('image', 'audio') and f.status = 'ready') then
    raise exception 'validation_failed: the file is not a ready picture or sound of this brand' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.brand_library set file_id = p_file_id, status = 'uploaded', comment = null where id = a.id;
end;
$$;

create or replace function public.brand_asset_retire(p_asset_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_team();
  update public.brand_library set status = 'retired' where id = p_asset_id;
  if not found then
    raise exception 'not_found: library entry' using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

-- For the platform admin's company page: the brand's entries (it can't read them through RLS).
create or replace function public.admin_brand_assets(p_company_id uuid)
returns setof public.brand_library
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from public.brand_library where workspace_id = p_company_id
    order by case status when 'to_make' then 0 when 'proposed' then 1 when 'uploaded' then 2 else 3 end, brand_id, code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Company: approve the prompt (proposed → to_make) or the file (uploaded → approved); or comment.
-- A comment on a prompt asks the agent to rewrite it (a revise request); a comment on a file asks
-- AIPHIN to make it again (back to to_make with the comment).
-- ---------------------------------------------------------------------------
create or replace function public.brand_asset_review(p_asset_id uuid, p_decision text, p_comment text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.brand_library;
  uid uuid := (select auth.uid());
  note text := nullif(left(trim(coalesce(p_comment, '')), 2000), '');
  v_status text;
begin
  select * into a from public.brand_library where id = p_asset_id for update;
  if a.id is null or not (private.has_brand_access(a.workspace_id, a.brand_id, array['admin', 'editor']::public.member_role[])
                          or private.is_platform_admin(uid)) then
    raise exception 'forbidden: only the company''s admins and editors decide on the library' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if p_decision = 'approve' and a.status = 'proposed' then
    v_status := 'to_make';
  elsif p_decision = 'approve' and a.status = 'uploaded' then
    v_status := 'approved';
  elsif p_decision = 'comment' and a.status in ('proposed', 'uploaded') then
    if note is null then
      raise exception 'validation_failed: say what to change' using errcode = 'P0001', hint = 'validation_failed';
    end if;
    v_status := case when a.status = 'proposed' then 'proposed' else 'to_make' end;
    if a.status = 'proposed' then
      insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, key, requested_by)
      values (a.workspace_id, a.brand_id, a.project_id, 'revise',
              jsonb_build_object('target', 'asset', 'asset_id', a.id, 'code', a.code, 'note', note),
              'asset-comment:' || a.id || ':' || md5(note), uid)
      on conflict (workspace_id, key) do nothing;
    end if;
  else
    raise exception 'invalid_transition: the entry is % (approve or comment)', a.status using errcode = 'P0001', hint = 'invalid_transition';
  end if;
  update public.brand_library set status = v_status, comment = note, decided_by = uid, decided_at = now() where id = a.id;
  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Month plans (P8-T32): reused assets must be approved entries; an approved post's new assets become
-- to_make entries linked to its idea, and the plan item records their codes.
-- ---------------------------------------------------------------------------
create or replace function private.month_plan_check_assets(p_brand_id uuid, p_assets jsonb, p_pos int)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a jsonb;
begin
  for a in select * from jsonb_array_elements(coalesce(p_assets, '[]')) loop
    if coalesce(a ->> 'kind', '') not in ('image', 'background', 'music', 'voice', 'other')
       or length(trim(coalesce(a ->> 'shows', ''))) = 0 then
      raise exception 'validation_failed: post % has an asset without kind or "shows"', p_pos using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if coalesce((a ->> 'reuse')::boolean, false) and not exists (
         select 1 from public.brand_library x where x.brand_id = p_brand_id and x.code = a ->> 'code' and x.status = 'approved') then
      raise exception 'validation_failed: post % reuses %, which is not an approved entry of the brand''s library',
        p_pos, coalesce(a ->> 'code', '(no code)') using errcode = 'P0001', hint = 'validation_failed';
    end if;
  end loop;
end;
$$;

create or replace function private.check_plan_item_assets()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'approved' or tg_op = 'INSERT' then
    perform private.month_plan_check_assets((select p.brand_id from public.month_plans p where p.id = new.plan_id),
                                            new.assets, new.position);
  end if;
  return new;
end;
$$;
create trigger month_plan_items_assets before insert on public.month_plan_items
  for each row execute function private.check_plan_item_assets();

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
  a jsonb;
  assets jsonb := '[]';
  aid uuid;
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
                                            'format', i.format, 'preferred_date', i.post_date)),
    encode(sha256(convert_to(i.topic || E'\n' || i.key_message || E'\n' || i.post_date::text, 'UTF8')), 'hex'),
    true, 'month-plan-item:' || coalesce(i.from_item, i.id)::text, false);
  pid := (res ->> 'project_id')::uuid;
  update public.content_projects set post_format = i.format where id = pid and post_format is null;

  -- new assets → to_make library entries for this post (once per post: a replayed idea adds none)
  if coalesce((res ->> 'created')::boolean, false) then
    for a in select * from jsonb_array_elements(i.assets) loop
      if coalesce((a ->> 'reuse')::boolean, false) then
        assets := assets || jsonb_build_array(a);
      else
        insert into public.brand_library (workspace_id, brand_id, code, kind, title, prompt, where_to_use, licence,
                                         status, project_id, plan_item_id, created_by)
        values (p.workspace_id, p.brand_id, private.next_asset_code(p.brand_id, a ->> 'kind'), a ->> 'kind',
                left(trim(a ->> 'shows'), 300), nullif(trim(coalesce(a ->> 'prompt', '')), ''),
                left(i.topic || ' (' || to_char(i.post_date, 'YYYY-MM-DD') || ')', 1000), nullif(a ->> 'licence', ''),
                'to_make', pid, i.id, p_actor)
        returning id into aid;
        assets := assets || jsonb_build_array(a || jsonb_build_object('code',
                    (select code from public.brand_library where id = aid), 'asset_id', aid));
      end if;
    end loop;
    update public.content_projects set source_metadata = source_metadata || jsonb_build_object('assets', assets) where id = pid;
  end if;
  return pid;
end;
$$;

revoke all on function private.next_asset_code(uuid, text) from public;
revoke all on function private.require_team() from public;
revoke all on function private.month_plan_check_assets(uuid, jsonb, int) from public;
revoke all on function private.check_plan_item_assets() from public;
revoke all on function public.brand_asset_save(uuid, text, text, text, text, text, uuid, text, uuid) from public, anon;
revoke all on function public.brand_asset_attach(uuid, uuid) from public, anon;
revoke all on function public.brand_asset_retire(uuid) from public, anon;
revoke all on function public.admin_brand_assets(uuid) from public, anon;
revoke all on function public.brand_asset_review(uuid, text, text) from public, anon;
grant execute on function public.brand_asset_save(uuid, text, text, text, text, text, uuid, text, uuid) to authenticated, service_role;
grant execute on function public.brand_asset_attach(uuid, uuid) to authenticated, service_role;
grant execute on function public.brand_asset_retire(uuid) to authenticated, service_role;
grant execute on function public.admin_brand_assets(uuid) to authenticated, service_role;
grant execute on function public.brand_asset_review(uuid, text, text) to authenticated, service_role;
