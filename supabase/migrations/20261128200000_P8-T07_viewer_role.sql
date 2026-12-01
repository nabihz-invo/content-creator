-- P8-T07: company roles for the SaaS CRM. A viewer reads what the company's team reads and changes nothing.
-- The enum value is added on its own: Postgres can't use a new enum value in the transaction that adds it.
alter type public.member_role add value if not exists 'viewer';
