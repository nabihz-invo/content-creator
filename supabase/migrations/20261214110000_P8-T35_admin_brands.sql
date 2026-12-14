-- P8-T35: the platform admin adds, renames and archives a company's brands from the company page.
-- A brand always belongs to one company (brands.workspace_id); there is no separate "link" step.
-- Before this, only the company's own admin could create a brand (company_save_brand_kit, P8-T16).
-- The plan's brand limit (private.enforce_brands, P8-T11) and the audit log triggers (P8-T13) apply
-- as for any other brand change; restoring an archived brand checks the limit here too.

-- Add (p_brand_id null) or edit a brand: name and languages (English, Arabic or both) and the main one.
-- The rest of the brand kit (colours, fonts, tone, products) stays with the company's setup wizard.
create or replace function public.admin_save_brand(
  p_company_id uuid,
  p_brand_id uuid,
  p_name text,
  p_languages text[],
  p_default_language text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_langs text[] := array(select distinct l from unnest(coalesce(p_languages, '{}'::text[])) l order by l);
  v_default text;
  v_id uuid;
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.workspaces w where w.id = p_company_id) then
    raise exception 'not_found: company %', p_company_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if v_name is null or length(v_name) > 80 then
    raise exception 'validation_failed: the brand name is required (up to 80 characters)' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if cardinality(v_langs) = 0 or exists (select 1 from unnest(v_langs) l where l not in ('en', 'ar')) then
    raise exception 'validation_failed: choose English, Arabic or both' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  v_default := coalesce(nullif(p_default_language, ''), case when 'en' = any (v_langs) then 'en' else v_langs[1] end);
  if not v_default = any (v_langs) then
    raise exception 'validation_failed: the main language must be one of the brand''s languages' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if exists (select 1 from public.brands b
             where b.workspace_id = p_company_id and lower(b.name) = lower(v_name)
               and b.id is distinct from p_brand_id) then
    raise exception 'conflict: this company already has a brand called %', v_name using errcode = 'P0001', hint = 'conflict';
  end if;

  if p_brand_id is null then
    insert into public.brands (workspace_id, name, default_language, brand_settings)
    values (p_company_id, v_name, v_default, jsonb_build_object('languages', to_jsonb(v_langs)))
    returning id into v_id;
  else
    update public.brands b set
      name = v_name,
      default_language = v_default,
      brand_settings = coalesce(b.brand_settings, '{}'::jsonb) || jsonb_build_object('languages', to_jsonb(v_langs))
    where b.id = p_brand_id and b.workspace_id = p_company_id
    returning b.id into v_id;
    if v_id is null then
      raise exception 'not_found: brand %', p_brand_id using errcode = 'P0001', hint = 'not_found';
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.admin_save_brand(uuid, uuid, text, text[], text) from public, anon;
grant execute on function public.admin_save_brand(uuid, uuid, text, text[], text) to authenticated, service_role;

-- Archive (hidden from new work, posts kept) or restore a brand. Restoring counts against the plan's
-- brand limit, like adding one.
create or replace function public.admin_set_brand_archived(p_brand_id uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.brands;
  lim jsonb;
begin
  perform private.require_platform_admin();
  select * into b from public.brands where id = p_brand_id for update;
  if not found then
    raise exception 'not_found: brand %', p_brand_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if p_archived then
    if b.archived_at is null then
      update public.brands set archived_at = now() where id = b.id;
    end if;
    return;
  end if;
  if b.archived_at is null then
    return;
  end if;
  lim := private.latest_limits(b.workspace_id);
  if lim is not null and (lim ->> 'max_brands') is not null
     and (select count(*) from public.brands x where x.workspace_id = b.workspace_id and x.archived_at is null)
         >= (lim ->> 'max_brands')::int then
    raise exception 'limit_reached: the plan allows % brands', lim ->> 'max_brands' using errcode = 'P0001', hint = 'limit_reached';
  end if;
  update public.brands set archived_at = null where id = b.id;
end;
$$;
revoke all on function public.admin_set_brand_archived(uuid, boolean) from public, anon;
grant execute on function public.admin_set_brand_archived(uuid, boolean) to authenticated, service_role;

-- The company page's brand list now also shows each brand's languages.
drop function public.admin_company_brands(uuid);
create function public.admin_company_brands(p_company_id uuid)
returns table (id uuid, name text, default_language text, languages text[], archived_at timestamptz, posts integer, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select b.id, b.name, b.default_language::text,
      coalesce(nullif(array(select jsonb_array_elements_text(
        case when jsonb_typeof(b.brand_settings -> 'languages') = 'array' then b.brand_settings -> 'languages' else '[]'::jsonb end)),
        '{}'::text[]), array[b.default_language::text]),
      b.archived_at,
      (select count(*)::int from public.content_projects p where p.brand_id = b.id), b.created_at
    from public.brands b where b.workspace_id = p_company_id
    order by b.archived_at nulls first, b.name;
end;
$$;
revoke all on function public.admin_company_brands(uuid) from public, anon;
grant execute on function public.admin_company_brands(uuid) to authenticated, service_role;
