alter table public.youtube_ai_projects
drop constraint if exists youtube_ai_projects_source_type_check;

alter table public.youtube_ai_projects
add constraint youtube_ai_projects_source_type_check
check (
  source_type in (
    'growth',
    'trends',
    'reference',
    'manual'
  )
);

update public.youtube_ai_projects
set source_type = 'reference'
where source_type = 'trends'
  and (
    momentum = 'Creator-selected reference'
    or opportunity = 'Creator-selected reference'
  );
