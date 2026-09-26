alter table public.youtube_ai_projects
add column if not exists predicted_opportunity_score integer,
add column if not exists predicted_channel_fit integer,
add column if not exists published_video_id text,
add column if not exists actual_views bigint,
add column if not exists actual_performance_ratio numeric,
add column if not exists learning_status text default 'pending',
add column if not exists learning_summary text,
add column if not exists measured_at timestamptz;

alter table public.youtube_ai_projects
drop constraint if exists youtube_ai_projects_learning_status_check;

alter table public.youtube_ai_projects
add constraint youtube_ai_projects_learning_status_check
check (
  learning_status in (
    'pending',
    'published',
    'measuring',
    'learned'
  )
);

alter table public.youtube_ai_projects
add column if not exists published_at timestamptz,
add column if not exists measurement_age_hours numeric;

alter table public.youtube_ai_projects
add column if not exists views_24h bigint,
add column if not exists views_72h bigint,
add column if not exists views_7d bigint,
add column if not exists ratio_24h numeric,
add column if not exists ratio_72h numeric,
add column if not exists ratio_7d numeric,
add column if not exists measured_24h_at timestamptz,
add column if not exists measured_72h_at timestamptz,
add column if not exists measured_7d_at timestamptz;
