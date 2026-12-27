# Auth, OTP, and migrations — review notes (2026-12-27)

Scope: `web/` Next.js app, `web/supabase/migrations/`, based on `main` @
`00aa44a`. No database was contacted and no migration was applied as part of
this review. **Never run `supabase db push` against production without first
reading "Migration history" below.**

## PR #24 (password-recovery OTP) — already in main

The OTP flow from `origin/fix/password-recovery-otp-flow` is already in
`main` (see `20a5778 Implement OTP-based password recovery`, `#25`, `#26`):
`POST /api/auth/forgot-password` sends a Supabase email OTP and
`POST /api/auth/verify-recovery-otp` verifies it; the forgot-password page
already had the non-JSON-response guard and the styled "change account"
button. The only branch-only deltas were cosmetic (button `transition`,
message wording); the transition was adopted, and the non-JSON error text was
changed from developer instructions ("restart the dev server / pull latest
main") to a user-safe message.

One security change on top: the API no longer returns `maskedEmail`. Returning
it only when an account matched confirmed account existence and leaked part of
the registered address for a username lookup. The page now always advances to
the verify step and only masks an email the user typed themselves; unknown
accounts get the same generic message and their code simply never verifies.
Residual risk: response *timing* still differs (a real send takes longer than
an immediate generic reply). Fully closing that needs a queued/background
send; accepted for now, revisit if enumeration becomes a concern.

## Reset migrations are now guarded no-ops

`202610112230_reset_test_account_profiles.sql` and
`202610120010_reset_all_onboarding_for_retest.sql` originally deleted **all**
rows from `public.profiles` and `public.brahma_account_onboarding`. Both files
keep their original filename/version (so migration history stays valid:
already-applied databases will not re-run them) but now do nothing unless an
operator opts in for a single session:

```sql
begin;
set local brahma.allow_onboarding_reset = 'on';
-- run the migration file's guarded block manually
commit;
```

They also no-op if the tables do not exist, so a fresh database can record
them safely. Do not set the flag against production unless forcing every user
through onboarding again is intended.

## Migration history — read before applying anything

- The base schema is **not** in this repo: `profiles`, `connected_accounts`,
  and `youtube_ai_projects` are altered by migrations here but never created
  by them. A fresh Supabase project therefore cannot be bootstrapped from
  `web/supabase/migrations/` alone (early migrations would fail on missing
  tables). Before any fresh/prod application, export the live schema
  (`supabase db dump --schema public` or the dashboard) and commit it as a
  baseline migration, then reconcile `supabase_migrations.schema_migrations`
  so already-applied versions are marked, not re-run.
- Editing the two reset files changes their contents versus what production
  may have applied. Supabase tracks applied versions by version string, so
  this does not re-run them; but if your tooling checksums migrations, expect
  a mismatch warning for exactly those two versions — that is this change,
  not corruption.
- `202612271400_harden_base_table_rls.sql` (new) enables RLS and adds own-row
  policies on the three base tables, guarded so it no-ops where a table or
  owner column is absent. Review it against the live policy list before
  applying; it is written to never widen access beyond the row owner.
- `202610102020_enforce_unique_youtube_channel_owner.sql` deletes duplicate
  `connected_accounts` rows (keeping one owner per channel) — destructive by
  design; confirm it has already run in prod before any re-application.

## Audit findings

### Fixed in this change

- **Cron unreachable / middleware HTML redirects.** Unauthenticated API
  requests were redirected to `/login` (HTML), including the learning cron,
  which has no session and could never reach its `CRON_SECRET` check.
  Middleware now returns `401` JSON for API routes, `403`
  `ONBOARDING_REQUIRED` JSON for incomplete-profile API calls, and lets the
  cron path through to its own secret check. OAuth connect/callback
  navigations keep page redirects.
- **Cron auth hardening.** Constant-time secret comparison, fail-closed with
  a generic `401` when `CRON_SECRET` is unset (previously a thrown error
  whose message was returned), and generic top-level error responses.
- **Account enumeration** via `maskedEmail` (above).
- **Pollinations OAuth** start route required no auth in-route and its state
  was not bound to a user; it now requires a session and binds state to the
  user id, verified in the callback (same pattern as YouTube). Token-exchange
  response bodies are no longer logged in either OAuth callback.
- **Upload size guard.** Music (150 MB), voice (512 MB), visual-override
  (250 MB), and thumbnail (10 MB) routes checked `file.size` only after
  `request.formData()` had buffered the whole body. They now reject on
  declared `Content-Length` first (`src/lib/upload-limits.ts`, unit-tested).
  Note these caps far exceed typical serverless request-body limits, so very
  large uploads will still fail at the platform edge — direct-to-storage
  uploads are the real fix if large files must work in production.

### Verified OK

- Provider credentials (`ai_provider_credentials`) are AES-256-GCM encrypted
  with a random IV per secret and a 32-byte key from
  `AI_PROVIDER_ENCRYPTION_KEY`; only a masked preview is stored alongside.
  RLS restricts rows to the owner. (The owner can still read their own
  *ciphertext* via PostgREST — harmless without the server key.)
- API routes consistently call `supabase.auth.getUser()` and scope queries
  with `.eq("user_id", user.id)`; project/job file access additionally checks
  manifest ownership and confines paths to the jobs root.
- YouTube OAuth uses random state bound to the user id in an httpOnly cookie;
  Supabase auth callback validates `next` against open redirects.
- Sign-in/forgot-password/verify-OTP return generic errors; Turnstile is
  required for sign-in and OTP request. `activate_youtube_channel` is
  `security definer` with a fixed `search_path`, null-uid check, ownership
  check, and execute revoked from `anon`/`public`.
- Profile-avatar storage bucket is private, 5 MB, image MIME allowlist,
  per-user folder policies.

### Reported, not fixed (needs a decision / larger change)

1. **YouTube OAuth tokens are plaintext** in `connected_accounts`
   (`access_token`, `refresh_token`), unlike provider credentials. Encrypting
   them touches every reader/refresh path; do it as its own change with a
   backfill, and rotate tokens afterwards if the table was ever exposed.
2. **No app-level rate limiting** on sign-in, OTP request, or OTP verify
   beyond Turnstile + Supabase Auth limits. Confirm Supabase Auth rate limits
   and CAPTCHA are enabled in the dashboard; consider a platform rate limit
   (e.g. Vercel/Upstash) for `/api/auth/*`.
3. **Base schema missing from repo** (above) — the single biggest migration
   risk. Also confirm RLS is actually enabled on the three base tables in
   prod until the hardening migration is applied.
4. **Service-role usage** is confined to username→email resolution and the
   cron, which is appropriate, but username resolution makes
   `SUPABASE_SERVICE_ROLE_KEY` required for login-by-username; keep it
   server-only and rotate if ever shared.
5. **Large-upload architecture** (above) and no virus/content scanning of
   uploads; MIME checks trust the client-declared type.
6. Auth email templates / OTP expiry / leaked-password protection are
   Supabase dashboard settings — verify OTP expiry is short (≤10 min) and
   "confirm email" matches the signup flow's assumptions.

## CI

`.github/workflows/brahma-web-ci.yml` (from the PR #31 idea, updated): on PRs
and pushes to `main` touching `web/**`, runs `npm ci`, lint (blocking),
typecheck, tests, and a production build with placeholder env values only.
