'use client';

import { useEffect, useMemo, useState } from 'react';
import { THEMES } from '@/lib/theme';
import { PERSONAS } from '@/lib/personas';
import { MODELS } from '@/lib/models';
import { CloseIcon } from './Icons';
import { PluginsPanel } from './PluginsPanel';

type Props = {
  open: boolean; onClose: () => void;
  theme: string; onTheme: (v: string) => void;
  persona: string; onPersona: (v: string) => void;
  model: string; onModel: (v: string) => void;
  aiName: string | null; onRename: () => void;
  voiceLang: string; onVoiceLang: (v: string) => void;
  agent: boolean; onAgent: (v: boolean) => void;
  onSignIn: () => void; signedIn: boolean;
};

type Prefs = {
  accentGlow: boolean; animations: boolean; reducedMotion: boolean; compact: boolean;
  showTimestamps: boolean; codeWrap: boolean; spellcheck: boolean; soundEffects: boolean;
  autoSpeak: boolean; interruptSpeech: boolean; voiceVolume: number; voiceRate: number;
  enterToSend: boolean; confirmDelete: boolean; saveDrafts: boolean; streamResponses: boolean;
  showModelBadge: boolean; smartModel: boolean; webHints: boolean; toolConfirm: boolean;
  desktopNotifications: boolean; announcementAlerts: boolean; highContrast: boolean;
  largerText: boolean; focusMode: boolean; sidebarLabels: boolean; responseLength: string;
  defaultTab: string; language: string;
};
const DEFAULTS: Prefs = {
  accentGlow:true, animations:true, reducedMotion:false, compact:false, showTimestamps:false,
  codeWrap:true, spellcheck:true, soundEffects:false, autoSpeak:false, interruptSpeech:true,
  voiceVolume:80, voiceRate:100, enterToSend:true, confirmDelete:true, saveDrafts:true,
  streamResponses:true, showModelBadge:true, smartModel:false, webHints:true, toolConfirm:true,
  desktopNotifications:false, announcementAlerts:true, highContrast:false, largerText:false,
  focusMode:false, sidebarLabels:true, responseLength:'Balanced', defaultTab:'Chat', language:'Auto'
};

const GROUPS: {title:string; description:string; keys:(keyof Prefs)[]}[] = [
 {title:'Plugins & integrations',description:'Connect services NamelessAI can use with your permission.',keys:[]},
 {title:'Appearance',description:'Tune the workspace and motion.',keys:['accentGlow','animations','reducedMotion','compact','showTimestamps','highContrast','largerText','focusMode','sidebarLabels']},
 {title:'Chat experience',description:'Control how messages are composed and displayed.',keys:['enterToSend','saveDrafts','streamResponses','codeWrap','spellcheck','responseLength']},
 {title:'Voice & audio',description:'Fine-tune spoken responses and audio feedback.',keys:['autoSpeak','interruptSpeech','voiceVolume','voiceRate','soundEffects']},
 {title:'Intelligence',description:'Choose how NamelessAI works by default.',keys:['smartModel','webHints','toolConfirm','showModelBadge','defaultTab','language']},
 {title:'Privacy & notifications',description:'Manage alerts and safer actions.',keys:['confirmDelete','desktopNotifications','announcementAlerts']}
];

const LABELS: Record<keyof Prefs,string> = {
 accentGlow:'Accent glow',animations:'Interface animations',reducedMotion:'Reduce motion',compact:'Compact spacing',
 showTimestamps:'Message timestamps',codeWrap:'Wrap long code lines',spellcheck:'Spellcheck composer',soundEffects:'Interface sounds',
 autoSpeak:'Automatically speak replies',interruptSpeech:'Tap orb to interrupt',voiceVolume:'Voice volume',voiceRate:'Speech speed',
 enterToSend:'Enter sends message',confirmDelete:'Confirm before deleting',saveDrafts:'Keep unsent drafts',streamResponses:'Stream responses',
 showModelBadge:'Show model badge',smartModel:'Smart model selection',webHints:'Show helpful web hints',toolConfirm:'Confirm sensitive actions',
 desktopNotifications:'Desktop notifications',announcementAlerts:'Product announcements',highContrast:'High contrast',
 largerText:'Larger interface text',focusMode:'Focus mode',sidebarLabels:'Show sidebar labels',responseLength:'Default response length',
 defaultTab:'Startup workspace',language:'Interface language'
};
const TOGGLES = new Set<keyof Prefs>(['accentGlow','animations','reducedMotion','compact','showTimestamps','codeWrap','spellcheck','soundEffects','autoSpeak','interruptSpeech','enterToSend','confirmDelete','saveDrafts','streamResponses','showModelBadge','smartModel','webHints','toolConfirm','desktopNotifications','announcementAlerts','highContrast','largerText','focusMode','sidebarLabels']);
const OPTIONS: Partial<Record<keyof Prefs,string[]>> = {
 responseLength:['Concise','Balanced','Detailed','Deep dive'],defaultTab:['Chat','Agent','Last used'],language:['Auto','English','Telugu','Hindi']
};
const STORAGE_KEY = 'namelessai:workspace-preferences:v1';

export function SettingsPanel(p: Props) {
 const [prefs,setPrefs] = useState<Prefs>(DEFAULTS);
 const [ready,setReady] = useState(false);
 const [section,setSection] = useState('Appearance');
 const [query,setQuery] = useState('');
 useEffect(()=>{try{const raw=localStorage.getItem(STORAGE_KEY);if(raw)setPrefs(v=>({...v,...JSON.parse(raw)}));}catch{}finally{setReady(true);}},[]);
 useEffect(()=>{
  if(!ready)return;
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(prefs));}catch{}
  const root=document.documentElement;
  root.dataset.density=prefs.compact?'compact':'comfortable';
  root.dataset.motion=prefs.reducedMotion||!prefs.animations?'reduced':'full';
  root.dataset.contrast=prefs.highContrast?'high':'normal';
  root.dataset.text=prefs.largerText?'large':'normal';
  root.dataset.focus=prefs.focusMode?'on':'off';
  window.dispatchEvent(new CustomEvent('nameless-preferences',{detail:prefs}));
 },[prefs,ready]);
 const update=<K extends keyof Prefs>(key:K,value:Prefs[K])=>setPrefs(s=>({...s,[key]:value}));
 const visible = useMemo(()=>GROUPS.find(g=>g.title===section)?.keys.filter(k=>LABELS[k].toLowerCase().includes(query.toLowerCase()))??[],[section,query]);
 if(!p.open)return null;
 const toggle=(key:keyof Prefs)=>update(key, !prefs[key] as Prefs[typeof key]);
 return <div className="fixed inset-0 z-[80] flex justify-end bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Settings">
  <button className="absolute inset-0 cursor-default" aria-label="Close settings backdrop" onClick={p.onClose}/>
  <aside className="settings-panel relative z-10 flex h-full w-full max-w-[920px] flex-col border-l border-white/10 bg-[#0b0b10] shadow-2xl">
   <header className="flex items-center justify-between border-b border-white/[.08] px-6 py-5">
    <div><p className="text-[10px] font-semibold uppercase tracking-[.24em] text-violet-300">Workspace control</p><h2 className="mt-1 text-xl font-semibold text-white">Settings</h2><p className="mt-1 text-xs text-zinc-500">Personalise how NamelessAI looks, sounds and works.</p></div>
    <button onClick={p.onClose} className="rounded-xl border border-white/10 p-2 text-zinc-400 transition hover:bg-white/10 hover:text-white" aria-label="Close settings"><CloseIcon/></button>
   </header>
   <div className="grid min-h-0 flex-1 md:grid-cols-[210px_1fr]">
    <nav className="flex gap-1 overflow-x-auto border-b border-white/[.08] p-3 md:flex-col md:border-b-0 md:border-r">
     {GROUPS.map(g=><button key={g.title} onClick={()=>setSection(g.title)} className={`shrink-0 rounded-xl px-3 py-2.5 text-left text-xs transition ${section===g.title?'bg-violet-400/15 text-violet-200 ring-1 ring-violet-300/20':'text-zinc-500 hover:bg-white/[.05] hover:text-zinc-200'}`}><span className="block font-medium">{g.title}</span><span className="mt-0.5 hidden text-[10px] opacity-60 md:block">{g.keys.length} controls</span></button>)}
     <div className="mt-auto hidden rounded-xl border border-white/[.07] bg-white/[.025] p-3 md:block"><p className="text-[10px] uppercase tracking-wider text-zinc-600">Account</p><p className="mt-1 text-xs text-zinc-300">{p.signedIn?'Synced to your account':'Guest session'}</p><button onClick={p.onSignIn} className="mt-2 text-xs text-violet-300 hover:text-violet-200">{p.signedIn?'Account connected':'Sign in to sync'} ↗</button></div>
    </nav>
    <main className="scroll-thin min-h-0 overflow-y-auto p-5 sm:p-7">
     <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-semibold text-white">{section}</h3><p className="mt-1 text-xs text-zinc-500">{GROUPS.find(g=>g.title===section)?.description}</p></div><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a setting…" className="w-full max-w-[190px] rounded-xl border border-white/10 bg-white/[.035] px-3 py-2 text-xs text-white outline-none focus:border-violet-300/40"/></div>
     {section==='Plugins & integrations'&&<PluginsPanel signedIn={p.signedIn}/>}
     {section==='Appearance'&&<div className="mb-6 rounded-2xl border border-white/[.08] bg-white/[.025] p-4"><div className="mb-3 flex items-center justify-between"><div><p className="text-sm font-medium text-white">Colour theme</p><p className="text-xs text-zinc-500">390 colour and surface combinations</p></div><span className="text-[10px] text-violet-300">{p.theme}</span></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{THEMES.filter(t=>t.name.toLowerCase().includes(query.toLowerCase())).slice(0,18).map(t=><button key={t.id} onClick={()=>p.onTheme(t.id)} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] transition ${p.theme===t.id?'border-violet-300/50 bg-violet-400/10 text-white':'border-white/[.07] text-zinc-400 hover:bg-white/[.05]'}`}><span className="h-5 w-5 shrink-0 rounded-full" style={{background:`linear-gradient(135deg,${t.swatch[0]},${t.swatch[1]})`}}/>{t.name}</button>)}</div></div>}
     {section==='Intelligence'&&<div className="mb-6 grid gap-3 sm:grid-cols-2"><label className="text-xs text-zinc-400">Default model<select value={p.model} onChange={e=>p.onModel(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#14141b] px-3 py-2.5 text-sm text-white">{MODELS.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label><label className="text-xs text-zinc-400">Assistant personality<select value={p.persona} onChange={e=>p.onPersona(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#14141b] px-3 py-2.5 text-sm text-white">{PERSONAS.map(v=><option key={v.id} value={v.id}>{v.emoji} {v.name}</option>)}</select></label></div>}
     {section==='Voice & audio'&&<div className="mb-6 grid gap-3 sm:grid-cols-2"><label className="text-xs text-zinc-400">Voice language<select value={p.voiceLang} onChange={e=>p.onVoiceLang(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#14141b] px-3 py-2.5 text-sm text-white"><option value="en-IN">English (India)</option><option value="en-US">English (US)</option><option value="te-IN">Telugu (India)</option><option value="hi-IN">Hindi (India)</option><option value="en-GB">English (UK)</option></select></label><div className="flex items-end"><button onClick={p.onRename} className="w-full rounded-xl border border-white/10 px-3 py-2.5 text-left text-xs text-zinc-300 transition hover:bg-white/[.05]">Assistant name <span className="float-right text-violet-300">{p.aiName||'Nameless AI'} · Edit</span></button></div></div>}
     {section==='Intelligence'&&<div className="mb-5 rounded-xl border border-white/[.08] bg-white/[.025] p-3"><div className="flex items-center justify-between"><div><p className="text-sm text-white">Agent actions</p><p className="text-xs text-zinc-500">Allow tools, tasks and device workflows</p></div><button onClick={()=>p.onAgent(!p.agent)} className={`h-7 w-12 rounded-full p-1 transition ${p.agent?'bg-violet-500':'bg-zinc-700'}`} aria-pressed={p.agent}><span className={`block h-5 w-5 rounded-full bg-white transition-transform ${p.agent?'translate-x-5':''}`}/></button></div></div>}
     <div className="space-y-2">{visible.map(key=>{
      const val=prefs[key]; const isToggle=TOGGLES.has(key);
      return <div key={key} className="settings-row flex items-center justify-between gap-4 rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-3">
       <div className="min-w-0"><p className="text-[13px] font-medium text-zinc-200">{LABELS[key]}</p><p className="mt-0.5 text-[10px] text-zinc-600">Saved automatically on this device</p></div>
       {isToggle?<button onClick={()=>toggle(key)} aria-pressed={!!val} className={`relative h-6 w-11 shrink-0 rounded-full p-0.5 transition ${val?'bg-violet-500':'bg-zinc-700'}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${val?'translate-x-5':''}`}/></button>
       :key==='voiceVolume'||key==='voiceRate'?<div className="flex w-36 items-center gap-2"><input aria-label={LABELS[key]} type="range" min={key==='voiceRate'?70:0} max={key==='voiceRate'?130:100} value={Number(val)} onChange={e=>update(key,Number(e.target.value))} className="w-full accent-violet-400"/><span className="w-9 text-right text-[10px] tabular-nums text-zinc-500">{key==='voiceRate'?(Number(val)/100).toFixed(2)+'×':val+'%'}</span></div>
       :<select aria-label={LABELS[key]} value={String(val)} onChange={e=>update(key,e.target.value as Prefs[typeof key])} className="max-w-[145px] rounded-lg border border-white/10 bg-[#14141b] px-2 py-1.5 text-xs text-zinc-200">{(OPTIONS[key]??[]).map(o=><option key={o}>{o}</option>)}</select>}
      </div>
     })}</div>
     <p className="mt-5 text-[10px] text-zinc-600">Core preferences sync with your signed-in NamelessAI account. Workspace display preferences are saved locally. Browser permissions may be required for notifications and speech.</p>
    </main>
   </div>
  </aside>
 </div>;
}
