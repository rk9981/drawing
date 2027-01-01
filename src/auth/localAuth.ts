export interface LocalUser {
  id: string;
  name: string;
  email: string;
  createdAt: number;
}

interface StoredAccount extends LocalUser {
  saltHex: string;
  hashHex: string;
  iterations: number;
}

export const OWNER_FREE_EMAIL = 'rkpc2040@gmail.com';
const ACCOUNTS_KEY = 'draftline_cad_accounts_v1';
const SESSION_KEY = 'draftline_cad_session_v1';
const BASE_DOC_KEY = 'draftline_cad_doc_v2';
const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePasswordHash(
  password: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function readAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is StoredAccount =>
        a &&
        typeof a.id === 'string' &&
        typeof a.name === 'string' &&
        typeof a.email === 'string' &&
        typeof a.saltHex === 'string' &&
        typeof a.hashHex === 'string' &&
        typeof a.iterations === 'number'
    );
  } catch {
    return [];
  }
}

function saveAccounts(accounts: StoredAccount[]) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function toPublicUser(a: StoredAccount): LocalUser {
  return {
    id: a.id,
    name: a.name,
    email: a.email,
    createdAt: a.createdAt,
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function generateId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `usr_${bytesToHex(bytes)}`;
}

export function getActiveLocalUser(): LocalUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.name === 'string' &&
      typeof parsed.email === 'string' &&
      typeof parsed.createdAt === 'number'
    ) {
      return {
        id: parsed.id,
        name: parsed.name,
        email: parsed.email,
        createdAt: parsed.createdAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getUserDocStorageKey(user: LocalUser | null): string {
  if (!user) return BASE_DOC_KEY;
  return `${BASE_DOC_KEY}_${user.id}`;
}

export function hasLocalAccounts(): boolean {
  return readAccounts().length > 0;
}

export async function registerLocalAccount(params: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<{ ok: true; user: LocalUser } | { ok: false; error: string }> {
  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!name || name.length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (name.length > 60) {
    return { ok: false, error: 'Name must be 60 characters or fewer.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (email === OWNER_FREE_EMAIL) {
    return {
      ok: false,
      error: 'This email is reserved for the owner account. Please use the Login tab.',
    };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }
  if (password !== params.confirmPassword) {
    return { ok: false, error: 'Passwords do not match.' };
  }

  const accounts = readAccounts();
  if (accounts.some((a) => a.email === email)) {
    return { ok: false, error: 'An account with this email already exists. Please login.' };
  }

  if (!globalThis.crypto?.subtle) {
    return { ok: false, error: 'Secure password hashing is unavailable in this browser.' };
  }

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const hashHex = await derivePasswordHash(password, salt, PBKDF2_ITERATIONS);

  const account: StoredAccount = {
    id: generateId(),
    name,
    email,
    createdAt: Date.now(),
    saltHex: bytesToHex(salt),
    hashHex,
    iterations: PBKDF2_ITERATIONS,
  };

  saveAccounts([...accounts, account]);
  const publicUser = toPublicUser(account);
  localStorage.setItem(SESSION_KEY, JSON.stringify(publicUser));
  return { ok: true, user: publicUser };
}

export async function loginLocalAccount(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; user: LocalUser } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  if (!globalThis.crypto?.subtle) {
    return { ok: false, error: 'Secure password verification is unavailable in this browser.' };
  }

  const accounts = readAccounts();
  const found = accounts.find((a) => a.email === email);
  if (!found) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const salt = hexToBytes(found.saltHex);
  const candidateHash = await derivePasswordHash(password, salt, found.iterations);
  if (!timingSafeEqualHex(candidateHash, found.hashHex)) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const publicUser = toPublicUser(found);
  localStorage.setItem(SESSION_KEY, JSON.stringify(publicUser));
  return { ok: true, user: publicUser };
}

export function logoutLocalAccount() {
  localStorage.removeItem(SESSION_KEY);
}
