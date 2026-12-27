-- ============================================================================
-- GUARDED NO-OP BY DEFAULT (auth/migrations review, 2026-12-27)
--
-- This file originally deleted EVERY row from public.profiles and
-- public.brahma_account_onboarding as a one-time testing reset. Running that
-- unconditionally is unsafe: on a fresh database the tables may not exist yet
-- (the base schema for profiles predates this migrations folder), and on any
-- production-like database it would force every real user back through
-- onboarding.
--
-- The filename/version is intentionally unchanged so existing migration
-- history stays valid: databases that already applied this version will not
-- re-run it, and databases that have not applied it now record it as a no-op
-- unless an operator explicitly opts in for that one session:
--
--   begin;
--   set local brahma.allow_onboarding_reset = 'on';
--   -- then run the guarded block below (or this whole file) manually
--   commit;
--
-- Never set that flag in a shared/production session unless resetting every
-- account's onboarding is really intended. See docs/auth-and-migrations.md.
-- ============================================================================
-- Original intent: reset the then-current testing identities' profile/
-- onboarding state without deleting auth users or channel-owned work, so
-- each account recreated its profile on next request.

do $$
begin
  if coalesce(current_setting('brahma.allow_onboarding_reset', true), '') <> 'on' then
    raise notice 'Skipping onboarding reset: brahma.allow_onboarding_reset is not ''on''.';
    return;
  end if;

  if to_regclass('public.brahma_account_onboarding') is not null then
    delete from public.brahma_account_onboarding;
  end if;

  if to_regclass('public.profiles') is not null then
    delete from public.profiles;
  end if;
end
$$;
