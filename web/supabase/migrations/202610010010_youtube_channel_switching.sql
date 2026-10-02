begin;

alter table public.connected_accounts add column if not exists is_active boolean not null default true;

-- Replace only the old two-column unique constraint, not unrelated constraints.
do $$
declare c record;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.connected_accounts'::regclass and con.contype = 'u'
      and (select array_agg(att.attname::text order by att.attname)
           from unnest(con.conkey) k join pg_attribute att
             on att.attrelid = con.conrelid and att.attnum = k)
          = array['platform','user_id']::text[]
  loop
    execute format('alter table public.connected_accounts drop constraint %I', c.conname);
  end loop;
end $$;

create unique index if not exists connected_accounts_channel_unique
  on public.connected_accounts(user_id, platform, platform_user_id);
create unique index if not exists connected_accounts_one_active
  on public.connected_accounts(user_id, platform) where is_active;

create or replace function public.activate_youtube_channel(channel_id text)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  if not exists(select 1 from public.connected_accounts
    where user_id = auth.uid() and platform = 'youtube' and platform_user_id = channel_id) then
    raise exception 'Channel not found';
  end if;
  update public.connected_accounts set is_active = false
    where user_id = auth.uid() and platform = 'youtube' and is_active;
  update public.connected_accounts set is_active = true
    where user_id = auth.uid() and platform = 'youtube' and platform_user_id = channel_id;
end $$;
revoke all on function public.activate_youtube_channel(text) from public, anon;
grant execute on function public.activate_youtube_channel(text) to authenticated;

alter table public.youtube_ai_projects add column if not exists youtube_channel_id text;
update public.youtube_ai_projects p set youtube_channel_id = a.platform_user_id
from public.connected_accounts a
where a.user_id = p.user_id and a.platform = 'youtube' and a.is_active
  and p.youtube_channel_id is null;

create or replace function public.pin_project_youtube_channel()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select platform_user_id into new.youtube_channel_id from public.connected_accounts
      where user_id = new.user_id and platform = 'youtube' and is_active;
  elsif new.youtube_channel_id is distinct from old.youtube_channel_id then
    raise exception 'Project channel cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists pin_project_youtube_channel on public.youtube_ai_projects;
create trigger pin_project_youtube_channel before insert or update of youtube_channel_id
  on public.youtube_ai_projects for each row execute function public.pin_project_youtube_channel();

commit;
