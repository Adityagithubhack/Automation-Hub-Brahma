-- AI Studio media must remain private. Server-side access uses the
-- Supabase service-role client; browser clients must not receive direct
-- access to this bucket. Keep object keys scoped as <user UUID>/<job UUID>/...
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'brahma-private-media',
  'brahma-private-media',
  false,
  5368709120,
  array[
    'application/json',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/webm'
  ]::text[]
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Intentionally do not add anon/authenticated policies. All application
-- access is performed after route-level Supabase authentication and ownership
-- checks, using the server-only service-role key.
