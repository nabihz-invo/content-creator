-- P8-T35: the platform admin adds, edits, archives and restores a company's brands.
begin;
\ir _helpers.sql
select plan(19);

select tests.create_user('ab-platform@example.com') as padmin \gset
select tests.create_user('ab-company-admin@example.com') as cadmin \gset
insert into platform_admins (user_id) values (:'padmin');

select tests.as_user(:'padmin');
select public.admin_create_company('Brand Co', 'brand-co') as co \gset
select public.admin_create_company('Other Co', 'other-co') as other \gset
select public.admin_set_member(:'co', :'cadmin', 'admin');

-- Add
select public.admin_save_brand(:'co', null, '  Cedar  ', array['ar', 'en'], 'ar') as brand \gset
select tests.reset_role();
select is((select workspace_id::text || '|' || name || '|' || default_language || '|' || (brand_settings -> 'languages')::text
           from brands where id = :'brand'),
  :'co' || '|Cedar|ar|["ar", "en"]', 'the brand is created in that company with its languages');
select is((select count(*)::int from audit_log where table_name = 'brands' and row_id = :'brand'), 1, 'adding is in the audit log');

select tests.as_user(:'padmin');
select public.admin_save_brand(:'co', null, 'Olive', array['ar'], null) as olive \gset
select tests.reset_role();
select is((select default_language from brands where id = :'olive'), 'ar', 'the main language defaults to the only language');
select tests.as_user(:'padmin');
select is((select languages from public.admin_company_brands(:'co') where name = 'Cedar'), array['ar', 'en'],
  'the company page lists the languages');
select throws_ok(format($$select public.admin_save_brand(%L, null, 'cedar', array['en'])$$, :'co'),
  'P0001', null, 'a second brand with the same name is refused');
select throws_ok(format($$select public.admin_save_brand(%L, null, ' ', array['en'])$$, :'co'),
  'P0001', null, 'the name is required');
select throws_ok(format($$select public.admin_save_brand(%L, null, 'Fig', array['fr'])$$, :'co'),
  'P0001', null, 'only English and Arabic');
select throws_ok(format($$select public.admin_save_brand(%L, null, 'Fig', array['en'], 'ar')$$, :'co'),
  'P0001', null, 'the main language must be one of the languages');
select lives_ok(format($$select public.admin_save_brand(%L, null, 'Cedar', array['en'])$$, :'other'),
  'another company can use the same name');

-- Edit keeps the rest of the brand kit
select tests.reset_role();
update brands set brand_settings = brand_settings || '{"palette": [{"hex": "#1F6F43"}]}' where id = :'brand';
select tests.as_user(:'padmin');
select lives_ok(format($$select public.admin_save_brand(%L, %L, 'Cedar Foods', array['en'])$$, :'co', :'brand'), 'the admin renames a brand');
select tests.reset_role();
select is((select name || '|' || default_language || '|' || (brand_settings -> 'languages')::text || '|' || (brand_settings -> 'palette' -> 0 ->> 'hex')
           from brands where id = :'brand'), 'Cedar Foods|en|["en"]|#1F6F43', 'edited; colours kept');
select tests.as_user(:'padmin');
select throws_ok(format($$select public.admin_save_brand(%L, %L, 'Moved', array['en'])$$, :'other', :'brand'),
  'P0001', null, 'a brand cannot be edited through another company');

-- Only platform admins
select tests.as_user(:'cadmin');
select throws_ok(format($$select public.admin_save_brand(%L, null, 'Mine', array['en'])$$, :'co'),
  'P0001', null, 'a company admin cannot use the admin function');
select throws_ok(format($$select public.admin_set_brand_archived(%L, true)$$, :'brand'),
  'P0001', null, 'nor archive through it');

-- Archive / restore and the plan's brand limit
select tests.as_user(:'padmin');
select lives_ok(format($$select public.admin_set_brand_archived(%L, true)$$, :'brand'), 'the admin archives a brand');
select isnt((select archived_at from public.admin_company_brands(:'co') where id = :'brand'), null, 'shown as archived');
select public.admin_save_plan('{"code": "one-brand", "name": "One brand", "price": 10, "currency": "usd", "max_brands": 1}') as plan \gset
select public.admin_assign_plan(:'co', :'plan');
select throws_ok(format($$select public.admin_set_brand_archived(%L, false)$$, :'brand'),
  'P0001', null, 'restoring is refused when the plan''s brands are used up (Olive is active)');
select throws_ok(format($$select public.admin_save_brand(%L, null, 'Third', array['en'])$$, :'co'),
  'P0001', null, 'adding is refused at the limit too');
select public.admin_set_brand_archived(:'olive', true);
select lives_ok(format($$select public.admin_set_brand_archived(%L, false)$$, :'brand'), 'restored once a place is free');

select * from finish();
rollback;
