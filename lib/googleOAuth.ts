import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}
export function googleRedirectUri() {
  return process.env.GOOGLE_REDIRECT_URI?.trim() || `${required('NEXT_PUBLIC_SITE_URL').replace(/\/$/, '')}/api/integrations/google/callback`;
}
function encryptionKey() {
  const key = Buffer.from(required('INTEGRATION_TOKEN_ENCRYPTION_KEY'), 'hex');
  if (key.length !== 32) throw new Error('INTEGRATION_TOKEN_ENCRYPTION_KEY must be 64 hex characters (32 bytes).');
  return key;
}
export function encryptToken(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((v) => v.toString('base64url')).join('.');
}
export function decryptToken(value: string) {
  const [iv, tag, encrypted] = value.split('.').map((v) => Buffer.from(v, 'base64url'));
  if (!iv || !tag || !encrypted) throw new Error('Invalid encrypted integration token.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
function stateSecret() {
  return required('INTEGRATION_STATE_SECRET');
}
export function signGoogleState(userId: string) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + 10 * 60 * 1000, nonce: randomBytes(16).toString('hex') })).toString('base64url');
  const signature = createHmac('sha256', stateSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
export function verifyGoogleState(state: string) {
  const [payload, signature] = state.split('.');
  if (!payload || !signature) throw new Error('Invalid OAuth state.');
  const expected = createHmac('sha256', stateSecret()).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Invalid OAuth state signature.');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
  if (!data.sub || !data.exp || data.exp < Date.now()) throw new Error('OAuth session expired. Please connect again.');
  return data.sub;
}
export function googleAuthorizationUrl(state: string) {
  const url = new URL(GOOGLE_AUTH);
  url.searchParams.set('client_id', required('GOOGLE_CLIENT_ID'));
  url.searchParams.set('redirect_uri', googleRedirectUri());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', SCOPES.join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  return url.toString();
}
export async function exchangeGoogleCode(code: string) {
  const response = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: required('GOOGLE_CLIENT_ID'),
      client_secret: required('GOOGLE_CLIENT_SECRET'),
      redirect_uri: googleRedirectUri(),
      grant_type: 'authorization_code',
    }),
    cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error(data.error_description || data.error || 'Google token exchange failed.');
  return data as { access_token: string; refresh_token?: string; expires_in: number; scope?: string; token_type: string; id_token?: string };
}
export function adminSupabase() {
  return createClient(required('NEXT_PUBLIC_SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export async function getGoogleAccessToken(userId: string) {
  const admin = adminSupabase();
  const { data, error } = await admin.from('user_integrations').select('*').eq('user_id', userId).eq('provider', 'google').maybeSingle();
  if (error || !data) throw new Error('Google is not connected. Connect Google in Settings → Plugins first.');
  if (Date.parse(data.expires_at) > Date.now() + 60_000) return decryptToken(data.access_token_enc);
  const refreshToken = decryptToken(data.refresh_token_enc);
  const response = await fetch(GOOGLE_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: required('GOOGLE_CLIENT_ID'),
      client_secret: required('GOOGLE_CLIENT_SECRET'),
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    cache: 'no-store',
  });
  const refreshed = await response.json();
  if (!response.ok || !refreshed.access_token) throw new Error('Google authorization expired. Disconnect and reconnect your account.');
  await admin.from('user_integrations').update({
    access_token_enc: encryptToken(refreshed.access_token),
    expires_at: new Date(Date.now() + Number(refreshed.expires_in || 3600) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('user_id', userId).eq('provider', 'google');
  return refreshed.access_token as string;
}
