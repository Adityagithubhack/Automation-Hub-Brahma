-- A concrete YouTube channel can belong to only one Brahma auth account.
-- If legacy duplicate links exist, the earliest connection remains the owner;
-- later duplicate connection rows are removed without touching projects or the
-- original owner's tokens/data.
with ranked_youtube_connections as (
  select
    ctid,
    row_number() over (
      partition by platform_user_id
      order by
        connected_at asc nulls last,
        updated_at asc nulls last,
        ctid asc
    ) as ownership_position
  from public.connected_accounts
  where platform = 'youtube'
    and platform_user_id is not null
)
delete from public.connected_accounts as account
using ranked_youtube_connections as ranked
where account.ctid = ranked.ctid
  and ranked.ownership_position > 1;

create unique index if not exists
  connected_accounts_unique_youtube_owner_uidx
on public.connected_accounts(platform_user_id)
where platform = 'youtube'
  and platform_user_id is not null;
