-- P8-T33: brand asset library: codes, who writes, the company's decisions, month plan links.
begin;
\ir _helpers.sql
select plan(22);

select tests.create_user('ba-platform@example.com') as platform \gset
select tests.create_account('ba-admin@example.com') as co_admin \gset
select tests.create_user('ba-other@example.com') as other \gset
insert into platform_admins (user_id) values (:'platform');
select tests.as_user(:'platform');
select admin_create_company('Asset Co', 'asset-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_save_brand(:'co', null, 'Asset Brand', array['en'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "ba-plan", "name": "Plan", "price": 0, "quotas": {"image": 5}}') as plan \gset
select admin_assign_plan(:'co', :'plan');

-- The team writes entries; codes per kind
select brand_asset_save(:'brand', 'image', 'A shelf being scanned', 'photo prompt') as a1 \gset
select brand_asset_save(:'brand', 'image', 'A happy shop owner') as a2 \gset
select brand_asset_save(:'brand', 'music', 'Upbeat track', null, 'reels', 'Licensed from X', null, 'to_make') as m1 \gset
select tests.reset_role();
select is((select array_agg(code order by code) from brand_library where brand_id = :'brand'), array['IMG-01', 'IMG-02', 'MU-01'],
  'codes count up per kind');
select is((select status from brand_library where id = :'m1'), 'to_make', 'an entry can start as to_make');
select tests.as_user(:'co_admin');
select throws_ok(format($$select brand_asset_save(%L, 'image', 'x')$$, :'brand'), 'P0001', null, 'a company cannot write entries');
select is((select count(*)::int from brand_library where brand_id = :'brand'), 3, 'the company reads its library');
select tests.as_user(:'other');
select is((select count(*)::int from brand_library), 0, 'another company reads none');
select throws_ok(format($$select brand_asset_review(%L, 'approve')$$, :'a1'), 'P0001', null, 'another company cannot decide');

-- Prompt: approve → to_make; comment → a revise request for the agent
select tests.as_user(:'co_admin');
select is(brand_asset_review(:'a1', 'approve'), 'to_make', 'an agreed prompt is to be made');
select throws_ok(format($$select brand_asset_review(%L, 'comment')$$, :'a2'), 'P0001', null, 'a comment needs words');
select is(brand_asset_review(:'a2', 'comment', 'Make her older'), 'proposed', 'a commented prompt stays proposed');
select tests.reset_role();
select is((select payload ->> 'asset_id' from agent_requests where kind = 'revise' and brand_id = :'brand'), :'a2',
  'the comment files a revise request for the agent');

-- The file: attach (team) → uploaded → approved / again
insert into files (workspace_id, brand_id, kind, file_name, mime_type, size_bytes, r2_key, status)
  values (:'co', :'brand', 'image', 'shelf.png', 'image/png', 10, 'companies/' || :'co' || '/image/f/shelf.png', 'ready') returning id as f1 \gset
select tests.as_user(:'co_admin');
select throws_ok(format($$select brand_asset_attach(%L, %L)$$, :'a1', :'f1'), 'P0001', null, 'a company does not attach files');
select tests.as_user(:'platform');
select lives_ok(format($$select brand_asset_attach(%L, %L)$$, :'a1', :'f1'), 'AIPHIN attaches the made picture');
select is((select status from admin_brand_assets(:'co') where id = :'a1'), 'uploaded', 'it waits for the company');
select tests.as_user(:'co_admin');
select is(brand_asset_review(:'a1', 'comment', 'Brighter please'), 'to_make', 'asking again sends it back to be made');
select tests.as_user(:'platform');
select brand_asset_attach(:'a1', :'f1');
select tests.as_user(:'co_admin');
select is(brand_asset_review(:'a1', 'approve'), 'approved', 'the company approves the file');
select tests.as_user(:'platform');
select throws_ok(format($$select brand_asset_save(%L, 'image', 'changed', null, null, null, null, 'proposed', %L)$$, :'brand', :'a1'),
  'P0001', null, 'an approved entry is not changed');

-- Month plans: reuse needs an approved code; new assets become to_make entries on approval
select tests.as_user(:'co_admin');
select agent_request_create(:'co', 'make_month_plan', jsonb_build_object('month', to_char(date_trunc('month', now()), 'YYYY-MM-DD')), :'brand') as r1 \gset
select tests.reset_role();
select agent_claim('ba-worker', :'co', array['make_month_plan']);
select throws_ok(format($$select month_plan_save(%L, %L)$$, :'r1', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('post_date', date_trunc('month', now())::date + 1, 'format', 'image', 'topic', 't', 'key_message', 'k',
                     'assets', '[{"kind": "image", "shows": "x", "code": "IMG-02", "reuse": true}]'::jsonb)))),
  'P0001', null, 'reusing an entry that is not approved is refused');
select month_plan_save(:'r1', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('post_date', date_trunc('month', now())::date + 1, 'format', 'image', 'topic', 'Scan day', 'key_message', 'k',
                     'assets', '[{"kind": "image", "shows": "x", "code": "IMG-01", "reuse": true},
                                 {"kind": "background", "shows": "Green gradient", "prompt": "gradient"}]'::jsonb)))) as v1 \gset
select id as i1 from month_plan_items where plan_id = :'v1' \gset
select tests.as_user(:'co_admin');
select (month_plan_item_review(:'i1', 'approve') ->> 'project_id') as p1 \gset
select tests.reset_role();
select is((select code || ':' || status from brand_library where project_id = :'p1'), 'BG-01:to_make',
  'the new background is a to_make entry of the post');
select is((select count(*)::int from brand_library where project_id = :'p1'), 1, 'the reused picture is not added again');
select is((select jsonb_array_length(source_metadata -> 'assets') from content_projects where id = :'p1'), 2,
  'the idea lists both assets');
select is((select source_metadata -> 'assets' -> 1 ->> 'code' from content_projects where id = :'p1'), 'BG-01',
  'with the new entry''s code');
select tests.as_user(:'platform');
select lives_ok(format($$select brand_asset_retire(%L)$$, :'m1'), 'the team retires an entry');

select * from finish();
rollback;
