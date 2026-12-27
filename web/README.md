# Brahma — Web App

Next.js (App Router) + React + TypeScript app for Automation Hub — Brahma:
a YouTube creation & growth workspace. AI prepares, human approves.

**Live:** https://automation-hub-brahma.vercel.app

## Setup

```bash
cp .env.example .env.local   # fill in your own values (see below)
npm install
npm run dev                  # http://localhost:3000
```

You also need a Supabase project with the schema applied — run the SQL files
in `supabase/migrations/` in filename order against your project.

## Environment variables

All variables are documented with placeholders in [`.env.example`](.env.example).
Required to run the app:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable (anon) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase service-role key |
| `APP_URL` | Public base URL, used for OAuth callbacks |
| `GOOGLE_YOUTUBE_CLIENT_ID` / `GOOGLE_YOUTUBE_CLIENT_SECRET` | Google OAuth client for YouTube connection |
| `AI_PROVIDER_ENCRYPTION_KEY` | Encrypts per-user AI provider credentials |

Optional: `GROQ_API_KEY`, `PEXELS_API_KEY` (server fallbacks),
`POLLINATIONS_APP_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `CRON_SECRET`,
`OPENAI_TTS_MODEL`, and media-tooling settings (`FFMPEG_PATH`,
`FFPROBE_PATH`, `BRAHMA_VIDEO_JOBS_ROOT`).

Voiceover, voice preview and AI background music run on hosted provider
APIs in production (each user's connected ElevenLabs, then OpenAI for
speech) and need no local binaries. The old local fallbacks — the
Python `edge-tts` CLI and the Apple Silicon MLX Stable Audio build —
only run on a developer machine when explicitly enabled with
`BRAHMA_ENABLE_LOCAL_EDGE_TTS=1` / `BRAHMA_ENABLE_LOCAL_STABLE_AUDIO=1`;
they are never used on Vercel, where a missing provider returns a
structured `TTS_PROVIDER_UNAVAILABLE` / `MUSIC_PROVIDER_UNAVAILABLE`
error instead.

Without Supabase env vars the app still builds and public pages render, but
sign-in and data features need real values.

## Scripts

| Command | What |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests (Node test runner) |
| `npm run cleanup:media` | Report stale rendered-video job files |
| `npm run cleanup:media:delete` | Delete stale rendered-video job files |

## Layout

- `src/app/` — pages (dashboard, login, onboarding, AI Studio project) and API routes
- `src/app/api/youtube/ai-studio/` — AI Studio generation/render/publish endpoints
- `src/lib/` — Supabase clients, YouTube client, AI-provider runtimes
- `src/components/` — dashboard/explorer/settings components
- `supabase/migrations/` — database schema
