# Brahma Desktop Render Worker (experimental)

This is an experimental opt-in worker. It is not enabled in production and has not yet passed end-to-end validation.

## Requirements

- Node.js 20 or later
- FFmpeg installed and available on PATH (or set `BRAHMA_FFMPEG_PATH`)
- A Brahma deployment with the render-worker API routes deployed
- The device-enrollment database migration applied only after review/testing
- A pairing flow to enroll a device and securely store the one-time device credential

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

The Supabase publishable key is not a secret. Never put `SUPABASE_SERVICE_ROLE_KEY`, database credentials, or a server secret in this file. The device credential is sensitive and should be stored using the operating system's secure credential store before distributing a packaged app.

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
- Requests server-side completion and reports progress.

## Known release blockers

- Pairing UI and OS secure credential storage are not implemented.
- Device/job API needs automated security tests, including pairing brute-force protection, concurrent claims, user isolation, revocation during active render, stale lease recovery, and upload-token scope.
- Failure reporting and bounded retry transitions are implemented, but need automated test coverage and validation against the live queue schema.
- Resource-limit controls are stored but not yet enforced by the local FFmpeg process.
- The worker currently buffers assets/output in memory; large-file streaming and robust disk-space limits are needed before production.
- Validate the uploaded MP4 with FFprobe and a short playable E2E test on macOS and Windows.
- Run TypeScript, lint, build, dependency audit, and GitHub Actions checks.
- Do not apply the migration to production, merge the draft PR, or distribute the worker until these checks pass.

This worker is a local-device opt-in. Rendering pauses when the enrolled device is offline or asleep; it cannot guarantee 24/7 completion without an online device.
