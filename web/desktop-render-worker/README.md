# Brahma Desktop Render Worker (experimental)

This is an experimental opt-in worker. It is not enabled in production and has not yet passed end-to-end validation.

## Requirements

- Node.js 22 or later
- FFmpeg and FFprobe installed and available on PATH (or set `BRAHMA_FFMPEG_PATH` and `BRAHMA_FFPROBE_PATH`)
- A Brahma deployment with the render-worker API routes deployed
- The device-enrollment database migration applied only after review/testing
- The Brahma pairing page and `npm run pair` command to enroll a device. Secure OS credential-store integration is not implemented yet.

## Environment

Create a local `.env` file (do not commit it) with:

```dotenv
BRAHMA_API_BASE_URL=https://your-brahma-deployment.example
BRAHMA_DEVICE_CREDENTIAL=one-time-enrollment-credential
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-public-publishable-key
BRAHMA_MEDIA_BUCKET=brahma-private-media
BRAHMA_FFMPEG_PATH=ffmpeg
BRAHMA_RENDER_POLL_MS=8000
BRAHMA_RENDER_WORKSPACE=
```

The Supabase publishable key is not a secret. Never put `SUPABASE_SERVICE_ROLE_KEY`, database credentials, or a server secret in this file. The pairing CLI prints the device credential once. The worker currently reads it from `BRAHMA_DEVICE_CREDENTIAL`; retrieve it from your OS credential store when launching the worker. Do not persist it in `.env`, shell history, or source control. Secure-store integration and packaged-app launch integration remain release blockers.

## Local development

From this directory:

```sh
npm install
npm start
```

## Current implementation scope

- Polls the authenticated device API for jobs.
- Requests short-lived signed media download URLs and a scoped output upload token.
- Downloads manifest assets into a per-job temporary workspace.
- Renders scene clips with FFmpeg and captions with Sharp.
- Uploads the final MP4 through Supabase's signed upload token.
- Requests server-side completion and reports progress, including periodic heartbeats during long scene renders.\n- Reports failed jobs for bounded retries and recovers stale worker leases after a two-minute heartbeat timeout.\n- Validates the final MP4 with FFprobe before upload; desktop output is capped at 512 MiB.

## Known release blockers

- The pairing/device management UI and one-time pairing CLI exist. OS secure credential-store integration and packaged-app launch integration are not implemented.
- Device/job API needs automated security tests, including concurrent claims, user isolation, revocation during active render, stale-lease recovery races, and upload-token scope. Pairing codes use 192 bits of random entropy and are single-use/short-lived; endpoint abuse protections still need review.
- Failure reporting and bounded retry transitions are implemented, but need automated test coverage and validation against the deployed queue schema.
- The per-device resource setting limits FFmpeg's configured encoder threads (a best-effort cap, not a strict CPU quota).
- Asset downloads and the final upload currently buffer file contents in memory. The final output is capped at 512 MiB, but streaming transfer and disk-space quotas are still required before production.
- Run a short playable end-to-end render on macOS and Windows, then test a larger file near the 512 MiB cap. FFprobe validation is implemented but has not yet been run in CI.
- A GitHub Actions workflow now checks worker syntax/dependencies plus web TypeScript and render-worker API lint. The workflow result, full production build, dependency audit, and platform-specific render tests still need verification.
- Do not apply the migration to production, merge the draft PR, or distribute the worker until these checks pass.

This worker is a local-device opt-in. Rendering pauses when the enrolled device is offline or asleep; it cannot guarantee 24/7 completion without an online device.
