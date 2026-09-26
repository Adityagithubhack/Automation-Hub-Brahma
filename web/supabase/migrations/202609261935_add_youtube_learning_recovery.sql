alter table youtube_ai_projects
  add column if not exists recovery_views bigint,
  add column if not exists recovery_age_hours numeric,
  add column if not exists recovery_ratio numeric,
  add column if not exists recovery_target text,
  add column if not exists recovered_at timestamptz;

alter table youtube_ai_projects
  drop constraint if exists youtube_ai_projects_recovery_target_check;

alter table youtube_ai_projects
  add constraint youtube_ai_projects_recovery_target_check
  check (
    recovery_target is null
    or recovery_target in ('24h', '72h', '7d')
  );
