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

export async function POST(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  try {
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a file to upload.' }, { status: 400 });
    if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: 'Files must be 10 MB or smaller.' }, { status: 413 });
    const name = (form.get('name')?.toString() || file.name).replace(/[\\/\\r\\n]/g, '_').slice(0, 180);
    const token = await getGoogleAccessToken(user.id);
    const metadata = { name, mimeType: file.type || 'application/octet-stream' };
    const boundary = 'nameless_' + crypto.randomUUID().replace(/-/g, '');
    const bytes = Buffer.from(await file.arrayBuffer());
    const prefix = Buffer.from('--' + boundary + '\\r\\nContent-Type: application/json; charset=UTF-8\\r\\n\\r\\n' + JSON.stringify(metadata) + '\\r\\n--' + boundary + '\\r\\nContent-Type: ' + metadata.mimeType + '\\r\\n\\r\\n');
    const suffix = Buffer.from('\\r\\n--' + boundary + '--');
    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'multipart/related; boundary=' + boundary },
      body: Buffer.concat([prefix, bytes, suffix]),
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) return NextResponse.json({ error: result.error?.message || 'Drive upload failed.' }, { status: response.status });
    return NextResponse.json({ uploaded: true, file: result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Drive upload failed.' }, { status: 400 });
  }
}
