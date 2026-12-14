-- P8-T22: which emails are due, to whom, once only; the sender's claim and result.
begin;
\ir _helpers.sql
select plan(22);

select tests.create_user('em-platform@example.com') as platform \gset
select tests.create_account('em-admin@example.com') as co_admin \gset
select tests.create_account('em-editor@example.com') as editor \gset
select tests.create_account('em-viewer@example.com') as viewer \gset
select tests.create_account('em-other@example.com') as other_brand_user \gset
insert into platform_admins (user_id) values (:'platform');
select tests.as_user(:'platform');
select admin_create_company('Mail Co', 'mail-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_set_member(:'co', :'editor', 'editor');
select admin_set_member(:'co', :'viewer', 'viewer');
select admin_set_member(:'co', :'other_brand_user', 'editor');
select admin_save_brand(:'co', null, 'Mail Brand', array['en', 'ar'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "em-plan", "name": "Mail plan", "price": 0, "quotas": {"image": 5}}') as plan \gset
select admin_assign_plan(:'co', :'plan');
select tests.reset_role();
update profiles set locale = 'ar' where id = :'editor';
insert into brand_members (brand_id, user_id) values (:'brand', :'editor'), (:'brand', :'viewer');

-- An idea waiting for the company
select (create_project(:'co', :'co_admin', jsonb_build_object('title', 'Scan day', 'original_idea', 'idea',
  'input_source', 'manual', 'content_type', 'static'),
  repeat('d', 64), false, 'em:1', false) ->> 'project_id') as p1 \gset
update content_projects set brand_id = :'brand' where id = :'p1';

-- Only the service role runs the mail functions
select tests.as_user(:'co_admin');
select throws_ok('select email_enqueue_due()', '42501', null, 'a company user cannot queue emails');
select throws_ok('select * from email_claim(10)', '42501', null, 'nor claim them');
select throws_ok('select count(*) from email_outbox', '42501', null, 'nor read the outbox');
select tests.as_user(:'platform');
select throws_ok('select email_enqueue_due()', '42501', null, 'the platform admin from the browser neither');

select tests.as_service();
select email_enqueue_due() as n1 \gset
select tests.reset_role();
select is((select array_agg(to_email order by to_email) from email_outbox where kind = 'review_waiting' and workspace_id = :'co'),
  array['em-admin@example.com', 'em-editor@example.com'],
  'review email: the company admin and the brand''s editor (not the viewer, not another brand''s editor)');
select is((select locale from email_outbox where to_email = 'em-editor@example.com'), 'ar', 'in the user''s language');
select is((select payload ->> 'title' from email_outbox where to_email = 'em-admin@example.com' and kind = 'review_waiting'), 'Scan day',
  'the post''s title is in the email');

select tests.as_service();
select is(email_enqueue_due(), 0, 'a second run adds nothing');
select tests.reset_role();

-- Ideas at 80 %: 4 of 5
select create_project(:'co', :'co_admin', jsonb_build_object('title', 'Idea ' || g, 'original_idea', 'idea', 'input_source', 'manual',
  'content_type', 'static'), repeat(g::text, 64), false, 'em:x' || g, false) from generate_series(2, 4) g;
select tests.as_service();
select email_enqueue_due();
select tests.reset_role();
select is((select array_agg(to_email) from email_outbox where kind = 'quota_80' and workspace_id = :'co'), array['em-admin@example.com'],
  '80 % of the quota: the company admin only');
select is((select count(*)::int from email_outbox where kind = 'plan_expiring' and workspace_id = :'co'), 0, 'the plan is not ending yet');

-- Plan ending in 3 days
update subscriptions set period_end = current_date + 3 where workspace_id = :'co' and status = 'active';
select tests.as_service();
select email_enqueue_due();
select tests.reset_role();
select is((select payload ->> 'period_end' from email_outbox where kind = 'plan_expiring' and workspace_id = :'co'), (current_date + 3)::text,
  'plan ending: the admin hears the end date');

-- A delivered post
select set_config('cc.in_transition', 'on', true);
update content_projects set status = 'ready_to_publish', current_stage = 'publish' where id = :'p1';
select set_config('cc.in_transition', 'off', true);
-- delivered for the current approval (P8-T26)
update content_projects set source_metadata = source_metadata
  || '{"review": {"status": "approved", "at": "2026-12-01T00:00:00Z"}, "delivery": {"review_at": "2026-12-01T00:00:00Z"}}'
  where id = :'p1';
insert into files (workspace_id, brand_id, project_id, kind, language, file_name, mime_type, size_bytes, r2_key, status, ready_at)
  values (:'co', :'brand', :'p1', 'delivery', 'en', 'slide-01.png', 'image/png', 10, 'companies/' || :'co' || '/delivery/f/s.png', 'ready', now());
select tests.as_service();
select email_enqueue_due();
select tests.reset_role();
select is((select array_agg(to_email order by to_email) from email_outbox where kind = 'post_ready' and workspace_id = :'co'),
  array['em-admin@example.com', 'em-editor@example.com', 'em-viewer@example.com'], 'post ready: viewers hear too');
select is((select payload -> 'languages' from email_outbox where kind = 'post_ready' and workspace_id = :'co' limit 1), '["en"]'::jsonb, 'with its languages');

-- An internal company gets no customer emails
select tests.create_user('em-int@example.com') as internal \gset
select tests.workspace_of(:'internal') as ws_int \gset
select create_project(:'ws_int', :'internal', jsonb_build_object('title', 'Internal idea', 'original_idea', 'i', 'input_source', 'manual'),
  repeat('9', 64), false, 'em:int', false);
select tests.as_service();
select email_enqueue_due();
select tests.reset_role();
select is((select count(*)::int from email_outbox where to_email = 'em-int@example.com'), 0, 'internal workspaces are not emailed');

-- Claim and mark
select tests.as_service();
select count(*)::int as claimed from email_claim(3) \gset
select tests.reset_role();
select is(:claimed, 3, 'claim takes up to the limit');
select is((select count(*)::int from email_outbox where status = 'sending'), 3, 'claimed rows are being sent');
select count(*)::int as waiting from email_outbox where status = 'pending' \gset
select tests.as_service();
select is((select count(*)::int from email_claim(100) c where c.status = 'sending'), :waiting,
  'a second claim gets only the others');
select is(email_mark((select array_agg(id) from email_outbox where kind = 'quota_80' and workspace_id = :'co'), 'sent', null, 'prov-1'), 1, 'marked sent');
select is(email_mark((select array_agg(id) from email_outbox where kind = 'plan_expiring' and workspace_id = :'co'), 'failed', 'timeout'), 1, 'a failure is noted');
select tests.reset_role();
select is((select status || ':' || attempts from email_outbox where kind = 'plan_expiring' and workspace_id = :'co'), 'pending:1', 'a failed email is tried again');
update email_outbox set created_at = now() - interval '4 days' where kind = 'plan_expiring' and workspace_id = :'co';
select tests.as_service();
select is((select count(*)::int from email_claim(100) c where c.kind = 'plan_expiring'), 0, 'old emails are not sent late');
select tests.reset_role();
select is((select status from email_outbox where kind = 'plan_expiring' and workspace_id = :'co'), 'skipped', 'they are skipped');

select * from finish();
rollback;
