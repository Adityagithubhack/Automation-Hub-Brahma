-- Durable render queue for AI Studio. Rendering must be performed by a
-- separately managed worker, not inside a short-lived Next.js request.
create table if not exists public.youtube_ai_render_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.youtube_ai_projects(id) on delete cascade,
  media_job_id uuid not null,
  idempotency_key text not null,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'succeeded', 'failed', 'cancelled')),
  progress integer not null default 0 check (progress between 0 and 100),
  stage text not null default 'queued',
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  error_message text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 2 check (max_attempts between 1 and 5),
  worker_id text,
  locked_at timestamptz,
  heartbeat_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project_id, idempotency_key)
);

create index if not exists youtube_ai_render_jobs_claim_idx
  on public.youtube_ai_render_jobs (created_at)
  where status = 'queued';

create index if not exists youtube_ai_render_jobs_user_recent_idx
  on public.youtube_ai_render_jobs (user_id, created_at desc);

alter table public.youtube_ai_render_jobs enable row level security;

drop policy if exists "Users can read their own AI Studio render jobs"
  on public.youtube_ai_render_jobs;
create policy "Users can read their own AI Studio render jobs"
  on public.youtube_ai_render_jobs
  for select to authenticated
  using (auth.uid() = user_id);

-- Writes and claims happen only through the server-side service role.
revoke insert, update, delete on public.youtube_ai_render_jobs from anon, authenticated;
grant select on public.youtube_ai_render_jobs to authenticated;
grant all on public.youtube_ai_render_jobs to service_role;

create or replace function public.claim_youtube_ai_render_job(p_worker_id text)
returns setof public.youtube_ai_render_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_worker_id is null or length(trim(p_worker_id)) < 3 or length(p_worker_id) > 200 then
    raise exception 'Invalid worker id';
  end if;

  -- Requeue stale work only when its retry budget remains. A worker must
  -- heartbeat during long renders so a healthy job is never reclaimed.
  update public.youtube_ai_render_jobs
     set status = case when attempt_count < max_attempts then 'queued' else 'failed' end,
         stage = case when attempt_count < max_attempts then 'requeued after stale worker' else 'worker lease expired' end,
         worker_id = null,
         locked_at = null,
         heartbeat_at = null,
         error_message = case when attempt_count < max_attempts then error_message else 'Worker lease expired; retry budget exhausted.' end,
         finished_at = case when attempt_count < max_attempts then null else now() end,
         updated_at = now()
   where status = 'processing'
     and coalesce(heartbeat_at, locked_at, started_at, created_at) < now() - interval '3 minutes';

  return query
  with candidate as (
    select id
      from public.youtube_ai_render_jobs
     where status = 'queued'
       and attempt_count < max_attempts
     order by created_at
     for update skip locked
     limit 1
  )
  update public.youtube_ai_render_jobs j
     set status = 'processing',
         stage = 'starting worker',
         progress = greatest(j.progress, 1),
         attempt_count = j.attempt_count + 1,
         worker_id = p_worker_id,
         locked_at = now(),
         heartbeat_at = now(),
         started_at = coalesce(j.started_at, now()),
         updated_at = now()
    from candidate
   where j.id = candidate.id
  returning j.*;
end;
$$;

revoke all on function public.claim_youtube_ai_render_job(text) from public, anon, authenticated;
grant execute on function public.claim_youtube_ai_render_job(text) to service_role;

create or replace function public.heartbeat_youtube_ai_render_job(
  p_job_id uuid,
  p_worker_id text,
  p_progress integer,
  p_stage text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  changed integer;
begin
  update public.youtube_ai_render_jobs
     set heartbeat_at = now(),
         locked_at = coalesce(locked_at, now()),
         progress = greatest(progress, least(99, greatest(0, coalesce(p_progress, progress)))),
         stage = left(coalesce(nullif(trim(p_stage), ''), stage), 120),
         updated_at = now()
   where id = p_job_id
     and status = 'processing'
     and worker_id = p_worker_id;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function public.heartbeat_youtube_ai_render_job(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.heartbeat_youtube_ai_render_job(uuid, text, integer, text) to service_role;
