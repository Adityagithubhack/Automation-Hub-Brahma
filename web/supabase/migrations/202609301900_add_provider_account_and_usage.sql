alter table public.ai_provider_credentials
  add column if not exists account_label text,
  add column if not exists provider_metadata jsonb
    not null default '{}'::jsonb;

create table if not exists public.ai_provider_usage_events (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null
    references auth.users(id)
    on delete cascade,

  provider text not null
    check (provider in ('groq', 'pollinations')),

  feature text not null,
  model text,

  input_tokens integer,
  output_tokens integer,
  generated_images integer not null default 0,
  generated_seconds numeric,

  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists
  ai_provider_usage_events_user_provider_created_idx
on public.ai_provider_usage_events(
  user_id,
  provider,
  created_at desc
);

alter table public.ai_provider_usage_events
  enable row level security;

create policy "Users can view own provider usage"
on public.ai_provider_usage_events
for select
using (auth.uid() = user_id);

create policy "Users can add own provider usage"
on public.ai_provider_usage_events
for insert
with check (auth.uid() = user_id);
