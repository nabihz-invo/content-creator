-- P8-T23: the agent's request queue: who can ask for what, one company at a time, leases, idea notes.
begin;
\ir _helpers.sql
select plan(30);

select tests.create_user('aq-a-admin@example.com') as a_admin \gset
select tests.create_account('aq-a-editor@example.com') as a_editor \gset
select tests.create_account('aq-a-reviewer@example.com') as a_reviewer \gset
select tests.create_user('aq-b-admin@example.com') as b_admin \gset
select tests.create_user('aq-platform@example.com') as platform \gset
select tests.workspace_of(:'a_admin') as a \gset
select tests.workspace_of(:'b_admin') as b \gset
update workspaces set kind = 'internal' where id in (:'a', :'b');
select tests.add_member(:'a', :'a_editor', 'editor');
select tests.add_member(:'a', :'a_reviewer', 'reviewer');
insert into platform_admins (user_id) values (:'platform');
select tests.default_brand(:'a') as a_brand \gset
select tests.default_brand(:'b') as b_brand \gset
select tests.new_project(:'a', :'a_admin', 'queue test idea A', false) as a_post \gset

-- ---------------------------------------------------------------------------
-- Asking for work
-- ---------------------------------------------------------------------------
select tests.as_user(:'a_editor');
select agent_request_create(:'a', 'generate_ideas', '{"topic": "Ramadan stock tips", "count": 5}', :'a_brand', null, 'ideas-1') as r1 \gset
select is(agent_request_create(:'a', 'generate_ideas', '{"topic": "again"}', :'a_brand', null, 'ideas-1'), :'r1'::uuid,
  'the same key returns the same request (a retry never duplicates it)');
select is((select count(*)::int from agent_requests where workspace_id = :'a'), 1, 'one request stored');
select throws_ok(format($$select agent_request_create(%L, 'make_post', '{}')$$, :'a'), 'P0001', null, 'a company user cannot file team work');
select throws_ok(format($$select agent_request_create(%L, 'answer_stage', '{}')$$, :'a'), 'P0001', null, 'nobody files a stage request by hand');
select throws_ok(format($$select agent_request_create(%L, 'generate_ideas', '{"count": 50}')$$, :'a'), 'P0001', null, 'at most 30 ideas at a time');
select throws_ok(format($$select agent_request_create(%L, 'revise', '{}', %L)$$, :'a', :'b_brand'), 'P0001', null, 'another company''s brand is refused');
select tests.as_user(:'a_reviewer');
select throws_ok(format($$select agent_request_create(%L, 'generate_ideas', '{}')$$, :'a'), 'P0001', null, 'reviewers cannot ask for work');
select tests.as_user(:'b_admin');
select throws_ok(format($$select agent_request_create(%L, 'generate_ideas', '{}')$$, :'a'), 'P0001', null, 'B cannot ask for work in A');
select is((select count(*)::int from agent_requests where workspace_id = :'a'), 0, 'B sees none of A''s requests');
select throws_ok(format($$select agent_request_comment(%L, 'hi')$$, :'r1'), 'P0001', null, 'B cannot comment on A''s request');
select throws_ok(format($$select agent_request_cancel(%L)$$, :'r1'), 'P0001', null, 'B cannot cancel A''s request');
select tests.as_user(:'platform');
select lives_ok(format($$select agent_request_create(%L, 'make_prompts', '{"summary": "prompts"}', %L, %L)$$, :'a', :'a_brand', :'a_post'),
  'the platform admin files team work');
select tests.reset_role();
select ok(exists (select 1 from workflow_events where project_id = :'a_post' and event_type = 'agent.requested'),
  'a request about a post is in its history');

-- Comments and cancel
select tests.as_user(:'a_admin');
select lives_ok(format($$select agent_request_comment(%L, 'Focus on wholesale')$$, :'r1'), 'a member comments');
select is((select author_kind from agent_request_comments where request_id = :'r1'), 'team', 'an internal company''s comment is the team''s');
select tests.as_user(:'a_editor');
select agent_request_create(:'a', 'make_plan', '{"month": "2027-01"}') as r_plan \gset
select lives_ok(format($$select agent_request_cancel(%L, 'not needed')$$, :'r_plan'), 'the requester cancels an open request');
select throws_ok(format($$select agent_request_cancel(%L)$$, :'r_plan'), 'P0001', null, 'a cancelled request cannot be cancelled again');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- The agent: one company at a time, leases, done / fail
-- ---------------------------------------------------------------------------
update agent_requests set created_at = now() - interval '3 hours' where id = :'r1';
insert into agent_requests (workspace_id, kind, payload, created_at) values (:'b', 'generate_ideas', '{}', now() - interval '2 hours')
  returning id as b1 \gset
select id as a2 from agent_requests where kind = 'make_prompts' \gset
update agent_requests set created_at = now() - interval '1 hour' where id = :'a2';

select is((agent_claim('s1')).id, :'r1'::uuid, 'the oldest request first');
select is((agent_claim('s1')).id, :'a2'::uuid, 'then the same company''s next one, before an older one of another company');
select throws_ok(format($$select agent_claim('s1', %L)$$, :'b'), 'P0001', null, 'a worker holding A''s work cannot take B''s');
select throws_ok(format($$select agent_done(%L, 's2', '{}')$$, :'r1'), 'P0001', null, 'only the worker holding it finishes it');
select agent_done(:'r1', 's1', '{"ideas": 5}');
select agent_fail(:'a2', 's1', 'session ended', true);
select is((select status || '|' || coalesce(locked_by, '-') from agent_requests where id = :'a2'), 'open|-', 'a retry puts it back in the queue');
select is((agent_claim('s1', null, array['generate_ideas'])).id, :'b1'::uuid, 'with nothing held, the next company''s work');
update agent_requests set lease_until = now() - interval '1 minute' where id = :'b1';
select is((agent_claim('s2', :'b', array['generate_ideas'])).id, :'b1'::uuid, 'an expired lease is taken again');
select is((select attempts from agent_requests where id = :'b1'), 2, 'the attempt is counted');

-- ---------------------------------------------------------------------------
-- Idea notes become revise requests; answering the note closes it
-- ---------------------------------------------------------------------------
insert into idea_comments (project_id, author_id, body) values (:'a_post', :'a_admin', 'Make it about Ramadan') returning id as note \gset
select is((select kind || '|' || status || '|' || (payload ->> 'note') from agent_requests where key = 'idea-comment:' || :'note'),
  'revise|open|Make it about Ramadan', 'an idea note puts a revise request in the queue');
select address_idea_comment(:'note', 'Reworked for Ramadan', 'IDEA ramadan');
select is((select status || '|' || (result ->> 'response') from agent_requests where key = 'idea-comment:' || :'note'),
  'done|Reworked for Ramadan', 'answering the note closes the request');

-- ---------------------------------------------------------------------------
-- A customer company needs an active plan, and ideas count against the cap
-- ---------------------------------------------------------------------------
select tests.as_user(:'platform');
select admin_create_company('Queue Co', 'queue-co') as co \gset
select admin_set_member(:'co', :'a_editor', 'editor');
select tests.as_user(:'a_editor');
select throws_ok(format($$select agent_request_create(%L, 'generate_ideas', '{"count": 1}')$$, :'co'), 'P0001', null,
  'no work before the company is active with a plan');
select tests.as_user(:'platform');
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "aq-free", "name": "Free", "price": 0, "currency": "usd", "quotas": {"image": 2}}') as plan \gset
select admin_assign_plan(:'co', :'plan');
select tests.as_user(:'a_editor');
select throws_ok(format($$select agent_request_create(%L, 'generate_ideas', '{"count": 5}')$$, :'co'), 'P0001', null,
  'more ideas than the plan has left are refused');
select lives_ok(format($$select agent_request_create(%L, 'generate_ideas', '{"count": 2}')$$, :'co'), 'within the cap it is filed');
select tests.reset_role();

select * from finish();
rollback;
