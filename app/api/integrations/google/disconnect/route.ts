import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { adminSupabase } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const { error } = await adminSupabase().from('user_integrations').delete().eq('user_id', user.id).eq('provider', 'google');
  if (error) return NextResponse.json({ error: 'Could not disconnect Google.' }, { status: 500 });
  return NextResponse.json({ disconnected: true });
}
