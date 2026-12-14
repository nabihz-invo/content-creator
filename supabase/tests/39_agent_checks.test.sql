-- P8-T25: the schedule records each queue check; the CRM shows the last one (platform admin only).
begin;
\ir _helpers.sql
select plan(8);

select tests.create_user('ac-admin@example.com') as admin \gset
select tests.create_user('ac-platform@example.com') as platform \gset
insert into platform_admins (user_id) values (:'platform');
select tests.workspace_of(:'admin') as ws \gset

select tests.as_service();
select agent_record_check('mac', 0, false, 'nothing to do');
select agent_record_check('pc', 2, true, 'session started') as c \gset
select agent_end_session(:'c', 0, 'session finished');
insert into agent_checks (host, checked_at, open_requests) values ('old', now() - interval '40 days', 0);
select agent_record_check('mac', 0, false, 'nothing to do');
select tests.reset_role();
select is((select count(*)::int from agent_checks where host = 'old'), 0, 'checks older than 30 days are pruned');
select is((select exit_code from agent_checks where id = :'c'), 0, 'the session''s end is recorded');

insert into agent_requests (workspace_id, kind) values (:'ws', 'make_plan');
select tests.as_user(:'platform');
select is((admin_agent_status() ->> 'open_requests')::int, 1, 'the open requests are counted');
select is(jsonb_array_length(admin_agent_status() -> 'hosts'), 2, 'one line per computer');
select is(admin_agent_status() -> 'last_session' ->> 'host', 'pc', 'the last session is shown');
select tests.as_user(:'admin');
select throws_ok($$select admin_agent_status()$$, 'P0001', null, 'company users cannot read it');
select throws_ok($$select count(*) from agent_checks$$, '42501', null, 'nor the table');
select throws_ok($$select agent_record_check('x', 0, false)$$, '42501', null, 'nor record checks');
select tests.reset_role();

select * from finish();
rollback;
