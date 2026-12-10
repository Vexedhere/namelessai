import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, AudioLines, BookOpen, Check, ChevronRight, Mic, MicOff, MessageCircle, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { speakVoiceApi, streamChatCompletion, transcribeVoiceApi } from '../lib/api';
import type { UserSettings } from '../types';

type LessonMode = 'conversation' | 'roleplay' | 'interview';
type Turn = { role: 'user' | 'assistant'; text: string };

const MODE_COPY: Record<LessonMode, { title: string; prompt: string; hint: string }> = {
  conversation: { title: 'Daily conversation', prompt: 'Have a relaxed everyday conversation with me. Ask one short question at a time.', hint: 'Talk about your day, friends, food or hobbies.' },
  roleplay: { title: 'Real-life roleplay', prompt: 'Start a practical roleplay. You are a friendly person I meet in a real situation. Let me answer naturally.', hint: 'Try a café, shopping, travel or meeting-new-people scenario.' },
  interview: { title: 'Interview practice', prompt: 'Act as a supportive interviewer. Ask one realistic interview question at a time, then coach my answer.', hint: 'Build confidence for college, internships and jobs.' },
};

const STARTER = 'Namaskaram! Nenu mee English practice partner ni. Manam Telugu lo explain cheskuntu English lo maatladadam. Ready aa? Tell me: How are you today?';

export function LearnWorkspace({ settings, selectedModel, incognito, onNotify }: {
  settings: UserSettings;
  selectedModel: string;
  incognito: boolean;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}) {
  const [mode, setMode] = useState<LessonMode>('conversation');
  const [level, setLevel] = useState('Beginner');
  const [turns, setTurns] = useState<Turn[]>([{ role: 'assistant', text: STARTER }]);
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const [showHint, setShowHint] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [turns, reply]);

  const coachPrompt = [
    'You are Nameless English, a warm, patient English-speaking coach made by Nameless Labs for Telugu speakers.',
    'Understand Telugu script, Roman Telugu (Telugu typed with English letters), and English. Never shame or overwhelm the learner.',
    'Use natural conversational Telugu from Andhra/Telangana when explaining mistakes. Avoid stiff textbook translations and avoid fake or unnatural Telugu.',
    'Teach through short turns. Let the learner speak. Correct only the most useful 1-2 mistakes at a time.',
    'When correcting, show: What you said, A natural English version, A short explanation in simple Telugu, and one small practice example.',
    'Keep English examples clear and useful. Adapt to the learner level: ' + level + '.',
    'Current activity: ' + MODE_COPY[mode].prompt,
    'If the learner writes Roman Telugu, understand it; you may answer in Telugu script with simple English mixed in.',
    'Do not claim to measure accent or pronunciation from text. Give pronunciation feedback only when actual audio analysis is available.',
    'Keep replies concise, encouraging and interactive. Ask one question at a time.',
  ].join('\n');

  const send = async (value = draft) => {
    const text = value.trim();
    if (!text || busy) return;
    setError('');
    setDraft('');
    const next = [...turns, { role: 'user' as const, text }];
    setTurns(next);
    setBusy(true);
    setReply('');
    let full = '';
    try {
      await streamChatCompletion({
        messages: [
          { role: 'user', content: coachPrompt },
          ...next.map((turn) => ({ role: turn.role, content: turn.text })),
        ],
        model: selectedModel,
        settings: { ...settings, aiName: 'Nameless English', personality: 'socratic', responseStyle: 'step_by_step' },
        incognito,
        languageHint: 'te-IN',
        onChunk: (chunk) => { full += chunk; setReply(full); },
      });
      const finalText = full.trim() || 'Let’s try that once more. Can you say it in a different way?';
      setTurns((prev) => [...prev, { role: 'assistant', text: finalText }]);
      setReply('');
      if (settings.voiceAutoSpeak) void speak(finalText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach your English coach.');
      setTurns((prev) => prev.slice(0, -1));
      setDraft(text);
    } finally { setBusy(false); }
  };

  const speak = async (text: string) => {
    try {
      setSpeaking(true);
      const audio = await speakVoiceApi({ text: text.slice(0, 1800), voiceName: settings.voiceName, language: 'te-IN', incognito });
      const player = new Audio(`data:${audio.mimeType};base64,${audio.base64Wav}`);
      player.onended = () => setSpeaking(false);
      player.onerror = () => setSpeaking(false);
      await player.play();
    } catch {
      setSpeaking(false);
      onNotify('warning', 'Voice unavailable', 'Text practice still works. Check your voice provider configuration.');
    }
  };

  const stopRecording = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setListening(false);
  };

  const startRecording = async () => {
    setError('');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
      const rec = new MediaRecorder(media, MediaRecorder.isTypeSupported(mime) ? { mimeType: mime } : undefined);
      recorder.current = rec;
      chunks.current = [];
      rec.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      rec.onstop = async () => {
        media.getTracks().forEach((track) => track.stop());
        stream.current = null;
        try {
          const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
            reader.onerror = () => reject(new Error('Could not read microphone audio.'));
            reader.readAsDataURL(blob);
          });
          const transcript = await transcribeVoiceApi({ base64Audio: base64, mimeType: (rec.mimeType || 'audio/webm').split(';')[0], language: 'te-IN', incognito });
          if (transcript.trim()) await send(transcript);
          else setError('I could not hear that clearly. Try speaking a little closer to the microphone.');
        } catch (err) { setError(err instanceof Error ? err.message : 'Voice transcription failed.'); }
      };
      rec.start();
      setListening(true);
    } catch {
      setError('Microphone permission is needed for speaking practice. You can still type your answers.');
    }
  };

  const reset = () => {
    recorder.current?.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    setTurns([{ role: 'assistant', text: STARTER }]);
    setReply('');
    setDraft('');
    setError('');
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-violet-700 dark:text-violet-200"><Sparkles className="h-3.5 w-3.5" /> NAMELESS LABS · LEARN</div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">English starts with your language.</h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Telugu lo artham cheskondi. Confidence tho English maatladandi.</p>
          </div>
          <button onClick={reset} className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white/70 px-3 py-2 text-xs font-medium text-zinc-600 transition hover:border-violet-400/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300"><RotateCcw className="h-3.5 w-3.5" /> New practice</button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section className="squircle-card flex min-h-[540px] flex-col overflow-hidden border border-zinc-200/80 bg-white/90 dark:border-white/[0.08] dark:bg-[#101016]/90">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/70 px-4 py-3 dark:border-white/[0.07]">
              <div className="flex items-center gap-2"><span className="voice-mini-orb h-7 w-7" /><div><p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Nameless English Coach</p><p className="text-[10px] text-zinc-500">Friendly practice · Telugu + English</p></div></div>
              <div className="flex items-center gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/[0.05]">
                {(['Beginner', 'Intermediate', 'Advanced'] as const).map((item) => <button key={item} onClick={() => setLevel(item)} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-medium transition ${level === item ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'}`}>{item}</button>)}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-zinc-200/60 px-4 py-3 dark:border-white/[0.06]">
              {(Object.keys(MODE_COPY) as LessonMode[]).map((key) => <button key={key} onClick={() => setMode(key)} className={`rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${mode === key ? 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-200' : 'border-zinc-200 text-zinc-500 hover:border-violet-300 dark:border-white/10'}`}>{MODE_COPY[key].title}</button>)}
            </div>

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              {turns.map((turn, index) => <div key={index} className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${turn.role === 'user' ? 'rounded-br-md bg-violet-600 text-white' : 'rounded-bl-md border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-200'}`}><div className="mb-1 text-[10px] font-semibold uppercase tracking-wider opacity-60">{turn.role === 'user' ? 'You' : 'English coach'}</div><p className="whitespace-pre-wrap">{turn.text}</p>{turn.role === 'assistant' && index > 0 && <button onClick={() => void speak(turn.text)} className="mt-2 inline-flex items-center gap-1 text-[10px] font-medium text-violet-600 hover:underline dark:text-violet-300"><Volume2 className="h-3 w-3" /> Listen</button>}</div></div>)}
              {busy && <div className="flex justify-start"><div className="rounded-2xl rounded-bl-md border border-violet-400/20 bg-violet-500/[0.06] px-4 py-3 text-xs text-violet-700 dark:text-violet-200"><span className="mr-2 inline-flex gap-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-current" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:120ms]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:240ms]" /></span>Thinking of a helpful reply…</div></div>}
              {reply && <div className="flex justify-start"><div className="max-w-[88%] rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] px-4 py-3 text-sm text-zinc-800 dark:text-zinc-200"><p className="whitespace-pre-wrap">{reply}</p></div></div>}
            </div>

            <div className="border-t border-zinc-200/70 p-3 dark:border-white/[0.07]">
              {error && <p className="mb-2 px-2 text-xs text-rose-500">{error}</p>}
              <div className="squircle-composer-shell"><div className="squircle-composer flex items-end gap-2 bg-white p-2 dark:bg-[#09090e]">
                <textarea value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="Type English or Telugu… / Roman Telugu kuda okay" rows={2} className="max-h-28 min-h-[48px] flex-1 resize-none bg-transparent px-3 py-2 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100" />
                <button onClick={() => listening ? stopRecording() : void startRecording()} title={listening ? 'Stop recording' : 'Speak in Telugu or English'} className={`mb-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition ${listening ? 'border-rose-400/40 bg-rose-500/10 text-rose-500' : 'border-zinc-200 text-zinc-500 hover:border-violet-400 hover:text-violet-500 dark:border-white/10'}`}>{listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}</button>
                <button disabled={!draft.trim() || busy} onClick={() => void send()} className="mb-1 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-500 disabled:opacity-40"><ArrowRight className="h-4 w-4" /></button>
              </div></div>
              <div className="flex items-center justify-between px-2 pt-2 text-[10px] text-zinc-400"><span>{listening ? 'Listening… tap the mic to finish' : 'Enter to send · Shift + Enter for a new line'}</span><span className="inline-flex items-center gap-1">{speaking && <AudioLines className="h-3 w-3 animate-pulse text-violet-500" />} {speaking ? 'Speaking' : 'Telugu voice ready'}</span></div>
            </div>
          </section>

          <aside className="space-y-3">
            <div className="squircle-card border border-violet-400/20 bg-gradient-to-br from-violet-500/[0.12] via-white/80 to-indigo-500/[0.06] p-4 dark:from-violet-500/[0.12] dark:via-[#111117] dark:to-indigo-500/[0.08]">
              <div className="mb-3 flex items-center gap-2 text-violet-700 dark:text-violet-200"><BookOpen className="h-4 w-4" /><span className="text-xs font-semibold">Today's mini challenge</span></div>
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">Introduce yourself in 3 sentences.</p>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">Try your answer in English. Your coach will help you make it sound natural.</p>
              <button onClick={() => { setMode('conversation'); setDraft('Hi, my name is ____. I am from ____. I enjoy ____.'); }} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-violet-200">Try challenge <ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
            <div className="squircle-card border border-zinc-200/80 bg-white/80 p-4 dark:border-white/[0.08] dark:bg-[#101016]/80">
              <p className="mb-3 text-xs font-semibold text-zinc-900 dark:text-white">Practice ideas</p>
              {['Ordering food at a café', 'Talking about your hobbies', 'Asking for directions', 'Introducing yourself'].map((idea) => <button key={idea} onClick={() => { setMode('roleplay'); setDraft('Let us practice: ' + idea + '. Please start the conversation.'); }} className="flex w-full items-center justify-between border-t border-zinc-100 py-3 text-left text-xs text-zinc-600 transition hover:text-violet-600 dark:border-white/[0.06] dark:text-zinc-300"><span>{idea}</span><ChevronRight className="h-3.5 w-3.5 opacity-50" /></button>)}
            </div>
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300"><Check className="h-4 w-4" /><span className="text-xs font-semibold">A safe place to practise</span></div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">Mistakes are part of learning. Start with one sentence. Build confidence one conversation at a time.</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
