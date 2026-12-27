-- Per-task AI provider routing pins.
-- One row per (user, task): the provider the user pinned for that
-- task. No row = Auto (existing primary + fallback chain, skipping
-- providers switched off via ai_provider_credentials.is_enabled).
-- Non-destructive: creates a new table only.
create table if not exists public.ai_provider_task_routing (
  user_id uuid not null references auth.users(id) on delete cascade,
  task text not null check (
    task in (
      'script',
      'scene-plan',
      'metadata',
      'insights',
      'thumbnail',
      'visuals',
      'voice',
      'music'
    )
  ),
  provider text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, task)
);

alter table public.ai_provider_task_routing enable row level security;

drop policy if exists "Users can view own provider routing"
  on public.ai_provider_task_routing;
create policy "Users can view own provider routing"
  on public.ai_provider_task_routing
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can add own provider routing"
  on public.ai_provider_task_routing;
create policy "Users can add own provider routing"
  on public.ai_provider_task_routing
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own provider routing"
  on public.ai_provider_task_routing;
create policy "Users can update own provider routing"
  on public.ai_provider_task_routing
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own provider routing"
  on public.ai_provider_task_routing;
create policy "Users can delete own provider routing"
  on public.ai_provider_task_routing
  for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete
  on public.ai_provider_task_routing to authenticated;
grant all on public.ai_provider_task_routing to service_role;
