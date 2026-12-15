-- P8-T17: a company adds its own ideas; the idea cap and the brand rules apply.
begin;
\ir _helpers.sql
select plan(10);

select tests.create_user('ci-platform@example.com') as platform \gset
select tests.create_account('ci-admin@example.com') as co_admin \gset
select tests.create_account('ci-editor@example.com') as editor \gset
select tests.create_account('ci-viewer@example.com') as viewer \gset
insert into platform_admins (user_id) values (:'platform');
select tests.as_user(:'platform');
select admin_create_company('Idea Co', 'idea-co') as co \gset
select admin_set_member(:'co', :'co_admin', 'admin');
select admin_set_member(:'co', :'editor', 'editor');
select admin_set_member(:'co', :'viewer', 'viewer');
select admin_save_brand(:'co', null, 'Idea Brand', array['en', 'ar'], 'en') as brand \gset
select admin_set_company_status(:'co', 'active');
select admin_save_plan('{"code": "ci-plan", "name": "Plan", "price": 0, "quotas": {"image": 2}}') as plan \gset
select admin_assign_plan(:'co', :'plan');
select tests.reset_role();

select tests.as_user(:'co_admin');
select (company_add_idea(:'co', :'brand', 'Eid sale', 'Show the Eid sale dates on a shelf photo', 'carousel', 'ar', current_date + 10, 'Use green')
  ->> 'project_id') as p1 \gset
select tests.reset_role();
select is((select post_format || ':' || language || ':' || (source_metadata ->> 'preferred_date')
           from content_projects where id = :'p1'), 'carousel:ar:' || (current_date + 10)::text, 'the idea keeps its format, language and date');
select is((select post_step(c) || '/' || post_step_state(c) from content_projects c where id = :'p1'), 'idea/your_turn',
  'it waits at the Idea step to be started');
select is((select source_metadata ->> 'notes' from content_projects where id = :'p1'), 'Use green', 'with the notes');

select tests.as_user(:'co_admin');
select is((company_add_idea(:'co', :'brand', 'Eid sale', 'Show the Eid sale dates on a shelf photo', 'carousel') ->> 'created')::boolean, false,
  'the same idea twice is not added again');
select throws_ok(format($$select company_add_idea(%L, %L, 'Hi', 'too short', 'image')$$, :'co', :'brand'), 'P0001', null, 'a too short idea is refused');
select throws_ok(format($$select company_add_idea(%L, %L, 'Shelf', 'Shelves in the morning light', 'poster')$$, :'co', :'brand'), 'P0001', null,
  'an unknown format is refused');
select throws_ok(format($$select company_add_idea(%L, %L, 'Shelf', 'Shelves in the morning light', 'image', null, current_date - 1)$$, :'co', :'brand'),
  'P0001', null, 'a past date is refused');

-- The editor needs the brand; the viewer cannot add
select tests.as_user(:'editor');
select throws_ok(format($$select company_add_idea(%L, %L, 'Shelf', 'Shelves in the morning light', 'image')$$, :'co', :'brand'), 'P0001', null,
  'an editor without the brand cannot add');
select tests.as_user(:'viewer');
select throws_ok(format($$select company_add_idea(%L, %L, 'Shelf', 'Shelves in the morning light', 'image')$$, :'co', :'brand'), 'P0001', null,
  'a viewer cannot add ideas');

-- The cap: 2 ideas a month
select tests.as_user(:'co_admin');
select company_add_idea(:'co', :'brand', 'Shelf', 'Shelves in the morning light', 'image');
select throws_ok(format($$select company_add_idea(%L, %L, 'Third', 'One idea more than the plan allows', 'image')$$, :'co', :'brand'), 'P0001', null,
  'the monthly idea cap applies');
select tests.reset_role();

select * from finish();
rollback;
