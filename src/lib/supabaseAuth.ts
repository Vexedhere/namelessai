import { createClient, type Session, type User } from '@supabase/supabase-js';
import type { AuthUserProfile } from '../types';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
if (!url || !key) console.warn('Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder-key', {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
});

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
] as const;

let cachedGoogleAccessToken: string | null = null;

function mapUser(user: User): AuthUserProfile {
  return {
    uid: user.id,
    email: user.email || '',
    displayName: String(user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'Workspace User'),
    photoURL: (user.user_metadata?.avatar_url || user.user_metadata?.picture || null) as string | null,
  };
}

function publish(session: Session | null, callback: (state: { user: AuthUserProfile | null; googleConnected: boolean }) => void) {
  cachedGoogleAccessToken = session?.provider_token || null;
  callback({ user: session?.user ? mapUser(session.user) : null, googleConnected: Boolean(cachedGoogleAccessToken) });
}

export function initAuth(callback: (state: { user: AuthUserProfile | null; googleConnected: boolean }) => void): () => void {
  let active = true;
  void supabase.auth.getSession().then(({ data }) => { if (active) publish(data.session, callback); });
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    if (active) publish(session, callback);
  });
  return () => { active = false; subscription.unsubscribe(); };
}

export async function googleSignIn(): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      scopes: WORKSPACE_SCOPES.join(' '),
      queryParams: { access_type: 'offline', prompt: 'consent select_account' },
    },
  });
  if (error) throw error;
}

export function disconnectGooglePlugins() { cachedGoogleAccessToken = null; }
export function getGoogleAccessToken() { return cachedGoogleAccessToken; }

export async function getSupabaseAccessToken(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  return error ? null : data.session?.access_token || null;
}

export async function logout(): Promise<void> {
  cachedGoogleAccessToken = null;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
