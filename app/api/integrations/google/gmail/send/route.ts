import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { getGoogleAccessToken } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function encodeBase64Url(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url');
}
export async function POST(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  let body: { to?: string; subject?: string; text?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  const to = body.to?.trim() || '';
  const subject = body.subject?.trim() || '';
  const text = body.text?.trim() || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !text || subject.length > 240 || text.length > 50000) {
    return NextResponse.json({ error: 'Provide a valid recipient, subject and message (up to 50,000 characters).' }, { status: 400 });
  }
  try {
    const token = await getGoogleAccessToken(user.id);
    const raw = [`To: ${to}`, `Subject: ${subject.replace(/[\r\n]/g, ' ')}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: 8bit', '', text].join('\r\n');
    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: encodeBase64Url(raw) }),
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) return NextResponse.json({ error: result.error?.message || 'Gmail could not send this message.' }, { status: response.status });
    return NextResponse.json({ sent: true, messageId: result.id, threadId: result.threadId });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Gmail send failed.' }, { status: 400 });
  }
}
