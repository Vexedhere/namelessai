import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { adminSupabase } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ connected: false }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const { data } = await adminSupabase().from('user_integrations').select('account_email,scopes,updated_at').eq('user_id', user.id).eq('provider', 'google').maybeSingle();
  return NextResponse.json({ connected: !!data, accountEmail: data?.account_email ?? null, scopes: data?.scopes ?? [], updatedAt: data?.updated_at ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
