import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { getGoogleAccessToken } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  try {
    const token = await getGoogleAccessToken(user.id);
    const q = req.nextUrl.searchParams.get('q')?.slice(0, 200);
    const params = new URLSearchParams({ pageSize: '30', orderBy: 'modifiedTime desc', fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)' });
    if (q) params.set('q', `name contains '${q.replace(/['\\]/g, '')}' and trashed = false`);
    else params.set('q', 'trashed = false');
    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) return NextResponse.json({ error: result.error?.message || 'Drive request failed.' }, { status: response.status });
    return NextResponse.json({ files: result.files ?? [] }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Drive request failed.' }, { status: 400 });
  }
}
