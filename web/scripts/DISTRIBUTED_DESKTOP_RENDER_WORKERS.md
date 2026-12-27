# Brahma distributed desktop render workers

## Goal

Allow a user to opt in their own Mac/Windows/Linux device as a render worker, without requiring a new paid server. The existing Vercel app remains the control plane and Supabase remains the database/private-media store. A desktop worker is an optional client, not a browser tab.

## Current state

The existing `scripts/ai-studio-render-worker.mjs` is a trusted-server worker. It uses the Supabase service-role key and must **never** be distributed to end users or embedded in a desktop app. The durable queue currently grants claim/heartbeat RPCs only to `service_role`. The desktop worker therefore cannot safely reuse the existing server worker unchanged.

## Target architecture

1. The authenticated Brahma web app creates a device-pairing request and shows a short-lived one-time code.
2. The desktop app completes pairing while the user is signed in. The server issues a revocable device credential once and stores only its hash.
3. The desktop app sends that credential only to Brahma's HTTPS API. It must not receive Supabase service-role credentials or unrestricted database access.
4. A server-side device-worker API authenticates the device, verifies that the queued job belongs to the same user, and leases only jobs explicitly available to that user's enrolled devices.
5. The server issues short-lived, job-scoped media download/upload URLs. The desktop worker validates manifest ownership and media paths before downloading assets.
6. The desktop worker renders locally with FFmpeg, uploads the MP4 through a short-lived scoped URL, and calls a server endpoint to report progress/completion.
7. The app can revoke a device, pause rendering, cap CPU usage/concurrency, and show device heartbeat / last-seen status.
8. On device disconnect or app crash, leases expire and the server requeues the job. Duplicate completion must be idempotent.
9. Desktop packaging should support macOS, Windows, and Linux. Start with a Node-based worker CLI and a guided installer; add a tray UI and auto-start only with explicit user opt-in.

## Security requirements

- Never ship `SUPABASE_SERVICE_ROLE_KEY`, database credentials, or server secrets to desktop clients.
- Device credentials must be random, revocable, stored hashed server-side, and scoped to one user/device.
- Never trust a client-supplied user ID, project ID, bucket key, local path, output URL, or completion status without server-side ownership checks.
- Use short-lived signed URLs scoped to the exact job object. Do not make the media bucket public.
- Pairing codes must expire quickly, be single-use, rate-limited, and bound to the authenticated account that created them.
- Validate manifest size, scene count, duration, content types, paths, and output size before accepting work/results.
- User must explicitly opt in to background rendering and choose resource limits. Provide pause/revoke controls.
- Device workers process only the authenticated user's jobs; cross-user pooling is out of scope for the first release.

## Implementation order

1. Add database tables for device pairing and enrolled workers, plus RLS and server-only access.
2. Add authenticated API routes for pairing, device status/revocation, job claim/heartbeat, signed asset access, and result submission.
3. Add a separate desktop worker client that authenticates only to these routes; do not adapt the service-role worker for distribution.
4. Add per-user job leasing and stale-lease recovery tests.
5. Add a short render E2E test on macOS and Windows, including offline/restart recovery and cross-user authorization tests.
6. Keep the existing server worker available for controlled staging only; do not enable production rendering until the desktop flow is verified.

## Cost and availability

This can avoid renting a separate render server when opted-in user devices are online. It cannot guarantee 24/7 rendering if every enrolled device is offline or asleep. Vercel/Supabase usage, media bandwidth/storage, and any free-tier limits still apply.
