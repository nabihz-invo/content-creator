-- P5-T28: thumbnails. Stored images and videos get a small WebP next to them,
-- `<path>.thumb.webp` in the same bucket (scripts/thumbs/lib.mjs, CRM uploads), which the CRM
-- grids show instead of the original (Supabase egress was over the Free plan, Nov 2026).
-- Storage rule 2 (deleting a row deletes its stored file) now covers the thumbnail too: every
-- path queued for deletion also queues its thumbnail. Removing a thumbnail that was never made
-- is a no-op in the Storage API.

create or replace function private.queue_storage_delete(p_bucket text, p_path text, p_reason text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.storage_deletions (bucket, path, reason)
  select p_bucket, x.path, p_reason
  from (
    select p_path as path
    union all
    select p_path || '.thumb.webp'
    where p_path !~* '\.thumb\.webp$'
      and p_path ~* '\.(png|jpe?g|jfif|webp|gif|mp4|webm|mov)$'
  ) x
  where p_path is not null
  on conflict (bucket, path) where done_at is null do nothing;
$$;

revoke all on function private.queue_storage_delete(text, text, text) from public;
