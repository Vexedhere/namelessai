import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase, encryptToken, exchangeGoogleCode, verifyGoogleState } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
  const fail = (reason: string) => NextResponse.redirect(new URL(`/?plugin_error=${encodeURIComponent(reason)}#settings`, origin));
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  if (!code || !state || req.nextUrl.searchParams.get('error')) return fail('Google authorization was cancelled or incomplete.');
  try {
    const userId = verifyGoogleState(state);
    const tokens = await exchangeGoogleCode(code);
    const access = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: 'no-store' });
    const identity = access.ok ? await access.json() : {};
    const admin = adminSupabase();
    const existing = await admin.from('user_integrations').select('refresh_token_enc').eq('user_id', userId).eq('provider', 'google').maybeSingle();
    const refreshTokenEnc = tokens.refresh_token ? encryptToken(tokens.refresh_token) : existing.data?.refresh_token_enc;
    if (!refreshTokenEnc) throw new Error('Google did not return a refresh token. Revoke NamelessAI access in your Google account and try connecting again.');
    const { error } = await admin.from('user_integrations').upsert({
      user_id: userId,
      provider: 'google',
      account_email: typeof identity.email === 'string' ? identity.email : null,
      access_token_enc: encryptToken(tokens.access_token),
      refresh_token_enc: refreshTokenEnc,
      expires_at: new Date(Date.now() + Number(tokens.expires_in || 3600) * 1000).toISOString(),
      scopes: tokens.scope?.split(' ') || [],
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,provider' });
    if (error) throw error;
    return NextResponse.redirect(new URL('/?plugin_connected=google#settings', origin));
  } catch (error) {
    console.error('Google OAuth callback failed:', error);
    return fail(error instanceof Error ? error.message : 'Could not finish Google connection.');
  }
}
