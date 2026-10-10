-- Brahma account data remains owned by auth.users.id. Provider credentials are
-- intentionally shared by all YouTube channels inside that Brahma account,
-- while creator work is bound to the currently active YouTube channel.

alter table public.connected_accounts
  add column if not exists is_active boolean not null default true;

-- Older installs allowed only one row per user/platform. Replace that shape
-- with one row per concrete platform account without deleting existing rows.
do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'connected_accounts'
      and con.contype = 'u'
      and (
        select array_agg(att.attname order by key_columns.ordinality)
        from unnest(con.conkey) with ordinality as key_columns(attnum, ordinality)
        join pg_attribute att
          on att.attrelid = rel.oid
         and att.attnum = key_columns.attnum
      ) = array['user_id', 'platform']::name[]
  loop
    execute format(
      'alter table public.connected_accounts drop constraint %I',
      constraint_row.conname
    );
  end loop;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'connected_accounts_user_platform_account_key'
      and conrelid = 'public.connected_accounts'::regclass
  ) then
    alter table public.connected_accounts
      add constraint connected_accounts_user_platform_account_key
      unique (user_id, platform, platform_user_id);
  end if;
end
$$;

-- Keep exactly one active account for each platform in a Brahma workspace.
with ranked as (
  select
    ctid,
    row_number() over (
      partition by user_id, platform
      order by is_active desc, updated_at desc nulls last, connected_at desc nulls last
    ) as position
  from public.connected_accounts
)
update public.connected_accounts as account
set is_active = (ranked.position = 1)
from ranked
where account.ctid = ranked.ctid;

create unique index if not exists
  connected_accounts_one_active_platform_uidx
on public.connected_accounts(user_id, platform)
where is_active;

create or replace function public.activate_youtube_channel(channel_id text)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.connected_accounts
    where user_id = auth.uid()
      and platform = 'youtube'
      and platform_user_id = channel_id
  ) then
    raise exception 'YouTube channel is not connected to this Brahma account.';
  end if;

  update public.connected_accounts
  set
    is_active = (platform_user_id = channel_id),
    updated_at = now()
  where user_id = auth.uid()
    and platform = 'youtube';
end;
$$;

grant execute on function public.activate_youtube_channel(text)
to authenticated;

alter table public.youtube_ai_projects
  add column if not exists youtube_channel_id text;

alter table public.ai_provider_usage_events
  add column if not exists youtube_channel_id text,
  add column if not exists youtube_channel_title text;

-- Preserve existing work by assigning it to the owner's currently active
-- channel. Rows without any connected channel remain untouched, never deleted.
update public.youtube_ai_projects as project
set youtube_channel_id = account.platform_user_id
from public.connected_accounts as account
where project.youtube_channel_id is null
  and account.user_id = project.user_id
  and account.platform = 'youtube'
  and account.is_active;

update public.youtube_learning_videos as memory
set youtube_channel_id = account.platform_user_id
from public.connected_accounts as account
where memory.youtube_channel_id is null
  and account.user_id = memory.user_id
  and account.platform = 'youtube'
  and account.is_active;

create index if not exists youtube_ai_projects_user_channel_updated_idx
on public.youtube_ai_projects(user_id, youtube_channel_id, updated_at desc);

create index if not exists youtube_learning_videos_user_channel_idx
on public.youtube_learning_videos(user_id, youtube_channel_id);

create index if not exists ai_provider_usage_user_channel_created_idx
on public.ai_provider_usage_events(user_id, youtube_channel_id, created_at desc);

create or replace function public.assign_active_youtube_channel()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.youtube_channel_id is null then
    select account.platform_user_id
    into new.youtube_channel_id
    from public.connected_accounts as account
    where account.user_id = new.user_id
      and account.platform = 'youtube'
      and account.is_active
    limit 1;
  end if;

  if new.youtube_channel_id is null then
    raise exception 'Connect and select a YouTube channel before creating an AI Studio project.';
  end if;

  return new;
end;
$$;

drop trigger if exists youtube_ai_projects_assign_channel
on public.youtube_ai_projects;

create trigger youtube_ai_projects_assign_channel
before insert on public.youtube_ai_projects
for each row execute function public.assign_active_youtube_channel();

create or replace function public.attribute_provider_usage_channel()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.youtube_channel_id is null then
    select
      account.platform_user_id,
      account.platform_username
    into
      new.youtube_channel_id,
      new.youtube_channel_title
    from public.connected_accounts as account
    where account.user_id = new.user_id
      and account.platform = 'youtube'
      and account.is_active
    limit 1;
  end if;

  return new;
end;
$$;

drop trigger if exists ai_provider_usage_attribute_channel
on public.ai_provider_usage_events;

create trigger ai_provider_usage_attribute_channel
before insert on public.ai_provider_usage_events
for each row execute function public.attribute_provider_usage_channel();

-- Restrictive policies are ANDed with existing ownership policies. They stop
-- a user from opening another one of their channels' creator data by URL.
drop policy if exists "Active channel isolates YouTube AI projects"
on public.youtube_ai_projects;

create policy "Active channel isolates YouTube AI projects"
on public.youtube_ai_projects
as restrictive
for all
using (
  user_id = auth.uid()
  and youtube_channel_id = (
    select account.platform_user_id
    from public.connected_accounts as account
    where account.user_id = auth.uid()
      and account.platform = 'youtube'
      and account.is_active
    limit 1
  )
)
with check (
  user_id = auth.uid()
  and youtube_channel_id = (
    select account.platform_user_id
    from public.connected_accounts as account
    where account.user_id = auth.uid()
      and account.platform = 'youtube'
      and account.is_active
    limit 1
  )
);

drop policy if exists "Active channel isolates YouTube learning videos"
on public.youtube_learning_videos;

create policy "Active channel isolates YouTube learning videos"
on public.youtube_learning_videos
as restrictive
for all
using (
  user_id = auth.uid()
  and youtube_channel_id = (
    select account.platform_user_id
    from public.connected_accounts as account
    where account.user_id = auth.uid()
      and account.platform = 'youtube'
      and account.is_active
    limit 1
  )
)
with check (
  user_id = auth.uid()
  and youtube_channel_id = (
    select account.platform_user_id
    from public.connected_accounts as account
    where account.user_id = auth.uid()
      and account.platform = 'youtube'
      and account.is_active
    limit 1
  )
);
