-- Existing Brahma accounts must not be sent through new-account onboarding.
-- Rows are backfilled only for users that already exist when this migration
-- runs. Accounts created afterwards complete onboarding explicitly.
create table if not exists public.brahma_account_onboarding (
  user_id uuid primary key references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now()
);

alter table public.brahma_account_onboarding enable row level security;

drop policy if exists "Users can view own onboarding state"
on public.brahma_account_onboarding;

create policy "Users can view own onboarding state"
on public.brahma_account_onboarding
for select
using (auth.uid() = user_id);

drop policy if exists "Users can complete own onboarding"
on public.brahma_account_onboarding;

create policy "Users can complete own onboarding"
on public.brahma_account_onboarding
for insert
with check (auth.uid() = user_id);

drop policy if exists "Users can update own onboarding state"
on public.brahma_account_onboarding;

create policy "Users can update own onboarding state"
on public.brahma_account_onboarding
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

insert into public.brahma_account_onboarding (user_id, completed_at)
select id, now()
from auth.users
on conflict (user_id) do nothing;

-- Usernames are global Brahma identities. Case and surrounding whitespace do
-- not create a second identity (Aditya, aditya and " aditya " are the same).
create unique index if not exists profiles_username_global_unique_uidx
on public.profiles (lower(btrim(username)))
where nullif(btrim(username), '') is not null;

