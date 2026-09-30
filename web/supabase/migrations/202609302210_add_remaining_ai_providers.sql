alter table public.ai_provider_credentials
  drop constraint if exists
    ai_provider_credentials_provider_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_provider_check
  check (
    provider in (
      'groq',
      'pollinations',
      'pexels',
      'elevenlabs',
      'gemini',
      'openai',
      'openrouter',
      'anthropic',
      'mistral',
      'deepseek',
      'together',
      'xai',
      'fireworks',
      'stability',
      'replicate',
      'pixabay'
    )
  );

alter table public.ai_provider_usage_events
  drop constraint if exists
    ai_provider_usage_events_provider_check;

alter table public.ai_provider_usage_events
  add constraint ai_provider_usage_events_provider_check
  check (
    provider in (
      'groq',
      'pollinations',
      'pexels',
      'elevenlabs',
      'gemini',
      'openai',
      'openrouter',
      'anthropic',
      'mistral',
      'deepseek',
      'together',
      'xai',
      'fireworks',
      'stability',
      'replicate',
      'pixabay'
    )
  );
