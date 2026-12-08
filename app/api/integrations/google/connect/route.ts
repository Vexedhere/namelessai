import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { googleAuthorizationUrl, signGoogleState } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in before connecting Google.' }, { status: 401 });
  try {
    return NextResponse.json({ url: googleAuthorizationUrl(signGoogleState(user.id)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Google OAuth is not configured.' }, { status: 503 });
  }
}
