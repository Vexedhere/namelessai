import { NextRequest } from 'next/server';
import { getServerUser } from '@/lib/serverAuth';
import { adminSupabase } from '@/lib/googleOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: { id: string } };

export async function PATCH(req: NextRequest, context: RouteContext) {
  const user = await getServerUser(req);
  if (!user) return Response.json({ error: 'Sign in to manage your Library.' }, { status: 401 });
  const id = context.params.id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Invalid Library item.' }, { status: 400 });

  let body: { title?: unknown };
  try { body = await req.json() as { title?: unknown }; }
  catch { return Response.json({ error: 'Invalid JSON body.' }, { status: 400 }); }
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
  if (!title) return Response.json({ error: 'A document title is required.' }, { status: 400 });

  try {
    const admin = adminSupabase();
    const { data, error } = await admin.from('user_library_items')
      .update({ title })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('id,title')
      .maybeSingle();
    if (error) throw error;
    if (!data) return Response.json({ error: 'Library item not found.' }, { status: 404 });
    return Response.json({ item: data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Library rename failed:', error);
    return Response.json({ error: 'Unable to rename this item.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const user = await getServerUser(req);
  if (!user) return Response.json({ error: 'Sign in to manage your Library.' }, { status: 401 });
  const id = context.params.id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: 'Invalid Library item.' }, { status: 400 });

  try {
    const admin = adminSupabase();
    const { data: item, error: lookupError } = await admin.from('user_library_items')
      .select('file_path')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!item) return Response.json({ error: 'Library item not found.' }, { status: 404 });

    const { error: deleteError } = await admin.from('user_library_items')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    if (deleteError) throw deleteError;
    const { error: storageError } = await admin.storage.from('nameless-library').remove([item.file_path]);
    if (storageError) console.error('Library object cleanup failed:', storageError);
    return Response.json({ success: true });
  } catch (error) {
    console.error('Library delete failed:', error);
    return Response.json({ error: 'Unable to delete this item.' }, { status: 500 });
  }
}
