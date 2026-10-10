-- Switch active YouTube channels without ever creating two active rows during
-- the statement. The function is atomic: if activation fails, the first update
-- is rolled back and the previously active channel remains selected.
create or replace function public.activate_youtube_channel(channel_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if not exists (
    select 1
    from public.connected_accounts
    where user_id = current_user_id
      and platform = 'youtube'
      and platform_user_id = channel_id
  ) then
    raise exception 'YouTube channel is not connected to this Brahma account.';
  end if;

  update public.connected_accounts
  set
    is_active = false,
    updated_at = now()
  where user_id = current_user_id
    and platform = 'youtube'
    and is_active;

  update public.connected_accounts
  set
    is_active = true,
    updated_at = now()
  where user_id = current_user_id
    and platform = 'youtube'
    and platform_user_id = channel_id;

  if not found then
    raise exception 'YouTube channel could not be activated.';
  end if;
end;
$$;

revoke all on function public.activate_youtube_channel(text) from public;
revoke all on function public.activate_youtube_channel(text) from anon;
grant execute on function public.activate_youtube_channel(text)
to authenticated;
