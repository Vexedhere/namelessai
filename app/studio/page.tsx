'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getSupabase } from '@/lib/supabase';

export default function PdfStudioPage() {
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [sourceContent, setSourceContent] = useState('');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [filename, setFilename] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function generate() {
    setBusy(true); setError(''); setSaved(false);
    try {
      const session = await getSupabase()?.auth.getSession();
      const token = session?.data.session?.access_token;
      const response = await fetch('/api/pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(!saveToLibrary ? { 'X-Nameless-Incognito': 'true' } : {}),
        },
        body: JSON.stringify({ title, prompt, sourceContent, saveToLibrary }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'PDF generation failed.');
      }
      const blob = await response.blob();
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return nextUrl; });
      setFilename(response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'namelessai-document.pdf');
      setPageCount(Number(response.headers.get('X-Nameless-Pages') || 0));
      setSaved(response.headers.get('X-Nameless-Library-Saved') === 'true');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally { setBusy(false); }
  }

  function download() {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl; a.download = filename || 'namelessai-document.pdf'; a.click();
  }

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-white/[0.07] bg-[#09090b]/90 px-5 backdrop-blur-xl md:px-8">
        <div><p className="text-xs uppercase tracking-[.2em] text-violet-300">NamelessAI · V5.3</p><h1 className="text-lg font-semibold">PDF Studio</h1></div>
        <nav className="flex items-center gap-4 text-sm text-zinc-400"><Link href="/" className="hover:text-white">Chat</Link><Link href="/library" className="hover:text-white">Library</Link></nav>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 p-5 md:grid-cols-[minmax(320px,420px)_1fr] md:p-8">
        <section className="h-fit rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
          <div className="mb-5"><h2 className="text-base font-semibold">Create a document</h2><p className="mt-1 text-sm text-zinc-500">Generate a properly paginated A4 PDF from a prompt, notes, or conversation content.</p></div>
          <label className="mb-2 block text-xs font-medium text-zinc-400">Document title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. NamelessAI product roadmap" className="mb-4 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm outline-none focus:border-violet-400/60" />
          <label className="mb-2 block text-xs font-medium text-zinc-400">What should the PDF contain?</label>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} placeholder="Create a professional report explaining..." className="mb-4 w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm outline-none focus:border-violet-400/60" />
          <label className="mb-2 block text-xs font-medium text-zinc-400">Source material (optional)</label>
          <textarea value={sourceContent} onChange={(e) => setSourceContent(e.target.value)} rows={8} placeholder="Paste notes, research, or conversation content here..." className="mb-4 w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm outline-none focus:border-violet-400/60" />
          <label className="mb-5 flex items-center gap-2 text-sm text-zinc-400"><input type="checkbox" checked={saveToLibrary} onChange={(e) => setSaveToLibrary(e.target.checked)} className="accent-violet-400" /> Save to my Library (signed-in users)</label>
          {error && <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
          <button onClick={generate} disabled={busy || (!prompt.trim() && !sourceContent.trim())} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-300 px-4 py-3 text-sm font-semibold text-black transition hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Creating your PDF…' : 'Generate PDF'}</button>
          <p className="mt-3 text-[11px] leading-5 text-zinc-600">PDF creation uses your configured OpenRouter model. Temporary generation does not save the file to your Library. Provider processing and operational logs may still apply.</p>
        </section>
        <section className="flex min-h-[620px] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113]">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4"><div><h2 className="text-sm font-semibold">Document preview</h2><p className="mt-1 text-xs text-zinc-500">{filename ? `${filename} · ${pageCount} page(s)` : 'Your generated PDF will appear here.'}</p></div>{previewUrl && <button onClick={download} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-zinc-200">Download PDF</button>}</div>
          {previewUrl ? <iframe title="Generated PDF preview" src={previewUrl} className="min-h-[620px] w-full flex-1 bg-zinc-800" /> : <div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-violet-300/20 bg-violet-400/10 text-2xl text-violet-200">PDF</div><p className="text-sm font-medium text-zinc-300">Ready when you are</p><p className="mt-2 max-w-sm text-xs leading-5 text-zinc-600">Generate reports, study notes, proposals, summaries, and multi-page documents. The preview will be shown here.</p></div>}
          {saved && <p className="border-t border-emerald-400/15 bg-emerald-400/[0.06] px-5 py-3 text-xs text-emerald-200">Saved to your Library. <Link href="/library" className="underline underline-offset-2">Open Library</Link></p>}
          {previewUrl && saveToLibrary && !saved && <p className="border-t border-amber-400/15 bg-amber-400/[0.06] px-5 py-3 text-xs text-amber-200">PDF generated successfully, but Library saving was unavailable. Sign in and apply the V5.3 Library SQL migration.</p>}
        </section>
      </div>
    </main>
  );
}
