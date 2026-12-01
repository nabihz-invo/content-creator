-- P8-T09 / T10 / T12: plans, monthly subscription periods, payments (owner decisions D5–D7, 2026-11-28).
--
-- * plans: the catalog, edited by the platform admin. Quotas are posts per format per month, where one
--   language version is one post (EN + AR = 2). `unlimited` is for AIPHIN's own internal company.
-- * subscriptions: one row per company per monthly period, with a frozen copy of the plan
--   (plan_snapshot) and per-company overrides. Status pending_payment → active (a payment is recorded)
--   or cancelled. "Expired" is not stored: a period whose end has passed is simply not current.
--   No carry-over: each period counts from zero.
-- * payments: recorded by hand by the platform admin (D6). Recording one activates its period; voiding
--   the last valid one puts the period back to pending_payment. Invoice numbers INV-YYYY-NNNN.
-- Companies read their own periods and payments; everything is written through the admin RPCs.

-- ---------------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------------
create or replace function private.valid_quotas(q jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(q) = 'object'
    and not exists (
      select 1 from jsonb_each(q) e
      where e.key not in ('image', 'carousel', 'reel', 'story')
         or jsonb_typeof(e.value) <> 'number'
         or (e.value)::text !~ '^[0-9]+$'
         or (e.value)::int > 10000
    );
$$;

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name text not null check (length(trim(name)) between 1 and 80),
  description text check (description is null or length(description) <= 2000),
  price numeric(10, 2) not null default 0 check (price >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  period text not null default 'monthly' check (period = 'monthly'),
  unlimited boolean not null default false,
  -- posts per format per period, e.g. {"carousel": 10, "reel": 10, "image": 10, "story": 0}
  quotas jsonb not null default '{}' check (private.valid_quotas(quotas)),
  revision_rounds integer not null default 3 check (revision_rounds between 0 and 20),
  max_brands integer not null default 1 check (max_brands between 1 and 100),
  max_seats integer not null default 3 check (max_seats between 1 and 500),
  languages text[] not null default array['en', 'ar'] check (languages <@ array['en', 'ar'] and cardinality(languages) >= 1),
  storage_mb integer not null default 2048 check (storage_mb between 0 and 1000000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger plans_updated_at before update on public.plans
  for each row execute function private.set_updated_at();
alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
-- No policies: plans are read and written through the admin RPCs; a company sees its plan only as the
-- snapshot on its own subscription.

-- The plan fields a subscription freezes.
create or replace function private.plan_snapshot(p public.plans)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'code', p.code, 'name', p.name, 'price', p.price, 'currency', p.currency, 'period', p.period,
    'unlimited', p.unlimited, 'quotas', p.quotas, 'revision_rounds', p.revision_rounds,
    'max_brands', p.max_brands, 'max_seats', p.max_seats, 'languages', to_jsonb(p.languages),
    'storage_mb', p.storage_mb);
$$;

-- ---------------------------------------------------------------------------
-- Subscriptions (one row per monthly period)
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan_id uuid references public.plans (id) on delete set null,
  plan_snapshot jsonb not null check (jsonb_typeof(plan_snapshot) = 'object'),
  -- per-company changes on top of the snapshot: quotas (merged per format), revision_rounds,
  -- max_brands, max_seats, storage_mb
  overrides jsonb not null default '{}' check (jsonb_typeof(overrides) = 'object'),
  status text not null default 'pending_payment' check (status in ('pending_payment', 'active', 'cancelled')),
  period_start date not null,
  period_end date not null,
  activated_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end > period_start)
);
create index subscriptions_workspace_idx on public.subscriptions (workspace_id, period_start desc);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
-- Company members (not clients) see their own company's periods.
create policy subscriptions_select_member on public.subscriptions for select to authenticated
  using (private.is_member(workspace_id));

-- Effective limits of a period: snapshot with the overrides applied (quotas merged per format).
create or replace function private.effective_limits(s public.subscriptions)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select (s.plan_snapshot - 'quotas')
    || (s.overrides - 'quotas')
    || jsonb_build_object('quotas', coalesce(s.plan_snapshot -> 'quotas', '{}') || coalesce(s.overrides -> 'quotas', '{}'));
$$;

-- The company's current period: active and covering today.
create or replace function private.current_subscription(p_workspace_id uuid)
returns public.subscriptions
language sql
stable
security definer
set search_path = ''
as $$
  select s.* from public.subscriptions s
  where s.workspace_id = p_workspace_id and s.status = 'active'
    and s.period_start <= current_date and current_date < s.period_end
  order by s.period_start desc
  limit 1;
$$;
revoke all on function private.current_subscription(uuid) from public;
grant execute on function private.current_subscription(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create sequence private.invoice_seq;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  subscription_id uuid not null references public.subscriptions (id) on delete restrict,
  invoice_number text not null unique,
  amount numeric(10, 2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  method text not null check (method in ('bank_transfer', 'whish', 'omt', 'cash', 'card', 'other')),
  reference text check (reference is null or length(reference) <= 200),
  paid_on date not null,
  notes text check (notes is null or length(notes) <= 2000),
  voided_at timestamptz,
  void_reason text,
  recorded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null))
);
create index payments_workspace_idx on public.payments (workspace_id, paid_on desc);

alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
-- The company's own admins see its payments (their invoice history).
create policy payments_select_company_admin on public.payments for select to authenticated
  using (private.is_member(workspace_id, array['admin']::public.member_role[]));

-- ---------------------------------------------------------------------------
-- Admin RPCs (platform admins only, via private.require_platform_admin)
-- ---------------------------------------------------------------------------
create or replace function public.admin_plans()
returns setof public.plans
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from public.plans order by active desc, price, name;
end;
$$;

-- Creates (no "id") or updates (with "id") a plan. Fields: code, name, description, price, currency,
-- unlimited, quotas, revision_rounds, max_brands, max_seats, languages, storage_mb, active.
-- Existing subscriptions keep their snapshot; the change applies to periods assigned afterwards.
create or replace function public.admin_save_plan(p_plan jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  bad text;
  pid uuid := nullif(p_plan ->> 'id', '')::uuid;
begin
  perform private.require_platform_admin();
  select string_agg(k, ', ') into bad from jsonb_object_keys(coalesce(p_plan, '{}'::jsonb)) k
    where k not in ('id', 'code', 'name', 'description', 'price', 'currency', 'unlimited', 'quotas',
                    'revision_rounds', 'max_brands', 'max_seats', 'languages', 'storage_mb', 'active');
  if bad is not null then
    raise exception 'validation_failed: unknown plan field %', bad using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p_plan ? 'quotas' and not private.valid_quotas(p_plan -> 'quotas') then
    raise exception 'validation_failed: quotas are whole numbers for image, carousel, reel, story'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if pid is null then
    insert into public.plans (code, name, description, price, currency, unlimited, quotas, revision_rounds,
                              max_brands, max_seats, languages, storage_mb, active)
    values (p_plan ->> 'code', p_plan ->> 'name', p_plan ->> 'description',
            coalesce((p_plan ->> 'price')::numeric, 0), upper(coalesce(p_plan ->> 'currency', 'USD')),
            coalesce((p_plan ->> 'unlimited')::boolean, false), coalesce(p_plan -> 'quotas', '{}'),
            coalesce((p_plan ->> 'revision_rounds')::int, 3), coalesce((p_plan ->> 'max_brands')::int, 1),
            coalesce((p_plan ->> 'max_seats')::int, 3),
            case when p_plan ? 'languages' then array(select jsonb_array_elements_text(p_plan -> 'languages'))
                 else array['en', 'ar'] end,
            coalesce((p_plan ->> 'storage_mb')::int, 2048), coalesce((p_plan ->> 'active')::boolean, true))
    returning id into pid;
  else
    update public.plans p set
      code = coalesce(p_plan ->> 'code', p.code),
      name = coalesce(p_plan ->> 'name', p.name),
      description = case when p_plan ? 'description' then p_plan ->> 'description' else p.description end,
      price = coalesce((p_plan ->> 'price')::numeric, p.price),
      currency = upper(coalesce(p_plan ->> 'currency', p.currency)),
      unlimited = coalesce((p_plan ->> 'unlimited')::boolean, p.unlimited),
      quotas = coalesce(p_plan -> 'quotas', p.quotas),
      revision_rounds = coalesce((p_plan ->> 'revision_rounds')::int, p.revision_rounds),
      max_brands = coalesce((p_plan ->> 'max_brands')::int, p.max_brands),
      max_seats = coalesce((p_plan ->> 'max_seats')::int, p.max_seats),
      languages = case when p_plan ? 'languages' then array(select jsonb_array_elements_text(p_plan -> 'languages')) else p.languages end,
      storage_mb = coalesce((p_plan ->> 'storage_mb')::int, p.storage_mb),
      active = coalesce((p_plan ->> 'active')::boolean, p.active)
    where p.id = pid;
    if not found then
      raise exception 'not_found: plan %', pid using errcode = 'P0001', hint = 'not_found';
    end if;
  end if;
  return pid;
end;
$$;

-- Assigns a plan to a company for one monthly period starting p_start (default today). The period
-- waits for payment, except an unlimited plan or a free one (price 0), which starts active.
create or replace function public.admin_assign_plan(
  p_company_id uuid,
  p_plan_id uuid,
  p_start date default null,
  p_overrides jsonb default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pl public.plans;
  st date := coalesce(p_start, current_date);
  sid uuid;
  free boolean;
begin
  perform private.require_platform_admin();
  select * into pl from public.plans where id = p_plan_id;
  if pl.id is null or not pl.active then
    raise exception 'not_found: active plan %', p_plan_id using errcode = 'P0001', hint = 'not_found';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_company_id) then
    raise exception 'not_found: company %', p_company_id using errcode = 'P0001', hint = 'not_found';
  end if;
  perform private.check_overrides(p_overrides);
  if exists (
    select 1 from public.subscriptions s
    where s.workspace_id = p_company_id and s.status <> 'cancelled'
      and daterange(s.period_start, s.period_end) && daterange(st, (st + interval '1 month')::date)
  ) then
    raise exception 'duplicate: the company already has a period overlapping %', st using errcode = 'P0001', hint = 'duplicate';
  end if;
  free := pl.unlimited or pl.price = 0;
  insert into public.subscriptions (workspace_id, plan_id, plan_snapshot, overrides, status, period_start, period_end,
                                    activated_at, created_by)
  values (p_company_id, pl.id, private.plan_snapshot(pl), coalesce(p_overrides, '{}'),
          case when free then 'active' else 'pending_payment' end, st, (st + interval '1 month')::date,
          case when free then now() end, (select auth.uid()))
  returning id into sid;
  return sid;
end;
$$;

create or replace function private.check_overrides(p jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  bad text;
begin
  if jsonb_typeof(coalesce(p, '{}'::jsonb)) <> 'object' then
    raise exception 'validation_failed: overrides must be an object' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  select string_agg(k, ', ') into bad from jsonb_object_keys(coalesce(p, '{}'::jsonb)) k
    where k not in ('quotas', 'revision_rounds', 'max_brands', 'max_seats', 'storage_mb');
  if bad is not null then
    raise exception 'validation_failed: cannot override %', bad using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if p ? 'quotas' and not private.valid_quotas(p -> 'quotas') then
    raise exception 'validation_failed: quotas are whole numbers for image, carousel, reel, story'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if exists (select 1 from jsonb_each(coalesce(p, '{}'::jsonb) - 'quotas') e
             where jsonb_typeof(e.value) <> 'number' or (e.value)::text !~ '^[0-9]+$') then
    raise exception 'validation_failed: limits are whole numbers' using errcode = 'P0001', hint = 'validation_failed';
  end if;
end;
$$;

-- Replaces a period's overrides (e.g. extra reels this month). Usage already counted stays.
create or replace function public.admin_set_overrides(p_subscription_id uuid, p_overrides jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  perform private.check_overrides(p_overrides);
  update public.subscriptions set overrides = coalesce(p_overrides, '{}') where id = p_subscription_id and status <> 'cancelled';
  if not found then
    raise exception 'not_found: subscription %', p_subscription_id using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

-- The next monthly period after the company's latest one (same plan, a fresh snapshot of it), waiting
-- for payment. Overrides do not carry over.
create or replace function public.admin_renew_subscription(p_company_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  last public.subscriptions;
begin
  perform private.require_platform_admin();
  select * into last from public.subscriptions
    where workspace_id = p_company_id and status <> 'cancelled' order by period_start desc limit 1;
  if last.id is null or last.plan_id is null then
    raise exception 'not_found: no earlier period to renew for %', p_company_id using errcode = 'P0001', hint = 'not_found';
  end if;
  return public.admin_assign_plan(p_company_id, last.plan_id, greatest(last.period_end, current_date), '{}');
end;
$$;

create or replace function public.admin_cancel_subscription(p_subscription_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'validation_failed: a reason is required' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.subscriptions set status = 'cancelled', cancelled_at = now(), cancel_reason = trim(p_reason)
    where id = p_subscription_id and status <> 'cancelled';
  if not found then
    raise exception 'not_found: open subscription %', p_subscription_id using errcode = 'P0001', hint = 'not_found';
  end if;
end;
$$;

-- Records a payment for a period and activates it (D6). Returns {payment_id, invoice_number}.
create or replace function public.admin_record_payment(
  p_subscription_id uuid,
  p_amount numeric,
  p_currency text,
  p_method text,
  p_paid_on date default null,
  p_reference text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.subscriptions;
  paid date := coalesce(p_paid_on, current_date);
  inv text;
  pid uuid;
begin
  perform private.require_platform_admin();
  select * into s from public.subscriptions where id = p_subscription_id for update;
  if s.id is null or s.status = 'cancelled' then
    raise exception 'not_found: open subscription %', p_subscription_id using errcode = 'P0001', hint = 'not_found';
  end if;
  inv := 'INV-' || to_char(paid, 'YYYY') || '-' || lpad(nextval('private.invoice_seq')::text, 4, '0');
  insert into public.payments (workspace_id, subscription_id, invoice_number, amount, currency, method, reference,
                               paid_on, notes, recorded_by)
  values (s.workspace_id, s.id, inv, p_amount, upper(trim(p_currency)), p_method, nullif(trim(p_reference), ''),
          paid, nullif(trim(p_notes), ''), (select auth.uid()))
  returning id into pid;
  if s.status = 'pending_payment' then
    update public.subscriptions set status = 'active', activated_at = now() where id = s.id;
  end if;
  return jsonb_build_object('payment_id', pid, 'invoice_number', inv);
end;
$$;

-- Voids a payment (kept for history). With no valid payment left, a paid plan goes back to waiting.
create or replace function public.admin_void_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments;
begin
  perform private.require_platform_admin();
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'validation_failed: a reason is required' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  update public.payments set voided_at = now(), void_reason = trim(p_reason)
    where id = p_payment_id and voided_at is null
    returning * into pay;
  if pay.id is null then
    raise exception 'not_found: valid payment %', p_payment_id using errcode = 'P0001', hint = 'not_found';
  end if;
  update public.subscriptions s set status = 'pending_payment', activated_at = null
    where s.id = pay.subscription_id and s.status = 'active'
      and coalesce((s.plan_snapshot ->> 'price')::numeric, 0) > 0
      and not coalesce((s.plan_snapshot ->> 'unlimited')::boolean, false)
      and not exists (select 1 from public.payments p where p.subscription_id = s.id and p.voided_at is null);
end;
$$;

-- Companies with their periods and payments, for the admin dashboard.
create or replace function public.admin_subscriptions(p_company_id uuid default null)
returns setof public.subscriptions
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from public.subscriptions
    where p_company_id is null or workspace_id = p_company_id order by period_start desc;
end;
$$;

create or replace function public.admin_payments(p_company_id uuid default null)
returns setof public.payments
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from public.payments
    where p_company_id is null or workspace_id = p_company_id order by paid_on desc, created_at desc;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_plans()', 'public.admin_save_plan(jsonb)', 'public.admin_assign_plan(uuid, uuid, date, jsonb)',
    'public.admin_set_overrides(uuid, jsonb)', 'public.admin_renew_subscription(uuid)',
    'public.admin_cancel_subscription(uuid, text)',
    'public.admin_record_payment(uuid, numeric, text, text, date, text, text)', 'public.admin_void_payment(uuid, text)',
    'public.admin_subscriptions(uuid)', 'public.admin_payments(uuid)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
revoke all on function private.check_overrides(jsonb) from public;
revoke all on function private.effective_limits(public.subscriptions) from public;
revoke all on function private.plan_snapshot(public.plans) from public;
revoke all on function private.valid_quotas(jsonb) from public;
grant execute on function private.valid_quotas(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The internal company (AIPHIN, kind internal) gets an unlimited internal plan.
-- ---------------------------------------------------------------------------
insert into public.plans (code, name, description, price, unlimited, quotas, max_brands, max_seats, storage_mb)
values ('internal', 'Internal (AIPHIN)', 'AIPHIN''s own brands: no limits, no payment.', 0, true, '{}', 100, 500, 1000000)
on conflict (code) do nothing;
