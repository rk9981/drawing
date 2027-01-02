import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const rawNotifyEmail = (process.env.ADMIN_NOTIFY_EMAIL || '').trim();
const ADMIN_NOTIFY_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawNotifyEmail)
  ? rawNotifyEmail
  : 'rkpc2040@gmail.com';
const EXPECTED_PAYEE_UPI = (process.env.PAYMENT_UPI_ID || '').trim().toLowerCase();
const OWNER_FREE_EMAIL = 'rkpc2040@gmail.com';
const PAYMENT_AMOUNT_INR = 100;
const PAYMENT_VALIDITY_DAYS = 30;
const PAYMENT_VALIDITY_MS = PAYMENT_VALIDITY_DAYS * 24 * 60 * 60 * 1000;
const TOKEN_SECRET = process.env.PAYMENT_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');

const aiClient = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SCREENSHOTS_DIR = path.resolve(DATA_DIR, 'screenshots');
const PAYMENTS_FILE = path.resolve(DATA_DIR, 'payments.json');
const ADMIN_FILE = path.resolve(DATA_DIR, 'admin.json');
const OWNER_FILE = path.resolve(DATA_DIR, 'owner.json');
const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024; // 4 MB decoded

const QR_IMAGE_REL_URL = '/assets/aistudio/WhatsApp_Image_2026-12-31_at_1.09.38_PM_b91ceccc.jpeg';
const QR_IMAGE_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/WhatsApp_Image_2026-12-31_at_1.09.38_PM_b91ceccc.jpeg'
);
const MAX_RECEIPT_AGE_DAYS = 30;
const MAX_RECEIPT_AGE_HOURS = MAX_RECEIPT_AGE_DAYS * 24;
const MAX_RECEIPT_AGE_MINUTES = MAX_RECEIPT_AGE_DAYS * 24 * 60; // Up to 1 month (30 days) back
const MAX_CLOCK_SKEW_MINUTES = 5;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const VERIFY_TIMEOUT_MS = 60_000; // Up to 1 minute for slow mobile uploads/network

type PaymentStatus = 'pending' | 'approved' | 'rejected';

interface PaymentVerificationResult {
  checked: boolean;
  verdict: 'verified' | 'review' | 'rejected' | 'unavailable';
  autoConfirmed: boolean;
  isPaymentReceipt: boolean;
  detectedStatus: 'success' | 'pending' | 'failed' | 'unknown';
  detectedAmountInr: number | null;
  detectedUtr: string | null;
  detectedApp: string | null;
  detectedPayee: string | null;
  detectedDate: string | null;
  detectedTime: string | null;
  detectedDateText: string | null;
  receiptAgeMinutes: number | null;
  dateValid: boolean;
  payeeMatchesQr: boolean;
  looksEdited: boolean;
  duplicateUtr: boolean;
  duplicateScreenshot: boolean;
  confidence: number;
  reason: string;
  checkedAt: number;
}

interface StoredPaymentRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amountInr: number;
  utr?: string;
  proofType?: 'screenshot' | 'utr';
  screenshotFile?: string;
  screenshotMime?: string;
  screenshotName?: string;
  screenshotSha256?: string;
  status: PaymentStatus;
  pollTokenHash: string;
  actionTokenHash: string;
  emailSent: boolean;
  emailError?: string;
  createdAt: number;
  decidedAt?: number;
  expiresAt?: number;
  decidedBy?: string;
  verification?: PaymentVerificationResult;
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
  deviceKeyHash?: string;
}

interface AdminSession {
  createdAt: number;
  expiresAt: number;
}

const OWNER_DEVICE_COOKIE = 'draftline_owner_device';
const OWNER_DEVICE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60; // 1 year
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_MAX_FAILURES = 6;

const adminSessions = new Map<string, AdminSession>();
const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();
const ownerSessions = new Map<string, AdminSession>();
const ownerLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function readOwnerConfig(): StoredAdminConfig | null {
  ensureDataDir();
  assertInsideDataDir(OWNER_FILE);
  if (!fs.existsSync(OWNER_FILE)) return null;
  try {
    const raw = fs.readFileSync(OWNER_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminConfig;
    if (parsed && typeof parsed.passcodeHash === 'string' && typeof parsed.salt === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeOwnerConfig(cfg: StoredAdminConfig): void {
  ensureDataDir();
  assertInsideDataDir(OWNER_FILE);
  const tmp = path.resolve(DATA_DIR, 'owner.json.tmp');
  assertInsideDataDir(tmp);
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmp, OWNER_FILE);
}

function getValidEnvOwnerPassword(): string | null {
  const envPass = process.env.OWNER_FREE_PASSWORD?.trim();
  if (envPass && envPass.length >= 6) return envPass;
  return null;
}

function getOwnerAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (getValidEnvOwnerPassword()) return 'env';
  return readOwnerConfig() ? 'claimed' : 'unclaimed';
}

function verifyOwnerPassword(candidate: string): boolean {
  const envPass = getValidEnvOwnerPassword();
  if (envPass) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const cfg = readOwnerConfig();
  if (!cfg) return false;
  const { hash } = hashPasscode(candidate, cfg.salt);
  return safeEqualHex(hash, cfg.passcodeHash);
}

function createOwnerSessionToken(): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  ownerSessions.set(hashToken(rawToken), {
    createdAt: Date.now(),
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  });
  return rawToken;
}

function isValidOwnerBearer(req: Request): boolean {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return false;
  const hashed = hashToken(match[1].trim());
  const session = ownerSessions.get(hashed);
  if (!session || session.expiresAt < Date.now()) {
    ownerSessions.delete(hashed);
    return false;
  }
  return true;
}

function checkOwnerRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ownerLoginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < 8;
}

function recordOwnerLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = ownerLoginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    ownerLoginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    entry.count++;
  }
}

function clearOwnerLoginFailures(ip: string): void {
  ownerLoginAttempts.delete(ip);
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function ensureScreenshotsDir(): void {
  ensureDataDir();
  if (!fs.existsSync(SCREENSHOTS_DIR)) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  }
}

function assertInsideDataDir(filePath: string): void {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
}

function resolveScreenshotPath(fileName: string): string | null {
  if (!fileName || !/^[A-Za-z0-9._-]+\.(png|jpg|webp)$/i.test(fileName)) return null;
  const resolved = path.resolve(SCREENSHOTS_DIR, path.basename(fileName));
  if (!resolved.startsWith(SCREENSHOTS_DIR + path.sep)) return null;
  return resolved;
}

function detectImageType(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function parseScreenshotDataUrl(
  raw: string
): { buf: Buffer; ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
  const match =
    /^data:(?:image\/(?:png|jpeg|jpg|pjpeg|x-png|webp)|application\/octet-stream);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
      raw.trim()
    );
  if (!match) return null;
  const base64Clean = match[1].replace(/\s+/g, '');
  if (!base64Clean) return null;
  const buf = Buffer.from(base64Clean, 'base64');
  if (buf.length < 32 || buf.length > MAX_SCREENSHOT_BYTES) return null;
  const detected = detectImageType(buf);
  if (!detected) return null;
  return { buf, ext: detected.ext, mime: detected.mime };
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

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setOwnerDeviceCookie(res: Response, rawKey: string): void {
  const cookie = [
    `${OWNER_DEVICE_COOKIE}=${encodeURIComponent(rawKey)}`,
    'Path=/api',
    `Max-Age=${OWNER_DEVICE_COOKIE_MAX_AGE}`,
    'HttpOnly',
    'Secure',
    'SameSite=None',
    'Partitioned',
  ].join('; ');
  res.append('Set-Cookie', cookie);
}

function isOwnerDeviceCookieValid(req: Request, cfg: StoredAdminConfig | null): boolean {
  if (!cfg || !cfg.deviceKeyHash) return false;
  const cookies = parseCookies(req);
  const rawKey = cookies[OWNER_DEVICE_COOKIE];
  if (!rawKey || !/^[a-f0-9]{64}$/i.test(rawKey)) return false;
  return safeEqualHex(hashTokenPlain(rawKey), cfg.deviceKeyHash);
}

function isAdminOriginAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost =
    (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)?.split(',')[0]?.trim() ||
    req.headers.host ||
    '';
  if (!rawHost) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === rawHost.toLowerCase();
  } catch {
    return false;
  }
}

function getAdminAccessInfo(req: Request): {
  mode: 'env' | 'claimed' | 'unclaimed';
  isOwnerDevice: boolean;
  canOpenPanel: boolean;
} {
  const mode = getAdminAuthMode();
  if (mode === 'env') {
    return { mode: 'env', isOwnerDevice: true, canOpenPanel: true };
  }
  if (mode === 'unclaimed') {
    return { mode: 'unclaimed', isOwnerDevice: false, canOpenPanel: true };
  }
  const isOwnerDevice = isOwnerDeviceCookieValid(req, readAdminConfig());
  return { mode: 'claimed', isOwnerDevice, canOpenPanel: isOwnerDevice };
}

function getClientIpKey(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
  return first || req.socket.remoteAddress || 'unknown';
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

interface ExpectedQrPayee {
  upiId: string;
  payeeName: string;
  rawDecoded: boolean;
}

let cachedQrPayee: { mtimeMs: number; payee: ExpectedQrPayee } | null = null;

function getExpectedQrPayee(): ExpectedQrPayee {
  let decodedUpi = '';
  let decodedName = '';
  let rawDecoded = false;

  try {
    if (fs.existsSync(QR_IMAGE_PATH)) {
      const stat = fs.statSync(QR_IMAGE_PATH);
      if (cachedQrPayee && cachedQrPayee.mtimeMs === stat.mtimeMs) {
        return {
          upiId: EXPECTED_PAYEE_UPI || cachedQrPayee.payee.upiId,
          payeeName: cachedQrPayee.payee.payeeName,
          rawDecoded: cachedQrPayee.payee.rawDecoded,
        };
      }
      const buf = fs.readFileSync(QR_IMAGE_PATH);
      const raw = jpeg.decode(buf, { useTArray: true });
      const qr = jsQR(new Uint8ClampedArray(raw.data), raw.width, raw.height);
      if (qr?.data) {
        const parsedUrl = new URL(qr.data);
        if (parsedUrl.protocol === 'upi:') {
          decodedUpi = (parsedUrl.searchParams.get('pa') || '').trim().toLowerCase();
          decodedName = (parsedUrl.searchParams.get('pn') || '').trim();
          rawDecoded = Boolean(decodedUpi || decodedName);
        }
      }
      cachedQrPayee = {
        mtimeMs: stat.mtimeMs,
        payee: { upiId: decodedUpi, payeeName: decodedName, rawDecoded },
      };
    }
  } catch {
    // Fallback to env-only if QR image is unreadable
  }

  return {
    upiId: EXPECTED_PAYEE_UPI || decodedUpi,
    payeeName: decodedName,
    rawDecoded,
  };
}

function getTodayIstDateStr(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(now));
}

function getNowIstTimeStr(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(now));
}

function getIstDaysDiff(receiptYmd: string, todayYmd: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receiptYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(todayYmd)) {
    return null;
  }
  const [ry, rm, rd] = receiptYmd.split('-').map(Number);
  const [ty, tm, td] = todayYmd.split('-').map(Number);
  const receiptMs = Date.UTC(ry, rm - 1, rd);
  const todayMs = Date.UTC(ty, tm - 1, td);
  if (!Number.isFinite(receiptMs) || !Number.isFinite(todayMs)) return null;
  return Math.round((todayMs - receiptMs) / (24 * 60 * 60 * 1000));
}

function normalizeTimeHhMm(raw: string): string | null {
  const s = raw.trim();
  const m24 = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(s);
  if (m24) {
    return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
  }
  const m12 = /^([0]?\d|1[0-2]):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)$/i.exec(s);
  if (m12) {
    let hr = Number(m12[1]) % 12;
    if (m12[3].toLowerCase() === 'pm') hr += 12;
    return `${String(hr).padStart(2, '0')}:${m12[2]}`;
  }
  return null;
}

function getIstReceiptAgeMinutes(dateYmd: string, timeHhMm: string, nowMs: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd) || !/^\d{2}:\d{2}$/.test(timeHhMm)) {
    return null;
  }
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = timeHhMm.split(':').map(Number);
  const receiptUtcMs = Date.UTC(y, m - 1, d, hh, mm) - IST_OFFSET_MS;
  if (!Number.isFinite(receiptUtcMs)) return null;
  return Math.round((nowMs - receiptUtcMs) / 60000);
}

function formatAgeHindi(ageMinutes: number): string {
  const days = Math.floor(ageMinutes / (24 * 60));
  const remAfterDays = ageMinutes % (24 * 60);
  const hrs = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;
  if (days >= 1) {
    return hrs > 0 ? `${days} din ${hrs} ghante` : `${days} din`;
  }
  if (hrs <= 0) return `${mins} min`;
  if (mins === 0) return `${hrs} ghante`;
  return `${hrs} ghante ${mins} min`;
}

function normalizeWords(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9@._\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function checkPayeeAgainstQr(opts: {
  detectedPayeeName: string;
  detectedPayeeUpi: string;
  detectedPayeeRaw: string;
  expected: ExpectedQrPayee;
}): { matched: boolean; explicitMismatch: boolean; displayPayee: string | null } {
  const combinedText = normalizeWords(
    `${opts.detectedPayeeName} ${opts.detectedPayeeUpi} ${opts.detectedPayeeRaw}`
  );
  const cleanUpi = opts.detectedPayeeUpi.trim().toLowerCase().replace(/\s+/g, '');
  const displayPayee =
    [opts.detectedPayeeName.trim(), opts.detectedPayeeUpi.trim()].filter(Boolean).join(' • ') ||
    opts.detectedPayeeRaw.trim() ||
    null;

  if (!opts.expected.upiId && !opts.expected.payeeName) {
    return { matched: true, explicitMismatch: false, displayPayee };
  }

  // If the receipt clearly shows an unmasked UPI ID and it does not match the QR code's UPI ID -> explicit mismatch
  const looksLikeFullUpi = /^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(cleanUpi) && !/[*x]{2,}/i.test(cleanUpi);
  if (looksLikeFullUpi && opts.expected.upiId) {
    if (cleanUpi === opts.expected.upiId) {
      return { matched: true, explicitMismatch: false, displayPayee };
    }
    return { matched: false, explicitMismatch: true, displayPayee };
  }

  // Check if expected UPI ID appears verbatim anywhere in the recipient text
  if (opts.expected.upiId && combinedText.includes(opts.expected.upiId)) {
    return { matched: true, explicitMismatch: false, displayPayee };
  }

  // Check if every significant word of the QR Payee Name appears in the receipt's payee text
  if (opts.expected.payeeName) {
    const expectedTokens = normalizeWords(opts.expected.payeeName)
      .split(' ')
      .filter((t) => t.length >= 3);
    if (expectedTokens.length > 0) {
      const receiptWordSet = new Set(combinedText.split(' ').filter(Boolean));
      const allMatched = expectedTokens.every(
        (tok) => receiptWordSet.has(tok) || combinedText.includes(tok)
      );
      if (allMatched) {
        return { matched: true, explicitMismatch: false, displayPayee };
      }
      // If a clearly different payee name is shown (at least 2 non-overlapping letters/words)
      if (opts.detectedPayeeName.trim().length >= 3 && !expectedTokens.some((tok) => combinedText.includes(tok))) {
        return { matched: false, explicitMismatch: true, displayPayee };
      }
    }
  }

  return { matched: false, explicitMismatch: false, displayPayee };
}

async function verifyPaymentScreenshot(opts: {
  buf: Buffer;
  mime: string;
  screenshotSha256: string;
  expectedAmountInr: number;
  existingItems: StoredPaymentRequest[];
  excludeId?: string;
}): Promise<PaymentVerificationResult> {
  const checkedAt = Date.now();
  const duplicateScreenshot = opts.existingItems.some(
    (p) =>
      p.id !== opts.excludeId &&
      p.status !== 'rejected' &&
      p.screenshotSha256 &&
      p.screenshotSha256 === opts.screenshotSha256
  );

  if (duplicateScreenshot) {
    return {
      checked: true,
      verdict: 'rejected',
      autoConfirmed: false,
      isPaymentReceipt: true,
      detectedStatus: 'unknown',
      detectedAmountInr: null,
      detectedUtr: null,
      detectedApp: null,
      detectedPayee: null,
      detectedDate: null,
      detectedTime: null,
      detectedDateText: null,
      receiptAgeMinutes: null,
      dateValid: false,
      payeeMatchesQr: false,
      looksEdited: false,
      duplicateUtr: false,
      duplicateScreenshot: true,
      confidence: 1,
      reason: 'Yeh payment screenshot pehle hi upload ho chuka hai. Kripya naya ₹100 payment screenshot upload karein.',
      checkedAt,
    };
  }

  if (!aiClient) {
    return {
      checked: false,
      verdict: 'unavailable',
      autoConfirmed: false,
      isPaymentReceipt: false,
      detectedStatus: 'unknown',
      detectedAmountInr: null,
      detectedUtr: null,
      detectedApp: null,
      detectedPayee: null,
      detectedDate: null,
      detectedTime: null,
      detectedDateText: null,
      receiptAgeMinutes: null,
      dateValid: false,
      payeeMatchesQr: false,
      looksEdited: false,
      duplicateUtr: false,
      duplicateScreenshot: false,
      confidence: 0,
      reason: 'Auto-verification service is not configured on this server.',
      checkedAt,
    };
  }

  const expectedQr = getExpectedQrPayee();
  const todayIst = getTodayIstDateStr(checkedAt);
  const nowTimeIst = getNowIstTimeStr(checkedAt);

  try {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const interactionPromise = aiClient.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction:
          'You are a fast, strict forensic auditor for Indian UPI payment receipts (PhonePe, GPay, Paytm, BHIM, bank UPI). Never guess digits, dates, or names. Set looksEdited=true if any text/font/color/overlay/alignment looks fake or edited. Set isPaymentReceipt=false for QR screens, home/balance screens, chats, or unrelated images.',
        input: [
          {
            type: 'image',
            mime_type: opts.mime,
            data: opts.buf.toString('base64'),
          },
          {
            type: 'text',
            text: `Fast audit: genuine completed UPI receipt >= ₹${opts.expectedAmountInr}? Current IST=${todayIst} ${nowTimeIst}. Receipts up to 30 days (1 month) old are valid; reject future dates. Expected QR payee: Name="${expectedQr.payeeName || 'unknown'}", UPI="${expectedQr.upiId || 'unknown'}". Return paymentDate strictly YYYY-MM-DD and paymentTime strictly 24-hour HH:MM (empty string if unreadable). Keep tamperingSigns and reason under 12 words.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isPaymentReceipt: { type: 'boolean' },
              paymentStatus: { type: 'string', enum: ['success', 'pending', 'failed', 'unknown'] },
              amountInr: { type: ['number', 'null'] },
              utr: { type: 'string' },
              appName: { type: 'string' },
              payeeName: { type: 'string' },
              payeeUpi: { type: 'string' },
              payeeRawText: { type: 'string' },
              paymentDate: { type: 'string' },
              paymentTime: { type: 'string' },
              paymentDateText: { type: 'string' },
              looksEdited: { type: 'boolean' },
              tamperingSigns: { type: 'string' },
              confidence: { type: 'number' },
              reason: { type: 'string' },
            },
            required: [
              'isPaymentReceipt',
              'paymentStatus',
              'amountInr',
              'utr',
              'appName',
              'payeeName',
              'payeeUpi',
              'payeeRawText',
              'paymentDate',
              'paymentTime',
              'paymentDateText',
              'looksEdited',
              'tamperingSigns',
              'confidence',
              'reason',
            ],
          },
        },
      },
      { signal: controller.signal }
    );

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Verification timed out after 1 minute'));
      }, VERIFY_TIMEOUT_MS);
    });

    const interaction = await Promise.race([interactionPromise, timeoutPromise]).finally(() => {
      if (timer) clearTimeout(timer);
    });

    const rawText = (interaction.output_text || '').trim();
    const parsed = JSON.parse(rawText) as {
      isPaymentReceipt?: boolean;
      paymentStatus?: string;
      amountInr?: number | null;
      utr?: string;
      appName?: string;
      payeeName?: string;
      payeeUpi?: string;
      payeeRawText?: string;
      paymentDate?: string;
      paymentTime?: string;
      paymentDateText?: string;
      looksEdited?: boolean;
      tamperingSigns?: string;
      confidence?: number;
      reason?: string;
    };

    const isPaymentReceipt = Boolean(parsed.isPaymentReceipt);
    const rawStatus = String(parsed.paymentStatus || 'unknown').toLowerCase();
    const detectedStatus: PaymentVerificationResult['detectedStatus'] =
      rawStatus === 'success' || rawStatus === 'pending' || rawStatus === 'failed'
        ? rawStatus
        : 'unknown';
    const detectedAmountInr =
      typeof parsed.amountInr === 'number' && Number.isFinite(parsed.amountInr)
        ? Math.round(parsed.amountInr * 100) / 100
        : null;
    const rawUtr = normalizeUtr(String(parsed.utr || ''));
    const detectedUtr = rawUtr && isValidUtr(rawUtr) ? rawUtr : null;
    const detectedApp = String(parsed.appName || '').trim().slice(0, 60) || null;
    const payeeName = String(parsed.payeeName || '').trim().slice(0, 100);
    const payeeUpi = String(parsed.payeeUpi || '').trim().slice(0, 100);
    const payeeRawText = String(parsed.payeeRawText || '').trim().slice(0, 120);
    const detectedDateRaw = String(parsed.paymentDate || '').trim();
    const detectedDate = /^\d{4}-\d{2}-\d{2}$/.test(detectedDateRaw) ? detectedDateRaw : null;
    const detectedTime = normalizeTimeHhMm(String(parsed.paymentTime || ''));
    const detectedDateText = String(parsed.paymentDateText || '').trim().slice(0, 80) || null;
    const looksEdited = Boolean(parsed.looksEdited);
    const tamperingSigns = String(parsed.tamperingSigns || '').trim().slice(0, 140);
    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.min(1, Math.max(0, parsed.confidence))
        : 0;

    const duplicateUtr = Boolean(
      detectedUtr &&
        opts.existingItems.some(
          (p) =>
            p.id !== opts.excludeId &&
            p.status !== 'rejected' &&
            p.utr &&
            normalizeUtr(p.utr) === detectedUtr
        )
    );

    const payeeCheck = checkPayeeAgainstQr({
      detectedPayeeName: payeeName,
      detectedPayeeUpi: payeeUpi,
      detectedPayeeRaw: payeeRawText,
      expected: expectedQr,
    });
    const detectedPayee = payeeCheck.displayPayee;
    const dateDiffDays = detectedDate ? getIstDaysDiff(detectedDate, todayIst) : null;
    const receiptAgeMinutes =
      detectedDate && detectedTime
        ? getIstReceiptAgeMinutes(detectedDate, detectedTime, checkedAt)
        : null;
    const isWithinOneMonth =
      dateDiffDays !== null && dateDiffDays >= 0 && dateDiffDays <= MAX_RECEIPT_AGE_DAYS;
    const isTimeNotFuture =
      receiptAgeMinutes === null || receiptAgeMinutes >= -MAX_CLOCK_SKEW_MINUTES;
    const isWithinExactWindow =
      receiptAgeMinutes === null || receiptAgeMinutes <= MAX_RECEIPT_AGE_MINUTES;
    const dateValid = isWithinOneMonth && isTimeNotFuture && isWithinExactWindow;

    const reasons: string[] = [];
    let verdict: PaymentVerificationResult['verdict'] = 'review';

    if (!isPaymentReceipt) {
      verdict = 'rejected';
      reasons.push('Yeh valid UPI payment receipt screenshot nahi hai.');
    } else if (looksEdited) {
      verdict = 'rejected';
      reasons.push(
        `Yeh screenshot banawati/edited lag raha hai${tamperingSigns ? ` (${tamperingSigns})` : ''}.`
      );
    } else if (detectedStatus === 'failed') {
      verdict = 'rejected';
      reasons.push('Payment status Failed dikh raha hai.');
    } else if (duplicateUtr) {
      verdict = 'rejected';
      reasons.push(`UTR ${detectedUtr} pehle hi kisi request me use ho chuka hai.`);
    } else if (detectedAmountInr !== null && detectedAmountInr < opts.expectedAmountInr) {
      verdict = 'rejected';
      reasons.push(`Paid amount ₹${detectedAmountInr} kam hai (kam se kam ₹${opts.expectedAmountInr} chahiye).`);
    } else if (payeeCheck.explicitMismatch) {
      verdict = 'rejected';
      reasons.push(
        `Payment diye gaye QR code (${expectedQr.payeeName || expectedQr.upiId}) par nahi hua hai (receipt me: ${detectedPayee || 'alag account'}).`
      );
    } else if (dateDiffDays !== null && dateDiffDays < 0) {
      verdict = 'rejected';
      reasons.push(`Screenshot ki date (${detectedDate}) future ki hai — valid receipt nahi hai.`);
    } else if (dateDiffDays !== null && dateDiffDays > MAX_RECEIPT_AGE_DAYS) {
      verdict = 'rejected';
      reasons.push(
        `Screenshot ki date (${detectedDate}) 1 mahine (${MAX_RECEIPT_AGE_DAYS} din) se purani hai (${dateDiffDays} din pehle). Pichhle 1 mahine ke andar ka ₹${opts.expectedAmountInr} payment screenshot upload karein.`
      );
    } else if (receiptAgeMinutes !== null && receiptAgeMinutes < -MAX_CLOCK_SKEW_MINUTES) {
      verdict = 'rejected';
      reasons.push(`Screenshot ka time (${detectedTime}) future ka dikh raha hai — valid receipt nahi hai.`);
    } else if (receiptAgeMinutes !== null && receiptAgeMinutes > MAX_RECEIPT_AGE_MINUTES) {
      verdict = 'rejected';
      reasons.push(
        `Screenshot ka payment time 1 mahine (${MAX_RECEIPT_AGE_DAYS} din) se purana hai (${formatAgeHindi(receiptAgeMinutes)} pehle). Pichhle 1 mahine ke andar ka ₹${opts.expectedAmountInr} payment screenshot upload karein.`
      );
    } else if (detectedStatus !== 'success') {
      verdict = 'review';
      reasons.push(`Transaction status "${detectedStatus}" hai (abhi complete nahi hua).`);
    } else if (detectedAmountInr === null) {
      verdict = 'review';
      reasons.push('Screenshot me payment amount clearly nahi dikh raha hai.');
    } else if (!detectedUtr) {
      verdict = 'review';
      reasons.push('Screenshot me valid UTR / Transaction ID clearly nahi dikh raha hai.');
    } else if (!payeeCheck.matched) {
      verdict = 'review';
      reasons.push(
        `Recipient diye gaye QR code (${expectedQr.payeeName || expectedQr.upiId}) se clearly match nahi hua.`
      );
    } else if (!detectedDate) {
      verdict = 'review';
      reasons.push(`Screenshot me payment date clearly nahi dikh rahi hai (pichhle ${MAX_RECEIPT_AGE_DAYS} din ke andar ki date zaroori hai).`);
    } else if (confidence < 0.85) {
      verdict = 'review';
      reasons.push('Screenshot ki clarity ya verification confidence kam hai — manual check zaroori hai.');
    } else {
      verdict = 'verified';
      reasons.push(
        `Verified ₹${detectedAmountInr} payment to ${expectedQr.payeeName || 'Owner QR'} on ${detectedDate}${detectedTime ? ` at ${detectedTime}` : ''}${detectedApp ? ` via ${detectedApp}` : ''} (Ref: ${detectedUtr}).`
      );
    }

    const aiReason = String(parsed.reason || '').trim().slice(0, 180);
    const reason = reasons.join(' ') || aiReason || 'Manual review recommended.';

    return {
      checked: true,
      verdict,
      autoConfirmed: verdict === 'verified',
      isPaymentReceipt,
      detectedStatus,
      detectedAmountInr,
      detectedUtr,
      detectedApp,
      detectedPayee,
      detectedDate,
      detectedTime,
      detectedDateText,
      receiptAgeMinutes,
      dateValid,
      payeeMatchesQr: payeeCheck.matched,
      looksEdited,
      duplicateUtr,
      duplicateScreenshot: false,
      confidence,
      reason,
      checkedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Verification check failed';
    return {
      checked: false,
      verdict: 'unavailable',
      autoConfirmed: false,
      isPaymentReceipt: false,
      detectedStatus: 'unknown',
      detectedAmountInr: null,
      detectedUtr: null,
      detectedApp: null,
      detectedPayee: null,
      detectedDate: null,
      detectedTime: null,
      detectedDateText: null,
      receiptAgeMinutes: null,
      dateValid: false,
      payeeMatchesQr: false,
      looksEdited: false,
      duplicateUtr: false,
      duplicateScreenshot: false,
      confidence: 0,
      reason: `Auto-check unavailable (${msg.slice(0, 100)}). Manual review needed.`,
      checkedAt,
    };
  }
}

function renderVerificationSummaryHtml(v?: PaymentVerificationResult): string {
  if (!v) return '';
  const bg =
    v.verdict === 'verified'
      ? '#14532d'
      : v.verdict === 'rejected'
        ? '#7f1d1d'
        : '#78350f';
  const border =
    v.verdict === 'verified'
      ? '#22c55e'
      : v.verdict === 'rejected'
        ? '#ef4444'
        : '#f59e0b';
  const label =
    v.verdict === 'verified'
      ? 'AUTO-VERIFIED & CONFIRMED'
      : v.verdict === 'rejected'
        ? 'AUTO-CHECK FLAGGED'
        : v.verdict === 'unavailable'
          ? 'MANUAL CHECK NEEDED'
          : 'NEEDS REVIEW';
  const bits: string[] = [];
  if (v.detectedAmountInr !== null) bits.push(`Amount: ₹${v.detectedAmountInr}`);
  if (v.detectedStatus !== 'unknown') bits.push(`Status: ${v.detectedStatus.toUpperCase()}`);
  if (v.detectedDate) bits.push(`Date: ${v.detectedDate}${v.detectedTime ? ` ${v.detectedTime}` : ''}`);
  if (v.detectedUtr) bits.push(`UTR: ${v.detectedUtr}`);
  if (v.detectedApp) bits.push(`App: ${v.detectedApp}`);
  bits.push(`QR Match: ${v.payeeMatchesQr ? 'YES' : 'NO'}`);
  return `<div style="margin-top:14px;padding:10px 12px;background:${bg};border:1px solid ${border};border-radius:6px;font-size:12px;color:#f8fafc;line-height:1.45;">
    <div style="font-weight:700;margin-bottom:3px;">${escapeHtml(label)}</div>
    <div>${escapeHtml(v.reason)}</div>
    ${bits.length > 0 ? `<div style="margin-top:4px;font-family:monospace;font-size:11px;color:#e2e8f0;">${escapeHtml(bits.join(' • '))}</div>` : ''}
  </div>`;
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
  const safeUtr = escapeHtml(reqItem.utr || '');
  const safeId = escapeHtml(reqItem.id);
  const safeUrl = escapeHtml(actionUrl);

  const screenshotPath = reqItem.screenshotFile ? resolveScreenshotPath(reqItem.screenshotFile) : null;
  const hasScreenshotFile = Boolean(screenshotPath && fs.existsSync(screenshotPath));
  const proofLabel = hasScreenshotFile
    ? 'Payment Screenshot Attached'
    : reqItem.utr
      ? `UTR ${reqItem.utr}`
      : 'Payment Proof';

  const screenshotBlock = hasScreenshotFile
    ? `<div style="margin-top:16px;padding:12px;background:#0f172a;border:1px solid #334155;border-radius:6px;text-align:center;">
         <div style="margin-bottom:8px;color:#94a3b8;font-size:11px;font-weight:bold;text-transform:uppercase;letter-spacing:0.5px;">Uploaded Payment Screenshot</div>
         <img src="cid:payment-screenshot" alt="Payment Screenshot" style="max-width:100%;max-height:460px;border-radius:4px;border:1px solid #475569;display:inline-block;" />
       </div>`
    : '';

  const isAutoApproved = reqItem.status === 'approved' && reqItem.decidedBy === 'auto-verify';
  const verificationBlock = renderVerificationSummaryHtml(reqItem.verification);

  const html = `
  <!doctype html>
  <html>
    <body style="margin:0;padding:24px;background:#0f172a;font-family:Arial,sans-serif;color:#e2e8f0;">
      <div style="max-width:560px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:8px;overflow:hidden;">
        <div style="padding:18px 22px;background:#0b1120;border-bottom:1px solid #334155;">
          <h2 style="margin:0;color:${isAutoApproved ? '#4ade80' : '#38bdf8'};font-size:18px;">DraftLine CAD — ${isAutoApproved ? 'Payment Auto-Confirmed' : 'Payment Verification Request'}</h2>
          <p style="margin:4px 0 0;color:#94a3b8;font-size:12px;">${isAutoApproved ? `A ₹${reqItem.amountInr} payment screenshot passed automatic verification and the user was unlocked.` : `A user uploaded a ₹${reqItem.amountInr} payment proof for approval.`}</p>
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
              <td style="padding:8px 0;color:#94a3b8;">Verification Proof</td>
              <td style="padding:8px 0;color:#fde047;font-weight:bold;">${hasScreenshotFile ? 'Screenshot Photo (see below)' : safeUtr || 'Screenshot'}</td>
            </tr>
            ${
              safeUtr
                ? `<tr>
                     <td style="padding:8px 0;color:#94a3b8;">UTR / Ref No.</td>
                     <td style="padding:8px 0;font-family:monospace;font-size:14px;color:#fde047;font-weight:bold;">${safeUtr}</td>
                   </tr>`
                : ''
            }
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">Request ID</td>
              <td style="padding:8px 0;font-family:monospace;font-size:12px;">${safeId}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#94a3b8;">Submitted At</td>
              <td style="padding:8px 0;font-size:12px;">${escapeHtml(timeStr)}</td>
            </tr>
          </table>
          ${verificationBlock}
          ${screenshotBlock}
          <div style="margin-top:22px;text-align:center;">
            <a href="${safeUrl}" style="display:inline-block;padding:13px 28px;background:${isAutoApproved ? '#0284c7' : '#16a34a'};color:#ffffff;text-decoration:none;font-weight:bold;border-radius:6px;font-size:15px;">
              ${isAutoApproved ? 'Review Payment Details' : 'Confirm Payment & Open Website'}
            </a>
          </div>
          <p style="margin:16px 0 0;color:#94a3b8;font-size:11px;line-height:1.5;text-align:center;">
            ${
              isAutoApproved
                ? `Please verify ₹${reqItem.amountInr} in your UPI/bank app. If money did not arrive, open the link above to revoke/reject access.`
                : `Verify ₹${reqItem.amountInr} in your UPI/bank app, then click <strong>Confirm Payment</strong> above. Once confirmed, DraftLine CAD unlocks automatically for <strong>${safeEmail}</strong> for ${PAYMENT_VALIDITY_DAYS} days.`
            }
          </p>
        </div>
      </div>
    </body>
  </html>`;

  const text = [
    `DraftLine CAD - ${isAutoApproved ? 'Payment Auto-Confirmed' : 'Payment Verification Request'}`,
    `User: ${reqItem.userName} (${reqItem.userEmail})`,
    `Amount: INR ${reqItem.amountInr}`,
    `Proof: ${proofLabel}`,
    ...(reqItem.verification?.reason ? [`Check: ${reqItem.verification.reason}`] : []),
    `Request ID: ${reqItem.id}`,
    ``,
    `Open this link to Review / Confirm / Reject:`,
    actionUrl,
  ].join('\n');

  const attachments =
    hasScreenshotFile && screenshotPath
      ? [
          {
            filename: reqItem.screenshotName || `${reqItem.id}.${path.extname(screenshotPath).replace('.', '') || 'png'}`,
            path: screenshotPath,
            contentType: reqItem.screenshotMime || 'image/png',
            cid: 'payment-screenshot',
          },
        ]
      : undefined;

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
      subject: isAutoApproved
        ? `[DraftLine CAD] Auto-Confirmed ₹${reqItem.amountInr} Payment — ${reqItem.userName} (${proofLabel})`
        : `[DraftLine CAD] Confirm ₹${reqItem.amountInr} Payment — ${reqItem.userName} (${proofLabel})`,
      text,
      html,
      attachments,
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
    utr: item.utr || '',
    proofType: item.proofType || (item.screenshotFile ? 'screenshot' : 'utr'),
    hasScreenshot: Boolean(item.screenshotFile),
    screenshotName: item.screenshotName || null,
    status: item.status,
    emailSent: item.emailSent,
    createdAt: item.createdAt,
    decidedAt: item.decidedAt,
    expiresAt,
    isExpired,
    daysRemaining: getDaysRemaining(expiresAt, now),
    decidedBy: item.decidedBy,
    verification: item.verification ?? null,
  };
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const access = getAdminAccessInfo(req);
  if (access.mode === 'claimed' && !access.isOwnerDevice) {
    res.status(403).json({ error: "This Owner Panel is permanently locked to the owner's device only." });
    return;
  }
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

  // Lightweight capability probe so static hosts (e.g. Netlify) fall back to pure client-side Blob download
  app.head('/api/pdf/download', (_req: Request, res: Response) => {
    res.setHeader('x-draftline-pdf', '1');
    res.sendStatus(204);
  });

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

  // Submit payment screenshot (or optional legacy UTR) for ₹100 verification — route-scoped 8mb JSON limit
  app.post(
    '/api/payments/submit',
    express.json({ limit: '12mb' }),
    async (req: Request, res: Response) => {
      const userId = String(req.body?.userId || '').trim().slice(0, 80);
      const userName = String(req.body?.userName || '').trim().slice(0, 80);
      const userEmail = String(req.body?.userEmail || '').trim().toLowerCase();
      const rawScreenshot = String(req.body?.screenshotDataUrl || '').trim();
      const rawScreenshotName = String(req.body?.screenshotName || '').trim();
      const rawUtr = String(req.body?.utr || '').trim();
      const utr = rawUtr ? normalizeUtr(rawUtr) : '';

      if (!userId || !userName || !isValidEmail(userEmail)) {
        res.status(400).json({ error: 'Valid account details are required.' });
        return;
      }

      const initialItems = readPayments();
      const now = Date.now();

      // If user already has an active (non-expired 30-day) payment, let them right in
      const existingApproved = initialItems
        .filter((p) => p.userEmail === userEmail && isPaymentActive(p, now))
        .sort((a, b) => (getPaymentExpiry(b) || 0) - (getPaymentExpiry(a) || 0))[0];
      if (existingApproved) {
        const expiresAt = getPaymentExpiry(existingApproved);
        res.json({
          alreadyApproved: true,
          status: 'approved',
          requestId: existingApproved.id,
          utr: existingApproved.utr || null,
          approvedAt: existingApproved.decidedAt || existingApproved.createdAt,
          expiresAt,
          daysRemaining: getDaysRemaining(expiresAt, now),
          validityDays: PAYMENT_VALIDITY_DAYS,
          emailSent: false,
          smtpConfigured: isSmtpConfigured(),
        });
        return;
      }

      let parsedImg: { buf: Buffer; ext: 'png' | 'jpg' | 'webp'; mime: string } | null = null;
      if (rawScreenshot) {
        parsedImg = parseScreenshotDataUrl(rawScreenshot);
        if (!parsedImg) {
          res.status(400).json({
            error: 'Please upload a valid PNG, JPG, or WEBP payment screenshot (max 4 MB).',
          });
          return;
        }
      } else if (!utr || !isValidUtr(utr)) {
        res.status(400).json({
          error: `Please upload your ₹${PAYMENT_AMOUNT_INR} payment screenshot photo.`,
        });
        return;
      }

      if (utr) {
        const duplicate = initialItems.find((p) => p.utr === utr && p.status !== 'rejected');
        if (duplicate) {
          res.status(409).json({
            error:
              duplicate.userEmail === userEmail
                ? duplicate.status === 'approved'
                  ? 'This payment proof was already used for a previous 30-day cycle.'
                  : 'This payment proof is already submitted and waiting for confirmation.'
                : 'This UTR number has already been used for another verification request.',
          });
          return;
        }
      }

      const requestId = `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const pollToken = crypto.randomBytes(24).toString('hex');
      const actionToken = crypto.randomBytes(32).toString('hex');

      let screenshotFile: string | undefined;
      let screenshotMime: string | undefined;
      let screenshotName: string | undefined;
      let screenshotSha256: string | undefined;
      if (parsedImg) {
        ensureScreenshotsDir();
        const fileName = `${requestId}.${parsedImg.ext}`;
        const fullPath = resolveScreenshotPath(fileName);
        if (!fullPath) {
          res.status(500).json({ error: 'Could not save screenshot.' });
          return;
        }
        // Always save uploaded screenshot internally (protected inside data/screenshots/)
        fs.writeFileSync(fullPath, parsedImg.buf);
        screenshotFile = fileName;
        screenshotMime = parsedImg.mime;
        screenshotSha256 = crypto.createHash('sha256').update(parsedImg.buf).digest('hex');
        const safeBase =
          rawScreenshotName
            .replace(/\.[a-z0-9]+$/i, '')
            .replace(/[^a-z0-9_-]+/gi, '_')
            .slice(0, 48) || 'payment_screenshot';
        screenshotName = `${safeBase}.${parsedImg.ext}`;
      }

      // Run strict forensic verification (authenticity, QR payee, IST date, amount, duplicate hash & UTR)
      let verification: PaymentVerificationResult | undefined;
      if (parsedImg && screenshotSha256) {
        verification = await verifyPaymentScreenshot({
          buf: parsedImg.buf,
          mime: parsedImg.mime,
          screenshotSha256,
          expectedAmountInr: PAYMENT_AMOUNT_INR,
          existingItems: initialItems,
        });
      }

      // Re-read latest items right before writing to avoid overwriting concurrent updates
      const latestItems = readPayments();
      const verifiedUtr = verification?.detectedUtr || '';
      if (
        verification &&
        verifiedUtr &&
        latestItems.some((p) => p.status !== 'rejected' && p.utr && normalizeUtr(p.utr) === verifiedUtr)
      ) {
        verification = {
          ...verification,
          verdict: 'rejected',
          autoConfirmed: false,
          duplicateUtr: true,
          reason: `UTR ${verifiedUtr} pehle hi kisi request me use ho chuka hai.`,
        };
      }

      const autoApproved = Boolean(verification?.autoConfirmed && verification.verdict === 'verified');
      const autoRejected = Boolean(verification && verification.verdict === 'rejected');
      const submitTime = Date.now();
      const decidedAt = autoApproved || autoRejected ? submitTime : undefined;
      const expiresAt = autoApproved && decidedAt ? decidedAt + PAYMENT_VALIDITY_MS : undefined;

      const newItem: StoredPaymentRequest = {
        id: requestId,
        userId,
        userName,
        userEmail,
        amountInr: PAYMENT_AMOUNT_INR,
        utr: utr || verifiedUtr || undefined,
        proofType: parsedImg ? 'screenshot' : 'utr',
        screenshotFile,
        screenshotMime,
        screenshotName,
        screenshotSha256,
        status: autoApproved ? 'approved' : autoRejected ? 'rejected' : 'pending',
        pollTokenHash: hashTokenPlain(pollToken),
        actionTokenHash: hashTokenPlain(actionToken),
        emailSent: false,
        createdAt: submitTime,
        decidedAt,
        expiresAt,
        decidedBy: autoApproved || autoRejected ? 'auto-verify' : undefined,
        verification,
      };

      const finalItems = readPayments();
      finalItems.push(newItem);
      writePayments(finalItems);

      const smtpReady = isSmtpConfigured();

      res.status(201).json({
        requestId: newItem.id,
        pollToken,
        status: newItem.status,
        autoApproved,
        utr: newItem.utr || '',
        proofType: newItem.proofType,
        hasScreenshot: Boolean(newItem.screenshotFile),
        screenshotName: newItem.screenshotName || null,
        amountInr: newItem.amountInr,
        notifyEmail: ADMIN_NOTIFY_EMAIL,
        approvedAt: newItem.decidedAt ?? null,
        expiresAt: newItem.expiresAt ?? null,
        daysRemaining: getDaysRemaining(newItem.expiresAt ?? null),
        validityDays: PAYMENT_VALIDITY_DAYS,
        emailSent: smtpReady && !autoRejected,
        smtpConfigured: smtpReady,
        verification: newItem.verification ?? null,
      });

      // Send notification email in the background so user verification finishes well within 10 seconds
      if (!autoRejected && smtpReady) {
        const baseUrl = resolveAppBaseUrl(req);
        const itemSnapshot = { ...newItem };
        void sendPaymentEmail(itemSnapshot, actionToken, baseUrl)
          .then((mailResult) => {
            const current = readPayments();
            const idx = current.findIndex((p) => p.id === itemSnapshot.id);
            if (idx === -1) return;
            current[idx] = {
              ...current[idx],
              emailSent: mailResult.sent,
              ...(mailResult.error ? { emailError: mailResult.error } : {}),
            };
            writePayments(current);
          })
          .catch(() => {
            // Non-blocking background notification
          });
      }
    }
  );

  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '16kb' }));

  // Public health check & safe config summary (no secrets)
  app.get('/api/payments/config', (_req, res) => {
    const qrPayee = getExpectedQrPayee();
    res.json({
      amountInr: PAYMENT_AMOUNT_INR,
      validityDays: PAYMENT_VALIDITY_DAYS,
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      smtpConfigured: isSmtpConfigured(),
      qrImageUrl: QR_IMAGE_REL_URL,
      qrPayeeName: qrPayee.payeeName || null,
      maxReceiptAgeDays: MAX_RECEIPT_AGE_DAYS,
      maxReceiptAgeHours: MAX_RECEIPT_AGE_HOURS,
      todayOnly: false,
    });
  });

  // Check if a logged-in email currently has active access (verified owner free token OR approved 30-day payment)
  app.get('/api/payments/check-access', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    const now = Date.now();
    // Free lifetime bypass is strictly allowed ONLY for rkpc2040@gmail.com with a valid server-issued owner Bearer token
    if (email === OWNER_FREE_EMAIL && isValidOwnerBearer(req)) {
      res.json({
        approved: true,
        lifetimeFree: true,
        expired: false,
        rejected: false,
        hasRecord: true,
        utr: null,
        proofType: 'owner',
        hasScreenshot: false,
        approvedAt: now,
        expiresAt: null,
        daysRemaining: 36500,
        validityDays: PAYMENT_VALIDITY_DAYS,
        hasPending: false,
        pendingRequestId: null,
      });
      return;
    }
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
    const utr = latestApproved?.utr || null;
    const proofType = latestApproved?.proofType || (latestApproved?.screenshotFile ? 'screenshot' : latestApproved ? 'utr' : null);
    res.json({
      approved,
      lifetimeFree: false,
      expired,
      rejected,
      hasRecord,
      utr,
      proofType,
      hasScreenshot: Boolean(latestApproved?.screenshotFile),
      approvedAt,
      expiresAt,
      daysRemaining: approved ? getDaysRemaining(expiresAt, now) : 0,
      validityDays: PAYMENT_VALIDITY_DAYS,
      hasPending: Boolean(latestPending),
      pendingRequestId: latestPending?.id ?? null,
    });
  });

  // Serve screenshot securely for the email confirmation landing page (requires valid actionToken)
  app.get('/api/payments/screenshot', (req, res) => {
    const token = String(req.query.token || '').trim();
    if (!token) {
      res.status(400).send('Missing token');
      return;
    }
    const tokenHash = hashTokenPlain(token);
    const items = readPayments();
    const item = items.find((p) => safeEqualHex(tokenHash, p.actionTokenHash));
    if (!item || !item.screenshotFile) {
      res.status(404).send('Screenshot not found');
      return;
    }
    const fullPath = resolveScreenshotPath(item.screenshotFile);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).send('Screenshot file missing');
      return;
    }
    res.setHeader('Content-Type', item.screenshotMime || 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fullPath);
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
      utr: item.utr || null,
      proofType: item.proofType || (item.screenshotFile ? 'screenshot' : 'utr'),
      hasScreenshot: Boolean(item.screenshotFile),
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

    const screenshotPreviewHtml = item.screenshotFile
      ? `<div style="margin-top:14px;padding:10px;background:#0f172a;border:1px solid #334155;border-radius:6px;text-align:center;">
           <div style="margin-bottom:6px;color:#94a3b8;font-size:11px;font-weight:600;">Payment Screenshot</div>
           <img src="/api/payments/screenshot?token=${encodeURIComponent(token)}" alt="Payment Screenshot" style="max-width:100%;max-height:380px;border-radius:4px;border:1px solid #475569;" />
         </div>`
      : '';

    const detailsHtml = `
      <table style="width:100%;border-collapse:collapse;font-size:13px;background:#0f172a;border:1px solid #334155;border-radius:6px;">
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">User</td><td style="padding:9px 12px;font-weight:600;border-bottom:1px solid #1e293b;">${escapeHtml(item.userName)}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">Email</td><td style="padding:9px 12px;border-bottom:1px solid #1e293b;">${escapeHtml(item.userEmail)}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">Amount</td><td style="padding:9px 12px;color:#4ade80;font-weight:700;border-bottom:1px solid #1e293b;">₹${item.amountInr}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;border-bottom:1px solid #1e293b;">Proof</td><td style="padding:9px 12px;color:#fde047;font-weight:700;border-bottom:1px solid #1e293b;">${item.utr ? escapeHtml(item.utr) : item.screenshotFile ? 'Screenshot Photo' : '—'}</td></tr>
        <tr><td style="padding:9px 12px;color:#94a3b8;">Request ID</td><td style="padding:9px 12px;font-family:monospace;font-size:12px;">${escapeHtml(item.id)}</td></tr>
      </table>${renderVerificationSummaryHtml(item.verification)}${screenshotPreviewHtml}`;

    if (item.status === 'approved') {
      res.send(
        renderActionPage({
          title: item.decidedBy === 'auto-verify' ? 'Payment Auto-Confirmed' : 'Payment Already Confirmed',
          subtitle: `${item.userEmail} already has active access to DraftLine CAD.`,
          badgeColor: '#16a34a',
          badgeText: item.decidedBy === 'auto-verify' ? 'AUTO-CONFIRMED' : 'CONFIRMED',
          detailsHtml,
          formHtml: `
            <a href="/" style="display:block;margin-top:16px;padding:12px;text-align:center;border-radius:6px;background:#16a34a;color:#fff;text-decoration:none;font-size:14px;font-weight:700;">Open DraftLine CAD Website</a>
            <form method="POST" action="/api/payments/decide" style="margin-top:10px;">
              <input type="hidden" name="token" value="${escapeHtml(token)}" />
              <button type="submit" name="decision" value="rejected" style="width:100%;padding:10px;border:1px solid #ef4444;border-radius:6px;background:transparent;color:#fca5a5;font-size:12.5px;font-weight:600;cursor:pointer;">Revoke / Reject if Payment Did Not Arrive</button>
            </form>`,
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
              <button type="submit" style="width:100%;padding:12px;border:none;border-radius:6px;background:#16a34a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;">Confirm Payment &amp; Open Website</button>
            </form>`,
        })
      );
      return;
    }

    res.send(
      renderActionPage({
        title: `Confirm ₹${item.amountInr} Payment`,
        subtitle: `Check the uploaded payment screenshot and verify ₹${item.amountInr} in your UPI / bank app before confirming.`,
        badgeColor: '#0284c7',
        badgeText: 'PENDING REVIEW',
        detailsHtml,
        formHtml: `
          <form method="POST" action="/api/payments/decide" style="margin-top:16px;display:flex;gap:10px;">
            <input type="hidden" name="token" value="${escapeHtml(token)}" />
            <button type="submit" name="decision" value="approved" style="flex:1;padding:12px;border:none;border-radius:6px;background:#16a34a;color:#fff;font-size:14px;font-weight:700;cursor:pointer;">Confirm Payment &amp; Unlock</button>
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
        <tr><td style="padding:9px 12px;color:#94a3b8;${expiresAt ? 'border-bottom:1px solid #1e293b;' : ''}">Proof</td><td style="padding:9px 12px;color:#fde047;font-weight:700;${expiresAt ? 'border-bottom:1px solid #1e293b;' : ''}">${updated.screenshotFile ? 'Screenshot Photo' : escapeHtml(updated.utr || '—')}</td></tr>
        ${expiresAt ? `<tr><td style="padding:9px 12px;color:#94a3b8;">Valid For</td><td style="padding:9px 12px;color:#38bdf8;font-weight:600;">${PAYMENT_VALIDITY_DAYS} Days (until ${escapeHtml(validUntilStr)})</td></tr>` : ''}
      </table>`;

    res.send(
      renderActionPage({
        title: decision === 'approved' ? 'Payment Confirmed!' : 'Payment Rejected',
        subtitle:
          decision === 'approved'
            ? `Done! ${updated.userEmail}'s DraftLine CAD access is active for ${PAYMENT_VALIDITY_DAYS} days (until ${validUntilStr}).`
            : `${updated.userEmail} has been asked to upload a valid payment screenshot again.`,
        badgeColor: decision === 'approved' ? '#16a34a' : '#dc2626',
        badgeText: decision === 'approved' ? `UNLOCKED · ${PAYMENT_VALIDITY_DAYS} DAYS` : 'REJECTED',
        detailsHtml,
        formHtml:
          decision === 'approved'
            ? `<a href="/" style="display:block;margin-top:16px;padding:12px;text-align:center;border-radius:6px;background:#16a34a;color:#fff;text-decoration:none;font-size:14px;font-weight:700;">Open DraftLine CAD Website</a>`
            : undefined,
      })
    );
  });

  // Owner free-access login status (tells UI whether password is set via env, claimed once, or unclaimed)
  app.get('/api/auth/owner-state', (_req, res) => {
    res.json({
      email: OWNER_FREE_EMAIL,
      mode: getOwnerAuthMode(),
    });
  });

  // One-time first-run setup for owner free-access password (locks itself permanently once claimed or if env var is set)
  app.post('/api/auth/owner-setup', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (email !== OWNER_FREE_EMAIL) {
      res.status(403).json({ error: 'Free owner access is restricted to the owner email only.' });
      return;
    }
    if (getOwnerAuthMode() !== 'unclaimed') {
      res.status(409).json({ error: 'Owner password is already configured. Please login.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Choose a password between 6 and 128 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const { hash, salt } = hashPasscode(password);
    writeOwnerConfig({ passcodeHash: hash, salt, claimedAt: Date.now() });
    const ownerToken = createOwnerSessionToken();
    res.status(201).json({
      ok: true,
      ownerToken,
      approved: true,
      lifetimeFree: true,
      user: {
        id: 'usr_owner_rkpc',
        name: 'Owner',
        email: OWNER_FREE_EMAIL,
        createdAt: Date.now(),
      },
    });
  });

  // Server-verified owner free login (only rkpc2040@gmail.com with verified password bypasses payment gate)
  app.post('/api/auth/owner-login', (req, res) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    if (!checkOwnerRateLimit(ip)) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes and try again.' });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (email !== OWNER_FREE_EMAIL) {
      res.status(403).json({ error: 'Free owner login is only available for the owner email.' });
      return;
    }

    const mode = getOwnerAuthMode();
    if (mode === 'unclaimed') {
      res.status(409).json({
        needsSetup: true,
        error: 'First-time owner setup required. Confirm your password below to lock it for free access.',
      });
      return;
    }

    if (!password || !verifyOwnerPassword(password)) {
      recordOwnerLoginFailure(ip);
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    clearOwnerLoginFailures(ip);
    const ownerToken = createOwnerSessionToken();
    res.json({
      ok: true,
      ownerToken,
      approved: true,
      lifetimeFree: true,
      user: {
        id: 'usr_owner_rkpc',
        name: 'Owner',
        email: OWNER_FREE_EMAIL,
        createdAt: Date.now(),
      },
    });
  });

  app.post('/api/auth/owner-logout', (req, res) => {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match) {
      ownerSessions.delete(hashToken(match[1].trim()));
    }
    res.json({ ok: true });
  });

  // Admin panel status (tells UI whether panel is unclaimed, env-overridden, or locked to the owner's device)
  app.get('/api/admin/state', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const access = getAdminAccessInfo(req);
    if (!access.canOpenPanel) {
      res.json({
        mode: 'claimed',
        isOwnerDevice: false,
        canOpenPanel: false,
      });
      return;
    }
    res.json({
      mode: access.mode,
      isOwnerDevice: access.isOwnerDevice,
      canOpenPanel: true,
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      smtpConfigured: isSmtpConfigured(),
    });
  });

  // One-time first-run admin passcode setup (locks itself permanently to this owner's device once claimed)
  app.post('/api/admin/claim', (req, res) => {
    if (!isAdminOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-origin admin setup request rejected.' });
      return;
    }
    if (getAdminAuthMode() !== 'unclaimed') {
      res.status(409).json({ error: 'Owner panel is already claimed and locked.' });
      return;
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Choose an admin passcode between 6 and 128 characters.' });
      return;
    }
    const { hash, salt } = hashPasscode(passcode);
    const rawDeviceKey = crypto.randomBytes(32).toString('hex');
    writeAdminConfig({
      passcodeHash: hash,
      salt,
      claimedAt: Date.now(),
      deviceKeyHash: hashTokenPlain(rawDeviceKey),
    });
    setOwnerDeviceCookie(res, rawDeviceKey);

    const rawToken = crypto.randomBytes(32).toString('hex');
    adminSessions.set(hashToken(rawToken), {
      createdAt: Date.now(),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.status(201).json({ token: rawToken, isOwnerDevice: true, canOpenPanel: true });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!isAdminOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-origin admin login request rejected.' });
      return;
    }
    const ipKey = getClientIpKey(req);
    const now = Date.now();
    const record = adminLoginAttempts.get(ipKey);
    if (record && record.resetAt > now && record.count >= ADMIN_LOGIN_MAX_FAILURES) {
      res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
      return;
    }

    const mode = getAdminAuthMode();
    if (mode === 'unclaimed') {
      res.status(409).json({ error: 'No admin passcode configured yet. Set one up first.' });
      return;
    }
    if (mode === 'claimed' && !isOwnerDeviceCookieValid(req, readAdminConfig())) {
      res.status(403).json({ error: "This Owner Panel is permanently locked to the owner's device only." });
      return;
    }
    const passcode = String(req.body?.passcode || '').trim();
    if (!passcode || !verifyPasscode(passcode)) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      adminLoginAttempts.set(ipKey, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + ADMIN_LOGIN_WINDOW_MS,
      });
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }
    adminLoginAttempts.delete(ipKey);
    const rawToken = crypto.randomBytes(32).toString('hex');
    adminSessions.set(hashToken(rawToken), {
      createdAt: Date.now(),
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token: rawToken, isOwnerDevice: true, canOpenPanel: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    if (!isAdminOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-origin admin logout request rejected.' });
      return;
    }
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
      amountInr: PAYMENT_AMOUNT_INR,
      autoVerifyEnabled: Boolean(aiClient),
      expectedPayeeUpi: EXPECTED_PAYEE_UPI || null,
      notifyEmail: ADMIN_NOTIFY_EMAIL,
      smtpConfigured: isSmtpConfigured(),
    });
  });

  // Verify a single payment screenshot from Owner Panel and auto-confirm if valid
  app.post('/api/admin/payments/:id/verify', requireAdminAuth, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const items = readPayments();
    const target = items.find((p) => p.id === id);
    if (!target) {
      res.status(404).json({ error: 'Payment request not found.' });
      return;
    }
    if (!target.screenshotFile) {
      res.status(400).json({ error: 'No screenshot photo is attached to this payment request.' });
      return;
    }
    const fullPath = resolveScreenshotPath(target.screenshotFile);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Screenshot file is missing on server.' });
      return;
    }
    const buf = fs.readFileSync(fullPath);
    const screenshotSha256 =
      target.screenshotSha256 || crypto.createHash('sha256').update(buf).digest('hex');
    const verification = await verifyPaymentScreenshot({
      buf,
      mime: target.screenshotMime || 'image/jpeg',
      screenshotSha256,
      expectedAmountInr: target.amountInr || PAYMENT_AMOUNT_INR,
      existingItems: items,
      excludeId: target.id,
    });

    const latestItems = readPayments();
    const idx = latestItems.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment request not found.' });
      return;
    }

    const cur = latestItems[idx];
    const verifiedUtr = verification.detectedUtr || '';
    const dupCheck = Boolean(
      verifiedUtr &&
        latestItems.some(
          (p) => p.id !== cur.id && p.status !== 'rejected' && p.utr && normalizeUtr(p.utr) === verifiedUtr
        )
    );
    const finalVerification: PaymentVerificationResult = dupCheck
      ? {
          ...verification,
          verdict: 'rejected',
          autoConfirmed: false,
          duplicateUtr: true,
          reason: `UTR ${verifiedUtr} was already used in an earlier request.`,
        }
      : verification;

    const shouldApprove = finalVerification.autoConfirmed && finalVerification.verdict === 'verified';
    const now = Date.now();
    latestItems[idx] = {
      ...cur,
      utr: cur.utr || verifiedUtr || undefined,
      verification: finalVerification,
      ...(shouldApprove
        ? {
            status: 'approved' as PaymentStatus,
            decidedAt: now,
            expiresAt: now + PAYMENT_VALIDITY_MS,
            decidedBy: 'auto-verify',
          }
        : {}),
    };
    writePayments(latestItems);

    res.json({
      payment: sanitizePaymentForAdmin(latestItems[idx]),
      autoConfirmed: shouldApprove,
      verification: finalVerification,
    });
  });

  // Verify all pending payment screenshots in Owner Panel and auto-confirm valid ones
  app.post('/api/admin/payments/verify-all', requireAdminAuth, async (_req, res) => {
    const initial = readPayments();
    const pendingWithPhoto = initial.filter((p) => p.status === 'pending' && p.screenshotFile);
    let checked = 0;
    let autoConfirmed = 0;
    let needsReview = 0;

    for (const target of pendingWithPhoto) {
      const fullPath = target.screenshotFile ? resolveScreenshotPath(target.screenshotFile) : null;
      if (!fullPath || !fs.existsSync(fullPath)) continue;
      checked++;
      const buf = fs.readFileSync(fullPath);
      const screenshotSha256 =
        target.screenshotSha256 || crypto.createHash('sha256').update(buf).digest('hex');
      const latestBefore = readPayments();
      const verification = await verifyPaymentScreenshot({
        buf,
        mime: target.screenshotMime || 'image/jpeg',
        screenshotSha256,
        expectedAmountInr: target.amountInr || PAYMENT_AMOUNT_INR,
        existingItems: latestBefore,
        excludeId: target.id,
      });

      const latest = readPayments();
      const idx = latest.findIndex((p) => p.id === target.id);
      if (idx === -1 || latest[idx].status !== 'pending') continue;
      const cur = latest[idx];
      const verifiedUtr = verification.detectedUtr || '';
      const dupCheck = Boolean(
        verifiedUtr &&
          latest.some(
            (p) => p.id !== cur.id && p.status !== 'rejected' && p.utr && normalizeUtr(p.utr) === verifiedUtr
          )
      );
      const finalVerification: PaymentVerificationResult = dupCheck
        ? {
            ...verification,
            verdict: 'rejected',
            autoConfirmed: false,
            duplicateUtr: true,
            reason: `UTR ${verifiedUtr} was already used in an earlier request.`,
          }
        : verification;

      const shouldApprove = finalVerification.autoConfirmed && finalVerification.verdict === 'verified';
      const now = Date.now();
      latest[idx] = {
        ...cur,
        utr: cur.utr || verifiedUtr || undefined,
        verification: finalVerification,
        ...(shouldApprove
          ? {
              status: 'approved' as PaymentStatus,
              decidedAt: now,
              expiresAt: now + PAYMENT_VALIDITY_MS,
              decidedBy: 'auto-verify',
            }
          : {}),
      };
      writePayments(latest);
      if (shouldApprove) autoConfirmed++;
      else needsReview++;
    }

    const updatedList = readPayments()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(sanitizePaymentForAdmin);
    res.json({ checked, autoConfirmed, needsReview, payments: updatedList });
  });

  app.get('/api/admin/payments/:id/screenshot', requireAdminAuth, (req, res) => {
    const id = String(req.params.id || '').trim();
    const items = readPayments();
    const item = items.find((p) => p.id === id);
    if (!item || !item.screenshotFile) {
      res.status(404).send('Screenshot not found');
      return;
    }
    const fullPath = resolveScreenshotPath(item.screenshotFile);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).send('Screenshot file missing');
      return;
    }
    res.setHeader('Content-Type', item.screenshotMime || 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(fullPath);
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

  // Ensure /api/* errors (e.g. oversized payload or malformed JSON) always return JSON
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const apiErr = err as { type?: string; status?: number; statusCode?: number; message?: string };
    if (apiErr.type === 'entity.too.large' || apiErr.status === 413 || apiErr.statusCode === 413) {
      res.status(413).json({
        error: 'Screenshot photo size limit se bada hai. Kripya chhota ya clear screenshot select karein.',
      });
      return;
    }
    if (err instanceof SyntaxError && (apiErr.status === 400 || apiErr.type === 'entity.parse.failed')) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    const code =
      typeof apiErr.status === 'number' && apiErr.status >= 400 && apiErr.status < 600
        ? apiErr.status
        : typeof apiErr.statusCode === 'number' && apiErr.statusCode >= 400 && apiErr.statusCode < 600
          ? apiErr.statusCode
          : 500;
    res.status(code).json({
      error: code >= 500 ? 'Internal server error. Please try again.' : apiErr.message || 'Request error.',
    });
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
