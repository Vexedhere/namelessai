'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getSupabase } from '@/lib/supabase';

type LibraryItem = { id: string; title: string; file_path: string; mime_type: string; size_bytes: number; page_count: number | null; category: string; created_at: string; url: string | null };

export default function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await getSupabase()?.auth.getSession();
        const token = session?.data.session?.access_token;
        if (!token) throw new Error('Sign in to access your persistent Library.');
        const response = await fetch('/api/library', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to load Library.');
        if (!cancelled) setItems(data.items || []);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load Library.');
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="flex h-16 items-center justify-between border-b border-white/[0.07] px-5 md:px-8"><div><p className="text-xs uppercase tracking-[.2em] text-violet-300">NamelessAI · V5.3</p><h1 className="text-lg font-semibold">Library</h1></div><nav className="flex gap-4 text-sm text-zinc-400"><Link href="/" className="hover:text-white">Chat</Link><Link href="/studio" className="hover:text-white">PDF Studio</Link></nav></header>
      <section className="mx-auto max-w-5xl p-5 md:p-8"><div className="mb-6 flex items-end justify-between"><div><h2 className="text-xl font-semibold">Your documents</h2><p className="mt-1 text-sm text-zinc-500">PDFs saved to your private NamelessAI workspace.</p></div><Link href="/studio" className="rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-semibold text-black">Create PDF</Link></div>
        {loading ? <p className="py-16 text-center text-sm text-zinc-500">Loading your Library…</p> : error ? <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-5 text-sm text-amber-100">{error}</div> : items.length === 0 ? <div className="rounded-2xl border border-dashed border-white/10 p-16 text-center"><p className="font-medium">Your Library is empty</p><p className="mt-2 text-sm text-zinc-500">Generate a PDF and save it to your Library to see it here.</p></div> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((item) => <article key={item.id} className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4"><div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-violet-400/10 text-sm font-bold text-violet-200">PDF</div><h3 className="truncate text-sm font-semibold">{item.title}</h3><p className="mt-1 text-xs text-zinc-500">{item.page_count || '—'} pages · {(item.size_bytes / 1024).toFixed(0)} KB</p><p className="mt-1 text-[11px] text-zinc-600">{new Date(item.created_at).toLocaleString()}</p>{item.url ? <a href={item.url} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200 hover:bg-white/5">Open PDF</a> : <p className="mt-4 text-xs text-amber-300">Preview link unavailable</p>}</article>)}</div>}
      </section>
    </main>
  );
}
