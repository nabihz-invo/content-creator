-- P8-T14: the admin app's reads (platform admins only), company logins created through the API helper,
-- and D13: only the platform admin adds people to a company.
begin;
\ir _helpers.sql
select plan(19);

select tests.create_account('aa-platform@example.com') as padmin \gset
insert into public.platform_admins (user_id) values (:'padmin');
select tests.create_account('aa-editor@example.com') as editor \gset
select tests.create_account('aa-new@example.com') as newbie \gset
select tests.create_user('aa-company-admin@example.com') as cadmin \gset

select tests.as_user(:'padmin');
select public.admin_create_company('Admin App Co', 'admin-app-co') as co \gset
select public.admin_set_company_status(:'co', 'active');
select public.admin_save_plan('{"code": "aa-plan", "name": "AA plan", "price": 20, "quotas": {"carousel": 3, "image": 2}}') as plan \gset
select public.admin_assign_plan(:'co', :'plan') as sub \gset
select public.admin_record_payment(:'sub', 20, 'USD', 'cash');
select public.admin_set_member(:'co', :'editor', 'editor');
select tests.reset_role();
select tests.default_brand(:'co') as brand \gset
insert into public.brand_members (brand_id, user_id) values (:'brand', :'editor');
select tests.new_project(:'co', :'editor', 'first admin-app post', false) as post \gset

-- ---------------------------------------------------------------------------
-- Company cards, members, brands, posts
-- ---------------------------------------------------------------------------
select tests.as_user(:'padmin');
select is((select plan_name from public.admin_company_cards() where id = :'co'), 'AA plan', 'card shows the plan');
select is((select period_status from public.admin_company_cards() where id = :'co'), 'active', 'card shows the period status');
select is((select usage ->> 'state' from public.admin_company_cards() where id = :'co'), 'active', 'card carries the usage summary');
select is((select (usage -> 'ideas' ->> 'limit')::int from public.admin_company_cards() where id = :'co'), 5, '… with the idea cap');
select is((select members from public.admin_company_cards() where id = :'co'), 1, 'card counts users');
select is((select email from public.admin_company_members(:'co')), 'aa-editor@example.com', 'members list shows the email');
select is((select brand_ids from public.admin_company_members(:'co')), array[:'brand']::uuid[], '… and the brands they reach');
select is((select posts from public.admin_company_brands(:'co')), 1, 'brands list counts posts');
select is((select title from public.admin_company_posts(:'co')), 'first admin-app post', 'view as company lists the posts (read only)');
select tests.reset_role();

select tests.as_user(:'editor');
select throws_ok($$select * from public.admin_company_cards()$$, 'P0001', null, 'a company user can''t list company cards');
select throws_ok(format($$select * from public.admin_company_members(%L)$$, :'co'), 'P0001', null, '… or members');
select throws_ok(format($$select * from public.admin_company_posts(%L)$$, :'co'), 'P0001', null, '… or posts through the admin view');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- D13: only the platform admin adds people
-- ---------------------------------------------------------------------------
select tests.as_user(:'cadmin');
select throws_ok(format($$select public.add_workspace_member(%L, 'aa-new@example.com', 'editor')$$, tests.workspace_of(:'cadmin')),
  'P0001', null, 'a company admin can''t add people to their own company any more');
select tests.reset_role();
select tests.as_user(:'padmin');
select throws_ok(format($$select public.add_workspace_member(%L, 'aa-new@example.com', 'client')$$, :'co'),
  'P0001', null, 'clients aren''t added through add_workspace_member');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- The API's helper for new logins (service role; the caller is checked and logged)
-- ---------------------------------------------------------------------------
select throws_ok(format($$select public.admin_add_member_as(%L, %L, %L, 'reviewer')$$, :'cadmin', :'co', :'newbie'),
  'P0001', null, 'a non platform admin caller is refused');
select lives_ok(format($$select public.admin_add_member_as(%L, %L, %L, 'reviewer')$$, :'padmin', :'co', :'newbie'),
  'platform admin caller adds the new login');
select is((select role::text from public.workspace_members where workspace_id = :'co' and user_id = :'newbie'), 'reviewer', 'with the chosen role');
select is((select actor_id from public.audit_log where table_name = 'workspace_members' order by id desc limit 1), :'padmin'::uuid,
  'the audit log records the platform admin who did it');
select tests.as_user(:'editor');
select throws_ok(format($$select public.admin_add_member_as(%L, %L, %L, 'admin')$$, :'padmin', :'co', :'editor'),
  '42501', null, 'browsers can''t call the helper (service role only)');
select tests.reset_role();

select * from finish();
rollback;
