insert into public.youtube_learning_videos (
  project_id,
  user_id,
  published_video_id,
  published_video_url,
  youtube_title,
  published_at,
  learning_status,
  actual_views,
  actual_performance_ratio,
  learning_summary,
  measurement_age_hours,
  measured_at,
  views_24h,
  views_72h,
  views_7d,
  ratio_24h,
  ratio_72h,
  ratio_7d,
  measured_24h_at,
  measured_72h_at,
  measured_7d_at,
  recovery_views,
  recovery_age_hours,
  recovery_ratio,
  recovery_target,
  recovered_at
)
select
  project.id,
  project.user_id,
  project.published_video_id,
  'https://youtu.be/' || project.published_video_id,
  coalesce(
    project.render_result #>> '{publishMetadata,title}',
    project.source_video_title,
    'Published YouTube video'
  ),
  project.published_at,
  case
    when project.learning_status in (
      'pending',
      'published',
      'measuring',
      'learned'
    )
      then project.learning_status
    else 'published'
  end,
  project.actual_views,
  project.actual_performance_ratio,
  project.learning_summary,
  project.measurement_age_hours,
  project.measured_at,
  project.views_24h,
  project.views_72h,
  project.views_7d,
  project.ratio_24h,
  project.ratio_72h,
  project.ratio_7d,
  project.measured_24h_at,
  project.measured_72h_at,
  project.measured_7d_at,
  project.recovery_views,
  project.recovery_age_hours,
  project.recovery_ratio,
  project.recovery_target,
  project.recovered_at
from public.youtube_ai_projects as project
where
  project.published_video_id is not null
  and project.published_video_id
    ~ '^[A-Za-z0-9_-]{11}$'
on conflict (
  user_id,
  published_video_id
)
do update set
  youtube_title = coalesce(
    public.youtube_learning_videos.youtube_title,
    excluded.youtube_title
  ),
  published_video_url = coalesce(
    public.youtube_learning_videos.published_video_url,
    excluded.published_video_url
  ),
  published_at = coalesce(
    public.youtube_learning_videos.published_at,
    excluded.published_at
  ),
  actual_views = coalesce(
    excluded.actual_views,
    public.youtube_learning_videos.actual_views
  ),
  actual_performance_ratio = coalesce(
    excluded.actual_performance_ratio,
    public.youtube_learning_videos.actual_performance_ratio
  ),
  learning_summary = coalesce(
    excluded.learning_summary,
    public.youtube_learning_videos.learning_summary
  ),
  measurement_age_hours = coalesce(
    excluded.measurement_age_hours,
    public.youtube_learning_videos.measurement_age_hours
  ),
  measured_at = coalesce(
    excluded.measured_at,
    public.youtube_learning_videos.measured_at
  ),
  views_24h = coalesce(
    excluded.views_24h,
    public.youtube_learning_videos.views_24h
  ),
  views_72h = coalesce(
    excluded.views_72h,
    public.youtube_learning_videos.views_72h
  ),
  views_7d = coalesce(
    excluded.views_7d,
    public.youtube_learning_videos.views_7d
  ),
  ratio_24h = coalesce(
    excluded.ratio_24h,
    public.youtube_learning_videos.ratio_24h
  ),
  ratio_72h = coalesce(
    excluded.ratio_72h,
    public.youtube_learning_videos.ratio_72h
  ),
  ratio_7d = coalesce(
    excluded.ratio_7d,
    public.youtube_learning_videos.ratio_7d
  ),
  measured_24h_at = coalesce(
    excluded.measured_24h_at,
    public.youtube_learning_videos.measured_24h_at
  ),
  measured_72h_at = coalesce(
    excluded.measured_72h_at,
    public.youtube_learning_videos.measured_72h_at
  ),
  measured_7d_at = coalesce(
    excluded.measured_7d_at,
    public.youtube_learning_videos.measured_7d_at
  ),
  recovery_views = coalesce(
    excluded.recovery_views,
    public.youtube_learning_videos.recovery_views
  ),
  recovery_age_hours = coalesce(
    excluded.recovery_age_hours,
    public.youtube_learning_videos.recovery_age_hours
  ),
  recovery_ratio = coalesce(
    excluded.recovery_ratio,
    public.youtube_learning_videos.recovery_ratio
  ),
  recovery_target = coalesce(
    excluded.recovery_target,
    public.youtube_learning_videos.recovery_target
  ),
  recovered_at = coalesce(
    excluded.recovered_at,
    public.youtube_learning_videos.recovered_at
  ),
  learning_status = case
    when public.youtube_learning_videos.learning_status = 'learned'
      then 'learned'
    when excluded.learning_status = 'learned'
      then 'learned'
    else public.youtube_learning_videos.learning_status
  end,
  updated_at = now();
