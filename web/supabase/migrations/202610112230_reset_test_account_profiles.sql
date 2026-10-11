-- Reset the current testing identities' profile/onboarding state without
-- deleting auth users or any channel-owned Brahma work. Stable auth user IDs
-- are intentionally preserved so connected YouTube channels, AI Studio
-- projects, provider credentials and channel analytics remain attached.
--
-- This migration runs once. Every affected account is sent through onboarding
-- on its next request and recreates its profile with a fresh unique username,
-- age, display name and Brahma password.

delete from public.brahma_account_onboarding;
delete from public.profiles;
