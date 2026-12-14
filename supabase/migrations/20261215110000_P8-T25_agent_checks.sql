-- P8-T25 (D10): the schedule on the AIPHIN computers checks the queue every 30 minutes and starts a
-- Claude session only when there is work. Each check is recorded here so the CRM can show when the
-- agent last looked and whether a session ran. No company data: counts and times only.

create table public.agent_checks (
  id bigint generated always as identity primary key,
  host text not null check (length(host) between 1 and 80),
  checked_at timestamptz not null default now(),
  open_requests integer not null check (open_requests >= 0),
  session_started boolean not null default false,
  session_ended_at timestamptz,
  exit_code integer,
  note text check (note is null or length(note) <= 500)
);
create index agent_checks_recent on public.agent_checks (checked_at desc);

alter table public.agent_checks enable row level security;
revoke all on public.agent_checks from anon, authenticated;
grant select, insert, update on public.agent_checks to service_role;
grant usage on sequence public.agent_checks_id_seq to service_role;

-- The schedule records a check (and later the session's end). Old checks are pruned after 30 days.
create or replace function public.agent_record_check(
  p_host text,
  p_open integer,
  p_started boolean,
  p_note text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.agent_checks (host, open_requests, session_started, note)
  values (left(p_host, 80), greatest(coalesce(p_open, 0), 0), coalesce(p_started, false), left(p_note, 500))
  returning id into v_id;
  delete from public.agent_checks where checked_at < now() - interval '30 days';
  return v_id;
end;
$$;

create or replace function public.agent_end_session(p_id bigint, p_exit_code integer, p_note text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.agent_checks
  set session_ended_at = now(), exit_code = p_exit_code, note = coalesce(left(p_note, 500), note)
  where id = p_id;
$$;

-- For the CRM: the last check per computer (platform admin), with the queue now.
create or replace function public.admin_agent_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'open_requests', (select count(*) from public.agent_requests where status in ('open', 'working') and kind <> 'answer_stage'),
    'hosts', coalesce((
      select jsonb_agg(to_jsonb(c) - 'id' order by c.checked_at desc)
      from (select distinct on (host) * from public.agent_checks order by host, checked_at desc) c), '[]'::jsonb),
    'last_session', (
      select to_jsonb(c) - 'id' from public.agent_checks c where c.session_started order by c.checked_at desc limit 1));
end;
$$;

revoke all on function public.agent_record_check(text, integer, boolean, text) from public, anon, authenticated;
revoke all on function public.agent_end_session(bigint, integer, text) from public, anon, authenticated;
revoke all on function public.admin_agent_status() from public, anon;
grant execute on function public.agent_record_check(text, integer, boolean, text) to service_role;
grant execute on function public.agent_end_session(bigint, integer, text) to service_role;
grant execute on function public.admin_agent_status() to authenticated, service_role;
