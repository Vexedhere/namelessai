'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getSupabase } from '@/lib/supabase';

type LibraryItem = { id: string; title: string; file_path: string; mime_type: string; size_bytes: number; page_count: number | null; category: string; created_at: string; url: string | null };

export default function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function mutateItem(id: string, method: 'PATCH' | 'DELETE', title?: string) {
    setBusyId(id); setError('');
    try {
      const session = await getSupabase()?.auth.getSession();
      const token = session?.data.session?.access_token;
      if (!token) throw new Error('Sign in again to manage your Library.');
      const response = await fetch(`/api/library/${encodeURIComponent(id)}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(method === 'PATCH' ? { 'Content-Type': 'application/json' } : {}) },
        ...(method === 'PATCH' ? { body: JSON.stringify({ title }) } : {}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Library update failed.');
      if (method === 'DELETE') setItems((current) => current.filter((item) => item.id !== id));
      else setItems((current) => current.map((item) => item.id === id ? { ...item, title: data.item.title } : item));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Library update failed.');
    } finally { setBusyId(null); }
  }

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
      <section className="mx-auto max-w-5xl p-5 md:p-8"><div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="text-xl font-semibold">Your documents</h2><p className="mt-1 text-sm text-zinc-500">PDFs saved to your private NamelessAI workspace.</p></div><Link href="/studio" className="rounded-xl bg-violet-300 px-4 py-2.5 text-sm font-semibold text-black">Create PDF</Link></div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your documents…" className="mb-4 w-full rounded-xl border border-white/10 bg-[#111113] px-4 py-3 text-sm outline-none focus:border-violet-400/50" />
        {error && <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        {loading ? <p className="py-16 text-center text-sm text-zinc-500">Loading your Library…</p> : error ? <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-5 text-sm text-amber-100">{error}</div> : items.length === 0 ? <div className="rounded-2xl border border-dashed border-white/10 p-16 text-center"><p className="font-medium">Your Library is empty</p><p className="mt-2 text-sm text-zinc-500">Generate a PDF and save it to your Library to see it here.</p></div> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.filter((item) => item.title.toLowerCase().includes(query.trim().toLowerCase())).map((item) => <article key={item.id} className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4"><div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-violet-400/10 text-sm font-bold text-violet-200">PDF</div>{editingId === item.id ? <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-2 text-sm outline-none focus:border-violet-400/50" /> : <h3 className="truncate text-sm font-semibold">{item.title}</h3>}<p className="mt-1 text-xs text-zinc-500">{item.page_count || '—'} pages · {(item.size_bytes / 1024).toFixed(0)} KB</p><p className="mt-1 text-[11px] text-zinc-600">{new Date(item.created_at).toLocaleString()}</p><div className="mt-4 flex flex-wrap gap-2">{item.url && <a href={item.url} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200 hover:bg-white/5">Open PDF</a>}{editingId === item.id ? <><button disabled={busyId === item.id} onClick={() => mutateItem(item.id, 'PATCH', editTitle)} className="rounded-lg bg-violet-300 px-3 py-2 text-xs font-semibold text-black disabled:opacity-50">Save</button><button onClick={() => setEditingId(null)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-400">Cancel</button></> : <button onClick={() => { setEditingId(item.id); setEditTitle(item.title); }} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300">Rename</button>}<button disabled={busyId === item.id} onClick={() => { if (window.confirm(`Delete "${item.title}" from your Library?`)) void mutateItem(item.id, 'DELETE'); }} className="rounded-lg border border-red-400/15 px-3 py-2 text-xs text-red-300 disabled:opacity-50">Delete</button></div></article>)}</div>}
      </section>
    </main>
  );
}
