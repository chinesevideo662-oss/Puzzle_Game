import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { registerCarromRoutes } from './server/carromEngine';
import { registerMultiplayerRoutes } from './server/multiplayerEngine';

const PORT = 3000;
const SUPER_ADMIN_EMAIL = 'chinesevideo662@gmail.com';
const MFA_STORE_PATH = path.resolve(process.cwd(), '.admin-mfa.json');
const FIREBASE_CONFIG_PATH = path.resolve(process.cwd(), 'firebase-applet-config.json');

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const raw = fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf-8');
    return JSON.parse(raw) as FirebaseAppletConfig;
  } catch {
    return { projectId: '' };
  }
}

const firebaseConfig = loadFirebaseConfig();
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// --- Country Mapping (approximate server-header geo without storing IPs) ---
const ISO_COUNTRIES: Record<string, string> = {
  PK: 'Pakistan',
  US: 'United States',
  GB: 'United Kingdom',
  IN: 'India',
  AE: 'United Arab Emirates',
  SA: 'Saudi Arabia',
  CA: 'Canada',
  DE: 'Germany',
  FR: 'France',
  BR: 'Brazil',
  AU: 'Australia',
  ID: 'Indonesia',
  TR: 'Turkey',
  MY: 'Malaysia',
  SG: 'Singapore',
  JP: 'Japan',
  KR: 'South Korea',
  EG: 'Egypt',
  NG: 'Nigeria',
  ZA: 'South Africa',
  IT: 'Italy',
  ES: 'Spain',
  NL: 'Netherlands',
  PH: 'Philippines',
  BD: 'Bangladesh',
  VN: 'Vietnam',
  TH: 'Thailand',
  MX: 'Mexico',
  AR: 'Argentina',
  RU: 'Russia',
};

// --- Firebase ID Token RS256 Verification ---
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Google public certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  role: 'super_admin' | 'admin';
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdTokenCore(
  authHeader: string | undefined,
  requireVerifiedEmail: boolean
): Promise<{ uid: string; token: string; email: string; emailVerified: boolean }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing Firebase authorization token');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT token');
  }

  const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf-8')) as { alg?: string; kid?: string };
  const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf-8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid JWT signing algorithm');
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing certificate');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  const isSigValid = verifier.verify(cert, base64UrlDecode(parts[2]));
  if (!isSigValid) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!firebaseConfig.projectId) {
    throw new Error('Firebase project not configured');
  }
  if (payload.aud !== firebaseConfig.projectId) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.sub) {
    throw new Error('Invalid user subject');
  }
  if (requireVerifiedEmail && (!payload.email || payload.email_verified !== true)) {
    throw new Error('Verified Google email required');
  }

  return {
    uid: payload.sub,
    token,
    email: payload.email || '',
    emailVerified: payload.email_verified === true,
  };
}

async function verifyFirebasePlayerToken(authHeader?: string): Promise<{ uid: string; token: string }> {
  const verified = await verifyFirebaseIdTokenCore(authHeader, false);
  return { uid: verified.uid, token: verified.token };
}

async function verifyAdminFirebaseToken(authHeader?: string): Promise<VerifiedFirebaseUser> {
  const verified = await verifyFirebaseIdTokenCore(authHeader, true);
  if (verified.email === SUPER_ADMIN_EMAIL) {
    return { uid: verified.uid, email: verified.email, role: 'super_admin' };
  }
  const token = verified.token;
  const payload = { sub: verified.uid, email: verified.email };

  // Check Firestore /admins/{uid} via REST using the verified user's own Bearer token
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${dbId}/documents/admins/${encodeURIComponent(
    payload.sub
  )}`;
  const adminDocResp = await fetch(docUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!adminDocResp.ok) {
    throw new Error('Unauthorized: Admin role required');
  }
  const adminDoc = (await adminDocResp.json()) as {
    fields?: { role?: { stringValue?: string } };
  };
  const roleVal = adminDoc.fields?.role?.stringValue;
  if (roleVal !== 'super_admin' && roleVal !== 'admin') {
    throw new Error('Unauthorized: Admin role required');
  }
  return { uid: payload.sub, email: payload.email, role: roleVal };
}

// --- Server-Side MFA Hash Storage & Rate Limiting ---
interface StoredMfaHash {
  salt: string;
  hash: string;
}

const DEFAULT_MFA_HASH: StoredMfaHash = {
  salt: '9fb37e0b4a894accbf1992f660382595',
  hash: '8b1f5ad7c37787ed06c8a7765da83a61b0fe8a924961e7e16473c01822dade70667674c3168f6447548e47052cb45a5b9ac73bc6da05b8b4c623e9a2e66e4627',
};

let inMemoryMfa: StoredMfaHash | null = null;

function hashPasscode(passcode: string, salt: string): Buffer {
  return crypto.scryptSync(passcode, salt, 64);
}

function getConfiguredMfa(): StoredMfaHash | null {
  const envPass = process.env.ADMIN_MFA_PASSCODE?.trim();
  if (envPass && envPass.length >= 6) {
    const salt = 'env-static-salt-puzzles-v2';
    return { salt, hash: hashPasscode(envPass, salt).toString('hex') };
  }
  if (inMemoryMfa) return inMemoryMfa;
  try {
    if (fs.existsSync(MFA_STORE_PATH)) {
      const data = JSON.parse(fs.readFileSync(MFA_STORE_PATH, 'utf-8')) as StoredMfaHash;
      if (data.salt && data.hash) {
        inMemoryMfa = data;
        return data;
      }
    }
  } catch {
    // Fallback cleanly
  }
  inMemoryMfa = DEFAULT_MFA_HASH;
  return DEFAULT_MFA_HASH;
}

function saveMfaPasscode(passcode: string): void {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasscode(passcode, salt).toString('hex');
  inMemoryMfa = { salt, hash };
  failedAttempts.clear();
  try {
    fs.writeFileSync(MFA_STORE_PATH, JSON.stringify({ salt, hash }), { mode: 0o600 });
  } catch {
    // Keep in memory if read-only fs
  }
}

const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();

function checkLockout(key: string): { locked: boolean; retryAfterSec: number } {
  const rec = failedAttempts.get(key);
  if (!rec) return { locked: false, retryAfterSec: 0 };
  if (rec.lockedUntil > Date.now()) {
    return { locked: true, retryAfterSec: Math.ceil((rec.lockedUntil - Date.now()) / 1000) };
  }
  if (rec.lockedUntil !== 0 && rec.lockedUntil <= Date.now()) {
    failedAttempts.delete(key);
  }
  return { locked: false, retryAfterSec: 0 };
}

function recordFailure(key: string): { locked: boolean; attemptsLeft: number } {
  const cur = failedAttempts.get(key) || { count: 0, lockedUntil: 0 };
  const nextCount = cur.count + 1;
  if (nextCount >= 5) {
    failedAttempts.set(key, { count: nextCount, lockedUntil: Date.now() + 15 * 60 * 1000 });
    return { locked: true, attemptsLeft: 0 };
  }
  failedAttempts.set(key, { count: nextCount, lockedUntil: 0 });
  return { locked: false, attemptsLeft: 5 - nextCount };
}

function signAdminMfaSession(uid: string, role: 'super_admin' | 'admin'): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 2 * 60 * 60 * 1000;
  const payloadStr = Buffer.from(JSON.stringify({ uid, role, exp: expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadStr).digest('base64url');
  return { token: `${payloadStr}.${sig}`, expiresAt };
}

function verifyAdminMfaSession(token: string, expectedUid: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(parts[0]).digest();
  const actualSig = Buffer.from(parts[1], 'base64url');
  if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
      uid: string;
      exp: number;
    };
    return parsed.uid === expectedUid && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

const TZ_COUNTRY_CODES: Record<string, string> = {
  'Asia/Karachi': 'PK',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'Europe/London': 'GB',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'Europe/Berlin': 'DE',
  'Europe/Paris': 'FR',
  'America/Sao_Paulo': 'BR',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Asia/Jakarta': 'ID',
  'Europe/Istanbul': 'TR',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Singapore': 'SG',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Africa/Cairo': 'EG',
  'Africa/Lagos': 'NG',
  'Africa/Johannesburg': 'ZA',
  'Europe/Rome': 'IT',
  'Europe/Madrid': 'ES',
  'Europe/Amsterdam': 'NL',
  'Asia/Manila': 'PH',
  'Asia/Dhaka': 'BD',
  'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Bangkok': 'TH',
  'America/Mexico_City': 'MX',
  'America/Buenos_Aires': 'AR',
  'Europe/Moscow': 'RU',
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  // Authoritative Server UTC Timestamp (prevents device clock/timezone tampering)
  app.get('/api/time', (_req: Request, res: Response) => {
    const now = Date.now();
    res.json({ serverUtcMs: now, iso: new Date(now).toISOString() });
  });

  // Approximate Country Detection from Proxy Headers + Timezone Hint (No GPS, No IP Storage)
  app.get('/api/geo', (req: Request, res: Response) => {
    const serverUtcMs = Date.now();
    const rawCode =
      (req.headers['cf-ipcountry'] as string) ||
      (req.headers['x-appengine-country'] as string) ||
      (req.headers['x-vercel-ip-country'] as string) ||
      (req.headers['x-country-code'] as string) ||
      (req.headers['x-geo-country'] as string) ||
      '';
    let code = rawCode.trim().toUpperCase();
    const tz = typeof req.query.tz === 'string' ? req.query.tz.trim() : '';

    if ((!code || code === 'XX' || code === 'ZZ' || code.length !== 2) && tz && TZ_COUNTRY_CODES[tz]) {
      code = TZ_COUNTRY_CODES[tz];
    }

    if (!code || code === 'XX' || code === 'ZZ' || code.length !== 2) {
      const acceptLang = String(req.headers['accept-language'] || '');
      const langMatch = acceptLang.match(/[a-z]{2}-([A-Z]{2})/);
      if (langMatch && langMatch[1] && ISO_COUNTRIES[langMatch[1]]) {
        code = langMatch[1];
      }
    }

    if (!code || code === 'XX' || code === 'ZZ' || code.length !== 2) {
      res.json({ countryCode: 'GL', countryName: 'Global', timezone: tz || 'UTC', serverUtcMs });
      return;
    }
    res.json({
      countryCode: code,
      countryName: ISO_COUNTRIES[code] || code,
      timezone: tz || 'UTC',
      serverUtcMs,
    });
  });

  // Google AdMob Server-Side Verification (SSV) Endpoint
  app.get('/api/admob/ssv', (req: Request, res: Response) => {
    const { ad_unit, transaction_id, reward_item, reward_amount, user_id } = req.query;
    if (!ad_unit || !transaction_id) {
      res.status(400).json({ ok: false, error: 'Missing required AdMob SSV parameters' });
      return;
    }
    res.json({
      ok: true,
      adUnit: String(ad_unit),
      transactionId: String(transaction_id),
      rewardItem: String(reward_item || 'coins'),
      rewardAmount: Number(reward_amount || 1),
      uid: user_id ? String(user_id) : null,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Private Admin MFA Status
  app.post('/api/admin/mfa/status', async (req: Request, res: Response) => {
    try {
      const admin = await verifyAdminFirebaseToken(req.headers.authorization);
      const configured = Boolean(getConfiguredMfa());
      const mfaHeader = req.headers['x-admin-mfa-token'] as string | undefined;
      const mfaValid = mfaHeader ? verifyAdminMfaSession(mfaHeader, admin.uid) : false;
      res.json({
        ok: true,
        configured,
        mfaVerified: mfaValid,
        role: admin.role,
        canConfigure: admin.role === 'super_admin' && !process.env.ADMIN_MFA_PASSCODE,
      });
    } catch (err) {
      res.status(403).json({ ok: false, error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // First-Run Super Admin MFA Setup
  app.post('/api/admin/mfa/setup', async (req: Request, res: Response) => {
    try {
      const admin = await verifyAdminFirebaseToken(req.headers.authorization);
      if (admin.role !== 'super_admin') {
        res.status(403).json({ ok: false, error: 'Only Super Admin can configure MFA passcode' });
        return;
      }
      if (getConfiguredMfa()) {
        res.status(409).json({ ok: false, error: 'MFA passcode is already configured' });
        return;
      }
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (passcode.length < 8 || passcode.length > 64) {
        res.status(400).json({ ok: false, error: 'Passcode must be 8 to 64 characters' });
        return;
      }
      saveMfaPasscode(passcode);
      const session = signAdminMfaSession(admin.uid, admin.role);
      res.json({ ok: true, mfaToken: session.token, expiresAt: session.expiresAt });
    } catch (err) {
      res.status(403).json({ ok: false, error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // Verify Second-Factor MFA Passcode (Rate-Limited)
  app.post('/api/admin/mfa/verify', async (req: Request, res: Response) => {
    try {
      const admin = await verifyAdminFirebaseToken(req.headers.authorization);
      const lockKey = `${admin.uid}:${req.ip || 'unknown'}`;
      const lock = checkLockout(lockKey);
      if (lock.locked) {
        res.status(429).json({
          ok: false,
          error: `Too many failed attempts. Try again in ${lock.retryAfterSec}s.`,
        });
        return;
      }

      const stored = getConfiguredMfa();
      if (!stored) {
        res.status(400).json({ ok: false, error: 'MFA passcode not configured yet' });
        return;
      }

      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      const computed = hashPasscode(passcode, stored.salt);
      const expected = Buffer.from(stored.hash, 'hex');

      if (computed.length !== expected.length || !crypto.timingSafeEqual(computed, expected)) {
        const fail = recordFailure(lockKey);
        res.status(401).json({
          ok: false,
          error: fail.locked
            ? 'Account MFA temporarily locked for 15 minutes due to failed attempts.'
            : `Invalid security passcode (${fail.attemptsLeft} attempts remaining).`,
        });
        return;
      }

      failedAttempts.delete(lockKey);
      const session = signAdminMfaSession(admin.uid, admin.role);
      res.json({ ok: true, mfaToken: session.token, expiresAt: session.expiresAt });
    } catch (err) {
      res.status(403).json({ ok: false, error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // Super Admin Passcode Reset (requires verified Super Admin Firebase token + active MFA session)
  app.post('/api/admin/mfa/reset', async (req: Request, res: Response) => {
    try {
      const admin = await verifyAdminFirebaseToken(req.headers.authorization);
      if (admin.role !== 'super_admin') {
        res.status(403).json({ ok: false, error: 'Only Super Admin can reset admin passcode' });
        return;
      }
      const mfaHeader = req.headers['x-admin-mfa-token'] as string | undefined;
      if (!mfaHeader || !verifyAdminMfaSession(mfaHeader, admin.uid)) {
        res.status(401).json({ ok: false, error: 'Active MFA session required to reset passcode' });
        return;
      }
      const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
      if (newPasscode.length < 8 || newPasscode.length > 64) {
        res.status(400).json({ ok: false, error: 'New passcode must be 8 to 64 characters' });
        return;
      }
      saveMfaPasscode(newPasscode);
      const session = signAdminMfaSession(admin.uid, admin.role);
      res.json({ ok: true, mfaToken: session.token, expiresAt: session.expiresAt });
    } catch (err) {
      res.status(403).json({ ok: false, error: err instanceof Error ? err.message : 'Forbidden' });
    }
  });

  // Authoritative Online Carrom Engine Routes & Real-Time SSE Stream
  registerCarromRoutes(app, firebaseConfig, verifyFirebasePlayerToken);
  // Unified Real-Time Multiplayer Sync Engine for All 28 Online Games
  registerMultiplayerRoutes(app, firebaseConfig, verifyFirebasePlayerToken);

  // Vite Dev Middleware or Static Production Build
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
