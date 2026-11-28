-- P5-T28: a stored image or video queued for deletion takes its thumbnail with it.
begin;
\ir _helpers.sql
select plan(5);

select private.queue_storage_delete('media', 'p/imported/en/a-slide-1.png', 'test');
select private.queue_storage_delete('media', 'p/imported/en/b-reel.MP4', 'test');
select private.queue_storage_delete('media', 'p/html/en/c-slide-01.html', 'test');
select private.queue_storage_delete('media', 'p/imported/en/d.png.thumb.webp', 'test');
select private.queue_storage_delete('media', null, 'test');
select private.queue_storage_delete('media', 'p/imported/en/a-slide-1.png', 'again');

select ok(exists (select 1 from private.storage_deletions where path = 'p/imported/en/a-slide-1.png.thumb.webp' and done_at is null),
  'an image queues its thumbnail');
select ok(exists (select 1 from private.storage_deletions where path = 'p/imported/en/b-reel.MP4.thumb.webp' and done_at is null),
  'a video queues its thumbnail (any case)');
select ok(not exists (select 1 from private.storage_deletions where path = 'p/html/en/c-slide-01.html.thumb.webp'),
  'an HTML page has no thumbnail');
select ok(not exists (select 1 from private.storage_deletions where path like '%.thumb.webp.thumb.webp'),
  'a thumbnail does not queue a thumbnail of itself');
select is((select count(*)::int from private.storage_deletions where path like 'p/%'), 6,
  'null paths queue nothing; queued twice is queued once');

select * from finish();
rollback;
