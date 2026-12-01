-- P8-T16: onboarding: company profile, brand kit, ElevenLabs key in Vault, finish.
begin;
\ir _helpers.sql
select plan(32);

select tests.create_user('ob-admin@example.com') as admin \gset
select tests.create_user('ob-editor@example.com') as editor \gset
select tests.create_user('ob-out@example.com') as outsider \gset
select tests.create_user('ob-platform@example.com') as platform \gset
select tests.workspace_of(:'admin') as ws \gset
select tests.workspace_of(:'outsider') as ws_out \gset
select tests.add_member(:'ws', :'editor', 'editor');
insert into platform_admins (user_id) values (:'platform');
select slug as slug0, status as status0 from workspaces where id = :'ws' \gset

-- Profile
select tests.as_user(:'admin');
select lives_ok(format($$select company_update_profile(%L, '{"name": "Cedar Traders", "legal_name": "Cedar Traders SAL", "country": "lb", "contact_email": "hello@cedar.example", "website": "cedar.example", "about": "Wholesale spices."}')$$, :'ws'),
  'the company admin fills in the profile');
select tests.reset_role();
select is((select name || '|' || country || '|' || website from workspaces where id = :'ws'), 'Cedar Traders|LB|cedar.example', 'profile saved, country upper-cased');
select is((select slug || '|' || status from workspaces where id = :'ws'), :'slug0' || '|' || :'status0', 'slug and status are not theirs to change');
select tests.as_user(:'editor');
select throws_ok(format($$select company_update_profile(%L, '{"name": "X"}')$$, :'ws'), 'P0001', null, 'editors cannot edit the profile');
select tests.as_user(:'admin');
select throws_ok(format($$select company_update_profile(%L, '{"name": "Cedar", "contact_email": "not-an-email"}')$$, :'ws'), 'P0001', null, 'a bad email is refused');
select throws_ok(format($$select company_update_profile(%L, '{"name": " "}')$$, :'ws'), 'P0001', null, 'the name is required');
select throws_ok(format($$select company_update_profile(%L, '{"name": "Taken over"}')$$, :'ws_out'), 'P0001', null, 'another company''s profile is refused');

-- Finish needs a brand
select throws_ok(format($$select company_finish_onboarding(%L)$$, :'ws'), 'P0001', 'validation_failed: add your brand first', 'finishing needs a brand');

-- Brand kit
select (company_save_brand_kit(:'ws', null, '{"name": "Cedar", "languages": ["ar", "en"], "default_language": "ar",
  "audiences": [{"name": "Restaurants", "description": "Kitchens buying in bulk"}], "products": [{"name": "Za''atar", "note": "Own blend"}],
  "voice": {"tone": "Warm and plain", "dont": ["cheap"]}, "palette": [{"name": "Cedar green", "hex": "#1F6F43", "role": "Main"}],
  "typography": {"heading_font": "Tajawal", "body_font": "Inter", "arabic_font": "Tajawal"}}')).id as brand \gset
select tests.reset_role();
select is((select default_language || '|' || (brand_settings -> 'languages')::text from brands where id = :'brand'), 'ar|["ar", "en"]',
  'the brand is created with its languages');
select is((select brand_settings -> 'voice' ->> 'tone' from brands where id = :'brand'), 'Warm and plain', 'tone saved');
select is((select brand_settings -> 'palette' -> 0 ->> 'hex' from brands where id = :'brand'), '#1F6F43', 'colours saved');
-- The team keeps richer settings on the same brand; a later wizard save keeps them.
update brands set brand_settings = brand_settings || '{"claims": {"permitted": ["Fresh weekly"]}, "voice": {"tone": "Warm and plain", "dont": ["cheap"], "personality": "Grandmother''s kitchen"}}' where id = :'brand';
select tests.as_user(:'admin');
select company_save_brand_kit(:'ws', :'brand', '{"name": "Cedar Spices", "languages": ["en"], "voice": {"tone": "Plain"}, "palette": []}');
select tests.reset_role();
select is((select name || '|' || default_language from brands where id = :'brand'), 'Cedar Spices|en', 'the brand is updated');
select is((select brand_settings -> 'claims' -> 'permitted' ->> 0 from brands where id = :'brand'), 'Fresh weekly', 'other settings are kept');
select is((select brand_settings -> 'voice' ->> 'personality' || '|' || (brand_settings -> 'voice' ->> 'tone') from brands where id = :'brand'),
  'Grandmother''s kitchen|Plain', 'voice keys the wizard doesn''t own are kept');
select tests.as_user(:'admin');
select throws_ok(format($$select company_save_brand_kit(%L, %L, '{"name": "Cedar", "languages": ["en"], "palette": [{"name": "x", "hex": "green"}]}')$$, :'ws', :'brand'),
  'P0001', null, 'colours must be #RRGGBB');
select throws_ok(format($$select company_save_brand_kit(%L, %L, '{"name": "Cedar", "languages": ["fr"]}')$$, :'ws', :'brand'),
  'P0001', null, 'only English and Arabic');
select throws_ok(format($$select company_save_brand_kit(%L, %L, '{"name": "Cedar", "languages": ["en"], "default_language": "ar"}')$$, :'ws', :'brand'),
  'P0001', null, 'the main language must be one of its languages');
select throws_ok(format($$select company_save_brand_kit(%L, %L, '{"name": "Mine now", "languages": ["en"]}')$$, :'ws_out', :'brand'),
  'P0001', null, 'another company cannot edit the brand');
select tests.as_user(:'editor');
select throws_ok(format($$select company_save_brand_kit(%L, null, '{"name": "Extra", "languages": ["en"]}')$$, :'ws'),
  'P0001', null, 'editors cannot change the brand kit');

-- ElevenLabs key
select tests.as_user(:'admin');
select throws_ok(format($$select company_set_secret(%L, 'elevenlabs', 'short')$$, :'ws'), 'P0001', null, 'a key that is too short is refused');
select is((company_set_secret(:'ws', 'elevenlabs', 'sk_test_0123456789abcdef0123456789abcd')) ->> 'hint', 'abcd', 'the admin sets the key; only its last 4 come back');
select is((select hint from company_secret_status(:'ws') where kind = 'elevenlabs'), 'abcd', 'status shows the hint');
select throws_ok('select * from company_secrets', '42501', null, 'the secrets table is not readable');
select throws_ok(format($$select company_secret(%L, 'elevenlabs')$$, :'ws'), '42501', null, 'members cannot read the key');
select tests.as_user(:'editor');
select throws_ok(format($$select * from company_secret_status(%L)$$, :'ws'), 'P0001', null, 'editors don''t see keys');
select tests.as_user(:'outsider');
select throws_ok(format($$select company_set_secret(%L, 'elevenlabs', 'sk_evil_0123456789abcdef0123456789zzzz')$$, :'ws'), 'P0001', null,
  'another company cannot set the key');
select tests.as_user(:'platform');
select is((select hint from company_secret_status(:'ws')), 'abcd', 'the platform admin sees whether a key is set');
select tests.as_service();
select is(company_secret(:'ws', 'elevenlabs'), 'sk_test_0123456789abcdef0123456789abcd', 'the agent (service role) reads the key');
select tests.as_user(:'admin');
select company_set_secret(:'ws', 'elevenlabs', 'sk_new_00000000000000000000000000009999');
select tests.reset_role();
select is((select count(*)::int from vault.secrets where name = 'company_elevenlabs_' || :'ws'), 1, 'replacing a key keeps one Vault secret');
select is(company_secret(:'ws', 'elevenlabs'), 'sk_new_00000000000000000000000000009999', 'with the new value');
select tests.as_user(:'admin');
select company_clear_secret(:'ws', 'elevenlabs');
select tests.reset_role();
select is((select count(*)::int from vault.secrets where name = 'company_elevenlabs_' || :'ws'), 0, 'removing the key deletes it from Vault');

-- Finish
select tests.as_user(:'admin');
select ok((company_finish_onboarding(:'ws')).onboarded_at is not null, 'with a profile and a brand, setup can be finished');
select tests.reset_role();

select * from finish();
rollback;
