alter table public.youtube_ai_projects
drop constraint if exists youtube_ai_projects_source_type_check;

alter table public.youtube_ai_projects
add constraint youtube_ai_projects_source_type_check
check (
  source_type in (
    'trends',
    'growth',
    'manual'
  )
);
