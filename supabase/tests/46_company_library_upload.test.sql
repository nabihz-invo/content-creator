-- P8-T38: a company uploads the picture for one of its own library entries.
begin;
\ir _helpers.sql
select plan(12);

select tests.create_user('lu-platform@example.com') as platform \gset
select tests.create_account('lu-admin@example.com') as co_admin \gset
select tests.create_account('lu-reviewer@example.com') as reviewer \gset
select tests.create_user('lu-other@example.com') as other \gset
insert into platform_admins (user_id) values (:'platform');
select tests.as_user(:'platform');
select admin_create_company('Upload Co', 'upload-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_set_member(:'co', :'reviewer', 'reviewer');
select admin_save_brand(:'co', null, 'Upload Brand', array['en'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "lu-plan", "name": "Plan", "price": 0, "quotas": {"image": 5}, "storage_mb": 50}') as plan \gset
select admin_assign_plan(:'co', :'plan');
select brand_asset_save(:'brand', 'image', 'A tunnel with a road') as a1 \gset
select brand_asset_save(:'brand', 'image', 'Already done') as a2 \gset
select tests.reset_role();
select code as c1 from brand_library where id = :'a1' \gset

-- Who may upload a picture for an entry
select lives_ok(format($$select file_request_upload(%L, %L, 'image', 'tunnel.jpg', 'image/jpeg', 1000, %L, null, %L)$$,
  :'co_admin', :'co', :'brand', :'c1'), 'a company admin uploads the picture for its open entry');
select throws_ok(format($$select file_request_upload(%L, %L, 'image', 'x.jpg', 'image/jpeg', 1000, %L, null, 'IMG-99')$$,
  :'co_admin', :'co', :'brand'), 'P0001', null, 'a code that is not an open entry is refused');
select throws_ok(format($$select file_request_upload(%L, %L, 'image', 'x.jpg', 'image/jpeg', 1000, %L)$$,
  :'co_admin', :'co', :'brand'), 'P0001', null, 'a picture without an entry code is still uploaded by AIPHIN');
select throws_ok(format($$select file_request_upload(%L, %L, 'image', 'x.jpg', 'image/jpeg', 1000, %L, null, %L)$$,
  :'reviewer', :'co', :'brand', :'c1'), 'P0001', null, 'a reviewer cannot upload library pictures');
select throws_ok(format($$select file_request_upload(%L, %L, 'image', 'x.jpg', 'image/jpeg', 1000, %L, null, %L)$$,
  :'other', :'co', :'brand', :'c1'), 'P0001', null, 'another company cannot upload into it');

-- Attaching it approves the entry at once
insert into files (workspace_id, brand_id, kind, code, file_name, mime_type, size_bytes, r2_key, status)
  values (:'co', :'brand', 'image', :'c1', 'tunnel.jpg', 'image/jpeg', 10, 'companies/' || :'co' || '/image/f/tunnel.jpg', 'ready')
  returning id as f1 \gset
insert into files (workspace_id, brand_id, kind, file_name, mime_type, size_bytes, r2_key, status)
  values (:'co', :'brand', 'brand', 'logo.svg', 'image/svg+xml', 10, 'companies/' || :'co' || '/brand/f/logo.svg', 'ready')
  returning id as logo \gset
select tests.as_user(:'other');
select throws_ok(format($$select brand_asset_upload_own(%L, %L)$$, :'a1', :'f1'), 'P0001', null, 'another company cannot attach');
select tests.as_user(:'reviewer');
select throws_ok(format($$select brand_asset_upload_own(%L, %L)$$, :'a1', :'f1'), 'P0001', null, 'a reviewer cannot attach');
select tests.as_user(:'co_admin');
select throws_ok(format($$select brand_asset_upload_own(%L, %L)$$, :'a1', :'logo'), 'P0001', null, 'only a picture or sound file');
select is(brand_asset_upload_own(:'a1', :'f1'), 'approved', 'the company''s own picture is approved at once');
select tests.reset_role();
select is((select file_id::text || ':' || status from brand_library where id = :'a1'), :'f1' || ':approved', 'the entry holds the file');
select tests.as_user(:'co_admin');
select throws_ok(format($$select brand_asset_upload_own(%L, %L)$$, :'a1', :'f1'), 'P0001', null, 'an approved entry is not replaced');
select tests.as_user(:'platform');
select lives_ok(format($$select brand_asset_upload_own(%L, %L)$$, :'a2', :'f1'), 'the platform admin can use it too');

select * from finish();
rollback;
