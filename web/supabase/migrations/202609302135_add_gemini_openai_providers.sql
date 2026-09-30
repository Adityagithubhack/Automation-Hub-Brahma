do $$
declare
  constraint_record record;
begin
  for constraint_record in
    select con.conname
    from pg_constraint con
    join pg_class rel
      on rel.oid = con.conrelid
    join pg_namespace ns
      on ns.oid = rel.relnamespace
    where ns.nspname = 'public'
      and rel.relname = 'ai_provider_credentials'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%provider%'
  loop
    execute format(
      'alter table public.ai_provider_credentials drop constraint %I',
      constraint_record.conname
    );
  end loop;
end
$$;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_provider_check
  check (
    provider in (
      'groq',
      'pollinations',
      'pexels',
      'elevenlabs',
      'gemini',
      'openai'
    )
  );

do $$
declare
  constraint_record record;
begin
  for constraint_record in
    select con.conname
    from pg_constraint con
    join pg_class rel
      on rel.oid = con.conrelid
    join pg_namespace ns
      on ns.oid = rel.relnamespace
    where ns.nspname = 'public'
      and rel.relname = 'ai_provider_usage_events'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%provider%'
  loop
    execute format(
      'alter table public.ai_provider_usage_events drop constraint %I',
      constraint_record.conname
    );
  end loop;
end
$$;

alter table public.ai_provider_usage_events
  add constraint ai_provider_usage_events_provider_check
  check (
    provider in (
      'groq',
      'pollinations',
      'pexels',
      'elevenlabs',
      'gemini',
      'openai'
    )
  );
