create table if not exists public.workspace_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  start_tab text not null default 'overview'
    check (start_tab in ('overview','providers','provider-controls','videos','trends','ai-studio','growth','comments','analytics','settings')),
  remember_last_tab boolean not null default true,
  density text not null default 'comfortable'
    check (density in ('comfortable','compact')),
  reduce_motion boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.workspace_settings enable row level security;

drop policy if exists "Users can read own workspace settings"
  on public.workspace_settings;
create policy "Users can read own workspace settings"
  on public.workspace_settings for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own workspace settings"
  on public.workspace_settings;
create policy "Users can insert own workspace settings"
  on public.workspace_settings for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own workspace settings"
  on public.workspace_settings;
create policy "Users can update own workspace settings"
  on public.workspace_settings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
