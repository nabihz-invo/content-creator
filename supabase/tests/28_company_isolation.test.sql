-- P8-T08: company isolation (D11, the owner's most important rule).
-- Company A has data in every table. Every kind of user of company B (and an outsider, anon and the
-- platform admin) must see, change and delete none of it. The checks are generic: they discover every
-- public table, so a new table without a company link, a view that runs with its owner's rights, or a new
-- browser-callable function that nobody reviewed makes this test fail.
begin;
\ir _helpers.sql
select no_plan();

-- ---------------------------------------------------------------------------
-- Row → company, evaluated WITHOUT RLS (security definer), so a hidden join can't mask a leak.
-- 'global' = shared reference data, 'private' = no authenticated access at all.
-- ---------------------------------------------------------------------------
create function tests.company_of_user(p_user uuid, p_a uuid, p_b uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.workspace_members m where m.user_id = p_user and m.workspace_id = p_a)
     and not exists (select 1 from public.workspace_members m where m.user_id = p_user and m.workspace_id = p_b)
    then p_a end;
$$;

create function tests.company_of(p_table text, r jsonb, p_a uuid, p_b uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if p_table = 'workspaces' then return (r ->> 'id')::uuid; end if;
  if p_table in ('profiles') then return tests.company_of_user((r ->> 'id')::uuid, p_a, p_b); end if;
  if p_table in ('telegram_link_codes', 'platform_admins') then return tests.company_of_user((r ->> 'user_id')::uuid, p_a, p_b); end if;
  if r ? 'workspace_id' and r ->> 'workspace_id' is not null then return (r ->> 'workspace_id')::uuid; end if;
  if r ? 'brand_id' and r ->> 'brand_id' is not null then
    return (select b.workspace_id from public.brands b where b.id = (r ->> 'brand_id')::uuid);
  end if;
  if r ? 'project_id' and r ->> 'project_id' is not null then
    return (select p.workspace_id from public.content_projects p where p.id = (r ->> 'project_id')::uuid);
  end if;
  if r ? 'job_id' then
    return (select p.workspace_id from public.workflow_jobs j join public.content_projects p on p.id = j.project_id
            where j.id = (r ->> 'job_id')::uuid);
  end if;
  return null;
end $$;

-- How each public table is scoped. A table that fits none of these fails the coverage check below.
create function tests.table_scope(p_table text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_table in ('project_status_transitions', 'plans') then 'global'
    when p_table in ('api_rate_limits', 'idempotency_keys', 'agent_checks') then 'private'
    when p_table in ('workspaces', 'profiles', 'telegram_link_codes', 'platform_admins') then 'company'
    when exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = p_table
                 and c.column_name in ('workspace_id', 'brand_id', 'project_id', 'job_id')) then 'company'
  end;
$$;

-- For the caller (RLS applies: security invoker), per table: rows of company A it can read, update and
-- delete. Writes run inside a block that always fails, so nothing changes even if a leak exists.
create function tests.leaks(p_a uuid, p_b uuid)
returns table (tbl text, action text, n integer) language plpgsql as $$
declare
  t text; col text; cnt integer;
begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
           where s.nspname = 'public' and c.relkind in ('r', 'v') order by 1 loop
    -- read
    begin
      execute format('select count(*) from public.%I x where tests.company_of(%L, to_jsonb(x), %L, %L) = %L', t, t, p_a, p_b, p_a) into cnt;
    exception when insufficient_privilege then cnt := 0;
    end;
    tbl := t; action := 'read'; n := cnt; return next;
    continue when (select relkind from pg_class where oid = ('public.' || quote_ident(t))::regclass) = 'v';
    -- update (any column this role may update)
    select a.attname into col from pg_attribute a
      where a.attrelid = ('public.' || quote_ident(t))::regclass and a.attnum > 0 and not a.attisdropped
        and a.attgenerated = '' and has_column_privilege(current_user, a.attrelid, a.attnum, 'UPDATE') limit 1;
    cnt := 0;
    if col is not null then
      begin
        execute format('update public.%I x set %I = x.%I where tests.company_of(%L, to_jsonb(x), %L, %L) = %L', t, col, col, t, p_a, p_b, p_a);
        get diagnostics cnt = row_count;
        raise exception 'rollback:%', cnt;
      exception
        when insufficient_privilege then cnt := 0;
        when raise_exception then cnt := coalesce(nullif(split_part(sqlerrm, 'rollback:', 2), '')::int, -1);
        when others then cnt := -2; -- an error means a row of A was reached (a trigger or check fired)
      end;
    end if;
    tbl := t; action := 'update'; n := cnt; return next;
    -- delete
    cnt := 0;
    begin
      execute format('delete from public.%I x where tests.company_of(%L, to_jsonb(x), %L, %L) = %L', t, t, p_a, p_b, p_a);
      get diagnostics cnt = row_count;
      raise exception 'rollback:%', cnt;
    exception
      when insufficient_privilege then cnt := 0;
      when raise_exception then cnt := coalesce(nullif(split_part(sqlerrm, 'rollback:', 2), '')::int, -1);
      when others then cnt := -2;
    end;
    tbl := t; action := 'delete'; n := cnt; return next;
  end loop;
end $$;
-- True when the table holds at least one row of company A (no RLS: used only to prove the seed).
create function tests.has_rows_of(p_table text, p_a uuid, p_b uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare ok boolean;
begin
  execute format('select exists (select 1 from public.%I x where tests.company_of(%L, to_jsonb(x), %L, %L) = %L)',
                 p_table, p_table, p_a, p_b, p_a) into ok;
  return ok;
end $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Company A: users of every role and a row in every table
-- ---------------------------------------------------------------------------
select tests.create_user('iso-a-admin@example.com') as a_admin \gset
select tests.workspace_of(:'a_admin') as a \gset
select tests.create_account('iso-a-editor@example.com') as a_editor \gset
select tests.add_member(:'a', :'a_editor', 'editor');
select tests.default_brand(:'a') as a_brand \gset

insert into public.brand_assets (brand_id, asset_type, name, storage_path, checksum, file_size)
  values (:'a_brand', 'logo', 'A logo', :'a_brand' || '/logo/a.png', repeat('a', 64), 1);
insert into public.library_items (brand_id, code, kind, title) values (:'a_brand', 'BG-990', 'background', 'A background') returning id as a_lib \gset
insert into public.html_assets (brand_id, checksum, storage_path, mime_type, file_size)
  values (:'a_brand', repeat('b', 64), :'a_brand' || '/html-assets/' || repeat('b', 64) || '/a.png', 'image/png', 1);
insert into public.import_batches (workspace_id, brand_id, file_name, field_mapping, total_rows, report)
  values (:'a', :'a_brand', 'a.csv', '{}', 0, '[]');
insert into public.tags (workspace_id, name) values (:'a', 'a-tag') returning id as a_tag \gset
insert into public.connected_accounts (workspace_id, platform, display_name) values (:'a', 'instagram', 'A insta');
insert into public.ai_settings (workspace_id, stage, model, prompt_version) values (:'a', 'creative', 'm', 'v1')
  on conflict do nothing;
insert into public.telegram_link_codes (code, user_id, expires_at) values ('ISOACODE', :'a_admin', now() + interval '1 hour');

select tests.new_project(:'a', :'a_admin', 'iso A post') as a_post \gset
insert into public.project_tags (project_id, tag_id) values (:'a_post', :'a_tag');
insert into public.idea_comments (project_id, author_id, body) values (:'a_post', :'a_admin', 'A note');
insert into public.project_analyses (project_id, version, analysis) values (:'a_post', 1, '{}') returning id as a_analysis \gset
insert into public.questionnaires (project_id, version, questions, analysis_id) values (:'a_post', 1, '{}', :'a_analysis') returning id as a_q \gset
insert into public.questionnaire_answers (project_id, questionnaire_id, answers) values (:'a_post', :'a_q', '{}') returning id as a_ans \gset
insert into public.content_briefs (project_id, answers_id, version, brief, content_hash, validation_status)
  values (:'a_post', :'a_ans', 1, '{}', repeat('c', 64), 'valid') returning id as a_brief \gset
insert into public.scripts (project_id, brief_id, version, content, content_hash) values (:'a_post', :'a_brief', 1, '{}', repeat('d', 64)) returning id as a_script \gset
insert into public.creative_versions (project_id, script_id, version, status) values (:'a_post', :'a_script', 1, 'generating') returning id as a_cv \gset
insert into public.render_jobs (project_id, creative_version_id, output_type, idempotency_key, version)
  values (:'a_post', :'a_cv', 'png', 'iso-a-render', 1) returning id as a_rj \gset
insert into public.media_assets (project_id, render_job_id, creative_version_id, asset_type, storage_path, mime_type, file_size, checksum, language)
  values (:'a_post', :'a_rj', :'a_cv', 'png', :'a_post' || '/a.png', 'image/png', 1, repeat('e', 64), 'en');
insert into public.approvals (project_id, stage, artifact_type, artifact_id, artifact_version, artifact_hash, decision, reviewer_id)
  values (:'a_post', 'media', 'media_manifest', :'a_rj', 1, repeat('f', 64), 'approved', :'a_admin') returning id as a_appr \gset
insert into public.publishing_jobs (project_id, approval_id, media_manifest, manifest_hash, platform, idempotency_key)
  values (:'a_post', :'a_appr', '{}', repeat('f', 64), 'instagram', 'iso-a-pub');
insert into public.imported_media (project_id, language, kind, slide_index, file_name, storage_path, mime_type, file_size, checksum)
  values (:'a_post', 'en', 'html', 1, 'a.html', :'a_post' || '/a.html', 'text/html', 1, repeat('9', 64));
insert into public.subscriptions (workspace_id, plan_snapshot, status, period_start, period_end)
  values (:'a', '{"name": "A plan"}', 'active', current_date, current_date + 30) returning id as a_sub \gset
insert into public.payments (workspace_id, subscription_id, invoice_number, amount, currency, method, paid_on)
  values (:'a', :'a_sub', 'INV-ISO-A', 10, 'USD', 'cash', current_date);
insert into public.usage_entries (workspace_id, subscription_id, project_id, format, language)
  values (:'a', :'a_sub', :'a_post', 'image', 'en');
insert into public.files (workspace_id, brand_id, project_id, kind, file_name, mime_type, size_bytes, r2_key, status)
  values (:'a', tests.default_brand(:'a'), :'a_post', 'image', 'a.png', 'image/png', 1, 'companies/' || :'a' || '/image/x/a.png', 'ready');
insert into public.company_secrets (workspace_id, kind, vault_secret_id, hint, set_by)
  values (:'a', 'elevenlabs', gen_random_uuid(), 'aaaa', :'a_admin');
insert into public.post_reviews (project_id, workspace_id, step, decision, actor_id)
  values (:'a_post', :'a', 'post', 'approved', :'a_admin');
insert into public.agent_requests (workspace_id, brand_id, project_id, kind, payload, requested_by)
  values (:'a', tests.default_brand(:'a'), :'a_post', 'make_plan', '{"summary": "A plan"}', :'a_admin') returning id as a_req \gset
insert into public.agent_request_comments (request_id, workspace_id, author_id, author_kind, body)
  values (:'a_req', :'a', :'a_admin', 'company', 'A note');
insert into public.brand_social_links (workspace_id, brand_id, platform, url)
  values (:'a', tests.default_brand(:'a'), 'instagram', 'https://instagram.com/iso-a');
insert into public.social_reports (workspace_id, brand_id, request_id, period, title, html)
  values (:'a', tests.default_brand(:'a'), :'a_req', date_trunc('month', now())::date, 'A report', '<p>A</p>');
insert into public.month_plans (workspace_id, brand_id, month, version) values (:'a', tests.default_brand(:'a'), date_trunc('month', now())::date, 1)
  returning id as a_mplan \gset
insert into public.month_plan_items (plan_id, workspace_id, position, post_date, format, topic, key_message)
  values (:'a_mplan', :'a', 1, current_date, 'image', 'A topic', 'A message');
insert into public.brand_library (workspace_id, brand_id, code, kind, title) values (:'a', tests.default_brand(:'a'), 'IMG-01', 'image', 'A picture');
insert into public.email_outbox (workspace_id, to_email, kind, dedupe_key) values (:'a', 'iso-a@example.com', 'quota_80', 'iso-a-mail');

-- ---------------------------------------------------------------------------
-- Company B: one user per role (viewer once the enum value is committed), a client, plus outsiders
-- ---------------------------------------------------------------------------
select tests.create_user('iso-b-admin@example.com') as b_admin \gset
select tests.workspace_of(:'b_admin') as b \gset
select tests.default_brand(:'b') as b_brand \gset
select tests.new_project(:'b', :'b_admin', 'iso B post') as b_post \gset
select tests.create_account('iso-b-editor@example.com') as b_editor \gset
select tests.create_account('iso-b-reviewer@example.com') as b_reviewer \gset
select tests.create_account('iso-b-viewer@example.com') as b_viewer \gset
select tests.add_member(:'b', :'b_editor', 'editor');
select tests.add_member(:'b', :'b_reviewer', 'reviewer');
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'iso-b-client@example.com', '{}', '{"stacko_client": true}', now(), now()) returning id as b_client \gset
insert into public.workspace_members (workspace_id, user_id, role) values (:'b', :'b_client', 'client');
insert into public.brand_members (brand_id, user_id) values (:'b_brand', :'b_client');
select tests.create_account('iso-outsider@example.com') as outsider \gset
select tests.create_account('iso-platform@example.com') as platform \gset
insert into public.platform_admins (user_id) values (:'platform');

-- The viewer role exists only once migration 20261128200000 is committed (an enum value can't be used in
-- the transaction that adds it). Until then this check fails and the viewer is left out of the loop.
create function tests.try_add_viewer(p_ws uuid, p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  execute format('insert into public.workspace_members (workspace_id, user_id, role) values (%L, %L, %L)', p_ws, p_user, 'viewer');
  insert into public.brand_members (brand_id, user_id) values (tests.default_brand(p_ws), p_user);
  return true;
exception when others then
  return false;
end $$;
select tests.try_add_viewer(:'b', :'b_viewer') as viewer_added \gset
select ok(:'viewer_added'::boolean, 'viewer role is committed (fails until migration 20261128200000 is pushed)');

-- ---------------------------------------------------------------------------
-- Coverage guards (fail when someone adds an unscoped table, an owner-rights view or an unreviewed RPC)
-- ---------------------------------------------------------------------------
select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and tests.table_scope(c.relname) is null$$,
  'every public table is linked to a company (or listed as global / private)');
select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$$, 'RLS is on for every public table');
select is_empty($$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')
    and not coalesce(c.reloptions @> array['security_invoker=true'], false)$$,
  'every public view runs with the caller''s rights (security_invoker)');
select is_empty($$select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('discard_categories', 'stage_for_status', 'job_backoff')$$,
  'anon can call no function except three that read no table (fixed list / arithmetic)');
-- Reviewed for P8-T08: each one checks the caller's company itself, runs with the caller's rights, or
-- returns no company data. Add a new browser-callable function here only after checking that.
select is((select array_agg(p.proname::text order by p.proname::text collate "C") from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('authenticated', p.oid, 'execute')),
  array['add_workspace_member', 'admin_agent_status', 'admin_assign_plan', 'admin_audit_log', 'admin_brand_assets', 'admin_cancel_subscription', 'admin_companies', 'admin_company_brands', 'admin_company_cards',
        'admin_company_members', 'admin_company_posts',
        'admin_company_usage', 'admin_create_company', 'admin_payments', 'admin_plans', 'admin_record_payment',
        'admin_remove_member', 'admin_renew_subscription', 'admin_save_brand', 'admin_save_plan', 'admin_set_brand_archived', 'admin_set_company_status',
        'admin_set_member', 'admin_set_overrides', 'admin_storage_usage', 'admin_subscriptions', 'admin_update_company',
        'admin_void_payment', 'agent_request_cancel', 'agent_request_comment', 'agent_request_create', 'attach_library_file', 'brand_asset_attach', 'brand_asset_retire', 'brand_asset_review', 'brand_asset_save', 'brand_asset_upload_own', 'client_posts', 'client_visible',
        'company_add_idea', 'company_clear_secret', 'company_finish_onboarding', 'company_save_brand_kit', 'company_secret_status',
        'company_set_secret', 'company_update_profile', 'company_usage',
        'delete_library_file', 'delete_library_item', 'discard_categories',
        'inbox_stage', 'inbox_stage_counts', 'job_backoff', 'list_workspace_members', 'month_plan_item_review', 'month_plan_review',
        'post_revisions_left', 'post_step', 'post_step_state', 'social_analysis_status', 'social_link_delete',
        'social_link_save', 'stage_for_status']::text[],
  'browser-callable functions are exactly the reviewed list');

-- The seed reached every company-scoped table (so a zero below is not an empty table)
select is_empty(format($$select t from (select c.relname::text t from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and tests.table_scope(c.relname) = 'company'
      and c.relname not in ('platform_admins')) x
  where not tests.has_rows_of(t, %L, %L)$$, :'a', :'b'),
  'company A has at least one row in every company table');

-- ---------------------------------------------------------------------------
-- Nobody outside company A reads, updates or deletes any of its rows
-- ---------------------------------------------------------------------------
create temp table iso_who (label text, uid uuid);
insert into iso_who values ('B admin', :'b_admin'), ('B editor', :'b_editor'), ('B reviewer', :'b_reviewer'),
  ('B client', :'b_client'), ('outsider', :'outsider'), ('platform admin (not a member)', :'platform');
insert into iso_who select 'B viewer', :'b_viewer'::uuid where :'viewer_added'::boolean;
grant select on iso_who to authenticated, anon;

create function tests.leaks_as(p_user uuid, p_a uuid, p_b uuid)
returns table (tbl text, action text, n integer) language plpgsql as $$
begin
  perform tests.as_user(p_user);
  return query select * from tests.leaks(p_a, p_b) l where l.n <> 0;
  perform tests.reset_role();
end $$;
grant execute on function tests.leaks_as(uuid, uuid, uuid) to authenticated;

select is_empty(format($$select %L || ': ' || tbl || ' ' || action || ' ' || n from tests.leaks_as(%L, %L, %L)$$,
                       w.label, w.uid, :'a', :'b'),
  w.label || ' reaches nothing of company A')
from iso_who w order by w.label;
select tests.reset_role();

select tests.as_anon();
select is_empty(format($$select tbl || ' ' || action || ' ' || n from tests.leaks(%L, %L) where n <> 0$$, :'a', :'b'),
  'anon reaches nothing of company A');
select tests.reset_role();

-- Sanity: the same check does see A's rows for A's own admin (the detector works)
select tests.as_user(:'a_admin');
select ok((select count(*) from tests.leaks(:'a', :'b') where action = 'read' and n > 0) >= 20,
  'A''s admin reads A''s rows in 20+ tables (the detector finds rows when they are visible)');
select tests.reset_role();

-- ---------------------------------------------------------------------------
-- Writes into company A by company B (every table with an insert policy, and the RPCs)
-- ---------------------------------------------------------------------------
select tests.as_user(:'b_admin');
select throws_ok(format($$insert into public.brands (workspace_id, name) values (%L, 'x')$$, :'a'), '42501', null, 'B admin: no brand in A');
select throws_ok(format($$insert into public.tags (workspace_id, name) values (%L, 'x')$$, :'a'), '42501', null, 'B admin: no tag in A');
select throws_ok(format($$insert into public.ai_settings (workspace_id, stage, model, prompt_version) values (%L, 'script', 'm', 'v')$$, :'a'),
  '42501', null, 'B admin: no AI setting in A');
select throws_ok(format($$insert into public.connected_accounts (workspace_id, platform, display_name) values (%L, 'instagram', 'x')$$, :'a'),
  '42501', null, 'B admin: no connected account in A');
select throws_ok(format($$insert into public.workspace_members (workspace_id, user_id, role) values (%L, %L, 'admin')$$, :'a', :'b_admin'),
  '42501', null, 'B admin cannot join A');
select throws_ok(format($$insert into public.brand_members (brand_id, user_id) values (%L, %L)$$, :'a_brand', :'b_admin'),
  '42501', null, 'B admin cannot link to A''s brand');
select throws_ok(format($$insert into public.brand_assets (brand_id, asset_type, name, storage_path, checksum, file_size) values (%L, 'logo', 'x', %L, %L, 1)$$,
  :'a_brand', :'a_brand' || '/logo/x.png', repeat('1', 64)), '42501', null, 'B admin: no asset in A''s brand');
select throws_ok(format($$insert into public.library_items (brand_id, code, kind, title) values (%L, 'BG-991', 'background', 'x')$$, :'a_brand'),
  '42501', null, 'B admin: no library item in A''s brand');
select throws_ok(format($$insert into public.idea_comments (project_id, author_id, body) values (%L, %L, 'x')$$, :'a_post', :'b_admin'),
  '42501', null, 'B admin cannot comment on A''s post');
select throws_ok(format($$insert into public.project_tags (project_id, tag_id) values (%L, %L)$$, :'a_post', :'a_tag'),
  '42501', null, 'B admin cannot tag A''s post');
select throws_ok(format($$select * from public.list_workspace_members(%L)$$, :'a'), 'P0001', null, 'B admin cannot list A''s members');
select throws_ok(format($$select public.add_workspace_member(%L, 'iso-b-editor@example.com', 'editor')$$, :'a'),
  'P0001', null, 'B admin cannot add people to A');
select is((select coalesce(sum(total), 0)::int from public.inbox_stage_counts(:'a')), 0, 'B admin: A''s inbox counts are empty');
select is((select count(*)::int from public.client_posts(:'a')), 0, 'B admin: no client posts of A');
select throws_ok(format($$select public.company_usage(%L)$$, :'a'), 'P0001', null, 'B admin cannot read A''s usage');
select throws_ok($$select * from public.admin_payments()$$, 'P0001', null, 'B admin cannot list payments');
select throws_ok(format($$select public.delete_library_item(%L)$$, :'a_lib'), 'P0001', null, 'B admin cannot delete A''s library item');
select tests.reset_role();

select tests.as_user(:'b_client');
select is((select count(*)::int from public.client_posts(:'a')), 0, 'B client: no client posts of A');
select tests.reset_role();

select * from finish();
rollback;
