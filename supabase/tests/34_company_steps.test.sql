-- P8-T15: five company steps (Idea → Plan → Visuals → Post → Ready), company decisions, 3 rounds of changes.
begin;
\ir _helpers.sql
select plan(37);

select tests.create_user('cs-admin@example.com') as admin \gset
select tests.create_user('cs-editor@example.com') as editor \gset
select tests.create_user('cs-rev@example.com') as reviewer \gset
select tests.create_user('cs-viewer@example.com') as viewer \gset
select tests.create_user('cs-out@example.com') as outsider \gset
select tests.workspace_of(:'admin') as ws \gset
select tests.workspace_of(:'outsider') as ws_out \gset
select tests.add_member(:'ws', :'editor', 'editor');
select tests.add_member(:'ws', :'reviewer', 'reviewer');
select tests.add_member(:'ws', :'viewer', 'viewer');

create function pg_temp.step(p uuid) returns text language sql as $$
  select post_step(c) || '/' || post_step_state(c) from content_projects c where c.id = p;
$$;
-- Moves a project to script_in_review with a fresh script version in review.
create function pg_temp.to_plan_review(p uuid, v int) returns uuid language plpgsql as $$
declare b uuid; s uuid;
begin
  select id into b from content_briefs where project_id = p order by version desc limit 1;
  if b is null then
    insert into content_briefs (project_id, version, brief, content_hash, validation_status)
    values (p, 1, '{}', repeat('b', 64), 'valid') returning id into b;
  end if;
  perform set_config('cc.in_transition', 'on', true);
  update content_projects set status = 'script_in_review', current_stage = 'script_review' where id = p;
  perform set_config('cc.in_transition', 'off', true);
  insert into scripts (project_id, brief_id, version, content, content_hash)
  values (p, b, v, '{}', repeat(v::text, 64)) returning id into s;
  return s;
end $$;

-- 1. Idea
select tests.new_project(:'ws', :'admin', 'company idea', false) as p \gset
select is(pg_temp.step(:'p'), 'idea/your_turn', 'a new idea waits for the company');
select throws_ok(format($$select review_step(%L, %L, 'idea', 'approved')$$, :'reviewer', :'p'), 'P0001', null,
  'reviewers cannot start a post (it uses the quota)');
select throws_ok(format($$select review_step(%L, %L, 'idea', 'approved')$$, :'viewer', :'p'), 'P0001', null,
  'viewers cannot decide');
select throws_ok(format($$select review_step(%L, %L, 'idea', 'approved')$$, :'outsider', :'p'), 'P0001', null,
  'another company cannot decide');
select throws_ok(format($$select review_step(%L, %L, 'plan', 'approved')$$, :'editor', :'p'), 'P0001', null,
  'a decision on another step is refused');
select throws_ok(format($$select review_step(%L, %L, 'idea', 'changes_requested', ' ')$$, :'editor', :'p'), 'P0001', null,
  'requesting changes needs a comment');
select throws_ok(format($$select review_step(%L, %L, 'idea', 'maybe')$$, :'editor', :'p'), 'P0001', null,
  'only approve, request changes or decline');

select review_step(:'editor', :'p', 'idea', 'changes_requested', 'Focus on warehouse owners');
select is((select body from idea_comments where project_id = :'p'), 'Focus on warehouse owners', 'changes on an idea become a note for the agent');
select is(pg_temp.step(:'p'), 'idea/working', 'the idea waits for the agent while the note is open');
select is((select post_revisions_left(c) from content_projects c where id = :'p'), 3, 'idea changes do not use a revision');
update idea_comments set status = 'addressed', addressed_at = now() where project_id = :'p';
select is(pg_temp.step(:'p'), 'idea/your_turn', 'the revised idea is back with the company');

select review_step(:'editor', :'p', 'idea', 'approved') as r \gset
select is((select status::text from content_projects where id = :'p'), 'analyzing', 'approving the idea starts the post');
select is(pg_temp.step(:'p'), 'plan/working', 'the technical stages show as Plan, AIPHIN working');
select is((select count(*)::int from workflow_jobs where project_id = :'p' and stage = 'analysis' and status = 'queued'), 1,
  'the analysis job is queued for the job runner');

-- 2. Plan: three rounds of changes, then the fourth is refused
select pg_temp.to_plan_review(:'p', 1);
select is(pg_temp.step(:'p'), 'plan/your_turn', 'a script in review is the company''s Plan decision');
select review_step(:'reviewer', :'p', 'plan', 'changes_requested', 'Shorter hook');
select is((select status::text from content_projects where id = :'p'), 'generating_script', 'plan changes go back to the agent');
select is((select post_revisions_left(c) from content_projects c where id = :'p'), 2, 'one revision used');
select pg_temp.to_plan_review(:'p', 2);
select review_step(:'reviewer', :'p', 'plan', 'changes_requested', 'Mention Beirut');
select pg_temp.to_plan_review(:'p', 3);
select review_step(:'reviewer', :'p', 'plan', 'changes_requested', 'Arabic first');
select is((select post_revisions_left(c) from content_projects c where id = :'p'), 0, 'three revisions used');
select pg_temp.to_plan_review(:'p', 4);
select throws_ok(format($$select review_step(%L, %L, 'plan', 'changes_requested', 'Once more')$$, :'reviewer', :'p'),
  'P0001', 'limit_reached: this post has used its 3 rounds of changes', 'the fourth round of changes is refused');
select review_step(:'reviewer', :'p', 'plan', 'approved');
select is((select status from scripts where project_id = :'p' and version = 4), 'approved', 'approving the plan approves the latest script');
select is(pg_temp.step(:'p'), 'visuals/working', 'after the plan comes Visuals');
select is((select count(*)::int from post_reviews where project_id = :'p'), 6, 'every decision is recorded');
select throws_ok(format($$update post_reviews set comment = 'x' where project_id = %L$$, :'p'), '42501', null,
  'decisions cannot be changed');

-- 3. Decline at Plan: admins/editors only; stops the post and its jobs
select tests.new_project(:'ws', :'admin', 'second idea', false) as p2 \gset
select review_step(:'admin', :'p2', 'idea', 'approved');
select pg_temp.to_plan_review(:'p2', 1);
select throws_ok(format($$select review_step(%L, %L, 'plan', 'declined')$$, :'reviewer', :'p2'), 'P0001', null,
  'reviewers cannot stop a post');
select review_step(:'editor', :'p2', 'plan', 'declined', 'Not relevant any more');
select is(pg_temp.step(:'p2'), 'cancelled/stopped', 'declining stops the post');
select is((select count(*)::int from workflow_jobs where project_id = :'p2' and status in ('queued', 'running')), 0,
  'its open jobs are cancelled');

-- 4. Decline an idea
select tests.new_project(:'ws', :'admin', 'third idea', false) as p3 \gset
select review_step(:'editor', :'p3', 'idea', 'declined');
select is(pg_temp.step(:'p3'), 'cancelled/stopped', 'a declined idea is cancelled');

-- 5. Finished HTML post: Post step → Ready
select (create_project(:'ws', :'admin', jsonb_build_object('title', 'CS-01', 'original_idea', 'plan row',
    'input_source', 'csv', 'brand_id', tests.default_brand(:'ws'), 'content_type', 'carousel',
    'source_metadata', jsonb_build_object('origin', 'content_plan_import', 'plan_id', 'CS-01')),
    repeat('9', 64), false, 'content-plan:test:CS-01', false) ->> 'project_id') as p4 \gset
select save_imported_media(:'p4', jsonb_build_array(jsonb_build_object('language', 'en', 'kind', 'carousel_slide',
  'slide_index', 1, 'file_name', 'slide-01.png', 'storage_path', :'p4' || '/imported/en/s1.png', 'mime_type', 'image/png',
  'file_size', 1000, 'width', 1080, 'height', 1350, 'checksum', repeat('a', 64))));
select is(pg_temp.step(:'p4'), 'post/your_turn', 'finished files wait for the company as Post');
select review_step(:'reviewer', :'p4', 'post', 'changes_requested', 'Slide 1 logo is too small');
select is(pg_temp.step(:'p4'), 'post/working', 'changes on the post go back to AIPHIN');
select is((select count(*)::int from agent_requests where project_id = :'p4' and kind = 'revise'), 0,
  'an internal company''s post changes stay on the owner''s list, not the queue (P8-T19)');
select is((select source_metadata -> 'review' ->> 'status' from content_projects where id = :'p4'), 'changes_requested',
  'the existing post review is used');

-- 5b. Decline a finished company post (origin 'company', not a content-plan import): the post stops and its files go
select (create_project(:'ws', :'admin', jsonb_build_object('title', 'CS-02', 'original_idea', 'company idea',
    'input_source', 'manual', 'brand_id', tests.default_brand(:'ws'), 'content_type', 'carousel',
    'source_metadata', jsonb_build_object('origin', 'company')),
    repeat('8', 64), false, 'company:test:CS-02', false) ->> 'project_id') as p5 \gset
update workspaces set kind = 'customer' where id = :'ws'; -- a customer company's posts take finished files (P8-T19)
select save_imported_media(:'p5', jsonb_build_array(jsonb_build_object('language', 'en', 'kind', 'carousel_slide',
  'slide_index', 1, 'file_name', 'slide-01.png', 'storage_path', :'p5' || '/imported/en/s1.png', 'mime_type', 'image/png',
  'file_size', 1000, 'width', 1080, 'height', 1350, 'checksum', repeat('c', 64))));
select throws_ok(format($$select discard_imported_post(%L, %L, 'not for us')$$, :'admin', :'p5'), 'P0001',
  'validation_failed: only imported content can be discarded here', 'the owner''s Discard still takes imported posts only');
select review_step(:'editor', :'p5', 'post', 'declined');
select is(pg_temp.step(:'p5'), 'cancelled/stopped', 'a company can decline its finished post');
select is((select count(*)::int from imported_media where project_id = :'p5'), 0, 'the declined post''s files are removed');

-- 6. Reading: members see the decisions of their company only
select tests.as_user(:'viewer');
select is((select count(*)::int from post_reviews where project_id = :'p'), 6, 'company members read their decisions');
select is((select post_step(c) from content_projects c where id = :'p'), 'visuals', 'the step is a column members can read');
select tests.as_user(:'outsider');
select is((select count(*)::int from post_reviews), 0, 'another company sees none');
select tests.reset_role();

select * from finish();
rollback;
