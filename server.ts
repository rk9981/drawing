import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const rawNotifyEmail = (process.env.ADMIN_NOTIFY_EMAIL || '').trim();
const ADMIN_NOTIFY_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawNotifyEmail)
  ? rawNotifyEmail
  : 'rkpc2040@gmail.com';
const PAYMENT_AMOUNT_INR = 1;
const PAYMENT_VALIDITY_DAYS = 30;
const PAYMENT_VALIDITY_MS = PAYMENT_VALIDITY_DAYS * 24 * 60 * 60 * 1000;
const TOKEN_SECRET = process.env.PAYMENT_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PAYMENTS_FILE = path.resolve(DATA_DIR, 'payments.json');
const ADMIN_FILE = path.resolve(DATA_DIR, 'admin.json');

type PaymentStatus = 'pending' | 'approved' | 'rejected';

interface StoredPaymentRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amountInr: number;
  utr: string;
  status: PaymentStatus;
  pollTokenHash: string;
  actionTokenHash: string;
  emailSent: boolean;
  emailError?: string;
  createdAt: number;
  decidedAt?: number;
  expiresAt?: number;
  decidedBy?: string;
}

function getPaymentExpiry(item: StoredPaymentRequest): number | null {
  if (item.status !== 'approved') return null;
  if (typeof item.expiresAt === 'number' && Number.isFinite(item.expiresAt)) {
    return item.expiresAt;
  }
  const approvedAt = item.decidedAt || item.createdAt;
  return approvedAt + PAYMENT_VALIDITY_MS;
}

function isPaymentActive(item: StoredPaymentRequest, now = Date.now()): boolean {
  const expiresAt = getPaymentExpiry(item);
  return expiresAt !== null && expiresAt > now;
}

function getDaysRemaining(expiresAt: number | null, now = Date.now()): number {
  if (expiresAt === null || expiresAt <= now) return 0;
  return Math.max(1, Math.ceil((expiresAt - now) / (24 * 60 * 60 * 1000)));
}

interface StoredAdminConfig {
  passcodeHash: string;
  salt: string;
  claimedAt: number;
}

interface AdminSession {
  createdAt: number;
  expiresAt: number;
}

const adminSessions = new Map<string, AdminSession>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function assertInsideDataDir(filePath: string): void {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
}

function readPayments(): StoredPaymentRequest[] {
  ensureDataDir();
  assertInsideDataDir(PAYMENTS_FILE);
  if (!fs.existsSync(PAYMENTS_FILE)) return [];
  try {
    const raw = fs.readFileSync(PAYMENTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePayments(items: StoredPaymentRequest[]): void {
  ensureDataDir();
  assertInsideDataDir(PAYMENTS_FILE);
  const tmp = path.resolve(DATA_DIR, 'payments.json.tmp');
  assertInsideDataDir(tmp);
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf8');
  fs.renameSync(tmp, PAYMENTS_FILE);
}

function readAdminConfig(): StoredAdminConfig | null {
  ensureDataDir();
  assertInsideDataDir(ADMIN_FILE);
  if (!fs.existsSync(ADMIN_FILE)) return null;
  try {
    const raw = fs.readFileSync(ADMIN_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminConfig;
    if (parsed && typeof parsed.passcodeHash === 'string' && typeof parsed.salt === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeAdminConfig(cfg: StoredAdminConfig): void {
  ensureDataDir();
  assertInsideDataDir(ADMIN_FILE);
  const tmp = path.resolve(DATA_DIR, 'admin.json.tmp');
  assertInsideDataDir(tmp);
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmp, ADMIN_FILE);
}

function hashToken(token: string): string {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(token).digest('hex');
}

function hashTokenPlain(token: string): string {
  // Persisted token hashes use SHA-256 directly so email links remain valid across server restarts
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function hashPasscode(passcode: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { hash, salt };
}

function getValidEnvPasscode(): string | null {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length >= 6) return envPass;
  return null;
}

function verifyPasscode(passcode: string): boolean {
  const envPass = getValidEnvPasscode();
  if (envPass) {
    const a = Buffer.from(passcode, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  const stored = readAdminConfig();
  if (!stored) return false;
  const computed = hashPasscode(passcode, stored.salt).hash;
  return safeEqualHex(computed, stored.passcodeHash);
}

function getAdminAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (getValidEnvPasscode()) return 'env';
  return readAdminConfig() ? 'claimed' : 'unclaimed';
}

function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function normalizeUtr(raw: string): string {
  return raw.replace(/\s+/g, '').trim().toUpperCase();
}

function isValidUtr(utr: string): boolean {
  return /^[A-Z0-9]{8,24}$/.test(utr);
}

function resolveAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/+$/, '');
  }
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = protoHeader === 'https' || protoHeader === 'http' ? protoHeader : req.protocol || 'http';
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
  const host = hostHeader || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

async function sendPaymentEmail(
  reqItem: StoredPaymentRequest,
  actionToken: string,
  baseUrl: string
): Promise<{ sent: boolean; error?: string }> {
  if (!isSmtpConfigured()) {
    return { sent: false, error: 'SMTP_NOT_CONFIGURED' };
  }
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT) || 465;
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();
  const from = process.env.SMTP_FROM?.trim() || `"DraftLine CAD" <${user}>`;
  const secure = port === 465;

  const actionUrl = `${baseUrl}/api/payments/action?token=${encodeURIComponent(actionToken)}`;
  const timeStr = new Date(reqItem.createdAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const safeName = escapeHtml(reqItem.userName);
  const safeEmail = escapeHtml(reqItem.userEmail);
  const safeUtr = escapeHtml(reqItem.utr);
  const safeId = escapeHtml(reqItem.id);
  const safeUrl = escapeHtml(actionUrl);

  const html = `
  <!doctype html>
  <html>
    <body style="margin:0;padding:24px;background:#0f172a;font-family:Arial,sans-serif;color:#e2e8f0;">
      <div style="max-width:540px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:8px;overflow:hidden;">
        <div style="padding:18px 22px;background:#0b1120;border-bottom:1px solid #334155;">
          <h2 style="margin:0;color:#38bdf8;font-size:18px;">DraftLine CAD — Payment Verification Request</h2>
          <p style="margin:4px 0 0;color:#94a3b8;font-size:12px;">A user submitted a ₹${reqItem.amountInr} UPI payment UTR for approval.</p>
        </div>
        <div style="padding:22px;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;color:#e2e8f0;">
            <tr>
              <td style="padding:8px 0;color:#94a3b8;width:130px;">User Name</td>
              <td style="padding:8px 0;font-weight:bold;">${safeName}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">User Email</td>
              <td style="padding:8px 0;">${safeEmail}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">Amount</td>
              <td style="padding:8px 0;color:#4ade80;font-weight:bold;">₹${reqItem.amountInr} (INR)</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">UTR / Ref No.</td>
              <td style="padding:8px 0;font-family:monospace;font-size:15px;color:#fde047;font-weight:bold;">${safeUtr}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">Request ID</td>
              <td style="padding:8px 0;font-family:monospace;font-size:12px;">${safeId}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">Submitted At</td>
              <td style="padding:8px 0;font-size:12px;">${escapeHtml(timeStr)}</td>
            </tr>
          </table>
          <div style="margin-top:22px;text-align:center;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:bold;border-radius:6px;font-size:14px;">
              Review &amp; Confirm Payment
            </a>
          </div>
          <p style="margin:18px 0 0;color:#94a3b8;font-size:11px;line-height:1.5;">
            Click the button above after verifying ₹${reqItem.amountInr} with UTR <strong>${safeUtr}</strong> in your UPI/bank app. Once confirmed, DraftLine CAD will automatically unlock for ${safeEmail}.
          </p>
        </div>
      </div>
    </body>
  </html>`;

  const text = [
    `DraftLine CAD - Payment Verification Request`,
    `User: ${reqItem.userName} (${reqItem.userEmail})`,
    `Amount: INR ${reqItem.amountInr}`,
    `UTR / Ref No.: ${reqItem.utr}`,
    `Request ID: ${reqItem.id}`,
    ``,
    `Open this link to Confirm or Reject:`,
    actionUrl,
  ].join('\n');

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from,
      to: ADMIN_NOTIFY_EMAIL,
      subject: `[DraftLine CAD] Confirm ₹${reqItem.amountInr} Payment — UTR ${reqItem.utr}`,
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to send email';
    return { sent: false, error: msg.slice(0, 160) };
  }
}

function sanitizePaymentForAdmin(item: StoredPaymentRequest) {
  const now = Date.now();
  const expiresAt = getPaymentExpiry(item);
  const isExpired = item.status === 'approved' && (expiresAt === null || expiresAt <= now);
  return {
    id: item.id,
    userName: item.userName,
    userEmail: item.userEmail,
    amountInr: item.amountInr,
    utr: item.utr,
    status: item.status,
    emailSent: item.emailSent,
    createdAt: item.createdAt,
    decidedAt: item.decidedAt,
    expiresAt,
    isExpired,
    daysRemaining: getDaysRemaining(expiresAt, now),
    decidedBy: item.decidedBy,
  };
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return;
  }
  const hashed = hashToken(match[1].trim());
  const session = adminSessions.get(hashed);
  if (!session || session.expiresAt < Date.now()) {
    adminSessions.delete(hashed);
    res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
    return;
  }
  next();
}

function renderActionPage(opts: {
  title: string;
  subtitle: string;
  badgeColor: string;
  badgeText: string;
  detailsHtml?: string;
  formHtml?: string;
}): string {
  return `<!doctype html>
  <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${escapeHtml(opts.title)} — DraftLine CAD</title>
    </head>
    <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#0f172a;font-family:system-ui,-apple-system,sans-serif;color:#e2e8f0;box-sizing:border-box;">
      <div style="width:100%;max-width:460px;background:#1e293b;border:1px solid #334155;border-radius:10px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
        <div style="padding:18px 22px;background:#0b1120;border-bottom:1px solid #334155;">
          <span style="display:inline-block;padding:3px 9px;border-radius:99px;background:${escapeHtml(opts.badgeColor)};color:#fff;font-size:11px;font-weight:700;margin-bottom:8px;">${escapeHtml(opts.badgeText)}</span>
          <h1 style="margin:0;font-size:19px;color:#fff;">${escapeHtml(opts.title)}</h1>
          <p style="margin:6px 0 0;font-size:13px;color:#94a3b8;line-height:1.45;">${escapeHtml(opts.subtitle)}</p>
        </div>
        <div style="padding:22px;">
          ${opts.detailsHtml || ''}
          ${opts.formHtml || ''}
          <div style="margin-top:18px;text-align:center;">
            <a href="/" style="color:#38bdf8;font-size:12.5px;text-decoration:none;">← Return to DraftLine CAD</a>
          </div>
        </div>
      </div>
    </body>
  </html>`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Native HTTP attachment download for reliable 1-click PDF export inside iframes & browsers
  app.post(
    '/api/pdf/download',
    express.urlencoded({ extended: false, limit: '25mb' }),
    (req: Request, res: Response) => {
      const rawName = String(req.body?.filename || 'drawing_A4.pdf');
      const base =
        rawName
          .replace(/\.pdf$/i, '')
          .replace(/[^a-z0-9_-]+/gi, '_')
          .slice(0, 64) || 'drawing_A4';
      const safeFilename = `${base}.pdf`;

      const rawB64 = String(req.body?.pdfBase64 || '')
        .replace(/^data:application\/pdf;[^,]*base64,/i, '')
        .replace(/\s+/g, '');
      if (!rawB64 || !/^[A-Za-z0-9+/=]+$/.test(rawB64)) {
        res.status(400).send('Invalid PDF payload');
        return;
      }

      const buf = Buffer.from(rawB64, 'base64');
      if (buf.length < 16 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
        res.status(400).send('Invalid PDF file');
        return;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(buf);
    }
  );

  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '16kb' }));

  // Public health check & safe config summary (no secrets)
  app.get('/api/payments/config', (_req, res) => {
    res.json({
      amountInr: PAYMENT_AMOUNT_INR,
      validityDays: PAYMENT_VALIDITY_DAYS,
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      smtpConfigured: isSmtpConfigured(),
      qrImageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-31_at_1.09.38_PM_b91ceccc.jpeg',
    });
  });

  // Check if a logged-in email currently has an active (non-expired 30-day) approved payment
  app.get('/api/payments/check-access', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    const now = Date.now();
    const items = readPayments();
    const latestApproved = items
      .filter((p) => p.userEmail === email && p.status === 'approved')
      .sort((a, b) => (getPaymentExpiry(b) || 0) - (getPaymentExpiry(a) || 0))[0];
    const expiresAt = latestApproved ? getPaymentExpiry(latestApproved) : null;
    const approvedAt = latestApproved
      ? latestApproved.decidedAt || latestApproved.createdAt
      : null;
    const approved = Boolean(latestApproved && expiresAt !== null && expiresAt > now);
    const expired = Boolean(latestApproved && !approved);
    const latestPending = items
      .filter((p) => p.userEmail === email && p.status === 'pending')
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    const hasRecord = items.some((p) => p.userEmail === email);
    const rejected = Boolean(
      !approved &&
        !expired &&
        !latestPending &&
        items.some((p) => p.userEmail === email && p.status === 'rejected')
    );
    const utr = latestApproved ? latestApproved.utr : null;
    res.json({
      approved,
      expired,
      rejected,
      hasRecord,
      utr,
      approvedAt,
      expiresAt,
      daysRemaining: approved ? getDaysRemaining(expiresAt, now) : 0,
      validityDays: PAYMENT_VALIDITY_DAYS,
      hasPending: Boolean(latestPending),
      pendingRequestId: latestPending?.id ?? null,
    });
  });

  // Submit UTR number for ₹1 payment verification
  app.post('/api/payments/submit', async (req, res) => {
    const userId = String(req.body?.userId || '').trim().slice(0, 80);
    const userName = String(req.body?.userName || '').trim().slice(0, 80);
    const userEmail = String(req.body?.userEmail || '').trim().toLowerCase();
    const utr = normalizeUtr(String(req.body?.utr || ''));

    if (!userId || !userName || !isValidEmail(userEmail)) {
      res.status(400).json({ error: 'Valid account details are required.' });
      return;
    }
    if (!isValidUtr(utr)) {
      res.status(400).json({ error: 'Please enter a valid 8–24 digit alphanumeric UTR / Reference number.' });
      return;
    }

    const items = readPayments();
    const now = Date.now();

    // If user already has an active (non-expired 30-day) payment, let them right in
    const existingApproved = items
      .filter((p) => p.userEmail === userEmail && isPaymentActive(p, now))
      .sort((a, b) => (getPaymentExpiry(b) || 0) - (getPaymentExpiry(a) || 0))[0];
    if (existingApproved) {
      const expiresAt = getPaymentExpiry(existingApproved);
      res.json({
        alreadyApproved: true,
        status: 'approved',
        requestId: existingApproved.id,
        expiresAt,
        daysRemaining: getDaysRemaining(expiresAt, now),
        validityDays: PAYMENT_VALIDITY_DAYS,
        emailSent: false,
        smtpConfigured: isSmtpConfigured(),
      });
      return;
    }

    // Prevent reusing the same UTR across pending or previously approved requests
    const duplicate = items.find((p) => p.utr === utr && p.status !== 'rejected');
    if (duplicate) {
      res.status(409).json({
        error:
          duplicate.userEmail === userEmail
            ? duplicate.status === 'approved'
              ? 'This UTR was already used for a previous 30-day cycle. Please pay ₹1 again and enter the new UTR.'
              : 'This UTR number is already submitted and waiting for confirmation.'
            : 'This UTR number has already been used for another verification request.',
      });
      return;
    }

    const requestId = `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const pollToken = crypto.randomBytes(24).toString('hex');
    const actionToken = crypto.randomBytes(32).toString('hex');

    const newItem: StoredPaymentRequest = {
      id: requestId,
      userId,
      userName,
      userEmail,
      amountInr: PAYMENT_AMOUNT_INR,
      utr,
      status: 'pending',
      pollTokenHash: hashTokenPlain(pollToken),
      actionTokenHash: hashTokenPlain(actionToken),
      emailSent: false,
      createdAt: Date.now(),
    };

    const baseUrl = resolveAppBaseUrl(req);
    const mailResult = await sendPaymentEmail(newItem, actionToken, baseUrl);
    newItem.emailSent = mailResult.sent;
    if (!mailResult.sent && mailResult.error) {
      newItem.emailError = mailResult.error;
    }

    items.push(newItem);
    writePayments(items);

    res.status(201).json({
      requestId: newItem.id,
      pollToken,
      status: newItem.status,
      utr: newItem.utr,
      amountInr: newItem.amountInr,
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      validityDays: PAYMENT_VALIDITY_DAYS,
      emailSent: newItem.emailSent,
      smtpConfigured: isSmtpConfigured(),
    });
  });

  // Poll status of a submitted payment request using its secret pollToken
  app.get('/api/payments/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const requestId = String(req.query.requestId || '').trim();
    const pollToken = String(req.query.pollToken || '').trim();
    if (!requestId || !pollToken) {
      res.status(400).json({ error: 'requestId and pollToken are required.' });
      return;
    }
    const items = readPayments();
    const item = items.find((p) => p.id === requestId);
    if (!item || !safeEqualHex(hashTokenPlain(pollToken), item.pollTokenHash)) {
      res.status(404).json({ error: 'Verification request not found.' });
      return;
    }
    const now = Date.now();
    const expiresAt = getPaymentExpiry(item);
    const expired = item.status === 'approved' && (expiresAt === null || expiresAt <= now);
    res.json({
      requestId: item.id,
      status: item.status,
      utr: item.utr,
      decidedAt: item.decidedAt ?? null,
      expiresAt,
      expired,
      daysRemaining: getDaysRemaining(expiresAt, now),
      validityDays: PAYMENT_VALIDITY_DAYS,
    });
  });

  // Safe confirmation landing page opened from rkpc2040@gmail.com email (no mutation on GET)
  app.get('/api/payments/action', (req, res) => {
    const token = String(req.query.token || '').trim();
    if (!token) {
      res.status(400).send(
        renderActionPage({
          title: 'Invalid Link',
          subtitle: 'Missing payment verification token.',
          badgeColor: '#dc2626',
          badgeText: 'ERROR',
        })
      );
      return;
    }
    const tokenHash = hashTokenPlain(token);
    const items = readPayments();
    const item = items.find((p) => safeEqualHex(tokenHash, p.actionTokenHash));
    if (!item) {
      res.status(404).send(
        renderActionPage({
          title: 'Verification Request Not Found',
          subtitle: 'This confirmation link is invalid or has expired.',
          badgeColor: '#dc2626',
          badgeText: 'NOT FOUND',
        })
      );
      return;
    }

    const detailsHtml = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;background:#0f172a;border:1px solid #334155;border-radius:6px;">
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">User</td><td style="padding:9px 12px;font-weight:600;border-bottom:1px solid #1e293b;">${escapeHtml(item.userName)}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">Email</td><td style="padding:9px 12px;border-bottom:1px solid #1e293b;">${escapeHtml(item.userEmail)}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">Amount</td><td style="padding:9px 12px;color:#4ade80;font-weight:700;border-bottom:1px solid #1e293b;">₹${item.amountInr}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">UTR No.</td><td style="padding:9px 12px;font-family:monospace;color:#fde047;font-weight:700;border-bottom:1px solid #1e293b;">${escapeHtml(item.utr)}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;">Request ID</td><td style="padding:9px 12px;font-family:monospace;font-size:12px;">${escapeHtml(item.id)}</td></tr>
      </table>`;

    if (item.status === 'approved') {
      res.send(
        renderActionPage({
          title: 'Payment Already Confirmed',
          subtitle: `${item.userEmail} already has active access to DraftLine CAD.`,
          badgeColor: '#16a34a',
          badgeText: 'CONFIRMED',
          detailsHtml,
        })
      );
      return;
    }

    if (item.status === 'rejected') {
      res.send(
        renderActionPage({
          title: 'Payment Was Rejected',
          subtitle: 'You can still approve it below if the payment has now arrived.',
          badgeColor: '#dc2626',
          badgeText: 'REJECTED',
          detailsHtml,
          formHtml: `
            <form method="POST" action="/api/payments/decide" style="margin-top:16px;">
              <input type="hidden" name="token" value="${escapeHtml(token)}" />
              <input type="hidden" name="decision" value="approved" />
              <button type="submit" style="width:100%;padding:12px;border:none;border-radius:6px;background:#16a34a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;">Confirm Payment &amp; Unlock Website</button>
            </form>`,
        })
      );
      return;
    }

    res.send(
      renderActionPage({
        title: 'Confirm ₹1 Payment',
        subtitle: 'Verify this UTR in your UPI / bank app before confirming access.',
        badgeColor: '#0284c7',
        badgeText: 'PENDING REVIEW',
        detailsHtml,
        formHtml: `
          <form method="POST" action="/api/payments/decide" style="margin-top:16px;display:flex;gap:10px;">
            <input type="hidden" name="token" value="${escapeHtml(token)}" />
            <button type="submit" name="decision" value="approved" style="flex:1;padding:12px;border:none;border-radius:6px;background:#16a34a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;">Confirm Payment</button>
            <button type="submit" name="decision" value="rejected" style="padding:12px 16px;border:1px solid #ef4444;border-radius:6px;background:transparent;color:#fca5a5;font-size:13px;font-weight:600;cursor:pointer;">Reject</button>
          </form>`,
      })
    );
  });

  // POST mutation triggered from the email verification landing page
  app.post('/api/payments/decide', (req, res) => {
    const token = String(req.body?.token || '').trim();
    const decision = String(req.body?.decision || '').trim();
    if (!token || (decision !== 'approved' && decision !== 'rejected')) {
      res.status(400).send(
        renderActionPage({
          title: 'Invalid Action',
          subtitle: 'Missing token or invalid decision.',
          badgeColor: '#dc2626',
          badgeText: 'ERROR',
        })
      );
      return;
    }

    const tokenHash = hashTokenPlain(token);
    const items = readPayments();
    const idx = items.findIndex((p) => safeEqualHex(tokenHash, p.actionTokenHash));
    if (idx === -1) {
      res.status(404).send(
        renderActionPage({
          title: 'Request Not Found',
          subtitle: 'This confirmation link is invalid or expired.',
          badgeColor: '#dc2626',
          badgeText: 'NOT FOUND',
        })
      );
      return;
    }

    const now = Date.now();
    const expiresAt = decision === 'approved' ? now + PAYMENT_VALIDITY_MS : undefined;
    items[idx] = {
      ...items[idx],
      status: decision,
      decidedAt: now,
      expiresAt,
      decidedBy: ADMIN_NOTIFY_EMAIL,
    };
    writePayments(items);

    const updated = items[idx];
    const validUntilStr = expiresAt
      ? new Date(expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })
      : '';
    const detailsHtml = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;background:#0f172a;border:1px solid #334155;border-radius:6px;">
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">User</td><td style="padding:9px 12px;font-weight:600;border-bottom:1px solid #1e293b;">${escapeHtml(updated.userName)} (${escapeHtml(updated.userEmail)})</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">Amount</td><td style="padding:9px 12px;color:#4ade80;font-weight:700;border-bottom:1px solid #1e293b;">₹${updated.amountInr}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;${expiresAt ? 'border-bottom:1px solid #1e293b;' : ''}">UTR No.</td><td style="padding:9px 12px;font-family:monospace;color:#fde047;font-weight:700;${expiresAt ? 'border-bottom:1px solid #1e293b;' : ''}">${escapeHtml(updated.utr)}</td></tr>
        ${expiresAt ? `<tr><td style="padding:9px 12px;color:#94a3b8;">Valid For</td><td style="padding:9px 12px;color:#38bdf8;font-weight:600;">${PAYMENT_VALIDITY_DAYS} Days (until ${escapeHtml(validUntilStr)})</td></tr>` : ''}
      </table>`;

    res.send(
      renderActionPage({
        title: decision === 'approved' ? 'Payment Confirmed!' : 'Payment Rejected',
        subtitle:
          decision === 'approved'
            ? `Done! ${updated.userEmail}'s DraftLine CAD access is active for ${PAYMENT_VALIDITY_DAYS} days (until ${validUntilStr}).`
            : `${updated.userEmail} has been notified to re-check and submit a valid UTR number.`,
        badgeColor: decision === 'approved' ? '#16a34a' : '#dc2626',
        badgeText: decision === 'approved' ? `UNLOCKED · ${PAYMENT_VALIDITY_DAYS} DAYS` : 'REJECTED',
        detailsHtml,
      })
    );
  });

  // Admin panel status (tells UI whether passcode is configured via env, claimed once, or unclaimed)
  app.get('/api/admin/state', (_req, res) => {
    res.json({
      mode: getAdminAuthMode(),
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      smtpConfigured: isSmtpConfigured(),
    });
  });

  // One-time first-run admin passcode setup (locks itself permanently once claimed or when ADMIN_PASSCODE env is set)
  app.post('/api/admin/claim', (req, res) => {
    if (getAdminAuthMode() !== 'unclaimed') {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Choose an admin passcode between 6 and 128 characters.' });
      return;
    }
    const { hash, salt } = hashPasscode(passcode);
    writeAdminConfig({ passcodeHash: hash, salt, claimedAt: Date.now() });

    const rawToken = crypto.randomBytes(32).toString('hex');
    adminSessions.set(hashToken(rawToken), {
      createdAt: Date.now(),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.status(201).json({ token: rawToken });
  });

  app.post('/api/admin/login', (req, res) => {
    if (getAdminAuthMode() === 'unclaimed') {
      res.status(409).json({ error: 'No admin passcode configured yet. Set one up first.' });
      return;
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (!passcode || !verifyPasscode(passcode)) {
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }
    const rawToken = crypto.randomBytes(32).toString('hex');
    adminSessions.set(hashToken(rawToken), {
      createdAt: Date.now(),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token: rawToken });
  });

  app.post('/api/admin/logout', (req, res) => {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match) {
      adminSessions.delete(hashToken(match[1].trim()));
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/payments', requireAdminAuth, (_req, res) => {
    const items = readPayments()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(sanitizePaymentForAdmin);
    res.json({
      payments: items,
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      smtpConfigured: isSmtpConfigured(),
    });
  });

  app.post('/api/admin/payments/:id/decide', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const decision = String(req.body?.decision || '').trim();
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Decision must be approved or rejected.' });
      return;
    }
    const items = readPayments();
    const idx = items.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment request not found.' });
      return;
    }
    const now = Date.now();
    items[idx] = {
      ...items[idx],
      status: decision,
      decidedAt: now,
      expiresAt: decision === 'approved' ? now + PAYMENT_VALIDITY_MS : undefined,
      decidedBy: ADMIN_NOTIFY_EMAIL,
    };
    writePayments(items);
    res.json({ payment: sanitizePaymentForAdmin(items[idx]) });
  });

  // Mount Vite middleware in dev or static build in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DraftLine CAD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
