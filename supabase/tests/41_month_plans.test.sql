-- P8-T32: month plans: asking, versions, approving posts into ideas (idea cap), changes.
begin;
\ir _helpers.sql
select plan(30);

select tests.create_user('mp-platform@example.com') as platform \gset
select tests.create_account('mp-admin@example.com') as co_admin \gset
select tests.create_account('mp-viewer@example.com') as co_viewer \gset
select tests.create_user('mp-other@example.com') as other \gset
insert into platform_admins (user_id) values (:'platform');

select tests.as_user(:'platform');
select admin_create_company('Plan Co', 'plan-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_set_member(:'co', :'co_viewer', 'viewer');
select admin_save_brand(:'co', null, 'Plan Brand', array['en', 'ar'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "mp-plan", "name": "Three ideas", "price": 0, "quotas": {"image": 2, "carousel": 1}}') as plan \gset
select admin_assign_plan(:'co', :'plan');
select tests.reset_role();
insert into brand_members (brand_id, user_id) values (:'brand', :'co_viewer');
select to_char(date_trunc('month', now()), 'YYYY-MM-DD') as m \gset

-- Asking
select tests.as_user(:'co_admin');
select throws_ok(format($$select agent_request_create(%L, 'make_month_plan', '{"month": "2020-01-01"}', %L)$$, :'co', :'brand'),
  'P0001', null, 'a past month is refused');
select agent_request_create(:'co', 'make_month_plan', jsonb_build_object('month', :'m', 'note', 'Ramadan offers', 'team_note', 'x'), :'brand') as r1 \gset
select throws_ok(format($$select agent_request_create(%L, 'make_month_plan', %L, %L)$$, :'co', jsonb_build_object('month', :'m'), :'brand'),
  'P0001', null, 'one plan for the month on its way at a time');
select tests.reset_role();
select is((select payload from agent_requests where id = :'r1'), jsonb_build_object('month', :'m', 'company_note', 'Ramadan offers'),
  'the company''s note is kept as its note; it cannot write the team''s');
select tests.as_user(:'co_viewer');
select throws_ok(format($$select agent_request_create(%L, 'make_month_plan', %L, %L)$$, :'co', jsonb_build_object('month', :'m'), :'brand'),
  'P0001', null, 'a viewer cannot ask');

-- The agent writes version 1
select tests.reset_role();
select throws_ok(format($$select month_plan_save(%L, '{"items": []}')$$, :'r1'), 'P0001', null, 'the request must be claimed first');
select agent_claim('mp-worker', :'co');
select throws_ok(format($$select month_plan_save(%L, '{"items": [{"post_date": "2020-01-05", "format": "image", "topic": "t", "key_message": "k"}]}')$$, :'r1'),
  'P0001', null, 'posts are dated inside the month');
select month_plan_save(:'r1', jsonb_build_object('summary', 'Four posts', 'items', jsonb_build_array(
  jsonb_build_object('post_date', (:'m'::date + 2), 'format', 'image', 'topic', 'Post one', 'key_message', 'One',
                     'assets', '[{"kind": "image", "shows": "a shelf", "prompt": "shelf photo", "reuse": false}]'::jsonb),
  jsonb_build_object('post_date', (:'m'::date + 5), 'format', 'carousel', 'topic', 'Post two', 'key_message', 'Two'),
  jsonb_build_object('post_date', (:'m'::date + 9), 'format', 'image', 'language', 'ar', 'topic', 'Post three', 'key_message', 'Three'),
  jsonb_build_object('post_date', (:'m'::date + 12), 'format', 'reel', 'topic', 'Post four', 'key_message', 'Four')))) as v1 \gset
select agent_done(:'r1', 'mp-worker', jsonb_build_object('plan_id', :'v1'));
select is((select version from month_plans where id = :'v1'), 1, 'version 1');
select is((select company_note from month_plans where id = :'v1'), 'Ramadan offers', 'the plan keeps the company''s note');
select is((select count(*)::int from month_plan_items where plan_id = :'v1'), 4, 'four posts');

-- Reading
select tests.as_user(:'co_viewer');
select is((select count(*)::int from month_plan_items where plan_id = :'v1'), 4, 'a viewer of the brand reads the plan');
select (select id from month_plan_items where plan_id = :'v1' and position = 1) as i1 \gset
select throws_ok(format($$select month_plan_item_review(%L, 'approve')$$, :'i1'), 'P0001', null, 'a viewer cannot decide');
select tests.as_user(:'other');
select is((select count(*)::int from month_plans), 0, 'another company sees no plan');
select throws_ok(format($$select month_plan_item_review(%L, 'approve')$$, :'i1'), 'P0001', null, 'another company cannot decide');

-- Deciding post by post
select tests.as_user(:'co_admin');
select (month_plan_item_review(:'i1', 'approve') ->> 'project_id') as p1 \gset
select tests.reset_role();
select is((select status::text from content_projects where id = :'p1'), 'new', 'an approved post becomes an idea');
select is((select post_format from content_projects where id = :'p1'), 'image', 'with its format');
select is((select source_metadata ->> 'preferred_date' from content_projects where id = :'p1'), (:'m'::date + 2)::text, 'and its date');
select tests.as_user(:'co_admin');
select (select id from month_plan_items where plan_id = :'v1' and position = 2) as i2 \gset
select (select id from month_plan_items where plan_id = :'v1' and position = 3) as i3 \gset
select (select id from month_plan_items where plan_id = :'v1' and position = 4) as i4 \gset
select lives_ok(format($$select month_plan_item_review(%L, 'decline', 'not for us')$$, :'i4'), 'a post is declined');
select throws_ok(format($$select month_plan_item_review(%L, 'change')$$, :'i2'), 'P0001', null, 'a change needs a comment');
select lives_ok(format($$select month_plan_item_review(%L, 'change', 'make it about Eid')$$, :'i2'), 'a change is noted on a post');

-- Changes → a new request → version 2 keeps the approved post
select is(month_plan_review(:'v1', 'request_changes', 'more reels') ->> 'status', 'changes_requested', 'the version closes');
select tests.reset_role();
select id as r2 from agent_requests where kind = 'make_month_plan' and status = 'open' and brand_id = :'brand' \gset
select is((select payload ->> 'revise_of' from agent_requests where id = :'r2'), :'v1', 'the next request points at the version to revise');
select agent_claim('mp-worker', :'co');
select month_plan_save(:'r2', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('post_date', (:'m'::date + 2), 'format', 'image', 'topic', 'Post one', 'key_message', 'One', 'from_item', :'i1'),
  jsonb_build_object('post_date', (:'m'::date + 5), 'format', 'carousel', 'topic', 'Eid post', 'key_message', 'Two', 'from_item', :'i2'),
  jsonb_build_object('post_date', (:'m'::date + 9), 'format', 'image', 'topic', 'Post three', 'key_message', 'Three', 'from_item', :'i3'),
  jsonb_build_object('post_date', (:'m'::date + 14), 'format', 'reel', 'topic', 'Reel', 'key_message', 'Five')))) as v2 \gset
select agent_done(:'r2', 'mp-worker', '{}');
select is((select version from month_plans where id = :'v2'), 2, 'version 2');
select is((select status || ':' || project_id from month_plan_items where plan_id = :'v2' and position = 1), 'approved:' || :'p1',
  'the post approved before keeps its idea');

-- Approve all: the cap (3 ideas: 1 used, 3 pending) refuses it as a whole
select tests.as_user(:'co_admin');
select throws_ok(format($$select month_plan_review(%L, 'approve')$$, :'v2'), 'P0001', null, 'more posts than ideas left: refused');
select tests.reset_role();
select is((select count(*)::int from content_projects where workspace_id = :'co'), 1, 'nothing half-done');
select tests.as_user(:'co_admin');
select (select id from month_plan_items where plan_id = :'v2' and position = 4) as j4 \gset
select lives_ok(format($$select month_plan_item_review(%L, 'decline')$$, :'j4'), 'decline one');
select is(month_plan_review(:'v2', 'approve') ->> 'status', 'approved', 'then the rest is approved at once');
select tests.reset_role();
select is((select count(*)::int from content_projects where workspace_id = :'co'), 3, 'three ideas, the cap');

-- P8-T19: the customer's "request changes" on a finished post goes to the agent's queue
select save_imported_media(:'p1', jsonb_build_array(jsonb_build_object('language', 'en', 'kind', 'html', 'slide_index', 1,
  'file_name', 'p.html', 'html', '<p>x</p>', 'mime_type', 'text/html', 'file_size', 8, 'width', 1080, 'height', 1350,
  'checksum', repeat('b', 64))));
select is((select post_step(p) from content_projects p where id = :'p1'), 'post', 'the idea with a page is at the Post step');
select review_step(:'co_admin', :'p1', 'post', 'changes_requested', 'Slide 1 (EN): bigger logo');
select is((select payload ->> 'note' from agent_requests where project_id = :'p1' and kind = 'revise' and payload ->> 'target' = 'post'),
  'Slide 1 (EN): bigger logo', 'the change request is in the agent''s queue with the slide notes');
select * from finish();
rollback;
