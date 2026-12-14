-- P8-T05: post pages stored as text, their pictures as brand page files on R2 (kind 'asset').
begin;
\ir _helpers.sql
select plan(23);

select tests.create_user('hd-admin@example.com') as admin \gset
select tests.create_user('hd-client@example.com') as client \gset
select tests.create_user('hd-out@example.com') as outsider \gset
select tests.workspace_of(:'admin') as ws \gset
select tests.workspace_of(:'outsider') as other \gset
select tests.default_brand(:'ws') as brand \gset
select tests.default_brand(:'other') as other_brand \gset
insert into public.workspace_members (workspace_id, user_id, role) values (:'ws', :'client', 'client');
insert into public.brand_members (brand_id, user_id) values (:'brand', :'client');

select (create_project(:'ws', :'admin', jsonb_build_object('title', 'HD-01 · page', 'original_idea', 'plan row HD-01',
  'input_source', 'csv', 'content_type', 'carousel',
  'source_metadata', jsonb_build_object('origin', 'content_plan_import', 'plan_id', 'HD-01')),
  repeat('c', 64), false, 'content-plan:test:HD-01', false) ->> 'project_id') as p \gset
update public.content_projects set brand_id = :'brand' where id = :'p';

-- ---------------------------------------------------------------------------
-- Page files
-- ---------------------------------------------------------------------------
select tests.as_service();
select (public.file_request_upload(null, :'ws', 'asset', 'BG-56.jpg', 'image/jpeg', 300000, :'brand',
        null, null, null, repeat('1', 64))).id as bg \gset
select (public.file_request_upload(null, :'ws', 'asset', 'BG-56.thumb.webp', 'image/webp', 20000, :'brand',
        null, 'thumb:' || :'bg', null, repeat('2', 64))).id as thumb \gset
select (public.file_request_upload(null, :'other', 'asset', 'x.png', 'image/png', 1000, :'other_brand',
        null, null, null, repeat('3', 64))).id as foreign_file \gset
select throws_ok(format($$select public.file_request_upload(null, %L, 'asset', 'x.png', 'image/png', 1000)$$, :'ws'),
  '23514', null, 'a page file belongs to a brand');
select throws_ok(format($$select public.file_request_upload(null, %L, 'asset', 'again.jpg', 'image/jpeg', 300000, %L, null, null, null, %L)$$,
  :'ws', :'brand', repeat('1', 64)), '23505', null, 'the same file is stored once per brand');
select throws_ok(format($$select public.file_request_upload(%L, %L, 'asset', 'x.png', 'image/png', 1000, %L)$$, :'admin', :'ws', :'brand'),
  'P0001', null, 'company users can''t upload page files (the publish script does)');
select lives_ok(format($$select public.file_request_upload(null, %L, 'asset', 'logo.svg', 'image/svg+xml', 4000, %L)$$, :'ws', :'brand'),
  'pages may use SVG pictures');
select public.file_mark_ready(null, :'bg', 300000);
select public.file_mark_ready(null, :'thumb', 20000);
select public.file_mark_ready(null, :'foreign_file', 1000);
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Pages as text
-- ---------------------------------------------------------------------------
create function pg_temp.page(lang text, i int, sum text, files jsonb, html text default '<html>@@file:x@@</html>',
  path text default null)
returns jsonb language sql as $$
  select jsonb_build_object('language', lang, 'kind', 'html', 'slide_index', i,
    'file_name', 'slide-' || lpad(i::text, 2, '0') || '.html', 'html', html, 'storage_path', path,
    'mime_type', 'text/html', 'file_size', length(html), 'width', 1080, 'height', 1350,
    'checksum', rpad(sum, 64, '0'), 'metadata', jsonb_build_object('files', files));
$$;

select tests.as_service();
select throws_ok(format($$select save_imported_media(%L, %L)$$, :'p',
    jsonb_build_array(pg_temp.page('en', 1, 'a1', jsonb_build_array(:'foreign_file')))),
  'P0001', null, 'a page can''t use another company''s file');
select throws_ok(format($$select save_imported_media(%L, %L)$$, :'p',
    jsonb_build_array(pg_temp.page('en', 1, 'a1', '[]', '<html></html>', :'p' || '/html/en/x.html'))),
  'P0001', null, 'a page is stored as text or as a file, not both');
select throws_ok(format($$select save_imported_media(%L, %L)$$, :'p',
    jsonb_build_array(pg_temp.page('en', 1, 'a1', '[]') || '{"kind": "carousel_slide"}')),
  'P0001', null, 'only html pages are stored as text');
select is(save_imported_media(:'p', jsonb_build_array(pg_temp.page('en', 1, 'a1', jsonb_build_array(:'bg')))) ->> 'new', '1',
  'a page is saved as text');
select is(save_imported_media(:'p', jsonb_build_array(pg_temp.page('en', 1, 'a1', jsonb_build_array(:'bg')))) ->> 'unchanged', '1',
  'saving the same page again changes nothing');
select tests.reset_role();
select ok((select has_html and storage_path is null and released_at is null and html like '<html>%'
           from public.imported_media where project_id = :'p'), 'stored as text, not in Storage, not released');
select throws_ok(format($$update public.imported_media set html = null where project_id = %L$$, :'p'),
  '23514', null, 'a page row keeps its text or a file unless it was released');

-- ---------------------------------------------------------------------------
-- Links (the API signs these keys)
-- ---------------------------------------------------------------------------
select tests.as_service();
select is((select r2_key from public.file_view_keys(:'admin', array[:'bg']::uuid[])),
  (select r2_key from public.files where id = :'bg'), 'the viewer gets the file');
select is((select r2_key from public.file_view_keys(:'admin', array[:'bg']::uuid[], true)),
  (select r2_key from public.files where id = :'thumb'), 'grids get the small copy');
select is((select count(*)::int from public.file_view_keys(:'client', array[:'bg']::uuid[])), 1,
  'a client login of the brand sees the page files');
select is((select count(*)::int from public.file_view_keys(:'outsider', array[:'bg']::uuid[])), 0,
  'another company sees nothing');
select is((select count(*)::int from public.file_view_keys(:'admin', array[:'foreign_file']::uuid[])), 0,
  'and the company sees nothing of the other company');
select throws_ok(format($$select * from public.file_view_keys(%L, %L::uuid[])$$, :'admin',
    (select array_agg(gen_random_uuid()) from generate_series(1, 501))),
  'P0001', null, 'at most 500 files at once');
select tests.reset_role();

select tests.as_user(:'client');
select is((select count(*)::int from public.files where id = :'bg'), 1, 'RLS: the client reads the page file record');
select tests.as_user(:'outsider');
select is((select count(*)::int from public.files where id = :'bg'), 0, 'RLS: another company does not');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Clean-up of files no page uses
-- ---------------------------------------------------------------------------
select tests.as_service();
select is((select count(*)::int from public.unused_page_files(:'brand') where id in (:'bg', :'thumb')), 0,
  'files a page uses (and their small copies) are kept');
select is(save_imported_media(:'p', jsonb_build_array(pg_temp.page('en', 1, 'a2', '[]'))) ->> 'replaced', '1',
  'the page changes and no longer uses the background');
select is((select count(*)::int from public.unused_page_files(:'brand') where id in (:'bg', :'thumb')), 2,
  'the background and its small copy are listed for removal');
select is((select count(*)::int from public.unused_page_files(:'other_brand')), 1,
  'each brand is cleaned on its own');
select tests.reset_role();

select * from finish();
rollback;
