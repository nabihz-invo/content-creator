-- P8-T17: a company adds its own idea (title, notes, format, language, preferred date).
-- It is a normal idea waiting at the Idea step: "Start this post" begins the work (and reserves the
-- posts, D5). The monthly idea cap applies (enforce_idea_limit). "Ask for ideas" uses the
-- generate_ideas agent request (P8-T23); the suggestions come back as ideas to approve or decline.
create or replace function public.company_add_idea(
  p_workspace_id uuid,
  p_brand_id uuid,
  p_title text,
  p_idea text,
  p_format text,
  p_language text default null,
  p_preferred_date date default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_idea text := nullif(trim(coalesce(p_idea, '')), '');
  res jsonb;
begin
  if uid is null then
    raise exception 'forbidden: sign in first' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if (select w.kind from public.workspaces w where w.id = p_workspace_id) is distinct from 'customer' then
    raise exception 'forbidden: ideas are added here by customer companies' using errcode = 'P0001', hint = 'forbidden';
  end if;
  if v_title is null or length(v_title) < 3 or length(v_title) > 120 then
    raise exception 'validation_failed: the title needs 3 to 120 characters' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if v_idea is null or length(v_idea) < 10 or length(v_idea) > 4000 then
    raise exception 'validation_failed: describe the idea in 10 to 4000 characters' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_format is null or p_format not in ('image', 'carousel', 'reel', 'story') then
    raise exception 'validation_failed: the format is image, carousel, reel or story' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_language is not null and p_language not in ('en', 'ar') then
    raise exception 'validation_failed: the language is English, Arabic or both' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_preferred_date is not null and (p_preferred_date < current_date or p_preferred_date > current_date + 366) then
    raise exception 'validation_failed: choose a date in the next 12 months' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_brand_id is null then
    raise exception 'validation_failed: choose a brand' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  -- create_project checks the role (admin / editor), the brand access and, by trigger, the idea cap
  res := public.create_project(p_workspace_id, uid, jsonb_build_object(
      'title', v_title, 'original_idea', v_idea, 'brand_id', p_brand_id, 'input_source', 'manual',
      'content_type', case p_format when 'image' then 'static' when 'carousel' then 'carousel' else 'video' end,
      'language', p_language,
      'source_metadata', jsonb_build_object('origin', 'company', 'format', p_format,
        'notes', nullif(trim(coalesce(p_notes, '')), ''), 'preferred_date', p_preferred_date)),
    encode(sha256(convert_to(v_title || E'\n' || v_idea, 'UTF8')), 'hex'), false, null, false);
  if coalesce((res ->> 'created')::boolean, false) then
    update public.content_projects set post_format = p_format where id = (res ->> 'project_id')::uuid;
  end if;
  return res;
end;
$$;
revoke all on function public.company_add_idea(uuid, uuid, text, text, text, text, date, text) from public, anon;
grant execute on function public.company_add_idea(uuid, uuid, text, text, text, text, date, text) to authenticated, service_role;
