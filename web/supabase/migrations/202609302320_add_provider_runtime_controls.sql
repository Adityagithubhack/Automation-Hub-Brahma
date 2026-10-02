alter table public.ai_provider_credentials
  add column if not exists is_enabled boolean
    not null default true,

  add column if not exists fallback_priority integer
    not null default 100,

  add column if not exists last_used_at timestamptz,

  add column if not exists last_error_code text,

  add column if not exists last_error_at timestamptz,

  add column if not exists consecutive_failures integer
    not null default 0;

alter table public.ai_provider_credentials
  drop constraint if exists
    ai_provider_credentials_fallback_priority_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_fallback_priority_check
  check (
    fallback_priority >= 0
    and fallback_priority <= 1000
  );

alter table public.ai_provider_credentials
  drop constraint if exists
    ai_provider_credentials_consecutive_failures_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_consecutive_failures_check
  check (
    consecutive_failures >= 0
  );

alter table public.ai_provider_usage_events
  add column if not exists cost_usd numeric(14, 8);

update public.ai_provider_credentials
set fallback_priority =
  case provider
    when 'groq' then 0
    when 'pollinations' then 0
    when 'pexels' then 0
    when 'gemini' then 10
    when 'openai' then 20
    when 'anthropic' then 30
    when 'openrouter' then 40
    when 'mistral' then 50
    when 'deepseek' then 60
    when 'together' then 70
    when 'xai' then 80
    when 'fireworks' then 90
    when 'elevenlabs' then 10
    when 'stability' then 10
    when 'replicate' then 20
    when 'pixabay' then 10
    else 100
  end;
