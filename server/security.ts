import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

export interface VerifiedUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

export interface AuthedRequest extends Request {
  verifiedUser?: VerifiedUser;
  isIncognito?: boolean;
}

interface FirebaseClientConfig {
  apiKey: string;
  projectId: string;
}

let cachedFirebaseConfig: FirebaseClientConfig | null = null;

function loadFirebaseConfig(): FirebaseClientConfig | null {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseClientConfig;
    if (raw.apiKey && raw.projectId) {
      cachedFirebaseConfig = raw;
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}

interface CachedVerification {
  user: VerifiedUser;
  expiresAt: number;
}

const tokenCache = new Map<string, CachedVerification>();
const CACHE_TTL_MS = 60_000;

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser | null> {
  if (!idToken || idToken.length > 4096) return null;

  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = tokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  const config = loadFirebaseConfig();
  if (!config) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
      }>;
    };

    const acct = data.users?.[0];
    if (!acct?.localId || !/^[a-zA-Z0-9_-]{4,128}$/.test(acct.localId)) {
      return null;
    }

    const user: VerifiedUser = {
      uid: acct.localId,
      email: acct.email || '',
      displayName: acct.displayName || acct.email || 'User',
      emailVerified: Boolean(acct.emailVerified),
    };

    tokenCache.set(tokenHash, {
      user,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    // Keep cache bounded
    if (tokenCache.size > 500) {
      const now = Date.now();
      for (const [k, v] of tokenCache.entries()) {
        if (v.expiresAt <= now) tokenCache.delete(k);
      }
    }

    return user;
  } catch {
    return null;
  }
}

export function extractBearerToken(headerValue?: string): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/.exec(headerValue.trim());
  return match ? match[1] : null;
}

export async function optionalAuthMiddleware(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
) {
  req.isIncognito = req.headers['x-nameless-incognito'] === 'true';
  const token = extractBearerToken(req.headers.authorization);
  if (token) {
    const user = await verifyFirebaseIdToken(token);
    if (user) {
      req.verifiedUser = user;
    }
  }
  next();
}

export async function requireAuthMiddleware(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  req.isIncognito = req.headers['x-nameless-incognito'] === 'true';
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Sign in with Google to access persistent account storage.',
    });
    return;
  }
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({
      error: 'Your session token could not be verified or has expired. Please sign in again.',
    });
    return;
  }
  req.verifiedUser = user;
  next();
}

export function rejectIfIncognitoWrite(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.headers['x-nameless-incognito'] === 'true') {
    res.status(403).json({
      error: 'Persistent storage writes are disabled while Incognito Mode is active.',
    });
    return;
  }
  next();
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim()) ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${options.label}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const retryAfterSec = Math.ceil((bucket.timestamps[0] + options.windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      res.status(429).json({
        error: `Rate limit exceeded for ${options.label}. Please retry in ${Math.max(1, retryAfterSec)}s.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);

    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.timestamps.every((t) => t <= cutoff)) buckets.delete(k);
      }
    }

    next();
  };
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
}

export function sanitizeFilename(name: string, fallback = 'document'): string {
  const cleaned = name
    .replace(/[\r\n\0/\\:*?"<>|]/g, '')
    .replace(/\.\.+/g, '.')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export function isSafeId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

export const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\]{2,}$/.test(
    email.trim()
  );
}
