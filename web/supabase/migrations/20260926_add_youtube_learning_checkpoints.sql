alter table public.youtube_ai_projects
add column if not exists published_at timestamptz,
add column if not exists measurement_age_hours numeric,
add column if not exists views_24h bigint,
add column if not exists views_72h bigint,
add column if not exists views_7d bigint,
add column if not exists ratio_24h numeric,
add column if not exists ratio_72h numeric,
add column if not exists ratio_7d numeric,
add column if not exists measured_24h_at timestamptz,
add column if not exists measured_72h_at timestamptz,
add column if not exists measured_7d_at timestamptz;
