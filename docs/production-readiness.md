# Brahma production readiness — status (27 Dec 2026)

Tracks Issue #30 and PRs #24/#31/#33/#34, integrated into `main`.

## Done in code

- **Durable media storage (PR #33):** private Supabase Storage bucket helpers;
  narration/music/visuals/thumbnail/render/publish inputs persist + restore
  across serverless requests. Migrations:
  `20261026100000_create_brahma_private_media_bucket.sql`,
  `20261026113000_create_durable_ai_studio_render_queue.sql`,
  `20261031150000_atomic_ai_studio_render_completion.sql`.
- **Durable render queue + worker (PR #33):** `youtube_ai_render_jobs` queue
  (ownership, idempotency, retries, leases, heartbeats), enqueue/status API,
  FFmpeg worker `web/scripts/ai-studio-render-worker.mjs` + Docker/Compose.
  Queue is gated by `BRAHMA_RENDER_QUEUE_ENABLED=true`; until a worker is
  deployed the UI falls back to synchronous rendering instead of leaving
  jobs queued forever, and a missing FFmpeg returns a clear
  `ffmpeg_unavailable` error.
- **Desktop render worker foundation (PR #34):** per-user device enrollment,
  pairing codes, claim/heartbeat, scoped media grants, experimental desktop
  worker. Migration `20261026140000_create_render_worker_devices.sql` is
  **not** applied live yet; do not distribute until pairing UI, OS credential
  storage, and E2E tests pass (see `web/scripts/DISTRIBUTED_DESKTOP_RENDER_WORKERS.md`).
- **TTS/BGM production paths:** hosted-first ElevenLabs → OpenAI TTS; edge-tts
  and MLX Stable Audio are local-only opt-ins, never on Vercel; structured
  503s when no provider is connected. No Mac-only FFmpeg paths remain.
- **Auth/OTP (PR #24):** already in main; hardened (no masked-email leak,
  middleware API 401/403 JSON so cron reaches its secret check, constant-time
  cron secret, Pollinations OAuth state bound to user, upload size guards).
- **Reset migrations** `202610112230`/`202610120010` are guarded no-ops
  unless an operator explicitly enables them for one session.
- **RLS hardening migration** `202612271400_harden_base_table_rls.sql`
  (guarded; review against live policies before applying).
- **CI (PR #31):** `.github/workflows/brahma-web-ci.yml` + `web-quality.yml`
  (lint, typecheck, tests, build).
- **Mobile UI:** login/forgot-password sideways layout fixed (Turnstile
  flexible size, 16px inputs, dvh, tap targets), dashboard/AI Studio/Video
  Explorer stacking, account menu direction. Saved-playlist click now opens
  the playlist immediately instead of bouncing to Video Explorer home.

## Still needs the owner (Acha)

1. **Supabase:** review + apply the new migrations in order (bucket, queue,
   atomic completion; devices + RLS hardening after review). Export the live
   schema as a baseline first — base tables are not in this repo. Confirm
   Auth rate limits/CAPTCHA and OTP expiry in the dashboard.
2. **Render worker host:** deploy `web/Dockerfile.render-worker` (or Compose)
   on a persistent Linux host with FFmpeg and server-only env
   (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`), then set
   `BRAHMA_RENDER_QUEUE_ENABLED=true` on Vercel. Until then renders run
   synchronously and need FFmpeg on the deployment (Vercel has none), so
   production rendering depends on this step or the desktop worker.
3. **AI providers:** connect ElevenLabs (voiceover + BGM) or OpenAI (speech)
   in AI Providers; without either, production voice/BGM returns a clear 503.
4. **Verify end-to-end with real keys:** short render → queue progress → MP4
   playback → publish; worker restart during render; real-phone login check
   with the production Turnstile key.

## Known follow-ups

- YouTube OAuth tokens are plaintext in `connected_accounts` (encrypt + backfill).
- No app-level rate limiting on `/api/auth/*`.
- Upload caps exceed serverless body limits; direct-to-storage uploads needed
  for very large files. Worker still buffers completed MP4s in memory.
