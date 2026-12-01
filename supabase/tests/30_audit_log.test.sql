-- P8-T13: every admin and approval action leaves an audit row (who, what, before/after); only platform
-- admins read it; nobody can change it.
begin;
\ir _helpers.sql
select plan(30);

create function tests.last_audit(p_table text)
returns public.audit_log language sql stable security definer set search_path = '' as $$
  select * from public.audit_log where table_name = p_table order by id desc limit 1;
$$;
-- transition_project is called by the API (service role) on the user's behalf; auth.uid() stays the user
create function tests.move(p uuid, st public.project_status) returns void language sql security definer set search_path = '' as $$
  select public.transition_project(p, st);
$$;
grant execute on all functions in schema tests to authenticated, service_role;

select tests.create_account('au-platform@example.com') as padmin \gset
insert into public.platform_admins (user_id) values (:'padmin');
select is((tests.last_audit('platform_admins')).actor_kind, 'system', 'a seed/migration is logged as system');
select tests.create_account('au-editor@example.com') as editor \gset
select tests.create_account('au-reviewer@example.com') as reviewer \gset
select tests.create_user('au-outsider@example.com') as outsider \gset

-- ---------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select public.admin_create_company('Audit Co', 'audit-co') as co \gset
select tests.reset_role();
select is((tests.last_audit('workspaces')).action, 'insert', 'creating a company is logged');
select is((tests.last_audit('workspaces')).actor_id, :'padmin'::uuid, '… with who did it');
select is((tests.last_audit('workspaces')).actor_kind, 'platform_admin', '… as a platform admin');
select is((tests.last_audit('workspaces')).workspace_id, :'co'::uuid, '… and the company');
select is((tests.last_audit('workspaces')).after ->> 'name', 'Audit Co', '… with the new row');

select tests.as_user(:'padmin');
select public.admin_set_company_status(:'co', 'active');
select tests.reset_role();
select is((tests.last_audit('workspaces')).before ->> 'status', 'pending', 'a status change is logged: before');
select is((tests.last_audit('workspaces')).after ->> 'status', 'active', '… and after');
select ok(not ((tests.last_audit('workspaces')).after ? 'name'), 'unchanged fields are left out');

select count(*) as n0 from public.audit_log \gset
update public.workspaces set name = name where id = :'co';
select is((select count(*) from public.audit_log), :'n0'::bigint, 'a no-op update writes nothing');

select tests.as_user(:'padmin');
select public.admin_set_member(:'co', :'editor', 'editor');
select public.admin_set_member(:'co', :'reviewer', 'reviewer');
select public.admin_set_member(:'co', :'reviewer', 'viewer');
select tests.reset_role();
select is((tests.last_audit('workspace_members')).before ->> 'role', 'reviewer', 'role change logged: before');
select is((tests.last_audit('workspace_members')).after ->> 'role', 'viewer', 'role change logged: after');
select tests.as_user(:'padmin');
select public.admin_set_member(:'co', :'reviewer', 'reviewer');
select public.admin_save_plan('{"code": "au-basic", "name": "Basic", "price": 50, "currency": "USD", "quotas": {"image": 5}}') as plan \gset
select tests.reset_role();
select is((tests.last_audit('plans')).workspace_id, null, 'a plan is a global row (no company)');
select tests.as_user(:'padmin');
select public.admin_assign_plan(:'co', :'plan') as sub \gset
select public.admin_record_payment(:'sub', 50, 'USD', 'whish', null, 'W-1') ->> 'payment_id' as pay \gset
select public.admin_void_payment(:'pay', 'wrong amount');
select tests.reset_role();
select is((select count(*)::int from public.audit_log where table_name = 'payments' and row_id = :'pay'), 2,
  'a payment and its void are both logged');
select is((tests.last_audit('payments')).after ->> 'void_reason', 'wrong amount', 'the void reason is in the log');
select is((select string_agg(after ->> 'status', ',' order by id) from public.audit_log
            where table_name = 'subscriptions' and row_id = :'sub' and after ? 'status'),
  'pending_payment,active,pending_payment', 'the period''s status history: assigned, paid, voided');

-- ---------------------------------------------------------------------------
-- Approval actions
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select public.admin_record_payment(:'sub', 50, 'USD', 'cash');
select tests.reset_role();
select tests.default_brand(:'co') as brand \gset
insert into public.brand_members (brand_id, user_id) values (:'brand', :'editor'), (:'brand', :'reviewer');
select is((tests.last_audit('brand_members')).workspace_id, :'co'::uuid, 'brand membership is logged under its company');
select tests.new_project(:'co', :'editor', 'audit post', false) as post \gset
select tests.as_user(:'reviewer');
select tests.move(:'post', 'cancelled');
select tests.reset_role();
select is((tests.last_audit('content_projects')).actor_id, :'reviewer'::uuid, 'declining a post is logged with the reviewer');
select is((tests.last_audit('content_projects')).after ->> 'status', 'cancelled', '… and the new status');
select ok(not ((tests.last_audit('content_projects')).after ? 'original_idea'), 'the post text is not copied into the log');

insert into public.approvals (project_id, stage, artifact_type, artifact_id, artifact_version, artifact_hash, decision, reviewer_id, comment)
  values (:'post', 'script', 'script', gen_random_uuid(), 1, repeat('a', 64), 'changes_requested', :'reviewer', 'shorter please');
select is((tests.last_audit('approvals')).after ->> 'decision', 'changes_requested', 'an approval decision is logged');
select is((tests.last_audit('approvals')).workspace_id, :'co'::uuid, '… under the post''s company');

-- ---------------------------------------------------------------------------
-- Secrets never reach the log
-- ---------------------------------------------------------------------------
select is(private.audit_redact('{"name": "x", "elevenlabs_api_key": "sk-1", "nested": {"access_token": "t"}}'),
  '{"name": "x", "elevenlabs_api_key": "[redacted]", "nested": {"access_token": "[redacted]"}}'::jsonb,
  'keys, tokens and secrets are redacted (also nested)');

-- ---------------------------------------------------------------------------
-- Who reads it, and nobody changes it
-- ---------------------------------------------------------------------------
select tests.as_user(:'editor');
select throws_ok($$select count(*) from public.audit_log$$, '42501', null, 'a company user can''t read the table');
select throws_ok($$select * from public.admin_audit_log()$$, 'P0001', null, 'a company user can''t call admin_audit_log');
select tests.reset_role();
select tests.as_user(:'padmin');
select throws_ok($$select count(*) from public.audit_log$$, '42501', null, 'even a platform admin reads only through the function');
select is((select count(*)::int from public.admin_audit_log(:'co') where workspace_id is distinct from :'co'::uuid), 0,
  'filter by company returns only that company');
select ok((select count(*) from public.admin_audit_log(:'co', 'payments')) >= 3, 'filter by table');
select is((select actor_email from public.admin_audit_log(:'co', 'payments') limit 1), 'au-platform@example.com', 'the actor''s email is shown');
select tests.reset_role();

select throws_ok($$update public.audit_log set action = 'delete'$$, '42501', null, 'rows can''t be changed (even by the owner)');

select * from finish();
rollback;
