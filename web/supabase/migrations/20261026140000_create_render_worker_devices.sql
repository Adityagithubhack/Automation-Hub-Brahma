-- Device enrollment foundation for opt-in, per-user desktop render workers.
-- Pairing and device credentials must be created/validated by server-side API routes.
create table if not exists public.youtube_ai_render_worker_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_name text not null check (length(trim(device_name)) between 1 and 100),
  platform text not null check (platform in ('macos', 'windows', 'linux')),
  credential_hash text not null unique,
  enabled boolean not null default true,
  resource_limit_percent integer not null default 50
    check (resource_limit_percent between 10 and 100),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists youtube_ai_render_worker_devices_user_idx
  on public.youtube_ai_render_worker_devices (user_id, created_at desc);

create table if not exists public.youtube_ai_render_worker_pairings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists youtube_ai_render_worker_pairings_expiry_idx
  on public.youtube_ai_render_worker_pairings (expires_at)
  where consumed_at is null;

alter table public.youtube_ai_render_worker_devices enable row level security;
alter table public.youtube_ai_render_worker_pairings enable row level security;

drop policy if exists "Users can read their own render worker devices"
  on public.youtube_ai_render_worker_devices;
create policy "Users can read their own render worker devices"
  on public.youtube_ai_render_worker_devices
  for select to authenticated
  using (auth.uid() = user_id);

-- Pairing codes and credential hashes are never directly readable/writable by clients.
revoke all on public.youtube_ai_render_worker_devices from anon, authenticated;
grant select on public.youtube_ai_render_worker_devices to authenticated;
revoke all on public.youtube_ai_render_worker_pairings from anon, authenticated;
grant all on public.youtube_ai_render_worker_devices to service_role;
grant all on public.youtube_ai_render_worker_pairings to service_role;
