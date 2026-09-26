create table if not exists public.youtube_learning_videos (
  id uuid primary key default gen_random_uuid(),

  project_id uuid not null
    references public.youtube_ai_projects(id)
    on delete cascade,

  user_id uuid not null,

  published_video_id text not null,
  published_video_url text,

  youtube_title text,
  youtube_channel_id text,

  published_at timestamptz,

  learning_status text not null default 'published'
    check (
      learning_status in (
        'pending',
        'published',
        'measuring',
        'learned'
      )
    ),

  actual_views bigint,
  actual_performance_ratio numeric,
  learning_summary text,
  measurement_age_hours numeric,
  measured_at timestamptz,

  views_24h bigint,
  views_72h bigint,
  views_7d bigint,

  ratio_24h numeric,
  ratio_72h numeric,
  ratio_7d numeric,

  measured_24h_at timestamptz,
  measured_72h_at timestamptz,
  measured_7d_at timestamptz,

  recovery_views bigint,
  recovery_age_hours numeric,
  recovery_ratio numeric,
  recovery_target text,
  recovered_at timestamptz,

  linked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint youtube_learning_videos_video_id_check
    check (
      published_video_id ~ '^[A-Za-z0-9_-]{11}$'
    ),

  constraint youtube_learning_videos_recovery_target_check
    check (
      recovery_target is null
      or recovery_target in ('24h', '72h', '7d')
    ),

  constraint youtube_learning_videos_unique_video_per_user
    unique (user_id, published_video_id)
);

create index if not exists
  youtube_learning_videos_project_idx
on public.youtube_learning_videos(project_id);

create index if not exists
  youtube_learning_videos_user_idx
on public.youtube_learning_videos(user_id);

create index if not exists
  youtube_learning_videos_learning_status_idx
on public.youtube_learning_videos(learning_status);

create index if not exists
  youtube_learning_videos_published_at_idx
on public.youtube_learning_videos(published_at);

alter table public.youtube_learning_videos
  enable row level security;

create policy "Users can view own YouTube learning videos"
on public.youtube_learning_videos
for select
using (auth.uid() = user_id);

create policy "Users can add own YouTube learning videos"
on public.youtube_learning_videos
for insert
with check (auth.uid() = user_id);

create policy "Users can update own YouTube learning videos"
on public.youtube_learning_videos
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own YouTube learning videos"
on public.youtube_learning_videos
for delete
using (auth.uid() = user_id);
