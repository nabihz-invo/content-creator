-- P8-T09…T12: plans, monthly periods, payments that activate them, and the limits the database enforces.
begin;
\ir _helpers.sql
select no_plan();

create function tests.move(p uuid, st public.project_status) returns void language sql security definer set search_path = '' as $$
  select public.transition_project(p, st);
$$;
create function tests.start(p uuid) returns void language sql security definer set search_path = '' as $$
  select tests.move(p, 'analyzing');
$$;
create function tests.idea(p_ws uuid, p_actor uuid, p_text text, p_format text, p_lang text default 'bilingual')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  v_id := tests.new_project(p_ws, p_actor, p_text, false);
  update public.content_projects set post_format = p_format, language = p_lang where content_projects.id = v_id;
  return v_id;
end $$;
grant execute on all functions in schema tests to authenticated, service_role;

select tests.create_account('pu-platform@example.com') as padmin \gset
insert into public.platform_admins (user_id) values (:'padmin');
select tests.create_account('pu-editor@example.com') as editor \gset
select tests.create_account('pu-reviewer@example.com') as reviewer \gset
select tests.create_account('pu-third@example.com') as third \gset
select tests.create_user('pu-other@example.com') as other \gset

-- ---------------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select public.admin_save_plan('{"code": "starter", "name": "Starter", "price": 100, "currency": "usd",
  "quotas": {"carousel": 2, "reel": 1, "image": 1}, "max_seats": 2, "max_brands": 1}') as plan \gset
select throws_ok($$select public.admin_save_plan('{"code": "bad", "name": "Bad", "quotas": {"video": 3}}')$$,
  'P0001', null, 'unknown format in quotas refused');
select throws_ok($$select public.admin_save_plan('{"code": "bad", "name": "Bad", "quotas": {"reel": 1.5}}')$$,
  'P0001', null, 'fractional quota refused');
select throws_ok($$select public.admin_save_plan('{"code": "bad", "name": "Bad", "color": "red"}')$$,
  'P0001', null, 'unknown plan field refused');
select is((select currency from public.admin_plans() where id = :'plan'), 'USD', 'currency stored upper case');
select public.admin_create_company('Plan Co', 'plan-co') as co \gset
select public.admin_set_company_status(:'co', 'active');
select public.admin_set_member(:'co', :'editor', 'editor');
select tests.reset_role();
select tests.default_brand(:'co') as brand \gset
insert into public.brand_members (brand_id, user_id) values (:'brand', :'editor');

select tests.as_user(:'editor');
select throws_ok($$select count(*) from public.plans$$, '42501', null, 'company users can''t read the plan catalog');
select throws_ok($$select public.admin_save_plan('{"code": "x", "name": "X"}')$$, 'P0001', null, 'company users can''t edit plans');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Assign → waits for payment → nothing can be requested
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select public.admin_assign_plan(:'co', :'plan') as sub \gset
select is((select status from public.admin_subscriptions(:'co') where id = :'sub'), 'pending_payment', 'a paid plan waits for payment');
select is((select period_end - period_start from public.admin_subscriptions(:'co') where id = :'sub') between 28 and 31, true, 'one monthly period');
select throws_ok(format($$select public.admin_assign_plan(%L, %L)$$, :'co', :'plan'), 'P0001', null, 'overlapping period refused');
select is(public.admin_company_usage(:'co') ->> 'state', 'payment_pending', 'usage: payment pending');
select tests.reset_role();
select throws_ok(format($$select tests.new_project(%L, %L, 'before paying', false)$$, :'co', :'editor'),
  'P0001', 'plan_required: no active plan (payment pending or the month has ended)', 'no idea before payment');

-- Payment activates the period
select tests.as_user(:'padmin');
select public.admin_record_payment(:'sub', 100, 'usd', 'whish', null, 'W-123') ->> 'invoice_number' as inv \gset
select matches(:'inv'::text, '^INV-[0-9]{4}-[0-9]{4}$', 'invoice number INV-YYYY-NNNN');
select is((select status from public.admin_subscriptions(:'co') where id = :'sub'), 'active', 'payment activates the period');
select tests.reset_role();
select tests.as_user(:'editor');
select is(public.company_usage(:'co') ->> 'state', 'active', 'company sees an active plan');
select is((public.company_usage(:'co') -> 'ideas' ->> 'limit')::int, 4, 'idea cap = total post quota (2+1+1)');
select is((select count(*)::int from public.payments), 0, 'an editor doesn''t see payments');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Ideas: cap = total quota; declined ideas free their place
-- ---------------------------------------------------------------------------
select tests.idea(:'co', :'editor', 'carousel one', 'carousel') as c1 \gset
select tests.idea(:'co', :'editor', 'carousel two', 'carousel') as c2 \gset
select tests.idea(:'co', :'editor', 'image en', 'image', 'en') as i1 \gset
select tests.idea(:'co', :'editor', 'reel both', 'reel') as r1 \gset
select throws_ok(format($$select tests.new_project(%L, %L, 'fifth idea', false)$$, :'co', :'editor'),
  'P0001', null, 'fifth idea refused (cap 4)');
select tests.move(:'r1', 'cancelled');
select lives_ok(format($$select tests.idea(%L, %L, 'reel replaced', 'reel')$$, :'co', :'editor'), 'a declined idea frees its place');
select (select id from public.content_projects where original_idea = 'reel replaced') as r2 \gset

-- ---------------------------------------------------------------------------
-- Posts: one unit per language, per format, reserved at start
-- ---------------------------------------------------------------------------
select lives_ok(format($$select tests.start(%L)$$, :'c1'), 'bilingual carousel starts (2 of 2 carousel units)');
select is((select count(*)::int from public.usage_entries where project_id = :'c1' and status = 'reserved'), 2, 'EN + AR = 2 units reserved');
select throws_ok(format($$select tests.start(%L)$$, :'c2'), 'P0001', null, 'second carousel refused: carousel quota used');
select lives_ok(format($$select tests.start(%L)$$, :'i1'), 'English-only image uses 1 unit');
select throws_ok(format($$select tests.start(%L)$$, :'r2'), 'P0001', null, 'bilingual reel needs 2 units, plan has 1');

-- Cancelling before delivery gives the units back
select tests.move(:'c1', 'cancelled');
select is((select count(*)::int from public.usage_entries where project_id = :'c1' and status = 'released'), 2, 'cancel releases the units');
select lives_ok(format($$select tests.move(%L, 'ready_to_publish')$$, :'c2'),
  'the other carousel can go ahead now (a finished post jumps from new to ready)');

-- Sent back to new for changes (client review) and finished again: not counted twice
select tests.move(:'c2', 'new');
select lives_ok(format($$select tests.move(%L, 'ready_to_publish')$$, :'c2'), 'finishing again after changes is not counted again');
select is((select count(*)::int from public.usage_entries where project_id = :'c2' and status <> 'released'), 2, 'still 2 units');

-- A start needs a format
select tests.reset_role();
select tests.as_service();
select public.admin_set_overrides(:'sub', '{"quotas": {"image": 3}}');
select tests.reset_role();
-- (cap is now 2+1+3 = 6 ideas; 4 live ideas so far)
select tests.new_project(:'co', :'editor', 'no format yet', false) as nf \gset
select throws_ok(format($$select tests.start(%L)$$, :'nf'), 'P0001', null, 'start refused until the format is chosen');

-- Overrides: extra reels for this month
select tests.as_service();
select public.admin_set_overrides(:'sub', '{"quotas": {"image": 3, "reel": 2}}');
select tests.reset_role();
select lives_ok(format($$select tests.start(%L)$$, :'r2'), 'override gives 2 reel units: bilingual reel starts');

-- Delivery consumes
select tests.as_service();
select public.deliver_post(:'c2', 'en');
select tests.reset_role();
select tests.as_user(:'editor');
select is((public.company_usage(:'co') -> 'formats' -> 'carousel' ->> 'delivered')::int, 1, 'one carousel version delivered');
select is((public.company_usage(:'co') -> 'formats' -> 'carousel' ->> 'in_progress')::int, 1, 'the other language still in progress');
select is((public.company_usage(:'co') -> 'formats' -> 'carousel' ->> 'left')::int, 0, 'no carousel left');
select throws_ok($$select public.deliver_post(gen_random_uuid(), 'en')$$, '42501', null, 'only the service role delivers');
select tests.reset_role();

-- Who may read usage
select tests.as_user(:'other');
select throws_ok(format($$select public.company_usage(%L)$$, :'co'), 'P0001', null, 'another company can''t read this usage');
select is((select count(*)::int from public.usage_entries where workspace_id = :'co'), 0, 'another company sees no usage rows');
select is((select count(*)::int from public.subscriptions where workspace_id = :'co'), 0, 'another company sees no periods');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Seats and brands
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select lives_ok(format($$select public.admin_set_member(%L, %L, 'reviewer')$$, :'co', :'reviewer'), 'second user fits (2 seats)');
select throws_ok(format($$select public.admin_set_member(%L, %L, 'viewer')$$, :'co', :'third'), 'P0001', null, 'third user refused (2 seats)');
select tests.reset_role();
select throws_ok(format($$insert into public.brands (workspace_id, name) values (%L, 'Second brand')$$, :'co'),
  'P0001', null, 'second brand refused (1 brand)');

-- ---------------------------------------------------------------------------
-- Void, expiry, suspension, renewal, internal company
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select public.admin_void_payment((select id from public.admin_payments(:'co') limit 1), 'bounced');
select is((select status from public.admin_subscriptions(:'co') where id = :'sub'), 'pending_payment', 'voiding the only payment pauses the plan');
select public.admin_record_payment(:'sub', 100, 'USD', 'bank_transfer');
select tests.reset_role();

-- Move the month into the past (its ideas with it, as they would have been created then)
update public.subscriptions set period_start = current_date - 40, period_end = current_date - 10 where id = :'sub';
update public.content_projects set created_at = created_at - interval '20 days' where workspace_id = :'co';
select throws_ok(format($$select tests.new_project(%L, %L, 'after the month', false)$$, :'co', :'editor'),
  'P0001', null, 'expired month: no new idea (read-only)');
select tests.as_user(:'editor');
select is(public.company_usage(:'co') ->> 'state', 'expired', 'usage: expired');
select ok((select count(*) from public.content_projects where workspace_id = :'co') > 0, 'expired: posts still visible');
select tests.reset_role();

select tests.as_user(:'padmin');
select public.admin_renew_subscription(:'co') as sub2 \gset
select is((select status from public.admin_subscriptions(:'co') where id = :'sub2'), 'pending_payment', 'renewal waits for payment');
select is((select overrides from public.admin_subscriptions(:'co') where id = :'sub2'), '{}'::jsonb, 'overrides do not carry over');
select public.admin_record_payment(:'sub2', 100, 'USD', 'cash');
select tests.reset_role();
select tests.as_user(:'editor');
select is((public.company_usage(:'co') -> 'ideas' ->> 'used')::int, 0, 'new month counts from zero (no carry-over)');
select tests.reset_role();

select tests.as_user(:'padmin');
select public.admin_set_company_status(:'co', 'suspended');
select tests.reset_role();
select throws_ok(format($$select tests.new_project(%L, %L, 'while suspended', false)$$, :'co', :'editor'),
  'P0001', null, 'suspended company: no new idea');

select tests.workspace_of(:'other') as internal_ws \gset
select lives_ok(format($$select tests.new_project(%L, %L, 'internal ' || g, false) from generate_series(1, 8) g$$, :'internal_ws', :'other'),
  'internal company: no limits');

select * from finish();
rollback;
