-- P8-T26: the company's final approval files render_deliver; delivery consumes the units and makes the post Ready.
begin;
\ir _helpers.sql
select plan(17);

select tests.create_user('rd-platform@example.com') as platform \gset
select tests.create_account('rd-admin@example.com') as co_admin \gset
insert into platform_admins (user_id) values (:'platform');
select tests.as_user(:'platform');
select admin_create_company('Deliver Co', 'deliver-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_save_brand(:'co', null, 'Deliver Brand', array['en', 'ar'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "rd-plan", "name": "Plan", "price": 0, "quotas": {"image": 4}}') as plan \gset
select admin_assign_plan(:'co', :'plan');
select tests.reset_role();

select (create_project(:'co', :'co_admin', jsonb_build_object('title', 'Shelf day', 'original_idea', 'idea',
  'input_source', 'manual', 'content_type', 'static'), repeat('e', 64), false, 'rd:1', false) ->> 'project_id') as p \gset
update content_projects set brand_id = :'brand' where id = :'p';
create function pg_temp.page(p uuid, sum text) returns jsonb language sql as $$
  select save_imported_media(p, jsonb_build_array(
    jsonb_build_object('language', 'en', 'kind', 'html', 'slide_index', 1, 'file_name', 'en.html', 'html', '<p>en</p>',
      'mime_type', 'text/html', 'file_size', 9, 'width', 1080, 'height', 1350, 'checksum', repeat(sum, 64)),
    jsonb_build_object('language', 'ar', 'kind', 'html', 'slide_index', 1, 'file_name', 'ar.html', 'html', '<p>ar</p>',
      'mime_type', 'text/html', 'file_size', 9, 'width', 1080, 'height', 1350, 'checksum', repeat(sum, 63) || 'f')));
$$;
create function pg_temp.state(p uuid) returns text language sql as $$
  select post_step(c) || '/' || post_step_state(c) from content_projects c where c.id = p;
$$;
select pg_temp.page(:'p', 'a');

-- Approval → render_deliver, units reserved, "preparing your files"
select review_step(:'co_admin', :'p', 'post', 'approved');
select is((select status::text from content_projects where id = :'p'), 'ready_to_publish', 'the approved post is ready to publish');
select is(pg_temp.state(:'p'), 'ready/working', 'the company sees it being prepared, not Ready yet');
select is((select count(*)::int from agent_requests where project_id = :'p' and kind = 'render_deliver'), 1,
  'the approval files a render_deliver request');
select is((select count(*)::int from usage_entries where project_id = :'p' and status = 'reserved'), 2, 'one unit per language reserved');

-- Only the service role completes; files are needed for each language
select tests.as_user(:'co_admin');
select throws_ok(format($$select delivery_complete(%L, array['en'])$$, (select id from agent_requests where project_id = :'p' and kind = 'render_deliver')),
  '42501', null, 'a company user cannot mark a delivery');
select tests.as_service();
select id as req from agent_claim('rd-worker', :'co', array['render_deliver']) \gset
select is(:'req', (select id::text from agent_requests where project_id = :'p' and kind = 'render_deliver'), 'the worker claims it');
select throws_ok(format($$select delivery_complete(%L, array['en', 'ar'])$$, :'req'), 'P0001', null, 'no files uploaded: refused');
select tests.reset_role();
insert into files (workspace_id, brand_id, project_id, kind, language, file_name, mime_type, size_bytes, r2_key, status, ready_at)
  values (:'co', :'brand', :'p', 'delivery', 'en', 'slide-01.png', 'image/png', 10, 'companies/' || :'co' || '/delivery/a/en.png', 'ready', now()),
         (:'co', :'brand', :'p', 'delivery', 'ar', 'slide-01.png', 'image/png', 10, 'companies/' || :'co' || '/delivery/b/ar.png', 'ready', now());
select tests.as_service();
select is(delivery_complete(:'req', array['en', 'ar', 'xx']) -> 'languages', '["ar", "en"]'::jsonb, 'delivered in both languages');
select agent_done(:'req', 'rd-worker', '{}');
select tests.reset_role();
select is((select count(*)::int from usage_entries where project_id = :'p' and status = 'consumed'), 2, 'both units consumed');
select is(pg_temp.state(:'p'), 'ready/done', 'now the post is Ready');
select is((select usage -> 'formats' -> 'image' ->> 'delivered' from (select private.usage_summary(:'co') usage) x), '2',
  'the usage card counts two delivered posts');
select tests.as_service();
select email_enqueue_due();
select tests.reset_role();
select is((select count(*)::int from email_outbox where kind = 'post_ready' and workspace_id = :'co'), 1, 'the "post ready" email is queued');

-- The team changes the pages after delivery (the review starts over): a new approval needs a new
-- delivery; the units are not counted twice
select pg_temp.page(:'p', 'c');
select is(pg_temp.state(:'p'), 'post/your_turn', 'the changed post waits for the company again');
select review_step(:'co_admin', :'p', 'post', 'approved');
select is(pg_temp.state(:'p'), 'ready/working', 'the new approval is prepared again');
select is((select count(*)::int from agent_requests where project_id = :'p' and kind = 'render_deliver'), 2, 'a second render_deliver request');
select tests.as_service();
select id as req2 from agent_claim('rd-worker', :'co', array['render_deliver']) \gset
select delivery_complete(:'req2', array['en', 'ar']);
select tests.reset_role();
select is((select count(*)::int from usage_entries where project_id = :'p' and status <> 'released'), 2, 'still two units for the post');
select is(pg_temp.state(:'p'), 'ready/done', 'Ready again');

select * from finish();
rollback;
