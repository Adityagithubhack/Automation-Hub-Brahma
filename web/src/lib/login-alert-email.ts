import net from "node:net";
import tls from "node:tls";

/**
 * Login alert emails ("You just signed in to Brahma").
 *
 * Supabase Auth has no login-notification template, so Brahma sends
 * this itself over SMTP. Configure in Vercel (production):
 *   BRAHMA_SMTP_USER  mailbox that sends, e.g. automationhubbrahma@gmail.com
 *   BRAHMA_SMTP_PASS  that mailbox's app password (never the account password)
 * Optional:
 *   BRAHMA_SMTP_HOST  default smtp.gmail.com
 *   BRAHMA_SMTP_PORT  default 465 (implicit TLS); 587 uses STARTTLS
 *   BRAHMA_SMTP_FROM  default "Brahma <BRAHMA_SMTP_USER>"
 *
 * When the two required variables are missing the alert is skipped
 * quietly: a login must never fail because an email could not send.
 */

export type LoginMethod = "password" | "google" | "facebook" | "email code" | "sign-in";

export interface LoginAlertDetails {
  to: string;
  method: LoginMethod;
  userAgent?: string | null;
  ip?: string | null;
  at?: Date;
}

const SUPPORT_EMAIL = "automationhubbrahma@gmail.com";
const APP_URL = "https://automation-hub-brahma.vercel.app";

export function describeDevice(userAgent?: string | null): string {
  if (!userAgent) return "Unknown device";
  const ua = userAgent;
  const device = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android phone"
        : /Macintosh|Mac OS X/i.test(ua)
          ? "Mac"
          : /Windows/i.test(ua)
            ? "Windows computer"
            : /Linux/i.test(ua)
              ? "Linux computer"
              : "Unknown device";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /CriOS|Chrome\//i.test(ua)
      ? "Chrome"
      : /FxiOS|Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua)
          ? "Safari"
          : "";
  return browser ? `${device} · ${browser}` : device;
}

/**
 * Which method actually signed this user in just now. The account's
 * primary provider (app_metadata.provider) stays whatever created the
 * account, so an account created with email that later signs in with
 * Google would be mislabelled. The identity used most recently is the
 * truthful one.
 */
export function loginMethodFromUser(user: {
  app_metadata?: { provider?: string } | null;
  identities?: Array<{
    provider?: string;
    last_sign_in_at?: string | null;
  }> | null;
}): LoginMethod {
  const latest = [...(user.identities ?? [])]
    .filter((identity) => identity.provider)
    .sort((a, b) =>
      String(b.last_sign_in_at ?? "").localeCompare(
        String(a.last_sign_in_at ?? "")
      )
    )[0];
  const provider = latest?.provider ?? user.app_metadata?.provider;
  if (provider === "google") return "google";
  if (provider === "facebook") return "facebook";
  if (provider === "email") return "email code";
  return "sign-in";
}

/**
 * The email-code form doubles as sign-up: a brand-new account gets the
 * welcome email instead of a login alert, but an account that already
 * existed signing in with a code must still get the alert. Only fire
 * for a fresh sign-in (last_sign_in_at just updated), and only skip
 * the brand-new first sign-in that the welcome email already covers.
 * The freshness window also stops
 * a signed-in session from re-triggering alerts by calling the
 * endpoint again later.
 */
export function shouldAlertEmailCodeSignIn(
  user: { created_at?: string | null; last_sign_in_at?: string | null },
  now: Date = new Date(),
  hasProfile = false
): boolean {
  const created = Date.parse(user.created_at ?? "");
  const lastSignIn = Date.parse(user.last_sign_in_at ?? "");
  if (!Number.isFinite(created) || !Number.isFinite(lastSignIn)) {
    // The endpoint is only called right after a code verification, so
    // an account that already has a profile is a returning sign-in
    // even if Supabase did not stamp the timestamps we expected.
    return hasProfile;
  }
  const twoMinutes = 2 * 60 * 1000;
  const tenMinutes = 10 * 60 * 1000;
  const freshSignIn =
    now.getTime() - lastSignIn <= tenMinutes &&
    lastSignIn - now.getTime() <= twoMinutes;
  // Brand-new means: created moments ago, this is that first sign-in,
  // and onboarding has not created a profile yet. An account created
  // a few minutes ago that already has a profile (for example a user
  // who signed up, logged out and logged back in) is an existing
  // account and must get the alert.
  const brandNewAccount =
    !hasProfile &&
    now.getTime() - created <= twoMinutes &&
    lastSignIn - created <= twoMinutes;
  return freshSignIn && !brandNewAccount;
}

export function methodLabel(method: LoginMethod): string {
  switch (method) {
    case "password":
      return "email and password";
    case "google":
      return "Google";
    case "facebook":
      return "Facebook";
    case "email code":
      return "an email code";
    default:
      return "sign-in";
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildLoginAlertEmail(details: LoginAlertDetails): {
  subject: string;
  text: string;
  html: string;
} {
  const at = details.at ?? new Date();
  const when = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(at);
  const device = describeDevice(details.userAgent);
  const method = methodLabel(details.method);
  const ipLine = details.ip ? `\nIP address: ${details.ip}` : "";

  const subject = "New sign-in to your Brahma account";
  const text = [
    "You just signed in to Brahma",
    "",
    `Your Brahma account was just signed in to using ${method}.`,
    "",
    `Time: ${when} (India time)`,
    `Device: ${device}${ipLine}`,
    "",
    "If this was you, no action is needed.",
    "",
    "If this was not you, reset your password now and contact support immediately:",
    `${APP_URL}/forgot-password`,
    `Support: ${SUPPORT_EMAIL}`,
    "",
    "Terms: " + APP_URL + "/terms",
    "Privacy: " + APP_URL + "/privacy",
    "",
    "© Brahma. This is an account email, please do not reply with your password.",
  ].join("\n");

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#111827;background:#ffffff">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px">
    <tr>
      <td style="padding-right:12px;vertical-align:middle">
        <img src="${APP_URL}/icons/icon-192.png?v=4" width="48" height="48" alt="Brahma" style="display:block;border-radius:14px">
      </td>
      <td style="vertical-align:middle;font-size:21px;font-weight:800;letter-spacing:4px;color:#111827">BRAHMA</td>
    </tr>
  </table>

  <h2 style="font-size:22px;margin:0 0 12px">You just signed in to Brahma</h2>
  <p style="font-size:15px;line-height:1.65;color:#374151;margin:0 0 12px">Your Brahma account was just signed in to using ${escapeHtml(method)}.</p>
  <p style="font-size:15px;line-height:1.65;color:#374151;margin:0 0 12px">
    <strong>Time:</strong> ${escapeHtml(when)} (India time)<br>
    <strong>Device:</strong> ${escapeHtml(device)}${details.ip ? `<br><strong>IP address:</strong> ${escapeHtml(details.ip)}` : ""}
  </p>
  <p style="font-size:15px;line-height:1.65;color:#374151;margin:0 0 12px">If this was you, no action is needed.</p>
  <p style="font-size:15px;line-height:1.65;color:#374151;margin:0"><strong>If this was not you,</strong> reset your password now and contact support immediately.</p>
  <p style="margin:24px 0"><a href="${APP_URL}/forgot-password" style="background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:12px;display:inline-block">Reset your password</a></p>

  <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 16px">
  <p style="font-size:13px;color:#6b7280;line-height:1.7;margin:0">
    Need help? <a href="mailto:${SUPPORT_EMAIL}" style="color:#6d28d9;text-decoration:none;font-weight:600">Contact Brahma support</a><br>
    <a href="${APP_URL}/terms" style="color:#6d28d9;text-decoration:none;font-weight:600">Terms</a>
    &nbsp;&middot;&nbsp;
    <a href="${APP_URL}/privacy" style="color:#6d28d9;text-decoration:none;font-weight:600">Privacy</a><br>
    &copy; Brahma. This is an account email, please do not reply with your password.
  </p>
</div>`;

  return { subject, text, html };
}

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export function smtpConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): SmtpConfig | null {
  const user = env.BRAHMA_SMTP_USER?.trim();
  const pass = env.BRAHMA_SMTP_PASS?.trim();
  if (!user || !pass) return null;
  const port = Number(env.BRAHMA_SMTP_PORT || "465");
  return {
    host: env.BRAHMA_SMTP_HOST?.trim() || "smtp.gmail.com",
    port: Number.isFinite(port) && port > 0 ? port : 465,
    user,
    pass,
    from: env.BRAHMA_SMTP_FROM?.trim() || `Brahma <${user}>`,
  };
}

function headerSafe(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function buildMimeMessage(
  config: SmtpConfig,
  to: string,
  email: { subject: string; text: string; html: string }
): string {
  const boundary = `brahma-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const encode = (value: string) =>
    Buffer.from(value, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  return [
    `From: ${headerSafe(config.from)}`,
    `To: ${headerSafe(to)}`,
    `Subject: ${headerSafe(email.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encode(email.text),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encode(email.html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

class SmtpSession {
  private buffer = "";
  private waiters: Array<{
    resolve: (line: string) => void;
    reject: (error: Error) => void;
  }> = [];

  private socket: net.Socket;

  constructor(socket: net.Socket) {
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      this.buffer += chunk;
      this.pump();
    });
    socket.on("error", (error) => this.failAll(error));
  }

  private pump() {
    for (;;) {
      const index = this.buffer.indexOf("\r\n");
      if (index === -1) return;
      const line = this.buffer.slice(0, index);
      this.buffer = this.buffer.slice(index + 2);
      // Multiline replies use "250-..." until a final "250 ..." line.
      if (/^\d{3}-/.test(line)) continue;
      const waiter = this.waiters.shift();
      if (waiter) waiter.resolve(line);
    }
  }

  private failAll(error: Error) {
    const waiters = this.waiters.splice(0);
    for (const waiter of waiters) waiter.reject(error);
  }

  readReply(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.pump();
    });
  }

  async command(line: string, expected: number[]): Promise<string> {
    this.socket.write(line + "\r\n");
    const reply = await this.readReply();
    const code = Number(reply.slice(0, 3));
    if (!expected.includes(code)) {
      throw new Error(`SMTP command failed (${code})`);
    }
    return reply;
  }

  writeRaw(data: string) {
    this.socket.write(data);
  }

  close() {
    this.socket.end();
    this.socket.destroy();
  }
}

function connectSocket(config: SmtpConfig, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket =
      config.port === 465
        ? tls.connect({ host: config.host, port: config.port, servername: config.host })
        : net.connect({ host: config.host, port: config.port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("SMTP connection timed out"));
    }, timeoutMs);
    socket.once(config.port === 465 ? "secureConnect" : "connect", () => {
      clearTimeout(timer);
      socket.setTimeout(timeoutMs, () => socket.destroy(new Error("SMTP timed out")));
      resolve(socket);
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function sendViaSmtp(
  config: SmtpConfig,
  to: string,
  email: { subject: string; text: string; html: string }
): Promise<void> {
  const timeoutMs = 8000;
  let socket = await connectSocket(config, timeoutMs);
  let session = new SmtpSession(socket);
  try {
    const greeting = await session.readReply();
    if (!greeting.startsWith("220")) throw new Error("SMTP greeting failed");
    await session.command("EHLO automation-hub-brahma.vercel.app", [250]);

    if (config.port !== 465) {
      await session.command("STARTTLS", [220]);
      socket = await new Promise<net.Socket>((resolve, reject) => {
        const secure = tls.connect(
          { socket, servername: config.host },
          () => resolve(secure)
        );
        secure.once("error", reject);
      });
      session = new SmtpSession(socket);
      await session.command("EHLO automation-hub-brahma.vercel.app", [250]);
    }

    await session.command("AUTH LOGIN", [334]);
    await session.command(Buffer.from(config.user).toString("base64"), [334]);
    await session.command(Buffer.from(config.pass).toString("base64"), [235]);
    await session.command(`MAIL FROM:<${config.user}>`, [250]);
    await session.command(`RCPT TO:<${headerSafe(to)}>`, [250, 251]);
    await session.command("DATA", [354]);
    const message = buildMimeMessage(config, to, email).replace(/^\./gm, "..");
    session.writeRaw(message + "\r\n.\r\n");
    const done = await session.readReply();
    if (!done.startsWith("250")) throw new Error("SMTP send was not accepted");
    await session.command("QUIT", [221]).catch(() => undefined);
  } finally {
    session.close();
  }
}

/**
 * Sends the alert if SMTP is configured. Never throws: callers await
 * this after a successful sign-in and ignore the outcome, so email
 * problems can never block or break a login.
 */
export async function sendLoginAlertEmail(
  details: LoginAlertDetails
): Promise<"sent" | "skipped" | "failed"> {
  const config = smtpConfigFromEnv();
  if (!config || !details.to.includes("@")) {
    console.error(
      "Brahma login alert skipped:",
      !config ? "SMTP is not configured" : "recipient is not an email"
    );
    return "skipped";
  }
  try {
    await sendViaSmtp(config, details.to, buildLoginAlertEmail(details));
    // Masked recipient so a missing alert can be traced to the exact
    // inbox it went to, without logging a full address.
    const [localPart, domainPart] = details.to.split("@");
    console.info(
      "Brahma login alert sent:",
      details.method,
      `to ${localPart.slice(0, 2)}***@${domainPart ?? ""}`
    );
    return "sent";
  } catch (error) {
    console.error(
      "Brahma login alert email failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return "failed";
  }
}

export function clientIpFromHeaders(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || null;
  return headers.get("x-real-ip");
}
