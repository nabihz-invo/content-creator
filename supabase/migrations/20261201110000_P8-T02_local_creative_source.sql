-- P8-T02 (ADR-0012): the GitHub creative store is retired. Creative source is saved on the owner's PC
-- under content/clients/<company slug>/creatives/<project_id>/v<version>/; the database keeps that
-- path and the tree hash (content_hash), which the render checks before running the code.
-- repository_url and commit_sha stay as history for versions made with the Git store.

alter table public.creative_versions drop constraint creative_versions_check;
alter table public.creative_versions add constraint creative_versions_check check (
  status in ('generating', 'failed')
  or (source_path is not null and content_hash is not null and preview_path is not null)
);

-- A version without a commit lives in its own project's folder (no other project, no climbing out).
alter table public.creative_versions add constraint creative_versions_local_path check (
  commit_sha is not null
  or source_path is null
  or source_path ~ ('^clients/[a-z0-9][a-z0-9-]{1,39}/creatives/' || project_id::text || '/v' || version::text || '$')
) not valid;
alter table public.creative_versions validate constraint creative_versions_local_path;

comment on column public.creative_versions.source_path is
  'clients/<company slug>/creatives/<project_id>/v<n> under content/ on the owner''s PC (ADR-0012); projects/<id>/v<n> in the retired Git store when commit_sha is set';
comment on column public.creative_versions.commit_sha is 'Retired Git store (ADR-0002); null for new versions';
comment on column public.creative_versions.repository_url is 'Retired Git store (ADR-0002); null for new versions';

-- save_creative_version: same as P4-T04, plus the company check on the folder (D11): the slug in the
-- path must be the project's own company.
create or replace function public.save_creative_version(
  p_job_id uuid,
  p_project_id uuid,
  p_script_id uuid,
  p_version integer,
  p_brand_settings_version integer,
  p_repository_url text,
  p_commit_sha text,
  p_source_path text,
  p_preview_path text,
  p_configuration jsonb,
  p_content_hash text,
  p_revision_notes text,
  p_generator text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cv_id uuid;
  v_slug text;
begin
  perform private.lock_project(p_project_id, array['generating_creative']::public.project_status[]);
  if not exists (select 1 from public.scripts where id = p_script_id and project_id = p_project_id and status = 'approved') then
    raise exception 'approval_required: creative source needs the approved script' using errcode = 'P0001', hint = 'approval_required';
  end if;
  if p_commit_sha is null then
    select w.slug into v_slug
    from public.content_projects p join public.workspaces w on w.id = p.workspace_id
    where p.id = p_project_id;
    if p_source_path is distinct from format('clients/%s/creatives/%s/v%s', v_slug, p_project_id, p_version) then
      raise exception 'validation_failed: creative source must be saved in the project''s own company folder'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
  end if;
  update public.creative_versions set status = 'superseded'
  where project_id = p_project_id and status in ('in_review', 'changes_requested', 'approved');
  update public.render_jobs set status = 'outdated'
  where project_id = p_project_id and status = 'succeeded';
  update public.media_assets set status = 'outdated'
  where project_id = p_project_id and status in ('pending_review', 'approved');
  insert into public.creative_versions (
    project_id, script_id, brand_settings_version, version, repository_url, commit_sha, source_path, preview_path,
    configuration, content_hash, revision_notes, status, workflow_job_id, generator
  ) values (
    p_project_id, p_script_id, p_brand_settings_version, p_version, p_repository_url, p_commit_sha, p_source_path, p_preview_path,
    coalesce(p_configuration, '{}'::jsonb), p_content_hash, p_revision_notes, 'in_review', p_job_id, p_generator
  )
  returning id into cv_id;
  perform public.transition_project(p_project_id, 'creative_in_review', null,
    jsonb_build_object('creative_version_id', cv_id, 'version', p_version, 'source_path', p_source_path), 'generating_creative', p_job_id);
  perform public.complete_job(p_job_id, jsonb_build_object('creative_version_id', cv_id, 'version', p_version, 'source_path', p_source_path));
  return jsonb_build_object('creative_version_id', cv_id, 'version', p_version, 'status', 'creative_in_review');
end;
$$;
