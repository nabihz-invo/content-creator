-- P8-T04 + P8-T30: company files on R2: who uploads what, size and storage limits, who sees what,
-- delete, cleanup list, and the admin usage bar. The API passes the caller (actor) to each function.
begin;
\ir _helpers.sql
select plan(32);

select tests.create_account('fi-platform@example.com') as padmin \gset
insert into public.platform_admins (user_id) values (:'padmin');
select tests.create_account('fi-editor@example.com') as editor \gset
select tests.create_account('fi-reviewer@example.com') as reviewer \gset
select tests.create_account('fi-client@example.com') as client \gset
select tests.create_user('fi-outsider@example.com') as outsider \gset

select tests.as_user(:'padmin');
select public.admin_create_company('Files Co', 'files-co') as co \gset
select public.admin_set_company_status(:'co', 'active');
select public.admin_save_plan('{"code": "fi-plan", "name": "Files plan", "price": 0, "quotas": {"image": 4}, "storage_mb": 15, "max_seats": 5}') as plan \gset
select public.admin_assign_plan(:'co', :'plan') as sub \gset
select public.admin_set_member(:'co', :'editor', 'editor');
select public.admin_set_member(:'co', :'reviewer', 'reviewer');
select tests.reset_role();
select tests.default_brand(:'co') as brand \gset
insert into public.brand_members (brand_id, user_id) values (:'brand', :'editor'), (:'brand', :'reviewer');
insert into public.workspace_members (workspace_id, user_id, role) values (:'co', :'client', 'client');
insert into public.brand_members (brand_id, user_id) values (:'brand', :'client');
select tests.new_project(:'co', :'editor', 'files post', false) as post \gset

-- ---------------------------------------------------------------------------
-- Who uploads what
-- ---------------------------------------------------------------------------
select tests.as_service();
select (public.file_request_upload(:'padmin', :'co', 'image', 'Slide 1 Final.PNG', 'image/png', 2000000,
        :'brand', :'post', 'PI-01')).id as img \gset
select tests.reset_role();
select is((select r2_key from public.files where id = :'img'), format('companies/%s/image/%s/slide-1-final.png', :'co', :'img'),
  'key: companies/<company>/<kind>/<file>/<safe name>');
select is((select status from public.files where id = :'img'), 'pending', 'starts pending until the upload is confirmed');

select tests.as_service();
select throws_ok(format($$select public.file_request_upload(%L, %L, 'image', 'x.png', 'image/png', 1000, %L)$$, :'editor', :'co', :'brand'),
  'P0001', null, 'a company editor can''t upload production images (the owner does, D3)');
select lives_ok(format($$select public.file_request_upload(%L, %L, 'brand', 'logo.svg', 'image/svg+xml', 5000, %L)$$, :'editor', :'co', :'brand'),
  'a company editor uploads brand kit files');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'brand', 'logo.svg', 'image/svg+xml', 5000, %L)$$, :'reviewer', :'co', :'brand'),
  'P0001', null, 'a reviewer can''t upload');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'brand', 'x.png', 'image/png', 1000, %L)$$, :'outsider', :'co', :'brand'),
  'P0001', null, 'another company''s user can''t upload here');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'image', 'x.svg', 'image/svg+xml', 1000)$$, :'padmin', :'co'),
  'P0001', null, 'SVG only for the brand kit');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'image', 'x.exe', 'application/x-msdownload', 1000)$$, :'padmin', :'co'),
  'P0001', null, 'unknown file types refused');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'image', 'big.png', 'image/png', 11000000)$$, :'padmin', :'co'),
  'P0001', null, 'image over 10 MB refused');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'audio', 'v.mp3', 'audio/mpeg', 21000000)$$, :'padmin', :'co'),
  'P0001', null, 'audio over 20 MB refused');
select lives_ok(format($$select public.file_request_upload(null, %L, 'delivery', 'reel.mp4', 'video/mp4', 9000000, null, %L, null, 'en')$$, :'co', :'post'),
  'the agent (service role) uploads a delivered video');
select throws_ok(format($$select public.file_request_upload(null, %L, 'image', 'x.png', 'image/png', 1000, %L)$$, :'co', tests.default_brand(tests.workspace_of(:'outsider'))),
  'P0001', null, 'a brand of another company is refused');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'backup', 'b.zip', 'application/zip', 1000)$$, :'padmin', :'co'),
  'P0001', null, 'backups only by the agent');
select tests.reset_role();
select ok((select expires_at between now() + interval '89 days' and now() + interval '91 days' from public.files
           where workspace_id = :'co' and kind = 'delivery'), 'delivered files expire after 90 days');

-- Plan storage (15 MB): 2 MB + 5 KB + 9 MB used, so another 5 MB is refused
select tests.as_service();
select throws_ok(format($$select public.file_request_upload(%L, %L, 'image', 'more.png', 'image/png', 5000000)$$, :'padmin', :'co'),
  'P0001', null, 'the company''s plan storage is full');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Confirm the upload
-- ---------------------------------------------------------------------------
select tests.as_service();
select throws_ok(format($$select public.file_mark_ready(%L, %L, 1999999)$$, :'padmin', :'img'),
  'P0001', null, 'a size different from the request is refused');
select throws_ok(format($$select public.file_mark_ready(%L, %L, 2000000)$$, :'editor', :'img'),
  'P0001', null, 'only the uploader confirms');
select lives_ok(format($$select public.file_mark_ready(%L, %L, 2000000)$$, :'padmin', :'img'), 'confirmed');
select tests.reset_role();
select is((select status from public.files where id = :'img'), 'ready', 'file is ready');
update public.files set status = 'ready' where workspace_id = :'co' and kind = 'delivery';

-- ---------------------------------------------------------------------------
-- Who sees it
-- ---------------------------------------------------------------------------
select tests.as_user(:'reviewer');
select is((select count(*)::int from public.files where id = :'img'), 1, 'a reviewer of the brand sees the image');
select throws_ok($$insert into public.files (workspace_id, kind, file_name, mime_type, size_bytes, r2_key) values (gen_random_uuid(), 'image', 'x', 'image/png', 1, 'x')$$,
  '42501', null, 'nobody writes the table directly');
select tests.reset_role();
select tests.as_user(:'outsider');
select is((select count(*)::int from public.files where workspace_id = :'co'), 0, 'another company sees none');
select tests.reset_role();
select tests.as_user(:'client');
select is((select count(*)::int from public.files where workspace_id = :'co'), 0, 'a client sees nothing before the post is shown to clients');
select tests.reset_role();
select tests.as_service();
select throws_ok(format($$select public.file_for_download(%L, %L)$$, :'outsider', :'img'), 'P0001', null, 'download refused to another company');
select is((public.file_for_download(:'reviewer', :'img')).id, :'img'::uuid, 'download allowed to the reviewer');
select is((public.file_for_download(:'padmin', :'img')).id, :'img'::uuid, 'download allowed to the platform admin');

-- ---------------------------------------------------------------------------
-- Delete and cleanup
-- ---------------------------------------------------------------------------
select throws_ok(format($$select public.file_delete(%L, %L)$$, :'editor', :'img'), 'P0001', null, 'an editor can''t delete production images');
select is((public.file_delete(:'padmin', :'img')).status, 'deleted', 'the platform admin deletes it (record kept)');
select tests.reset_role();
update public.files set created_at = now() - interval '2 days' where workspace_id = :'co' and kind = 'brand';
update public.files set expires_at = now() - interval '1 day' where workspace_id = :'co' and kind = 'delivery';
select tests.as_service();
select is((select array_agg(reason order by reason) from public.files_to_clean() c
           join public.files f on f.id = c.id where f.workspace_id = :'co'),
  array['delivery_expired', 'unfinished_upload'], 'cleanup lists the unfinished upload and the expired delivery');
select tests.reset_role();

-- Admin usage bar
select tests.as_user(:'padmin');
select is((public.admin_storage_usage() ->> 'cap_bytes')::bigint, 9663676416, 'cap is 9 GB');
select tests.reset_role();
select tests.as_user(:'editor');
select throws_ok($$select public.admin_storage_usage()$$, 'P0001', null, 'only the platform admin sees the usage bar');
select throws_ok(format($$select public.file_for_download(%L, %L)$$, :'editor', :'img'), '42501', null,
  'browsers can''t call the file functions (service role only)');
select tests.reset_role();

select * from finish();
rollback;
