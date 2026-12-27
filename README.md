# Automation Hub — Brahma

Automation Hub — Brahma is a YouTube creation & growth workspace built around one principle:

> AI prepares. Human approves.

**Live:** https://automation-hub-brahma.vercel.app

## What it does

- **Accounts & onboarding** — Supabase authentication (email/password + Google login), password recovery with OTP, profile onboarding, optional Cloudflare Turnstile on sign-in.
- **YouTube connection** — OAuth connection of your YouTube channel, channel/video analytics, audience and reach insights, AI insights over your own videos.
- **Discovery & trends** — regional YouTube popular trends, niche discovery by query/region/category/time range, Trend Score ranking, Top 5% opportunity detection, momentum/freshness/engagement signals, growth explorer.
- **AI Studio** — end-to-end AI video projects: script generation, scene planning, visual resolution and per-scene visuals, thumbnails, voiceover (including voice upload/preview and a no-voice mode), background music generation, metadata generation, server-side video rendering, and publishing to YouTube — with human approval gates before consequential actions.
- **Learning loop** — learning videos, sync and checkpoints that feed channel learnings back into generation, plus a secret-protected cron endpoint for scheduled learning runs.
- **Bring-your-own AI providers** — users connect their own Groq, Pollinations and Pexels credentials (required for core AI features), with optional Gemini, OpenAI and ElevenLabs; credentials are encrypted at rest and text/image generation falls back across providers.

## Planned platforms

- Telegram
- X
- LinkedIn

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
| `web/scripts/` | Maintenance scripts (e.g. video-job cleanup) |
| `.env.example` | Optional variables for the separate LinkedIn skills tooling |
