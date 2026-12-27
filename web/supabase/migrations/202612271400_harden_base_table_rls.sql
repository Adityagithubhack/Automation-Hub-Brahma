-- Harden row-level security on the base tables that predate this migrations
-- folder (profiles, connected_accounts, youtube_ai_projects). Their original
-- CREATE TABLE / policy statements are not in this repo, so this migration
-- cannot assume they exist or what their current policies are. It therefore:
--   * no-ops for any table/owner column that is absent (fresh databases),
--   * enables RLS where the table exists,
--   * adds own-row permissive policies only if a policy with the same name
--     is not already present.
-- Permissive own-row policies are ORed with existing permissive policies and
-- still ANDed with restrictive policies (e.g. the active-channel isolation
-- policies), so this cannot widen access beyond the row owner. The
-- service-role key bypasses RLS as before; anon gets no policy (deny).
-- See docs/auth-and-migrations.md before applying anywhere.

do $$
declare
  target record;
begin
  for target in
    select *
    from (values
      ('profiles', 'id'),
      ('connected_accounts', 'user_id'),
      ('youtube_ai_projects', 'user_id')
    ) as t(table_name, owner_column)
  loop
    if to_regclass(format('public.%I', target.table_name)) is null then
      raise notice 'Skipping RLS hardening: public.% does not exist.', target.table_name;
      continue;
    end if;

    if not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = target.table_name
        and column_name = target.owner_column
    ) then
      raise notice 'Skipping RLS hardening: public.% has no % column.',
        target.table_name, target.owner_column;
      continue;
    end if;

    execute format(
      'alter table public.%I enable row level security',
      target.table_name
    );

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public'
        and tablename = target.table_name
        and policyname = 'Users can access own rows (rls hardening)'
    ) then
      execute format(
        'create policy %I on public.%I for all to authenticated '
        'using (auth.uid() = %I) with check (auth.uid() = %I)',
        'Users can access own rows (rls hardening)',
        target.table_name,
        target.owner_column,
        target.owner_column
      );
    end if;
  end loop;
end
$$;
