# AI Studio durable render worker

The render queue requires the Supabase migration
`supabase/migrations/20261026113000_create_durable_ai_studio_render_queue.sql` and
`supabase/migrations/20261031150000_atomic_ai_studio_render_completion.sql`
to be applied before the queue API/worker is enabled. The worker must run on a persistent
Linux host with FFmpeg installed; it is intentionally separate from the Next.js
/Vercel request runtime.

## Required environment

Set these on the worker host (do not put the service-role key in browser/client
environment variables):

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `BRAHMA_FFMPEG_PATH` (optional; defaults to `ffmpeg`)
- `BRAHMA_MEDIA_BUCKET` (optional; defaults to `brahma-private-media`)
- `BRAHMA_RENDER_WORKER_ID` (optional; should be unique per worker)
- `BRAHMA_RENDER_WORKSPACE` (optional; defaults to an OS temporary directory)
- `BRAHMA_RENDER_POLL_MS` (optional; defaults to 5000)

The host needs enough local disk for the source assets, per-scene intermediates,
and final MP4. Do not run multiple copies with the same worker ID. Keep the
worker supervised by systemd, Docker restart policy, or an equivalent process
manager so it resumes polling after a host reboot.

## Run locally

From `web/`, install the app dependencies and ensure FFmpeg is installed, then
run:

```sh
npm run worker:render
```

The worker claims one queued job atomically, restores media from the private
Supabase Storage bucket, renders scene clips and final audio, persists the final
MP4 and manifest, and completes the queue row and updates the project's render result atomically while the worker still owns its lease. Worker leases are
renewed while FFmpeg runs; stale jobs are retried up to the queue's configured
attempt limit.

## Release checklist

1. Apply both queue and atomic-completion migrations in the intended Supabase project.
2. Configure the server-only service-role key and private bucket on the worker.
3. Start the worker and verify its startup log.
4. Enqueue a short test render in AI Studio and confirm the queue status reaches
   `succeeded`, the project has `render_result`, and the MP4 plays.
5. Test a long render and a worker restart before treating 30-minute renders as
   production-ready.

A queue with no running worker remains in `queued` status. Do not merge/deploy
this change as production-ready until the migration and worker are deployed and
the end-to-end checks above pass.

## Docker deployment

The repository includes `Dockerfile.render-worker` and
`docker-compose.render-worker.yml`. On a persistent Linux host with Docker
Compose installed, create `.env.render-worker` in the `web/` directory (never
commit this file) containing:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
BRAHMA_RENDER_WORKER_ID=brahma-render-worker-1
BRAHMA_RENDER_POLL_MS=5000
BRAHMA_MEDIA_BUCKET=brahma-private-media
```

Replace placeholders on the host only; never paste the service-role key into
chat or commit it. Then run:

```sh
docker compose -f docker-compose.render-worker.yml up -d --build
docker compose -f docker-compose.render-worker.yml logs -f
```

The Compose service uses `restart: unless-stopped` and a named workspace volume.
Keep the host firewall restrictive; this worker does not need an inbound public
port. Configure backups/monitoring and sufficient disk before production use.


## GitHub Actions one-shot mode (free, no card)

Set `BRAHMA_WORKER_ONESHOT=true` (or pass `--oneshot`): the worker claims up
to `BRAHMA_WORKER_MAX_JOBS` jobs (default 1), renders them, and exits — 0 when
the queue is empty, 1 if a job or the queue claim failed. Optional
`BRAHMA_EDGE_TTS_PATH` enables the free edge-tts narration fallback for scenes
whose audio is missing from storage. The repo workflow
`.github/workflows/brahma-render-worker.yml` runs this every 5 minutes on a
free public-repo runner; it needs Actions secrets `NEXT_PUBLIC_SUPABASE_URL`
and `SUPABASE_SERVICE_ROLE_KEY`.
