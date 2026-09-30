create table if not exists public.ai_provider_credentials (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null
    references auth.users(id)
    on delete cascade,

  provider text not null
    check (
      provider in (
        'groq',
        'pollinations'
      )
    ),

  credential_type text not null default 'api_key'
    check (
      credential_type in (
        'api_key',
        'oauth_token'
      )
    ),

  encrypted_secret text not null,
  encryption_iv text not null,
  encryption_tag text not null,

  secret_preview text,

  status text not null default 'connected'
    check (
      status in (
        'connected',
        'invalid',
        'revoked'
      )
    ),

  last_verified_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint ai_provider_credentials_unique_provider_per_user
    unique (user_id, provider)
);

create index if not exists
  ai_provider_credentials_user_idx
on public.ai_provider_credentials(user_id);

create index if not exists
  ai_provider_credentials_provider_idx
on public.ai_provider_credentials(provider);

alter table public.ai_provider_credentials
  enable row level security;

create policy "Users can view own AI provider credentials"
on public.ai_provider_credentials
for select
using (auth.uid() = user_id);

create policy "Users can add own AI provider credentials"
on public.ai_provider_credentials
for insert
with check (auth.uid() = user_id);

create policy "Users can update own AI provider credentials"
on public.ai_provider_credentials
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own AI provider credentials"
on public.ai_provider_credentials
for delete
using (auth.uid() = user_id);
