import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { getGoogleAccessToken } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, { params }: { params: { fileId: string } }) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  const fileId = params.fileId;
  if (!/^[a-zA-Z0-9_-]{5,200}$/.test(fileId)) return NextResponse.json({ error: 'Invalid Drive file ID.' }, { status: 400 });
  try {
    const token = await getGoogleAccessToken(user.id);
    const metaResponse = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?fields=id,name,mimeType', {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
    });
    const meta = await metaResponse.json();
    if (!metaResponse.ok) return NextResponse.json({ error: meta.error?.message || 'Could not access this Drive file.' }, { status: metaResponse.status });
    const isGoogleDoc = typeof meta.mimeType === 'string' && meta.mimeType.startsWith('application/vnd.google-apps.');
    const exportMime = req.nextUrl.searchParams.get('mimeType') || 'application/pdf';
    const url = isGoogleDoc
      ? 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '/export?mimeType=' + encodeURIComponent(exportMime)
      : 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media';
    const fileResponse = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
    if (!fileResponse.ok || !fileResponse.body) return NextResponse.json({ error: 'Could not download this Drive file.' }, { status: fileResponse.status || 502 });
    const safeName = String(meta.name || 'drive-file').replace(/[\\r\\n"]/g, '_');
    const extension = isGoogleDoc && exportMime === 'application/pdf' ? '.pdf' : '';
    return new Response(fileResponse.body, {
      headers: {
        'Content-Type': isGoogleDoc ? exportMime : (meta.mimeType || 'application/octet-stream'),
        'Content-Disposition': 'attachment; filename="' + safeName + extension + '"',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Drive download failed.' }, { status: 400 });
  }
}
