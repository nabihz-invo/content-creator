-- P8-T07: companies (workspaces) with profile and status, platform admins, no self sign-up, viewer role.
begin;
\ir _helpers.sql
select plan(35);

-- No self sign-up: a new account gets a profile and nothing else
select tests.create_account('co-new@example.com') as newbie \gset
select ok(exists (select 1 from public.profiles where id = :'newbie'), 'new account gets a profile');
select is((select count(*)::int from public.workspace_members where user_id = :'newbie'), 0, 'new account belongs to no company');
select is((select count(*)::int from public.workspaces where created_by = :'newbie'), 0, 'new account gets no personal workspace');
select tests.as_user(:'newbie');
select is((select count(*)::int from public.workspaces), 0, 'new account sees no company');
select is((select count(*)::int from public.content_projects), 0, 'new account sees no post');
select tests.reset_role();

-- Defaults on a workspace
insert into public.workspaces (name) values ('Beirut Trading & Co') returning id as ws_auto \gset
select matches((select slug from public.workspaces where id = :'ws_auto'), '^beirut-trading-co-[0-9a-f]{6}$', 'slug made from the name');
insert into public.workspaces (name) values ('شركة بيروت') returning id as ws_ar \gset
select matches((select slug from public.workspaces where id = :'ws_ar'), '^company-[0-9a-f]{6}$', 'Arabic-only name gets a generic slug');
select is((select status from public.workspaces where id = :'ws_auto'), 'pending', 'new company starts pending');
select is((select kind from public.workspaces where id = :'ws_auto'), 'customer', 'new company is a customer');
select throws_ok(format($$update public.workspaces set slug = 'other-slug' where id = %L$$, :'ws_auto'),
  'P0001', null, 'a slug never changes');

-- Platform admin vs everyone else
select tests.create_account('co-platform@example.com') as padmin \gset
insert into public.platform_admins (user_id) values (:'padmin');
select tests.create_user('co-owner@example.com') as company_admin \gset

select tests.as_user(:'company_admin');
select throws_ok($$select * from public.admin_companies()$$, 'P0001', null, 'company admin cannot list companies');
select throws_ok($$select public.admin_create_company('Nope')$$, 'P0001', null, 'company admin cannot create a company');
select is((select count(*)::int from public.platform_admins), 0, 'company admin sees no platform admin row');
select tests.reset_role();

select tests.as_user(:'padmin');
select ok((select count(*) from public.platform_admins) = 1, 'platform admin sees their own row');
select lives_ok($$select public.admin_create_company('Acme Trading', 'acme', 'Acme Trading SARL', 'lb', 'ops@acme.example', '+961 1 000000')$$,
  'platform admin creates a company');
select tests.reset_role();
select (select id from public.workspaces where slug = 'acme') as acme \gset
select is((select status from public.workspaces where id = :'acme'), 'pending', 'created company is pending');
select is((select country from public.workspaces where id = :'acme'), 'LB', 'country stored upper case');
select tests.as_user(:'padmin');
select throws_ok($$select public.admin_create_company('Acme 2', 'acme')$$, 'P0001', null, 'duplicate slug refused');
select throws_ok($$select public.admin_create_company('Bad', 'Bad Slug!')$$, 'P0001', null, 'bad slug refused');
select lives_ok(format($$select public.admin_update_company(%L, '{"legal_name": "Acme Trading SAL", "contact_phone": "+961 3 111111"}')$$, :'acme'),
  'platform admin updates the profile');
select throws_ok(format($$select public.admin_update_company(%L, '{"status": "active"}')$$, :'acme'),
  'P0001', null, 'status cannot be changed through the profile patch');
select throws_ok(format($$select public.admin_set_company_status(%L, 'paid')$$, :'acme'), 'P0001', null, 'unknown status refused');
select lives_ok(format($$select public.admin_set_company_status(%L, 'active')$$, :'acme'), 'platform admin activates the company');
select is((select status from public.admin_companies() where id = :'acme'), 'active', 'admin list shows the new status');

-- Platform admins reach companies only through the admin RPCs, not through RLS
select is((select count(*)::int from public.workspaces where id = :'acme'), 0, 'platform admin is not a member: RLS hides the company');

-- Members: company roles only
select tests.create_account('co-editor@example.com') as editor \gset
select tests.create_account('co-reviewer@example.com') as reviewer \gset
select tests.create_account('co-viewer@example.com') as viewer \gset
select lives_ok(format($$select public.admin_set_member(%L, %L, 'editor')$$, :'acme', :'editor'), 'add an editor');
select lives_ok(format($$select public.admin_set_member(%L, %L, 'reviewer')$$, :'acme', :'reviewer'), 'add a reviewer');
select lives_ok(format($$select public.admin_set_member(%L, %L, 'viewer')$$, :'acme', :'viewer'), 'add a viewer');
select throws_ok(format($$select public.admin_set_member(%L, %L, 'client')$$, :'acme', :'viewer'), 'P0001', null,
  'client role is not set through admin_set_member');
select tests.reset_role();
select tests.as_service();
select is((select members from public.admin_companies() where id = :'acme'), 3, 'service role lists the company with 3 members');
select tests.reset_role();

-- Viewer reads, never writes
insert into public.brand_members (brand_id, user_id)
  select tests.default_brand(:'acme'), u from unnest(array[:'editor', :'reviewer', :'viewer']::uuid[]) u;
-- P8-T11: a customer company needs an active plan before posts can be added (free internal plan here)
select tests.as_service();
select public.admin_assign_plan(:'acme', (select id from public.plans where code = 'internal')) \gset
select tests.reset_role();
select tests.new_project(:'acme', :'editor', 'Acme first post') as post \gset
select tests.as_user(:'viewer');
select is((select count(*)::int from public.content_projects where id = :'post'), 1, 'viewer sees the company post');
select throws_ok(format($$insert into public.idea_comments (project_id, author_id, body) values (%L, %L, 'hi')$$, :'post', :'viewer'),
  '42501', null, 'viewer cannot comment');
update public.content_projects set title = 'viewer edit' where id = :'post';
select tests.reset_role();
select isnt((select title from public.content_projects where id = :'post'), 'viewer edit', 'viewer cannot edit a post');
select tests.as_user(:'reviewer');
select lives_ok(format($$insert into public.idea_comments (project_id, author_id, body) values (%L, %L, 'looks good')$$, :'post', :'reviewer'),
  'reviewer can comment');
select tests.reset_role();

-- Company admin can rename the company but not change its status
select tests.as_user(:'company_admin');
select throws_ok(format($$update public.workspaces set status = 'active' where id = %L$$, tests.workspace_of(:'company_admin')),
  '42501', null, 'company admin cannot change the status');
select tests.reset_role();

select * from finish();
rollback;
