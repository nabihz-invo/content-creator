-- P8-T22 (D9): emails to customer companies, plus the owner's storage warning (P8-T30).
--
-- The database decides WHAT is due and to WHOM; the owner's computer sends it. Every 30 minutes the
-- agent tick (P8-T25) runs scripts/email/send.mjs, which calls email_enqueue_due() and then claims
-- and sends the queued emails through the mail provider. Each email has a dedupe key, so a run that
-- is repeated (or runs on both computers) never sends the same email twice.
--
-- Kinds:
--   review_waiting  a post of a customer company waits for the company (one per post, step and round)
--   post_ready      a post's finished files are delivered (one per post)
--   quota_80        80 % of the month's posts or ideas are used (one per period)
--   plan_expiring   the plan ends in 5 days or less and no next period is set up (one per period)
--   storage_warning R2 use passed 7 GB (to the platform admins, one per month)
-- Recipients: company members who can see the post (admin, or a member of its brand); quota and
-- plan emails go to company admins. Emails not sent within 3 days are skipped, not sent late.

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  to_email text not null check (to_email ~ '^[^@\s]+@[^@\s]+$'),
  locale text not null default 'en' check (locale in ('en', 'ar')),
  kind text not null check (kind in ('review_waiting', 'post_ready', 'quota_80', 'plan_expiring', 'storage_warning')),
  payload jsonb not null default '{}' check (jsonb_typeof(payload) = 'object'),
  dedupe_key text not null unique check (length(dedupe_key) <= 300),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text check (last_error is null or length(last_error) <= 2000),
  provider_id text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index email_outbox_pending_idx on public.email_outbox (created_at) where status in ('pending', 'sending');
create index email_outbox_workspace_idx on public.email_outbox (workspace_id, created_at desc);

-- Service role only: addresses are personal data; nobody reads the outbox from the browser.
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;
grant select on public.email_outbox to service_role;

-- Company members who should hear about a post: the given roles, and admin or a member of its brand.
create or replace function private.email_post_recipients(p_project_id uuid, p_roles public.member_role[])
returns table (user_id uuid, email text, locale text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, u.email::text, coalesce(pr.locale, 'en')
  from public.content_projects p
  join public.workspace_members m on m.workspace_id = p.workspace_id
  join auth.users u on u.id = m.user_id
  left join public.profiles pr on pr.id = m.user_id
  where p.id = p_project_id
    and m.role = any (p_roles)
    and u.email is not null
    and (m.role = 'admin' or exists (
      select 1 from public.brand_members bm where bm.brand_id = p.brand_id and bm.user_id = m.user_id));
$$;
revoke all on function private.email_post_recipients(uuid, public.member_role[]) from public;

create or replace function private.email_admins(p_workspace_id uuid)
returns table (user_id uuid, email text, locale text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, u.email::text, coalesce(pr.locale, 'en')
  from public.workspace_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles pr on pr.id = m.user_id
  where m.workspace_id = p_workspace_id and m.role = 'admin' and u.email is not null;
$$;
revoke all on function private.email_admins(uuid) from public;

create or replace function private.email_queue(
  p_workspace_id uuid, p_user_id uuid, p_email text, p_locale text, p_kind text, p_payload jsonb, p_key text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.email_outbox (workspace_id, user_id, to_email, locale, kind, payload, dedupe_key)
  values (p_workspace_id, p_user_id, p_email, case when p_locale = 'ar' then 'ar' else 'en' end, p_kind, p_payload, p_key)
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function private.email_queue(uuid, uuid, text, text, text, jsonb, text) from public;

-- Finds what is due and queues it; returns how many emails were added. Service role only.
create or replace function public.email_enqueue_due()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer := 0;
  r record;
  x record;
  u jsonb;
  posts_limit integer;
  posts_used integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden: emails are sent by the owner''s computer' using errcode = '42501', hint = 'forbidden';
  end if;

  -- A post waits for the company: once per post, step and round (the number of decisions so far).
  for r in
    select p.id, p.workspace_id, p.title, public.post_step(p) step, b.name brand,
           (select count(*) from public.post_reviews pv where pv.project_id = p.id) rounds
    from public.content_projects p
    join public.workspaces w on w.id = p.workspace_id and w.kind = 'customer' and w.status = 'active'
    left join public.brands b on b.id = p.brand_id
    where public.post_step_state(p) = 'your_turn'
      and p.updated_at > now() - interval '14 days'
  loop
    for x in select * from private.email_post_recipients(r.id, array['admin', 'editor', 'reviewer']::public.member_role[]) loop
      added := added + private.email_queue(r.workspace_id, x.user_id, x.email, x.locale, 'review_waiting',
        jsonb_build_object('project_id', r.id, 'title', r.title, 'step', r.step, 'brand', r.brand),
        format('review:%s:%s:%s:%s', r.id, r.step, r.rounds, x.user_id));
    end loop;
  end loop;

  -- A post is ready: its finished files were delivered in the last 7 days.
  for r in
    select p.id, p.workspace_id, p.title, b.name brand,
           (select array_agg(distinct f.language order by f.language) from public.files f
             where f.project_id = p.id and f.kind = 'delivery' and f.status = 'ready' and f.language is not null) langs
    from public.content_projects p
    join public.workspaces w on w.id = p.workspace_id and w.kind = 'customer'
    left join public.brands b on b.id = p.brand_id
    where public.post_step_state(p) = 'done'
      and exists (select 1 from public.files f where f.project_id = p.id and f.kind = 'delivery'
                  and f.status = 'ready' and f.ready_at > now() - interval '7 days')
  loop
    for x in select * from private.email_post_recipients(r.id, array['admin', 'editor', 'reviewer', 'viewer']::public.member_role[]) loop
      added := added + private.email_queue(r.workspace_id, x.user_id, x.email, x.locale, 'post_ready',
        jsonb_build_object('project_id', r.id, 'title', r.title, 'brand', r.brand, 'languages', to_jsonb(coalesce(r.langs, '{}'))),
        format('ready:%s:%s', r.id, x.user_id));
    end loop;
  end loop;

  -- Quota at 80 % and plan ending: active customer companies.
  for r in select w.id, w.name from public.workspaces w where w.kind = 'customer' and w.status = 'active' loop
    u := private.usage_summary(r.id);
    continue when u is null or u ->> 'state' <> 'active' or coalesce((u ->> 'unlimited')::boolean, false);

    select coalesce(sum((v ->> 'limit')::int), 0), coalesce(sum((v ->> 'delivered')::int + (v ->> 'in_progress')::int), 0)
      into posts_limit, posts_used
      from jsonb_each(coalesce(u -> 'formats', '{}')) e(k, v);
    if (posts_limit > 0 and posts_used * 5 >= posts_limit * 4)
       or (coalesce((u -> 'ideas' ->> 'limit')::int, 0) > 0
           and (u -> 'ideas' ->> 'used')::int * 5 >= (u -> 'ideas' ->> 'limit')::int * 4) then
      for x in select * from private.email_admins(r.id) loop
        added := added + private.email_queue(r.id, x.user_id, x.email, x.locale, 'quota_80',
          jsonb_build_object('company', r.name, 'plan', u ->> 'plan', 'posts_used', posts_used, 'posts_limit', posts_limit,
                             'ideas', u -> 'ideas', 'period_end', u ->> 'period_end'),
          format('quota80:%s:%s:%s', r.id, u ->> 'period_start', x.user_id));
      end loop;
    end if;

    if (u ->> 'period_end')::date - current_date <= 5
       and not exists (select 1 from public.subscriptions s where s.workspace_id = r.id and s.status <> 'cancelled'
                       and s.period_start >= (u ->> 'period_end')::date) then
      for x in select * from private.email_admins(r.id) loop
        added := added + private.email_queue(r.id, x.user_id, x.email, x.locale, 'plan_expiring',
          jsonb_build_object('company', r.name, 'plan', u ->> 'plan', 'period_end', u ->> 'period_end'),
          format('expiring:%s:%s:%s', r.id, u ->> 'period_end', x.user_id));
      end loop;
    end if;
  end loop;

  -- R2 above 7 GB (P8-T30): the platform admins, once a month.
  if private.r2_used_bytes() >= 7::bigint * 1024 * 1024 * 1024 then
    for x in
      select a.user_id, u2.email::text email, coalesce(pr.locale, 'en') locale
      from public.platform_admins a join auth.users u2 on u2.id = a.user_id
      left join public.profiles pr on pr.id = a.user_id where u2.email is not null
    loop
      added := added + private.email_queue(null, x.user_id, x.email, x.locale, 'storage_warning',
        jsonb_build_object('used_bytes', private.r2_used_bytes(), 'cap_bytes', private.r2_cap_bytes()),
        format('storage:%s:%s', to_char(current_date, 'YYYY-MM'), x.user_id));
    end loop;
  end if;

  return added;
end;
$$;
revoke all on function public.email_enqueue_due() from public, anon, authenticated;
grant execute on function public.email_enqueue_due() to service_role;

-- Takes up to p_limit emails to send. Emails older than 3 days are skipped; a claim left for 30 minutes
-- (a crashed run) is taken again. Two computers never get the same email.
create or replace function public.email_claim(p_limit integer default 50)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501', hint = 'forbidden';
  end if;
  update public.email_outbox set status = 'skipped', last_error = 'not sent within 3 days'
    where status in ('pending', 'sending') and created_at < now() - interval '3 days';
  return query
    update public.email_outbox o set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    where o.id in (
      select id from public.email_outbox
      where (status = 'pending' or (status = 'sending' and claimed_at < now() - interval '30 minutes'))
        and attempts < 5
      order by created_at
      limit least(greatest(coalesce(p_limit, 50), 1), 200)
      for update skip locked)
    returning o.*;
end;
$$;
revoke all on function public.email_claim(integer) from public, anon, authenticated;
grant execute on function public.email_claim(integer) to service_role;

-- The sender's result: sent (with the provider's id), failed (tried again next run, up to 5 times) or
-- skipped (e.g. no mail provider set up).
create or replace function public.email_mark(p_ids uuid[], p_status text, p_error text default null, p_provider_id text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501', hint = 'forbidden';
  end if;
  if p_status not in ('sent', 'failed', 'skipped') then
    raise exception 'validation_failed: status must be sent, failed or skipped' using errcode = '22023', hint = 'validation_failed';
  end if;
  update public.email_outbox set
    status = case when p_status = 'failed' and attempts < 5 then 'pending' else p_status end,
    last_error = left(p_error, 2000),
    provider_id = coalesce(p_provider_id, provider_id),
    sent_at = case when p_status = 'sent' then now() else sent_at end
  where id = any (p_ids) and status = 'sending';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.email_mark(uuid[], text, text, text) from public, anon, authenticated;
grant execute on function public.email_mark(uuid[], text, text, text) to service_role;

-- Old outbox rows go after 90 days (with the agent checks' pruning pattern).
create or replace function public.email_prune()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501', hint = 'forbidden';
  end if;
  delete from public.email_outbox where created_at < now() - interval '90 days' and status in ('sent', 'skipped', 'failed');
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.email_prune() from public, anon, authenticated;
grant execute on function public.email_prune() to service_role;
