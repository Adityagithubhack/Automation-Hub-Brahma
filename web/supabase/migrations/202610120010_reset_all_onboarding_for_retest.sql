-- One-time testing reset: require every existing Brahma account to complete
-- the current onboarding flow again without deleting the underlying Supabase
-- Auth identity or any user/channel-owned workspace data.

begin;

delete from public.brahma_account_onboarding;
delete from public.profiles;

commit;
