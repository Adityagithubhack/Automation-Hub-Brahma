import assert from "node:assert/strict";
import test from "node:test";

import {
  buildLoginAlertEmail,
  describeDevice,
  smtpConfigFromEnv,
} from "../src/lib/login-alert-email.ts";

test("login alert names the method, device and support", () => {
  const email = buildLoginAlertEmail({
    to: "user@example.com",
    method: "google",
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    ip: "203.0.113.7",
    at: new Date("2027-01-02T03:21:00+05:30"),
  });
  assert.equal(email.subject, "New sign-in to your Brahma account");
  assert.match(email.text, /signed in to using Google/);
  assert.match(email.text, /iPhone · Safari/);
  assert.match(email.text, /If this was not you/);
  assert.match(email.html, /icon-192\.png\?v=4/);
  assert.match(email.html, /automationhubbrahma@gmail\.com/);
  assert.match(email.html, /\/terms/);
  assert.match(email.html, /\/privacy/);
});

test("device description stays friendly", () => {
  assert.equal(describeDevice(null), "Unknown device");
  assert.match(
    describeDevice("Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36"),
    /Windows computer · Chrome/
  );
});

test("smtp config needs both user and password", () => {
  assert.equal(smtpConfigFromEnv({}), null);
  assert.equal(smtpConfigFromEnv({ BRAHMA_SMTP_USER: "a@gmail.com" }), null);
  const config = smtpConfigFromEnv({
    BRAHMA_SMTP_USER: "a@gmail.com",
    BRAHMA_SMTP_PASS: "app-password",
  });
  assert.equal(config?.host, "smtp.gmail.com");
  assert.equal(config?.port, 465);
  assert.equal(config?.from, "Brahma <a@gmail.com>");
});
