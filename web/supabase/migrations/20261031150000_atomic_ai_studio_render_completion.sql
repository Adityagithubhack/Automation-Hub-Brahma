-- Atomically persist the project result and complete the queue row only
-- while the caller still owns the active render lease.
create or replace function public.complete_youtube_ai_render_job(
  p_job_id uuid,
  p_worker_id text,
  p_result jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_job public.youtube_ai_render_jobs%rowtype;
  changed integer;
begin
  if p_worker_id is null or length(trim(p_worker_id)) < 3 or p_result is null then
    raise exception 'Invalid render completion payload';
  end if;

  select *
    into current_job
    from public.youtube_ai_render_jobs
   where id = p_job_id
     and status = 'processing'
     and worker_id = p_worker_id
   for update;

  if not found then
    return false;
  end if;

  update public.youtube_ai_projects
     set render_result = p_result,
         updated_at = now()
   where id = current_job.project_id
     and user_id = current_job.user_id;
  get diagnostics changed = row_count;

  if changed <> 1 then
    raise exception 'Could not persist render result for the owning project';
  end if;

  update public.youtube_ai_render_jobs
     set status = 'succeeded',
         progress = 100,
         stage = 'complete',
         result = p_result,
         error_message = null,
         finished_at = now(),
         heartbeat_at = now(),
         updated_at = now()
   where id = p_job_id
     and status = 'processing'
     and worker_id = p_worker_id;
  get diagnostics changed = row_count;

  if changed <> 1 then
    raise exception 'Render job lease changed during completion';
  end if;

  return true;
end;
$$;

revoke all on function public.complete_youtube_ai_render_job(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.complete_youtube_ai_render_job(uuid, text, jsonb) to service_role;
