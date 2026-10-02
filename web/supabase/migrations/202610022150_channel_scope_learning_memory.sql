begin;

update public.youtube_learning_videos as memory
set
  youtube_channel_id = project.youtube_channel_id,
  updated_at = now()
from public.youtube_ai_projects as project
where
  memory.project_id = project.id
  and memory.user_id = project.user_id
  and memory.youtube_channel_id is null
  and project.youtube_channel_id is not null;

create index if not exists
  youtube_learning_videos_user_channel_linked_idx
on public.youtube_learning_videos (
  user_id,
  youtube_channel_id,
  linked_at desc
);

create index if not exists
  youtube_learning_videos_channel_status_idx
on public.youtube_learning_videos (
  youtube_channel_id,
  learning_status
);

commit;
