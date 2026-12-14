-- P8-T31: social media analysis: brand links, report files, the plan's rule, saved reports.
begin;
\ir _helpers.sql
select plan(33);

select tests.create_user('sa-platform@example.com') as platform \gset
select tests.create_account('sa-admin@example.com') as co_admin \gset
select tests.create_account('sa-viewer@example.com') as co_viewer \gset
select tests.create_user('sa-other@example.com') as other \gset
select tests.workspace_of(:'other') as other_ws \gset
select tests.default_brand(:'other_ws') as other_brand \gset
insert into platform_admins (user_id) values (:'platform');

select tests.as_user(:'platform');
select admin_create_company('Social Co', 'social-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_set_member(:'co', :'co_viewer', 'viewer');
select admin_save_brand(:'co', null, 'Social Brand', array['en', 'ar'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select tests.reset_role();
insert into brand_members (brand_id, user_id) values (:'brand', :'co_viewer');
select tests.as_user(:'platform');
select admin_save_plan('{"code": "sa-once", "name": "Once", "price": 0, "quotas": {"image": 2}, "social_analysis": "once"}') as plan \gset
select is((select social_analysis from admin_plans() where id = :'plan'), 'once', 'a plan keeps how often it allows an analysis');
select throws_ok($$select admin_save_plan('{"code": "sa-bad", "name": "Bad", "social_analysis": "weekly"}')$$, 'P0001', null,
  'an unknown rule is refused');
select admin_assign_plan(:'co', :'plan');
select is(social_analysis_status(:'brand') ->> 'rule', 'once', 'the company''s period carries the rule');

-- ---------------------------------------------------------------------------
-- Links
-- ---------------------------------------------------------------------------
select tests.as_user(:'co_admin');
select throws_ok(format($$select agent_request_create(%L, 'analyse_social', '{}', %L)$$, :'co', :'brand'), 'P0001', null,
  'no analysis before the brand has its own pages');
select social_link_save(:'brand', 'instagram', 'https://instagram.com/socialbrand', 'Main page') as l1 \gset
select social_link_save(:'brand', 'instagram', 'https://instagram.com/rival', 'Rival', true) as l2 \gset
select throws_ok(format($$select social_link_save(%L, 'instagram', 'https://instagram.com/socialbrand')$$, :'brand'), 'P0001', null,
  'the same link twice is refused');
select throws_ok(format($$select social_link_save(%L, 'instagram', 'javascript:alert(1)')$$, :'brand'), 'P0001', null,
  'only http(s) links');
select throws_ok(format($$select social_link_save(%L, 'instagram', 'https://x.com/a')$$, :'other_brand'), 'P0001', null,
  'another company''s brand is refused');
select is((select count(*)::int from brand_social_links where brand_id = :'brand'), 2, 'the company sees its links');
select tests.as_user(:'co_viewer');
select throws_ok(format($$select social_link_save(%L, 'tiktok', 'https://tiktok.com/@x')$$, :'brand'), 'P0001', null,
  'a viewer cannot change the links');
select tests.as_user(:'other');
select is((select count(*)::int from brand_social_links where brand_id = :'brand'), 0, 'another company sees none of them');
select throws_ok(format($$select social_link_delete(%L)$$, :'l1'), 'P0001', null, 'another company cannot delete them');

-- ---------------------------------------------------------------------------
-- Report files
-- ---------------------------------------------------------------------------
select tests.reset_role();
select lives_ok(format($$select file_request_upload(%L, %L, 'report', 'insights.csv', 'text/csv', 2048, %L)$$, :'co_admin', :'co', :'brand'),
  'a company admin uploads an insights export');
select throws_ok(format($$select file_request_upload(%L, %L, 'report', 'insights.csv', 'text/csv', 2048)$$, :'co_admin', :'co'), 'P0001', null,
  'a report file needs a brand');
select throws_ok(format($$select file_request_upload(%L, %L, 'report', 'x.csv', 'text/csv', 2048, %L)$$, :'co_viewer', :'co', :'brand'), 'P0001', null,
  'a viewer cannot upload');
select throws_ok(format($$select file_request_upload(%L, %L, 'image', 'x.csv', 'text/csv', 2048, %L)$$, null, :'co', :'brand'), 'P0001', null,
  'a CSV is accepted only as a report file');
update files set status = 'ready' where workspace_id = :'co' and kind = 'report';
select id as f1 from files where workspace_id = :'co' and kind = 'report' \gset
select (file_request_upload(:'co_admin', :'co', 'report', 'old.png', 'image/png', 100, :'brand')).id as f_old \gset
update files set status = 'ready' where id = (:'f_old')::uuid;
select throws_ok(format($$select file_delete(%L, %L)$$, :'co_viewer', :'f_old'), 'P0001', null, 'a viewer cannot delete a report file');
select is((file_delete(:'co_admin', (:'f_old')::uuid)).status, 'deleted', 'a company admin deletes a report file');

-- ---------------------------------------------------------------------------
-- Asking: the plan's rule
-- ---------------------------------------------------------------------------
select tests.as_user(:'co_admin');
select agent_request_create(:'co', 'analyse_social', '{"note": "focus on reels", "links": [{"url": "https://evil.example"}]}', :'brand') as r1 \gset
select tests.reset_role();
select is((select jsonb_array_length(payload -> 'links') from agent_requests where id = :'r1'), 1,
  'the request carries the brand''s own pages only (no competitors on this plan; the caller''s links are ignored)');
select is((select payload -> 'file_ids' from agent_requests where id = :'r1'), jsonb_build_array(:'f1'::uuid),
  'the request carries the uploaded report files');
select tests.as_user(:'co_admin');
select throws_ok(format($$select agent_request_create(%L, 'analyse_social', '{}', %L)$$, :'co', :'brand'), 'P0001', null,
  'one analysis on its way at a time');
select is(social_analysis_status(:'brand') ->> 'can_ask', 'false', 'the page shows it cannot ask now');

-- The agent saves the report
select tests.reset_role();
select throws_ok(format($$select social_report_save(%L, 'Report', '<p>x</p>')$$, :'r1'), 'P0001', null, 'a report needs a claimed request');
select agent_claim('sa-worker', :'co');
insert into files (workspace_id, brand_id, kind, file_name, mime_type, size_bytes, r2_key, status)
  values (:'other_ws', :'other_brand', 'asset', 'o.png', 'image/png', 1, 'companies/' || :'other_ws' || '/asset/o/o.png', 'ready')
  returning id as foreign_file \gset
select throws_ok(format($$select social_report_save(%L, 'Report', '<img src="@@file:%s@@">')$$, :'r1', :'foreign_file'), 'P0001', null,
  'a report cannot use another company''s file');
select social_report_save(:'r1', 'December report', format('<h1>Report</h1><img src="@@file:%s@@">', :'f1'), 'Reels did best') as rep \gset
select is((select metadata -> 'files' from social_reports where id = :'rep'), jsonb_build_array(:'f1'::uuid), 'the page''s files are recorded');
select is((select version from social_reports where id = :'rep'), 1, 'first version of the month');
select agent_done(:'r1', 'sa-worker', jsonb_build_object('report_id', :'rep'));

select tests.as_user(:'co_admin');
select is((select title from social_reports where brand_id = :'brand'), 'December report', 'the company reads its report');
select lives_ok(format($$select agent_request_comment(%L, 'Can you add TikTok next time?')$$, :'r1'), 'the company comments on it');
select throws_ok(format($$select agent_request_create(%L, 'analyse_social', '{}', %L)$$, :'co', :'brand'), 'P0001', null,
  'a once-only plan allows no second analysis');
select tests.as_user(:'co_viewer');
select is((select count(*)::int from social_reports where brand_id = :'brand'), 1, 'a viewer of the company reads it too');
select tests.as_user(:'other');
select is((select count(*)::int from social_reports), 0, 'another company sees no report');

-- Monthly with competitors (the platform admin may always ask)
select tests.reset_role();
update plans set social_analysis = 'monthly_competitors' where id = :'plan';
update subscriptions set plan_snapshot = plan_snapshot || '{"social_analysis": "monthly_competitors"}' where workspace_id = :'co';
select tests.as_user(:'co_admin');
select throws_ok(format($$select agent_request_create(%L, 'analyse_social', '{}', %L)$$, :'co', :'brand'), 'P0001', null,
  'monthly: not twice in the same month');
select tests.as_user(:'platform');
select agent_request_create(:'co', 'analyse_social', '{}', :'brand') as r2 \gset
select tests.reset_role();
select is((select jsonb_array_length(payload -> 'links') from agent_requests where id = :'r2'), 2,
  'with competitors the request carries both pages');
select is((select payload -> 'file_ids' from agent_requests where id = :'r2'), '[]'::jsonb,
  'files already analysed are not sent again');

select * from finish();
rollback;
