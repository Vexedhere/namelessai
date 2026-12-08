'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';

export function PluginsPanel({ signedIn }: { signedIn: boolean }) {
  const [connected, setConnected] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const session = (await getSupabase()?.auth.getSession())?.data.session;
        if (!session?.access_token) return;
        const response = await fetch('/api/integrations/google/status', {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
        });
        const data = await response.json();
        if (live && response.ok) {
          setConnected(!!data.connected);
          setEmail(data.accountEmail ?? null);
        }
      } catch { /* status is unavailable until the server is configured */ }
    })();
    return () => { live = false; };
  }, [signedIn]);

  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const session = (await getSupabase()?.auth.getSession())?.data.session;
      if (!session?.access_token) throw new Error('Sign in before connecting Google.');
      const response = await fetch('/api/integrations/google/connect', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + session.access_token },
      });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || 'Could not start Google authorization.');
      window.location.assign(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect Google.');
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError('');
    try {
      const session = (await getSupabase()?.auth.getSession())?.data.session;
      if (!session?.access_token) throw new Error('Sign in required.');
      const response = await fetch('/api/integrations/google/disconnect', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + session.access_token },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Disconnect failed.');
      setConnected(false);
      setEmail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed.');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-white/[.08] bg-white/[.025] p-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-lg font-bold text-[#4285F4]">G</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white">Google Workspace</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">Connect Gmail and Google Drive. NamelessAI can search Drive files and send Gmail messages after you approve the exact email.</p>
            <p className="mt-2 text-[11px] text-zinc-400">{connected ? 'Connected' + (email ? ' · ' + email : '') : 'Not connected'}</p>
          </div>
          <span className={'mt-1 h-2 w-2 rounded-full ' + (connected ? 'bg-emerald-400' : 'bg-zinc-600')} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {connected ? (
            <button disabled={busy} onClick={disconnect} className="rounded-xl border border-red-400/20 px-3 py-2 text-xs text-red-300 hover:bg-red-500/10 disabled:opacity-50">{busy ? 'Working…' : 'Disconnect Google'}</button>
          ) : (
            <button disabled={busy || !signedIn} onClick={connect} className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50">{busy ? 'Connecting…' : 'Connect Google account'}</button>
          )}
        </div>
      </section>
      <section className="rounded-2xl border border-white/[.08] p-4">
        <p className="text-xs font-semibold text-zinc-200">Google tools</p>
        <ul className="mt-3 space-y-2 text-xs text-zinc-400">
          <li>• Gmail — send email after explicit approval.</li>
          <li>• Drive — search, read Docs/text files, upload and download files.</li>
          <li>• Calendar — not enabled yet.</li>
        </ul>
      </section>
      {!signedIn && <p className="text-xs text-amber-300">Sign in to connect external accounts.</p>}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </div>
  );
}
