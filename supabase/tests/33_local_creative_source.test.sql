-- P8-T02 (ADR-0012): creative source saved on the owner's PC, in the project's own company folder.
begin;
\ir _helpers.sql
select plan(9);

select tests.create_user('lsadmin@example.com') as admin \gset
select tests.create_user('lsother@example.com') as other \gset
select tests.workspace_of(:'admin') as ws \gset
select tests.workspace_of(:'other') as ws_other \gset
select slug as slug from workspaces where id = :'ws' \gset
select slug as slug_other from workspaces where id = :'ws_other' \gset
select tests.new_project(:'ws', :'admin', 'local source idea', false) as p \gset

insert into content_briefs (project_id, version, brief, content_hash, validation_status) values (:'p', 1, '{}', repeat('b', 64), 'valid') returning id as brief \gset
select set_config('cc.in_transition', 'on', true);
update content_projects set status = 'script_in_review', current_stage = 'script_review' where id = :'p';
select set_config('cc.in_transition', 'off', true);
insert into scripts (project_id, brief_id, version, content, content_hash) values (:'p', :'brief', 1, '{}', repeat('1', 64)) returning id as s1 \gset
select record_approval(:'admin', 'script', :'s1', 1, repeat('1', 64), 'approved') as a \gset
select (:'a'::jsonb ->> 'next_job_id') as job1 \gset
select is((select id from claim_job('creative_worker', 'cw1')), :'job1'::uuid, 'the creative worker claims the job');

-- Another company's folder, another project's folder, the old Git layout, a climb out: all refused.
select throws_ok(format($$select save_creative_version(%L, %L, %L, 1, 1, null, null, %L, 'previews/x', '{}', %L, null, 'template')$$,
  :'job1', :'p', :'s1', format('clients/%s/creatives/%s/v1', :'slug_other', :'p'), repeat('c', 64)), 'P0001', null,
  'source in another company''s folder is refused');
select throws_ok(format($$select save_creative_version(%L, %L, %L, 1, 1, null, null, %L, 'previews/x', '{}', %L, null, 'template')$$,
  :'job1', :'p', :'s1', format('clients/%s/creatives/%s/v1', :'slug', gen_random_uuid()), repeat('c', 64)), 'P0001', null,
  'source in another project''s folder is refused');
select throws_ok(format($$select save_creative_version(%L, %L, %L, 1, 1, null, null, %L, 'previews/x', '{}', %L, null, 'template')$$,
  :'job1', :'p', :'s1', format('clients/%s/creatives/%s/v2', :'slug', :'p'), repeat('c', 64)), 'P0001', null,
  'source in another version''s folder is refused');
select throws_ok(format($$select save_creative_version(%L, %L, %L, 1, 1, null, null, %L, 'previews/x', '{}', %L, null, 'template')$$,
  :'job1', :'p', :'s1', format('projects/%s/v1', :'p'), repeat('c', 64)), 'P0001', null,
  'the Git layout without a commit is refused');

-- The right folder: saved, no Git fields.
select save_creative_version(:'job1', :'p', :'s1', 1, 1, null, null,
  format('clients/%s/creatives/%s/v1', :'slug', :'p'), 'previews/x/creative-v1/', '{"files":[]}', repeat('c', 64), null, 'template') as r \gset
select (:'r'::jsonb ->> 'creative_version_id') as c1 \gset
select is((select status from content_projects where id = :'p'), 'creative_in_review'::project_status, 'saved: the creative is in review');
select is((select commit_sha is null and repository_url is null from creative_versions where id = :'c1'), true, 'no Git fields');
select is((select output_reference ->> 'source_path' from workflow_jobs where id = :'job1'), format('clients/%s/creatives/%s/v1', :'slug', :'p'),
  'the job output names the folder');

-- The table itself refuses a direct insert outside the project's folder (owner-role writes too).
select throws_ok(format($$insert into creative_versions (project_id, script_id, version, source_path, preview_path, content_hash, status, generator)
  values (%L, %L, 9, %L, 'previews/x', %L, 'in_review', 'template')$$, :'p', :'s1', 'clients/acme/creatives/../x/v9', repeat('d', 64)),
  '23514', null, 'a row with a path outside its project folder is refused by the table');

select * from finish();
rollback;
