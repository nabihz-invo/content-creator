-- P8-T07: the owner is the platform admin (AIPHIN): creates companies, their users and plans.
-- Already applied on the hosted project (2026-11-29). To add a platform admin (a new database, or a
-- second admin), put the account's email below locally (don't commit it) and run:
--   bash scripts/sql.sh -f supabase/seed/platform-admin.sql
-- Idempotent: rerunning changes nothing.
do $$
declare
  v_email text := 'owner@example.com'; -- replace locally; never commit a real address
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then
    raise exception 'no account for % (create the login first)', v_email;
  end if;
  insert into public.platform_admins (user_id) values (v_user) on conflict (user_id) do nothing;
end $$;
