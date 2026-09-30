alter table public.ai_provider_credentials
  add column if not exists expires_at timestamptz;

alter table public.ai_provider_credentials
  drop constraint if exists ai_provider_credentials_status_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_status_check
  check (
    status in (
      'connected',
      'invalid',
      'revoked',
      'expired'
    )
  );
