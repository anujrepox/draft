import crypto from 'crypto';
import type express from 'express';
import nodemailer, { type Transporter } from 'nodemailer';

const OTP_COOKIE_NAME = 'draftline_email_verified';
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS_PER_EMAIL_HOUR = 5;
const OTP_MAX_SENDS_PER_IP_HOUR = 15;
const OTP_HOUR_MS = 60 * 60 * 1000;
const OTP_MAX_MAP_SIZE = 5000;
const VERIFIED_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days

interface OtpRecord {
  codeHash: string;
  expiresAt: number;
  attemptsLeft: number;
  sentAt: number;
}

export interface VerifiedEmailSession {
  email: string;
  verifiedAt: number;
}

interface RegisterOtpRoutesDeps {
  sessionKey: Buffer;
  getNamedSession: <T>(req: express.Request, cookieName: string) => T | null;
  encryptObject: <T extends object>(data: T) => string;
  setNamedCookie: (
    res: express.Response,
    cookieName: string,
    tokenValue: string,
    maxAgeSeconds: number,
  ) => void;
}

const otpStore = new Map<string, OtpRecord>();
const emailSendHistory = new Map<string, number[]>();
const ipSendHistory = new Map<string, number[]>();

let cachedTransporterKey = '';
let cachedTransporter: Transporter | null = null;

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getGmailCredentials(): { user: string; pass: string } | null {
  const rawUser = stripWrappingQuotes(process.env.GMAIL_USER || '');
  const rawPass = stripWrappingQuotes(process.env.GMAIL_APP_PASSWORD || '');
  const user = normalizeEmail(rawUser);
  const pass = rawPass.replace(/\s+/g, '');
  if (!user || !pass) return null;
  return { user, pass };
}

function getGmailTransporter(creds: { user: string; pass: string }): Transporter {
  const cacheKey = `${creds.user}:${crypto.createHash('sha256').update(creds.pass).digest('hex')}`;
  if (cachedTransporter && cachedTransporterKey === cacheKey) {
    return cachedTransporter;
  }
  cachedTransporterKey = cacheKey;
  cachedTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: creds.user,
      pass: creds.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  return cachedTransporter;
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return null;
  if (/[\r\n]/.test(trimmed)) return null;
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

function hashOtpCode(sessionKey: Buffer, email: string, code: string): string {
  return crypto
    .createHmac('sha256', sessionKey)
    .update(`${email}:${code}`)
    .digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function pruneExpiredMaps(now: number): void {
  if (otpStore.size > OTP_MAX_MAP_SIZE / 2) {
    for (const [key, rec] of otpStore.entries()) {
      if (rec.expiresAt <= now) otpStore.delete(key);
    }
  }
  for (const [key, times] of emailSendHistory.entries()) {
    const kept = times.filter((t) => now - t < OTP_HOUR_MS);
    if (kept.length === 0) emailSendHistory.delete(key);
    else emailSendHistory.set(key, kept);
  }
  for (const [key, times] of ipSendHistory.entries()) {
    const kept = times.filter((t) => now - t < OTP_HOUR_MS);
    if (kept.length === 0) ipSendHistory.delete(key);
    else ipSendHistory.set(key, kept);
  }
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isSameOriginOrCustomHeader(req: express.Request): boolean {
  const expectedHost = (
    (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
    req.headers.host ||
    ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim().length > 0) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return Boolean(expectedHost) && originHost === expectedHost;
    } catch {
      return false;
    }
  }

  const requestedWith = req.headers['x-requested-with'];
  return typeof requestedWith === 'string' && requestedWith.trim().length > 0;
}

function buildOtpEmailHtml(code: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:440px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:28px 28px 24px;">
          <div style="font-size:13px;font-weight:600;color:#71717a;margin-bottom:8px;">LostAtom Sign-In</div>
          <h1 style="margin:0 0 10px;font-size:20px;font-weight:600;letter-spacing:-0.02em;color:#09090b;">Your 6-digit code</h1>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#52525b;">Enter this code to verify your email and sign in. It expires in 10 minutes.</p>
          <div style="background:#f4f4f5;border-radius:10px;padding:16px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#09090b;">${code}</div>
          <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#71717a;">If you didn't request this code, you can safely ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function registerOtpRoutes(app: express.Express, deps: RegisterOtpRoutesDeps): void {
  const { sessionKey, getNamedSession, encryptObject, setNamedCookie } = deps;

  app.use('/api/otp', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/otp/status', (req, res) => {
    const configured = Boolean(getGmailCredentials());
    const verifiedSession = getNamedSession<VerifiedEmailSession>(req, OTP_COOKIE_NAME);
    res.json({
      configured,
      smtpProvider: 'gmail',
      verified: Boolean(verifiedSession?.email),
      email: verifiedSession?.email || null,
      verifiedAt: verifiedSession?.verifiedAt || null,
    });
  });

  app.post('/api/otp/send', async (req, res) => {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const creds = getGmailCredentials();
    if (!creds) {
      res.status(503).json({
        error:
          'Gmail SMTP is not configured yet. Add GMAIL_USER and GMAIL_APP_PASSWORD in Settings → Secrets.',
        code: 'SMTP_NOT_CONFIGURED',
      });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const now = Date.now();
    pruneExpiredMaps(now);

    const existing = otpStore.get(email);
    if (existing && now - existing.sentAt < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.sentAt)) / 1000);
      res.status(429).json({
        error: `Please wait ${retryAfterSec}s before requesting another code.`,
        retryAfterSec,
      });
      return;
    }

    const ip = getClientIp(req);
    const emailHistory = (emailSendHistory.get(email) || []).filter((t) => now - t < OTP_HOUR_MS);
    if (emailHistory.length >= OTP_MAX_SENDS_PER_EMAIL_HOUR) {
      res.status(429).json({
        error: 'Too many codes sent to this email. Please try again later.',
      });
      return;
    }

    const ipHistory = (ipSendHistory.get(ip) || []).filter((t) => now - t < OTP_HOUR_MS);
    if (ipHistory.length >= OTP_MAX_SENDS_PER_IP_HOUR) {
      res.status(429).json({
        error: 'Too many verification requests. Please try again later.',
      });
      return;
    }

    if (otpStore.size >= OTP_MAX_MAP_SIZE) {
      const oldestKey = otpStore.keys().next().value;
      if (oldestKey) otpStore.delete(oldestKey);
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = hashOtpCode(sessionKey, email, code);

    try {
      const transporter = getGmailTransporter(creds);
      await transporter.sendMail({
        from: `"LostAtom Verification" <${creds.user}>`,
        to: email,
        subject: `Your verification code: ${code}`,
        text: `Your 6-digit verification code is ${code}. It expires in 10 minutes.\n\nIf you did not request this code, you can ignore this email.`,
        html: buildOtpEmailHtml(code),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      const isAuthError = /EAUTH|Invalid login|535|Username and Password/i.test(message);
      res.status(502).json({
        error: isAuthError
          ? 'Gmail rejected the login. Make sure GMAIL_APP_PASSWORD is a valid 16-character App Password with 2-Step Verification enabled.'
          : 'Could not send email via Gmail SMTP. Please verify your Gmail settings and try again.',
      });
      return;
    }

    otpStore.set(email, {
      codeHash,
      expiresAt: now + OTP_TTL_MS,
      attemptsLeft: OTP_MAX_ATTEMPTS,
      sentAt: now,
    });
    emailHistory.push(now);
    ipHistory.push(now);
    emailSendHistory.set(email, emailHistory);
    ipSendHistory.set(ip, ipHistory);

    res.json({
      ok: true,
      email,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
      resendCooldownSec: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
    });
  });

  app.post('/api/otp/verify', (req, res) => {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (!email) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter the 6-digit numeric verification code.' });
      return;
    }

    const record = otpStore.get(email);
    if (!record) {
      res.status(400).json({ error: 'No active code found for this email. Request a new one.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(email);
      res.status(400).json({ error: 'This code has expired. Please request a new code.' });
      return;
    }

    const providedHash = hashOtpCode(sessionKey, email, code);
    const isMatch = timingSafeHexEqual(providedHash, record.codeHash);

    if (!isMatch) {
      record.attemptsLeft -= 1;
      if (record.attemptsLeft <= 0) {
        otpStore.delete(email);
        res.status(429).json({
          error: 'Too many incorrect attempts. Please request a new verification code.',
          attemptsLeft: 0,
        });
        return;
      }
      res.status(400).json({
        error: `Incorrect code. ${record.attemptsLeft} ${record.attemptsLeft === 1 ? 'attempt' : 'attempts'} left.`,
        attemptsLeft: record.attemptsLeft,
      });
      return;
    }

    otpStore.delete(email);
    const verifiedAt = Date.now();
    const token = encryptObject<VerifiedEmailSession>({ email, verifiedAt });
    setNamedCookie(res, OTP_COOKIE_NAME, token, VERIFIED_COOKIE_MAX_AGE_SEC);

    res.json({
      ok: true,
      verified: true,
      email,
      verifiedAt,
    });
  });

  app.post('/api/otp/clear', (req, res) => {
    if (!isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    setNamedCookie(res, OTP_COOKIE_NAME, '', 0);
    res.json({ ok: true, verified: false });
  });
}
