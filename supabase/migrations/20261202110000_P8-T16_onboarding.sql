-- P8-T16: company onboarding (D8): the company admin fills in the company profile and the brand kit,
-- uploads the logo, fonts and screens (files on R2, P8-T04: kind 'brand'), and may give an ElevenLabs
-- key (D4). The agent mirrors the kit to content/clients/<slug>/brand/ (scripts/brand/mirror-kit.mjs).
--
-- The ElevenLabs key is stored in Supabase Vault. Nobody reads it back through the API: the company
-- sees "set, ends with …abcd"; only the service role (the agent on the owner's PC) can decrypt it,
-- through company_secret().

-- ---------------------------------------------------------------------------
-- Company profile
-- ---------------------------------------------------------------------------
alter table public.workspaces
  add column website text check (website is null or length(website) <= 300),
  add column about text check (about is null or length(about) <= 4000),
  add column onboarded_at timestamptz;

-- The company admin edits their profile (not the slug, kind or status: the platform admin owns those).
create or replace function public.company_update_profile(p_workspace_id uuid, p_profile jsonb)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.workspaces;
  v_name text := nullif(trim(coalesce(p_profile ->> 'name', '')), '');
  v_email text := nullif(trim(coalesce(p_profile ->> 'contact_email', '')), '');
begin
  if not private.is_member(p_workspace_id, array['admin']::public.member_role[]) then
    raise exception 'forbidden: only the company admin edits the company profile' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if v_name is null or length(v_name) > 120 then
    raise exception 'validation_failed: the company name is required (up to 120 characters)' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'validation_failed: the contact email is not valid' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.workspaces set
    name = v_name,
    legal_name = left(nullif(trim(coalesce(p_profile ->> 'legal_name', '')), ''), 200),
    country = upper(left(nullif(trim(coalesce(p_profile ->> 'country', '')), ''), 2)),
    contact_email = v_email,
    contact_phone = left(nullif(trim(coalesce(p_profile ->> 'contact_phone', '')), ''), 40),
    website = left(nullif(trim(coalesce(p_profile ->> 'website', '')), ''), 300),
    about = left(nullif(trim(coalesce(p_profile ->> 'about', '')), ''), 4000)
  where id = p_workspace_id
  returning * into w;
  return w;
end;
$$;

-- ---------------------------------------------------------------------------
-- Brand kit
-- ---------------------------------------------------------------------------
-- Creates the brand (p_brand_id null) or updates it. Only the keys the wizard owns are written into
-- brand_settings, so richer settings the team keeps on a brand are never lost:
--   languages ["en","ar"], audiences [{name, description}], products [{name, note}],
--   voice.tone, voice.dont [words], palette [{name, hex, role}], typography {heading_font, body_font, arabic_font}
create or replace function public.company_save_brand_kit(p_workspace_id uuid, p_brand_id uuid, p_kit jsonb)
returns public.brands
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.brands;
  v_name text := nullif(trim(coalesce(p_kit ->> 'name', '')), '');
  v_langs jsonb := coalesce(p_kit -> 'languages', '[]'::jsonb);
  v_default text := coalesce(p_kit ->> 'default_language', v_langs ->> 0, 'en');
  v_kit jsonb;
  c jsonb;
begin
  if not private.is_member(p_workspace_id, array['admin']::public.member_role[]) then
    raise exception 'forbidden: only the company admin edits the brand kit' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if v_name is null or length(v_name) > 80 then
    raise exception 'validation_failed: the brand name is required (up to 80 characters)' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if jsonb_typeof(v_langs) <> 'array' or jsonb_array_length(v_langs) = 0
     or exists (select 1 from jsonb_array_elements_text(v_langs) l where l not in ('en', 'ar')) then
    raise exception 'validation_failed: choose English, Arabic or both' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not v_langs ? v_default then
    raise exception 'validation_failed: the main language must be one of the brand''s languages' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_kit -> 'palette', '[]'::jsonb)) loop
    if coalesce(c ->> 'hex', '') !~ '^#[0-9A-Fa-f]{6}$' then
      raise exception 'validation_failed: colours are written like #1A2B3C' using errcode = 'P0001', hint = 'validation_failed';
    end if;
  end loop;
  if length(p_kit::text) > 50000 then
    raise exception 'validation_failed: the brand kit is too long' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  v_kit := jsonb_strip_nulls(jsonb_build_object(
    'languages', v_langs,
    'audiences', coalesce(p_kit -> 'audiences', '[]'::jsonb),
    'products', coalesce(p_kit -> 'products', '[]'::jsonb),
    'palette', coalesce(p_kit -> 'palette', '[]'::jsonb),
    'typography', coalesce(p_kit -> 'typography', '{}'::jsonb)));

  if p_brand_id is null then
    insert into public.brands (workspace_id, name, default_language, brand_settings)
    values (p_workspace_id, v_name, v_default,
            v_kit || jsonb_build_object('voice', jsonb_strip_nulls(jsonb_build_object(
              'tone', nullif(trim(coalesce(p_kit -> 'voice' ->> 'tone', '')), ''),
              'dont', p_kit -> 'voice' -> 'dont'))))
    returning * into b;
  else
    select * into b from public.brands where id = p_brand_id and workspace_id = p_workspace_id for update;
    if not found then
      raise exception 'not_found: brand' using errcode = 'P0001', hint = 'not_found';
    end if;
    update public.brands set
      name = v_name,
      default_language = v_default,
      brand_settings = coalesce(brand_settings, '{}'::jsonb) || v_kit
        || jsonb_build_object('voice', coalesce(brand_settings -> 'voice', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
             'tone', nullif(trim(coalesce(p_kit -> 'voice' ->> 'tone', '')), ''),
             'dont', p_kit -> 'voice' -> 'dont')))
    where id = b.id
    returning * into b;
  end if;
  return b;
end;
$$;

-- ---------------------------------------------------------------------------
-- ElevenLabs key (D4) in Vault
-- ---------------------------------------------------------------------------
create table public.company_secrets (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('elevenlabs')),
  vault_secret_id uuid not null,
  hint text not null check (length(hint) <= 8),
  set_by uuid references auth.users (id),
  set_at timestamptz not null default now(),
  primary key (workspace_id, kind)
);
alter table public.company_secrets enable row level security;
-- No direct access at all: status through company_secret_status(), the value only through
-- company_secret() (service role).
revoke all on public.company_secrets from public, anon, authenticated;
grant all on public.company_secrets to service_role;
create trigger audit_company_secrets after insert or update or delete on public.company_secrets
  for each row execute function private.audit_row('workspace_id', 'kind,hint,set_by,set_at');

create or replace function private.can_manage_company(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_member(p_workspace_id, array['admin']::public.member_role[]) or private.is_platform_admin();
$$;
revoke all on function private.can_manage_company(uuid) from public;

create or replace function public.company_set_secret(p_workspace_id uuid, p_kind text, p_value text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v text := trim(coalesce(p_value, ''));
  s public.company_secrets;
  v_hint text;
begin
  if not private.can_manage_company(p_workspace_id) then
    raise exception 'forbidden: only the company admin sets keys' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if p_kind is distinct from 'elevenlabs' then
    raise exception 'validation_failed: unknown key' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if length(v) < 20 or length(v) > 200 or v ~ '\s' then
    raise exception 'validation_failed: this doesn''t look like an ElevenLabs API key' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  v_hint := right(v, 4);
  select * into s from public.company_secrets where workspace_id = p_workspace_id and kind = p_kind for update;
  if found then
    perform vault.update_secret(s.vault_secret_id, v);
    update public.company_secrets set hint = v_hint, set_by = (select auth.uid()), set_at = now()
    where workspace_id = p_workspace_id and kind = p_kind;
  else
    insert into public.company_secrets (workspace_id, kind, vault_secret_id, hint, set_by)
    values (p_workspace_id, p_kind,
            vault.create_secret(v, 'company_' || p_kind || '_' || p_workspace_id, 'P8-T16 company key'),
            v_hint, (select auth.uid()));
  end if;
  return jsonb_build_object('kind', p_kind, 'set', true, 'hint', v_hint, 'set_at', now());
end;
$$;

create or replace function public.company_clear_secret(p_workspace_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.company_secrets;
begin
  if not private.can_manage_company(p_workspace_id) then
    raise exception 'forbidden: only the company admin removes keys' using errcode = 'P0001', hint = 'forbidden';
  end if;
  delete from public.company_secrets where workspace_id = p_workspace_id and kind = p_kind returning * into s;
  if found then
    delete from vault.secrets where id = s.vault_secret_id;
  end if;
  return jsonb_build_object('kind', p_kind, 'set', false);
end;
$$;

-- Whether a key is set (never the key): company admins and the platform admin.
create or replace function public.company_secret_status(p_workspace_id uuid)
returns table (kind text, hint text, set_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_company(p_workspace_id) then
    raise exception 'forbidden: only the company admin sees keys' using errcode = 'P0001', hint = 'forbidden';
  end if;
  return query select s.kind, s.hint, s.set_at from public.company_secrets s where s.workspace_id = p_workspace_id;
end;
$$;

-- The value, for the agent on the owner's PC only (service role). Null when the company has none.
create or replace function public.company_secret(p_workspace_id uuid, p_kind text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.decrypted_secret from public.company_secrets s
  join vault.decrypted_secrets d on d.id = s.vault_secret_id
  where s.workspace_id = p_workspace_id and s.kind = p_kind;
$$;

-- ---------------------------------------------------------------------------
-- Finish
-- ---------------------------------------------------------------------------
-- Setup is complete once the company has a name, a contact email and a brand with its languages.
create or replace function public.company_finish_onboarding(p_workspace_id uuid)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.workspaces;
begin
  if not private.is_member(p_workspace_id, array['admin']::public.member_role[]) then
    raise exception 'forbidden: only the company admin finishes the setup' using errcode = 'P0001', hint = 'forbidden';
  end if;
  select * into w from public.workspaces where id = p_workspace_id;
  if w.contact_email is null then
    raise exception 'validation_failed: add a contact email first' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if not exists (select 1 from public.brands b where b.workspace_id = p_workspace_id and b.archived_at is null
                 and jsonb_array_length(coalesce(b.brand_settings -> 'languages', '[]'::jsonb)) > 0) then
    raise exception 'validation_failed: add your brand first' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.workspaces set onboarded_at = coalesce(onboarded_at, now()) where id = p_workspace_id returning * into w;
  return w;
end;
$$;

revoke all on function public.company_update_profile(uuid, jsonb) from public, anon;
revoke all on function public.company_save_brand_kit(uuid, uuid, jsonb) from public, anon;
revoke all on function public.company_set_secret(uuid, text, text) from public, anon;
revoke all on function public.company_clear_secret(uuid, text) from public, anon;
revoke all on function public.company_secret_status(uuid) from public, anon;
revoke all on function public.company_secret(uuid, text) from public, anon, authenticated;
revoke all on function public.company_finish_onboarding(uuid) from public, anon;
grant execute on function public.company_update_profile(uuid, jsonb) to authenticated, service_role;
grant execute on function public.company_save_brand_kit(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.company_set_secret(uuid, text, text) to authenticated, service_role;
grant execute on function public.company_clear_secret(uuid, text) to authenticated, service_role;
grant execute on function public.company_secret_status(uuid) to authenticated, service_role;
grant execute on function public.company_secret(uuid, text) to service_role;
grant execute on function public.company_finish_onboarding(uuid) to authenticated, service_role;
grant execute on function private.can_manage_company(uuid) to authenticated, service_role;
