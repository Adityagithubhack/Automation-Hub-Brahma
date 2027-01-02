# Brahma auth email templates

These emails are sent by Supabase Auth, not by this repo. The live templates
live in the Supabase dashboard, so editing these files alone does not change
any sent email. Keep this folder as the source of truth and paste each file
into the dashboard whenever it changes.

## Where to paste

Supabase dashboard → project → **Authentication → Emails** (Email Templates).
For each template below, open it, replace the body with the file contents,
keep the subject shown, and save.

| Dashboard template | File | Subject |
| --- | --- | --- |
| Confirm signup | `confirm-signup.html` | Confirm your email for Brahma |
| Invite user | `invite.html` | You are invited to Brahma |
| Magic link or OTP | `magic-link.html` | Your Brahma sign-in code |
| Change email address | `change-email.html` | Confirm your new email for Brahma |
| Reset password | `reset-password.html` | Reset your Brahma password |
| Reauthentication | `reauthentication.html` | Confirm it is you for Brahma |
| Password changed (security notification) | `password-changed.html` | See the subject line at the top of the file — it switches between the welcome and password-changed versions |
| Email address changed (security notification) | `email-changed.html` | Your Brahma email address was changed |

Security notifications only send when switched on for the project
(Authentication → Emails → security notifications). The password-changed
notification is already on — that is the email that prompted this folder.

## Notes

- `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .NewEmail }}`, `{{ .OldEmail }}`
  and `{{ .Email }}` are Supabase template variables. Keep them exactly as
  written; do not replace them with real values.
- Brahma's forgot-password flow uses a one-time code (`signInWithOtp`), so
  the Magic link or OTP template shows the code large instead of a link.
- Security notifications have no action link of their own, so
  `password-changed.html` and `email-changed.html` link to Brahma's
  forgot-password page and to support at automationhubbrahma@gmail.com.
- First-time password setup during onboarding triggers the same
  password-changed notification as a real password change. Onboarding
  marks it first with `user_metadata.brahma_first_password = "yes"`
  (cleared after setup), and `password-changed.html` uses
  `{{ .Data.brahma_first_password }}` to send new users the welcome
  version ("Welcome to Brahma — your account is ready") while later
  real changes keep the security version. The subject line switches
  the same way; paste it exactly as written at the top of the file.
  The Brahma logo in the email body is the live app icon; the round
  sender picture next to the email in Gmail is chosen by Google and
  cannot be set from the template.
- If the dashboard editor is locked, the project is on the built-in email
  service with template editing restricted; setting up custom SMTP (or a
  paid plan) unlocks editing.
- After saving, send a test: change a test account's password and confirm
  the email arrives with the Reset button and support address.
- The "New sign-in to your Brahma account" login alert is not a
  Supabase template (Supabase has no login-notification email). The
  app sends it itself after a successful password or Google/Facebook
  sign-in, from `web/src/lib/login-alert-email.ts`. It needs
  `BRAHMA_SMTP_USER` and `BRAHMA_SMTP_PASS` (the sending mailbox's app
  password) set in Vercel production; until then it is skipped
  quietly and sign-in is unaffected.
