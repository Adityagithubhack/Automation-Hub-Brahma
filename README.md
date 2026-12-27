# Automation Hub — Brahma

Automation Hub — Brahma is a YouTube creation & growth workspace built around one principle:

> AI prepares. Human approves.

**Live:** https://automation-hub-brahma.vercel.app

## What it does

- **Accounts & onboarding** — Supabase authentication (email/password + Google login), password recovery with OTP, profile onboarding, optional Cloudflare Turnstile on sign-in.
- **YouTube connection** — OAuth connection of your YouTube channel, channel/video analytics, audience and reach insights, AI insights over your own videos.
- **Discovery & trends** — regional YouTube popular trends, niche discovery by query/region/category/time range, Trend Score ranking, Top 5% opportunity detection, momentum/freshness/engagement signals, growth explorer.
- **AI Studio** — end-to-end AI video projects: script generation, scene planning, visual resolution and per-scene visuals, thumbnails, voiceover (including voice upload/preview and a no-voice mode), background music generation, metadata generation, server-side video rendering, and publishing to YouTube — with human approval gates before consequential actions.
- **Free voiceover & rendering** — narration and final video renders run on a free GitHub Actions worker (FFmpeg + edge-tts) when no paid provider is connected, with a durable Supabase-backed job queue and private media storage.
- **Learning loop** — learning videos, sync and checkpoints that feed channel learnings back into generation, plus a secret-protected cron endpoint for scheduled learning runs.
- **Bring-your-own AI providers with switching** — users connect their own Groq, Pollinations and Pexels credentials (required for core AI features), with optional Gemini, OpenAI and ElevenLabs (required for background music). Every provider has an on/off switch, and each task (script, scene plan, metadata, thumbnail, visuals, voice, music) can be pinned to a chosen provider. Credentials are encrypted at rest.
- **Mobile-first interface** — a dedicated app-style mobile design (bottom tab navigation) that activates automatically on small screens; the desktop layout is unchanged.

## Product direction

Discovery → ranking → strategy → content generation → user approval → publishing

## Tech stack

- Next.js (App Router) + React + TypeScript, deployed on Vercel
- Supabase (Postgres, Auth) — schema migrations in `web/supabase/migrations/`
- YouTube Data API v3 + Google OAuth
- AI providers: Groq, Pollinations, Pexels, Gemini, OpenAI, ElevenLabs

## Getting started

The web app lives in [`web/`](web/). See [`web/README.md`](web/README.md) for setup, environment variables and scripts. In short:

```bash
cd web
cp .env.example .env.local   # fill in your own values
npm install
npm run dev
```

## Repository layout

| Path | What |
| --- | --- |
| `web/` | Next.js web app (UI + API routes) |
| `web/src/app/api/` | Auth, YouTube, AI Studio and AI-provider API routes |
| `web/supabase/migrations/` | Database schema migrations |
| `web/scripts/` | Render/voiceover worker and maintenance scripts |
| `.github/workflows/` | Free GitHub Actions render/voiceover worker |
