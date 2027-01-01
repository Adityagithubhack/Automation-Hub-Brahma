<div align="center">

# Brahma

### YouTube Creation & Growth Workspace

From video idea to smarter growth — trend discovery, AI video production, channel analytics and a learning loop in one workspace.

**AI prepares. Human approves.**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?logo=vercel)](https://automation-hub-brahma.vercel.app)
[![Live](https://img.shields.io/badge/Live-automation--hub--brahma.vercel.app-blue)](https://automation-hub-brahma.vercel.app)

</div>

## Overview

Brahma is a full-stack workspace for running a YouTube channel end to end. It discovers what is trending, turns an idea, a trend, your own script or a reference YouTube link into a finished video, publishes it only after your approval, and then learns from how your channel performs so the next video starts smarter.

The heavy work — voiceover generation and final video rendering with FFmpeg — runs on a free GitHub Actions worker backed by a durable Supabase job queue, so the whole pipeline works with no paid hosting and no card. Users bring their own AI provider keys, switch providers on or off, and pin a provider per task.

**Live:** https://automation-hub-brahma.vercel.app

## Preview

<p align="center">
  <img src="assets/preview.jpg" alt="Brahma dashboard — overview, trends, AI Studio and channel analytics" width="100%" />
</p>

<!-- Add screenshots: dashboard, AI Studio, Video Explorer, Trends -->

## Features

### Discovery & Trends

- Global Trend Scout: trending videos by country/region (India, US, UK, Canada, Australia, Germany, France, Japan, South Korea, Brazil, Mexico, Indonesia, Philippines, Vietnam, Thailand, Singapore, UAE, Saudi Arabia and more)
- Category/niche filtering and time ranges from 24 hours to 30 days
- Niche discovery by query, region and category
- Trend Score ranking with momentum, freshness, engagement and competition signals
- Top 5% opportunity detection with hook/title ideas and a content angle per trend
- One click from any trend into AI Studio
- Personalised "For you" scope by default, based on your own channel's country and topic

### AI Studio

- Start a video from an idea/topic, a YouTube link or ID, a trend, your own script, or a growth opportunity
- Script generation with hook, intro, main, CTA and outro — fully editable
- Scene planning with per-scene visuals from Pexels/Pixabay or AI generation, replaceable scene by scene
- Voiceover with 14 free voices (speed/pitch control and preview), your own uploaded voice, or no-voice mode; ElevenLabs/OpenAI used first when connected
- Background music generation (ElevenLabs, required for music), uploaded music, or no music, with volume control
- AI thumbnail generation, upload/replace and preview
- Metadata generation: title, description and tags
- Server-side FFmpeg rendering on the free worker with progress, preview and download
- Publish to YouTube behind a human approval gate — nothing goes live without you
- Project list with resume, optional source-package export for backup/manual editing

### Video Explorer

- Search YouTube or paste a link: videos, Shorts, playlists and channels, with filters for upload date, type, duration and more
- Full-screen swipeable Shorts feed with a custom feed you describe in your own words, Auto next, and persistent seen-memory so Shorts and videos do not repeat unless the supply is exhausted
- In-app player with speed (0.25x–2x) and quality controls, fullscreen, share-sheet sharing, timestamp notes, resume half-watched, playlist queue and related autoplay
- Floating miniplayer that keeps playing while you move between tabs inside Brahma
- Home, Saved, History, Notes and Channels tabs; save videos and playlists with custom names, rename and reorder playlists, follow favourite channels, and searchable watch history with search-history chips

### Channel, Analytics & Growth

- Connect and switch multiple YouTube channels via Google OAuth
- Per-video analytics, reach and audience insights with AI insight summaries
- Channel analytics: views, watch time, likes, shares, net subscribers, retention, average view duration/percentage, audience age/gender, estimated earnings and ad revenue where available
- Growth Engine: ranked opportunities, best-now picks, explore-vs-exploit balance, high-engagement patterns, channel-fit scoring and prediction accuracy
- Learning Memory: searchable channel learnings with sync, checkpoints and a scheduled cron, fed back into generation

### Providers & Controls

- Bring your own keys: required core providers Groq, Pollinations and Pexels; optional Gemini, OpenAI, ElevenLabs (required for music) and Pixabay
- On/off switch for every connected provider, with a safety block when turning one off would leave a capability with no provider
- Per-task routing: pin script, scene plan, metadata, thumbnail, visuals, voice or music to a chosen provider — no silent substitution
- Provider credentials encrypted at rest; usage visibility per provider

### Accounts & Interface

- Email/password and Google login, OTP password recovery, onboarding, Cloudflare Turnstile on sign-in with clear retry messaging
- Separate app-style mobile interface (Home, Trends, centre Create, Explorer and More) with a dynamic per-account header; desktop layout unchanged
- Installable as a PWA on iPhone and Android for a full-screen, app-like experience
- Dark mode by default with a floating light/dark toggle on every page; your choice is remembered
- App-wide motion: spring button presses, tab bounce, chip pop, sheet slide-up, card lift, thumbnail zoom and staggered lists, with reduced-motion respected
- "How to use" guide with step-by-step cards, plus detailed Terms and Privacy pages
- Dashboard tabs: Overview, AI Providers, Videos, Trends, AI Studio, Growth, Video Explorer, Analytics, AI Controls, Settings, Help & Support

## System Architecture

```mermaid
flowchart LR
    UI[Next.js App on Vercel] --> API[API Routes]
    API --> DB[(Supabase Postgres)]
    API --> Storage[(Supabase Private Media)]
    API --> YT[YouTube Data API v3 + OAuth]
    API --> AI[AI Providers: Groq / Pollinations / Pexels / ElevenLabs]
    API --> Queue[(Durable Render Queue)]
    Queue --> Worker[GitHub Actions Worker: FFmpeg + edge-tts]
    Worker --> Storage
    Worker --> DB
```

### Production flow

1. A project is created from an idea, link, trend or script in AI Studio.
2. Script, scene plan, visuals, voice, music, thumbnail and metadata are generated step by step, each editable.
3. Media is persisted to private Supabase Storage, so nothing depends on a single serverless request.
4. Voiceover and render jobs enter a durable queue; the GitHub Actions worker claims, renders with FFmpeg and uploads the result.
5. The finished video is previewed and published to YouTube only after human approval.
6. Performance data flows into Analytics, Growth and Learning Memory for the next video.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript |
| Backend | Next.js API routes, Supabase (Postgres, Auth, private Storage) |
| Video pipeline | FFmpeg, edge-tts, durable job queue, GitHub Actions worker |
| Integrations | YouTube Data API v3, Google OAuth, Groq, Pollinations, Pexels, Pixabay, Gemini, OpenAI, ElevenLabs |
| Security | Cloudflare Turnstile, encrypted provider credentials, row-level security, secret-protected cron |
| Infrastructure | Vercel (web), Supabase (data/media), GitHub Actions (free worker) |
| Quality | ESLint, TypeScript compiler, Node test runner |

## Quick Start

### Requirements

- Node.js 20+
- A Supabase project
- Google OAuth credentials with YouTube Data API v3 enabled

### 1. Clone the repository

```bash
git clone https://github.com/Adityagithubhack/Automation-Hub-Brahma.git
cd Automation-Hub-Brahma/web
```

### 2. Configure the environment

```bash
cp .env.example .env.local
```

Fill in your own values (Supabase URL/keys, Google/YouTube OAuth, encryption key, cron secret). Never commit real secrets.

### 3. Apply database migrations

Run the SQL files in `web/supabase/migrations/` in order against your Supabase project (SQL editor or Supabase CLI). Review each migration before applying; destructive reset migrations are guarded no-ops.

### 4. Install and run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

### 5. Enable the free render/voice worker

Add the Supabase URL and service key as GitHub Actions repository secrets, then set `BRAHMA_RENDER_QUEUE_ENABLED=true` in Vercel. The workflow in `.github/workflows/` claims queued jobs every few minutes and on dispatch. See `docs/production-readiness.md`.

## Configuration

Environment variables are documented in [`web/.env.example`](web/.env.example). Key groups:

| Group | Variables |
| --- | --- |
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, publishable key, `SUPABASE_SERVICE_ROLE_KEY` |
| YouTube/Google | `GOOGLE_YOUTUBE_CLIENT_ID`, `GOOGLE_YOUTUBE_CLIENT_SECRET` |
| Security | `AI_PROVIDER_ENCRYPTION_KEY`, `CRON_SECRET`, Turnstile site key |
| Worker | `BRAHMA_RENDER_QUEUE_ENABLED`, `BRAHMA_GITHUB_ACTIONS_TOKEN` |
| Optional providers | `GROQ_API_KEY`, `PEXELS_API_KEY`, and per-user keys connected in the app |

## Project Structure

| Path | What |
| --- | --- |
| `web/` | Next.js web app (UI + API routes) |
| `web/src/app/api/` | Auth, YouTube, AI Studio and AI-provider API routes |
| `web/supabase/migrations/` | Database schema migrations |
| `web/scripts/` | Render/voiceover worker and maintenance scripts |
| `.github/workflows/` | Free GitHub Actions render/voiceover worker |
| `docs/` | Production readiness and auth/migration notes |

## Quality Checks

```bash
cd web
npm run lint
npm run typecheck
npm test
npm run build
```

## Security Notes

- Provider credentials are encrypted at rest and never committed to the repository.
- Media lives in a private Supabase bucket; access is per-user.
- Cron endpoints require a secret; auth routes return structured errors without leaking account details.
- Publishing always requires explicit human approval.

## Current Scope

The full pipeline — discovery, script, visuals, voice, music, thumbnail, render and publish — is live and working on desktop and mobile. Background music requires a connected ElevenLabs account; videos without music work fully on the free path. A desktop render-worker foundation exists in the codebase but is not yet distributed.

## Roadmap

- Desktop render worker distribution with device pairing
- Direct-to-storage large uploads
- Rate limiting on auth routes
- Encrypted YouTube OAuth token storage with backfill
- CI workflow for lint, typecheck, tests and build

## Author

**Aditya Singh**

- GitHub: [@Adityagithubhack](https://github.com/Adityagithubhack)
- Live: https://automation-hub-brahma.vercel.app

## License

MIT — see [LICENSE](LICENSE).
