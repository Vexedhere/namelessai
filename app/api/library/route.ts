import { NextRequest } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { adminSupabase } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getServerUser(req);
  if (!user) return Response.json({ error: 'Sign in to access your Library.' }, { status: 401 });

  try {
    const admin = adminSupabase();
    const { data, error } = await admin
      .from('user_library_items')
      .select('id,title,file_path,mime_type,size_bytes,page_count,category,created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;

    const items = await Promise.all((data || []).map(async (item) => {
      const { data: signed } = await admin.storage.from('nameless-library').createSignedUrl(item.file_path, 600);
      return { ...item, url: signed?.signedUrl || null };
    }));
    return Response.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Library listing failed:', error);
    return Response.json({ error: 'Unable to load your Library.' }, { status: 500 });
  }
}
