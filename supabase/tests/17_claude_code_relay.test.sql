-- P5-T19 / P8-T23: a stage waiting for Claude Code parks its job; its model request is an
-- `answer_stage` request in the agent queue; the runner claims it, answers it, and the job wakes up
-- without having spent an attempt.
begin;
\ir _helpers.sql
select plan(12);

select tests.create_user('relay-admin@example.com') as admin \gset
select tests.workspace_of(:'admin') as ws \gset
select tests.new_project(:'ws', :'admin', 'relay test idea', false) as p \gset
select (create_job(:'p', 'analysis', 'n8n', 'relay-1')).id as j \gset

select start_job(:'j', 'edge:test');
insert into agent_requests (workspace_id, project_id, job_id, kind, payload, key)
  values (:'ws', :'p', :'j', 'answer_stage', '{"stage": "analysis", "params": {"model": "claude-opus-5-5"}}', 'k-1');
select defer_job(:'j', 'edge:test');
select is((select status::text from workflow_jobs where id = :'j'), 'queued', 'the waiting job goes back to the queue');
select is((select attempts from workflow_jobs where id = :'j'), 0, '…without spending an attempt');
select ok((select next_run_at > now() + interval '1 day' from workflow_jobs where id = :'j'), '…and sleeps until its reply arrives');
select ok(exists (select 1 from workflow_events where workflow_job_id = :'j' and event_type = 'job.waiting_for_ai'), 'the wait is in the history');

select is((select count(*)::int from agent_claim('session-1', null, array['generate_ideas', 'revise'])), 0,
  'a session asking for other kinds does not get the stage request');
select (agent_claim('runner-1', null, array['answer_stage'])).id as r \gset
select is((select status from agent_requests where id = :'r'), 'working', 'the runner claims the request');
select is((select count(*)::int from agent_claim('runner-2', null, array['answer_stage'])), 0, 'a claimed request is not handed out twice');

select agent_done(:'r', 'runner-1', '{"content":[{"type":"text","text":"{}"}]}');
select is((select status from agent_requests where id = :'r'), 'done', 'the reply is stored');
select ok((select next_run_at <= now() from workflow_jobs where id = :'j'), 'the reply wakes the job');

insert into agent_requests (workspace_id, project_id, job_id, kind, payload, key)
  values (:'ws', :'p', :'j', 'answer_stage', '{"stage": "analysis", "params": {}}', 'k-2');
select (agent_claim('runner-1', null, array['answer_stage'])).id as r2 \gset
select agent_fail(:'r2', 'runner-1', 'Claude Code failed');
select is((select status || ':' || error from agent_requests where id = :'r2'), 'failed:Claude Code failed', 'a failure is stored for the stage to report');

select tests.as_user(:'admin');
select is((select count(*)::int from agent_requests where kind = 'answer_stage'), 0, 'company users do not see model requests');
select throws_ok($$select agent_claim('me')$$, '42501', null, 'company users cannot claim');
select tests.reset_role();

select * from finish();
rollback;
