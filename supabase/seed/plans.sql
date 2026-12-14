-- Customer plans: Starter, Growth, Pro (owner, 2026-12-14).
-- Run once on the hosted database:  bash scripts/sql.sh -f supabase/seed/plans.sql
-- Safe to run again: it updates the three plans by code.
--
-- Quotas count units per month: one post in one language = 1 unit (decision D5), so a post in EN and
-- AR uses 2 units. Starter is sized for posts in one language; Growth and Pro for both languages.
--   Starter  12 posts in one language  : 6 images, 4 carousels, 2 reels             = 12 units
--   Growth   20 posts in EN + AR       : 8 images, 8 carousels, 4 reels  x 2 langs  = 40 units
--   Pro      30 posts in EN + AR       : 10 images, 12 carousels, 8 reels x 2 langs = 60 units
--
-- Starting prices (set 2026-12-14, the owner adjusts them in Platform -> Plans): Starter 149,
-- Growth 399, Pro 749 USD a month. The plans are created active.

insert into public.plans
  (code, name, description, price, currency, unlimited, quotas, revision_rounds, max_brands, max_seats,
   languages, storage_mb, active, social_analysis)
values
  ('starter', 'Starter',
   '12 posts a month in one language (6 images, 4 carousels, 2 reels). 1 revision round per post. '
   'Social media analysis once at the start. 1 brand, 2 users, 2 GB of files.',
   149, 'USD', false, '{"image": 6, "carousel": 4, "reel": 2, "story": 0}', 1, 1, 2,
   array['en', 'ar'], 2048, true, 'once'),
  ('growth', 'Growth',
   '20 posts a month in English and Arabic (8 images, 8 carousels, 4 reels). 2 revision rounds per post. '
   'Monthly social media analysis. 1 brand, 3 users, 5 GB of files.',
   399, 'USD', false, '{"image": 16, "carousel": 16, "reel": 8, "story": 0}', 2, 1, 3,
   array['en', 'ar'], 5120, true, 'monthly'),
  ('pro', 'Pro',
   '30 posts a month in English and Arabic (10 images, 12 carousels, 8 reels). 3 revision rounds per post. '
   'Monthly social media analysis with competitors. 2 brands, 5 users, 15 GB of files.',
   749, 'USD', false, '{"image": 20, "carousel": 24, "reel": 16, "story": 0}', 3, 2, 5,
   array['en', 'ar'], 15360, true, 'monthly_competitors')
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description,
  quotas = excluded.quotas,
  revision_rounds = excluded.revision_rounds,
  max_brands = excluded.max_brands,
  max_seats = excluded.max_seats,
  languages = excluded.languages,
  storage_mb = excluded.storage_mb,
  social_analysis = excluded.social_analysis;
-- price, currency and active are left alone on a re-run, so a price set in the admin app is kept.

select code, name, price, currency, quotas, revision_rounds, max_brands, max_seats, storage_mb, social_analysis, active
from public.plans order by price, code;
