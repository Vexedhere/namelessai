'use client';
import { useEffect, useMemo, useState } from 'react';
import CometDial from './reactbits/CometDial.jsx';

type Counts = { day: number; week: number; month: number; dayKey: string; weekKey: string; monthKey: string };
const KEY = 'namelessai:usage:v1';
const dateKeys = () => {
  const d = new Date(); const dayKey = d.toISOString().slice(0,10);
  const monday = new Date(d); monday.setHours(0,0,0,0); monday.setDate(d.getDate() - ((d.getDay()+6)%7));
  return { dayKey, weekKey: monday.toISOString().slice(0,10), monthKey: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}` };
};
export function UsageWidget({ turns, limit = 25 }: { turns: number; limit?: number }) {
  const [open,setOpen] = useState(false); const [counts,setCounts] = useState<Counts>({day:0,week:0,month:0,...dateKeys()});
  useEffect(() => { try { const saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if(saved) setCounts({...{day:0,week:0,month:0,...dateKeys()},...saved}); } catch {} }, []);
  useEffect(() => { const increment = () => setCounts(c => { const k=dateKeys(); return {day:(k.dayKey===c.dayKey?c.day:0)+1,week:(k.weekKey===c.weekKey?c.week:0)+1,month:(k.monthKey===c.monthKey?c.month:0)+1,...k}; }); window.addEventListener('nameless-usage-increment',increment); return () => window.removeEventListener('nameless-usage-increment',increment); }, []);
  useEffect(() => { try { localStorage.setItem(KEY,JSON.stringify(counts)); } catch {} },[counts]);
  const pct = Math.min(100,Math.round((counts.day/limit)*100));
  return <div className="fixed bottom-4 right-4 z-30">
    {open && <div className="mb-3 w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-white/10 bg-[#101016]/95 p-4 shadow-2xl backdrop-blur-2xl animate-in fade-in slide-in-from-bottom-2">
      <div className="mb-3 flex items-center justify-between"><div><p className="text-sm font-semibold text-white">Usage overview</p><p className="text-[11px] text-zinc-500">Messages sent on this device</p></div><button onClick={()=>setOpen(false)} aria-label="Close usage" className="rounded-lg px-2 py-1 text-zinc-400 hover:bg-white/10">×</button></div>
      <div className="grid grid-cols-3 gap-2">{[['Today',counts.day],['This week',counts.week],['This month',counts.month]].map(([label,value])=><div key={label} className="rounded-xl border border-white/[.07] bg-white/[.03] p-3"><p className="text-[10px] text-zinc-500">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums text-white">{value}</p><p className="text-[10px] text-zinc-600">messages</p></div>)}</div>
      <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">Local usage estimate. Your account's actual plan quota is controlled by the server.</p>
    </div>}
    <button onClick={()=>setOpen(v=>!v)} aria-expanded={open} aria-label="Open usage overview" className="flex items-center gap-2 rounded-full border border-white/10 bg-[#111118]/90 px-3 py-2 text-xs text-zinc-200 shadow-xl backdrop-blur-xl transition hover:border-violet-300/40 hover:bg-[#1b1925]">
      <CometDial value={pct} min={0} max={100} unit="%" label="Daily message usage" size={34} thickness={3} accent="#b7a0ff" ink="#ffffff" cometReach={70} cometWidth={3} speed={40} onChange={() => {}} onChangeEnd={() => {}} />
      <span><b className="tabular-nums">{counts.day}/{limit}</b><span className="ml-1 text-zinc-500">today</span></span>
    </button>
  </div>;
}
