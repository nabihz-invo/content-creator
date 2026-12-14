-- P8-T05: HTML posts without Supabase Storage.
--   * A post page is stored as text in imported_media.html (no file in the media bucket).
--   * Every picture, font or sound a page uses is a company file on R2 (files, kind 'asset'), stored
--     once per brand and shared by every post of the brand (same checksum = same file). Pages point at
--     them with @@file:<file id>@@ tokens; the CRM swaps them for short signed R2 links at view time
--     (POST /api/files/links), the local renderer reads the files from R2.
--   * Big pictures get a small WebP copy for grids: another 'asset' file with code 'thumb:<file id>'.
--   * Pages published before this keep working as they are (@@asset:…@@ tokens on brand-assets
--     Storage, P5-T25) until they are published again; their Storage files are left alone (P8-T01/T06
--     are on hold).

-- ---------------------------------------------------------------------------
-- Page files on R2
-- ---------------------------------------------------------------------------
alter table public.files drop constraint files_kind_check;
alter table public.files add constraint files_kind_check
  check (kind in ('image', 'audio', 'brand', 'delivery', 'backup', 'asset'));
-- a page file always belongs to a brand (it is shared by the brand's posts)
alter table public.files add constraint files_asset_brand check (kind <> 'asset' or brand_id is not null);
create unique index files_asset_checksum on public.files (brand_id, checksum)
  where kind = 'asset' and status in ('pending', 'ready') and checksum is not null;

-- Pages may also use SVG pictures and JSON data (map sprites, animations).
create or replace function private.file_cap(p_kind text, p_mime text)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_mime in ('image/png', 'image/jpeg', 'image/webp', 'image/gif') then 10485760
    when p_mime = 'image/svg+xml' and p_kind in ('brand', 'asset') then 2097152
    when p_mime = 'application/json' and p_kind = 'asset' then 2097152
    when p_mime in ('audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/aac', 'audio/ogg') then 20971520
    when p_mime in ('video/mp4', 'video/webm', 'video/quicktime') then 62914560
    when p_mime in ('font/ttf', 'font/otf', 'font/woff', 'font/woff2', 'application/pdf') then 20971520
    when p_mime = 'application/zip' and p_kind in ('delivery', 'backup') then 62914560
    when p_mime = 'application/gzip' and p_kind = 'backup' then 62914560
  end;
$$;

-- A client login sees the page files of its brand (it reviews the brand's posts, P5-T26).
create or replace function private.file_visible(f public.files)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select f.status in ('ready', 'expired') and case
    when f.kind = 'backup' then false
    when private.member_role(f.workspace_id, (select auth.uid())) = 'client' then
      (f.kind = 'delivery' and f.project_id is not null and private.client_can_see(f.project_id))
      or (f.kind = 'asset' and private.is_client_of_brand(f.brand_id))
    when f.project_id is not null then private.can_access_project(f.project_id, null)
    when f.brand_id is not null then private.has_brand_access(f.workspace_id, f.brand_id, null)
    else private.is_member(f.workspace_id, array['admin', 'editor', 'reviewer', 'viewer']::public.member_role[])
  end;
$$;

-- Links for many files at once (a page uses 5–20): the R2 keys of the ones the caller may see.
-- p_thumbs: a file's small copy when it has one (grids and cards), else the file itself.
-- The API signs the keys; the browser never sees them.
create or replace function public.file_view_keys(p_actor uuid, p_ids uuid[], p_thumbs boolean default false)
returns table (id uuid, r2_key text, mime_type text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.act_as(p_actor);
  if cardinality(p_ids) > 500 then
    raise exception 'validation_failed: at most 500 files at once' using errcode = 'P0001', hint = 'validation_failed';
  end if;
  return query
    select f.id,
           coalesce(case when p_thumbs then t.r2_key end, f.r2_key),
           coalesce(case when p_thumbs then t.mime_type end, f.mime_type)
    from public.files f
    left join lateral (
      select x.r2_key, x.mime_type from public.files x
      where x.workspace_id = f.workspace_id and x.kind = 'asset' and x.status = 'ready'
        and x.code = 'thumb:' || f.id::text
      limit 1
    ) t on true
    where f.id = any (p_ids) and f.status = 'ready'
      and (p_actor is null or private.is_platform_admin(p_actor) or private.file_visible(f));
end;
$$;
revoke all on function public.file_view_keys(uuid, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.file_view_keys(uuid, uuid[], boolean) to service_role;

-- Page files no page of the brand uses any more (pages replaced or deleted), with their small
-- copies. publish-html.mjs removes them from R2 and marks them deleted.
create or replace function public.unused_page_files(p_brand_id uuid)
returns table (id uuid, r2_key text, size_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with used as (
    select distinct jsonb_array_elements_text(m.metadata -> 'files') as id
    from public.imported_media m
    join public.content_projects p on p.id = m.project_id
    where p.brand_id = p_brand_id and m.kind = 'html' and jsonb_typeof(m.metadata -> 'files') = 'array'
  )
  select f.id, f.r2_key, f.size_bytes from public.files f
  where f.brand_id = p_brand_id and f.kind = 'asset' and f.status = 'ready'
    and not exists (
      select 1 from used u
      where u.id = f.id::text or f.code = 'thumb:' || u.id
    );
$$;
revoke all on function public.unused_page_files(uuid) from public, anon, authenticated;
grant execute on function public.unused_page_files(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Pages as text
-- ---------------------------------------------------------------------------
alter table public.imported_media
  add column html text check (html is null or (kind = 'html' and length(html) <= 2000000));
-- for lists: whether the row has its page text, without loading it
alter table public.imported_media
  add column has_html boolean generated always as (html is not null) stored;
-- a row is stored (in Storage or as text) unless it was released for its live link
alter table public.imported_media drop constraint imported_media_check1;
alter table public.imported_media add constraint imported_media_stored_check
  check ((storage_path is null and html is null) = (released_at is not null));
alter table public.imported_media add constraint imported_media_one_store_check
  check (storage_path is null or html is null);

-- save_imported_media: an item may carry its page as `html` instead of a storage_path.
create or replace function public.save_imported_media(p_project_id uuid, p_items jsonb, p_finished jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.content_projects;
  it jsonb;
  cur public.imported_media;
  lang text;
  live text;
  stored boolean;
  n_new integer := 0;
  n_replaced integer := 0;
  n_same integer := 0;
  n_link_only integer := 0;
begin
  select * into proj from public.content_projects where id = p_project_id for update;
  if proj.id is null then
    raise exception 'not_found: project not found' using errcode = 'P0001', hint = 'not_found';
  end if;
  if coalesce(proj.source_metadata ->> 'origin', '') <> 'content_plan_import' then
    raise exception 'validation_failed: finished media can only be attached to imported content'
      using errcode = 'P0001', hint = 'validation_failed';
  end if;
  if jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' then
    raise exception 'validation_failed: items must be an array' using errcode = 'P0001', hint = 'validation_failed';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    lang := nullif(it ->> 'language', '');
    if it ->> 'storage_path' is not null and split_part(it ->> 'storage_path', '/', 1) <> proj.id::text then
      raise exception 'validation_failed: % must be stored under the project folder', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    if it ->> 'html' is not null and (it ->> 'kind' <> 'html' or it ->> 'storage_path' is not null) then
      raise exception 'validation_failed: % : only an html page is stored as text, and not also as a file', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    -- a page's files must be files of this project's company and brand (P8-T08)
    if jsonb_typeof(it -> 'metadata' -> 'files') = 'array' and exists (
      select 1 from jsonb_array_elements_text(it -> 'metadata' -> 'files') x(fid)
      where not exists (
        select 1 from public.files f
        where f.id::text = x.fid and f.workspace_id = proj.workspace_id and f.brand_id = proj.brand_id
          and f.kind = 'asset' and f.status = 'ready')) then
      raise exception 'validation_failed: % uses a file that is not a ready file of this brand', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;
    stored := it ->> 'storage_path' is not null or it ->> 'html' is not null;
    live := private.imported_live_url(proj.source_metadata, lang);
    if not stored and live is null then
      raise exception 'validation_failed: % was not uploaded and its version has no live link', it ->> 'file_name'
        using errcode = 'P0001', hint = 'validation_failed';
    end if;

    select * into cur from public.imported_media m
    where m.project_id = proj.id and coalesce(m.language, '') = coalesce(lang, '')
      and m.kind = it ->> 'kind' and coalesce(m.slide_index, 0) = coalesce((it ->> 'slide_index')::int, 0);

    -- same page, already stored the same way: nothing to do
    if cur.id is not null and cur.checksum = it ->> 'checksum'
       and (cur.html is not null) = (it ->> 'html' is not null) then
      n_same := n_same + 1;
      continue;
    end if;

    if cur.id is null then
      insert into public.imported_media (project_id, language, kind, slide_index, file_name, storage_path, html, mime_type,
        file_size, width, height, duration, checksum, metadata, live_url, released_at)
      values (proj.id, lang, it ->> 'kind', (it ->> 'slide_index')::int, it ->> 'file_name', it ->> 'storage_path',
        it ->> 'html', it ->> 'mime_type', (it ->> 'file_size')::bigint, (it ->> 'width')::int, (it ->> 'height')::int,
        (it ->> 'duration')::numeric, it ->> 'checksum', coalesce(it -> 'metadata', '{}'::jsonb),
        live, case when not stored then now() end);
      n_new := n_new + 1;
    else
      update public.imported_media set
        file_name = it ->> 'file_name', storage_path = it ->> 'storage_path', html = it ->> 'html',
        mime_type = it ->> 'mime_type',
        file_size = (it ->> 'file_size')::bigint, width = (it ->> 'width')::int, height = (it ->> 'height')::int,
        duration = (it ->> 'duration')::numeric, checksum = it ->> 'checksum',
        metadata = coalesce(it -> 'metadata', '{}'::jsonb), live_url = live,
        released_at = case when not stored then now() end
      where id = cur.id;
      n_replaced := n_replaced + 1;
    end if;
    if not stored then
      n_link_only := n_link_only + 1;
    end if;
  end loop;

  if p_finished is not null then
    update public.content_projects
    set source_metadata = source_metadata || jsonb_build_object('finished',
      coalesce(source_metadata -> 'finished', '{}'::jsonb) || p_finished)
    where id = proj.id;
  end if;
  if n_new + n_replaced > 0 then
    perform public.log_event(proj.id, 'imported_media.saved',
      jsonb_build_object('new', n_new, 'replaced', n_replaced, 'link_only', n_link_only), null);
  end if;
  return jsonb_build_object('project_id', proj.id, 'new', n_new, 'replaced', n_replaced,
    'unchanged', n_same, 'link_only', n_link_only);
end;
$$;
revoke all on function public.save_imported_media(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_imported_media(uuid, jsonb, jsonb) to service_role;
