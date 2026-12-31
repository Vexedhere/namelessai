import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { createUserSupabaseClient } from './supabaseData.ts';

export interface VerifiedUser { uid: string; email: string; displayName: string; emailVerified: boolean; accessToken: string; }
export interface AuthedRequest extends Request { verifiedUser?: VerifiedUser; isIncognito?: boolean; }

const tokenCache = new Map<string, { user: Omit<VerifiedUser, 'accessToken'>; expiresAt: number }>();

export async function verifySupabaseAccessToken(token: string): Promise<Omit<VerifiedUser, 'accessToken'> | null> {
  if (!token || token.length > 8192) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) return cached.user;
  try {
    const { data, error } = await createUserSupabaseClient(token).auth.getUser(token);
    if (error || !data.user) return null;
    const user = {
      uid: data.user.id, email: data.user.email || '',
      displayName: String(data.user.user_metadata?.full_name || data.user.user_metadata?.name || data.user.email || 'User'),
      emailVerified: Boolean(data.user.email_confirmed_at),
    };
    tokenCache.set(hash, { user, expiresAt: Date.now() + 30000 });
    if (tokenCache.size > 500) for (const [key, value] of tokenCache.entries()) if (value.expiresAt <= Date.now()) tokenCache.delete(key);
    return user;
  } catch { return null; }
}

export function extractBearerToken(value?: string): string | null {
  if (!value) return null;
  const match = /^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/.exec(value.trim());
  return match ? match[1] : null;
}

export async function optionalAuthMiddleware(req: AuthedRequest, _res: Response, next: NextFunction) {
  req.isIncognito = req.headers['x-nameless-incognito'] === 'true';
  const token = extractBearerToken(req.headers.authorization);
  if (token) {
    const user = await verifySupabaseAccessToken(token);
    if (user) req.verifiedUser = { ...user, accessToken: token };
  }
  next();
}

export async function requireAuthMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  req.isIncognito = req.headers['x-nameless-incognito'] === 'true';
  const token = extractBearerToken(req.headers.authorization);
  if (!token) { res.status(401).json({ error: 'Authentication required. Sign in with Google to access your workspace.' }); return; }
  const user = await verifySupabaseAccessToken(token);
  if (!user) { res.status(401).json({ error: 'Your Supabase session could not be verified or has expired. Please sign in again.' }); return; }
  req.verifiedUser = { ...user, accessToken: token };
  next();
}

export function rejectIfIncognitoWrite(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.headers['x-nameless-incognito'] === 'true') { res.status(403).json({ error: 'Persistent storage writes are disabled while Incognito Mode is active.' }); return; }
  next();
}

interface RateBucket { timestamps: number[]; }
export function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const buckets = new Map<string, RateBucket>();
  return (req: Request, res: Response, next: NextFunction) => {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim()) || req.socket.remoteAddress || 'unknown';
    const key = `${options.label}:${ip}`;
    const now = Date.now(), cutoff = now - options.windowMs;
    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter(t => t > cutoff);
    if (bucket.timestamps.length >= options.maxRequests) {
      const retry = Math.ceil((bucket.timestamps[0] + options.windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retry)));
      res.status(429).json({ error: `Rate limit exceeded for ${options.label}. Please retry in ${Math.max(1, retry)}s.` });
      return;
    }
    bucket.timestamps.push(now); buckets.set(key, bucket);
    if (buckets.size > 2000) for (const [k, v] of buckets.entries()) if (v.timestamps.every(t => t <= cutoff)) buckets.delete(k);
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
  const cleaned = name.replace(/[\r\n\0/\\:*?"<>|]/g, '').replace(/\.\.+/g, '.').trim().slice(0, 120);
  return cleaned || fallback;
}
export function isSafeId(id: string): boolean { return /^[a-zA-Z0-9_-]{1,80}$/.test(id); }
export const ALLOWED_UPLOAD_MIMES = new Set(['application/pdf','text/plain','text/markdown','text/csv','application/json','image/png','image/jpeg','image/webp']);
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@<>(),;:"[\\]\\]+@[^\s@<>(),;:"[\\]\\]+\.[^\s@<>(),;:"[\\]\\]{2,}$/.test(email.trim());
}
