alter table public.youtube_ai_projects
  add column if not exists music_settings jsonb,
  add column if not exists bgm_result jsonb;
