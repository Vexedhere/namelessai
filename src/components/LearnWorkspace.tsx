import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, BookOpen, Mic, MicOff, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { speakVoiceApi, streamChatCompletion, transcribeVoiceApi } from '../lib/api';
import type { UserSettings } from '../types';

type LessonMode = 'conversation' | 'roleplay' | 'interview';
type Turn = { role: 'user' | 'assistant'; text: string };

const MODE_COPY: Record<LessonMode, { title: string; instruction: string }> = {
  conversation: { title: 'Everyday English', instruction: 'Have a relaxed everyday conversation. Ask one short question at a time.' },
  roleplay: { title: 'Real-life roleplay', instruction: 'Start a realistic roleplay such as a cafe, shopping, travel, or meeting someone. Stay in character and coach gently.' },
  interview: { title: 'Interview practice', instruction: 'Act as a supportive interviewer. Ask one realistic interview question at a time and coach the learner.' },
};

const STARTER = 'Namaskaram! Nenu mee English coach ni. Manam Telugu lo explain cheskuntu English lo maatladadam. Ready aa? First, tell me a little about yourself.';
const LEARN_MODEL = 'openrouter/google/gemini-3.8-flash';

export function LearnWorkspace({ settings, incognito, onNotify }: {
  settings: UserSettings;
  selectedModel: string;
  incognito: boolean;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}) {
  const [mode, setMode] = useState<LessonMode>('conversation');
  const [level, setLevel] = useState('Beginner');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const [captions, setCaptions] = useState(false);
  const [lastHeard, setLastHeard] = useState('');
  const [lastReply, setLastReply] = useState(STARTER);
  const recorder = useRef<MediaRecorder | null>(null);
  const mediaRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { turnsRef.current = turns; }, [turns]);
  useEffect(() => () => {
    if (recorder.current && recorder.current.state === 'recording') recorder.current.stop();
    mediaRef.current?.getTracks().forEach((track) => track.stop());
    audioRef.current?.pause();
  }, []);

  const coachPrompt = [
    'You are Nameless English, a friendly, highly capable voice-first English tutor built by Nameless Labs for Telugu speakers.',
    'This is a spoken conversation. Write replies exactly as they should be spoken aloud. Understand Telugu script, Roman Telugu and English, including natural code-switching.',
    'Speak natural conversational Andhra/Telangana Telugu when explaining a correction. Never use stiff machine-translated Telugu or shame the learner.',
    'The learner level is ' + level + '. Current activity: ' + MODE_COPY[mode].instruction,
    'Correct only the most useful one or two mistakes. Explain briefly in natural Telugu, give the natural English phrase, then continue the conversation with one short question.',
    'Keep every answer concise, warm and voice-friendly. No markdown, bullets, emojis, headings, or long written lesson formatting. Never claim to score pronunciation from a transcript.',
    'The user wants voice-to-voice practice. Respond in the language mix that best helps them speak English confidently.',
  ].join('\n');

  const speak = async (text: string) => {
    try {
      setSpeaking(true);
      const audio = await speakVoiceApi({ text: text.slice(0, 1100), voiceName: settings.voiceName, language: 'te-IN', incognito });
      const player = new Audio(`data:${audio.mimeType};base64,${audio.base64Wav}`);
      audioRef.current = player;
      player.onended = () => { setSpeaking(false); audioRef.current = null; };
      player.onerror = () => { setSpeaking(false); audioRef.current = null; };
      await player.play();
    } catch (err) {
      setSpeaking(false);
      onNotify('warning', 'Voice response unavailable', err instanceof Error ? err.message : 'Check your OpenRouter speech model configuration.');
    }
  };

  const handleTranscript = async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean || busy) return;
    setLastHeard(clean);
    setError('');
    const next = [...turnsRef.current, { role: 'user' as const, text: clean }];
    turnsRef.current = next;
    setTurns(next);
    setBusy(true);
    try {
      let full = '';
      await streamChatCompletion({
        messages: [
          { role: 'user', content: coachPrompt },
          ...next.slice(-14).map((turn) => ({ role: turn.role, content: turn.text })),
        ],
        model: LEARN_MODEL,
        settings: { ...settings, aiName: 'Nameless English', personality: 'socratic', responseStyle: 'balanced' },
        incognito,
        languageHint: 'te-IN',
        onChunk: (chunk) => { full += chunk; },
      });
      const answer = full.trim() || 'Malli cheppagalava? Let us try that once again.';
      const completed = [...next, { role: 'assistant' as const, text: answer }];
      turnsRef.current = completed;
      setTurns(completed);
      setLastReply(answer);
      await speak(answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach Nameless English through OpenRouter.');
      turnsRef.current = turnsRef.current.slice(0, -1);
      setTurns(turnsRef.current);
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setListening(false);
  };

  const startRecording = async () => {
    if (busy || speaking) return;
    setError('');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      mediaRef.current = media;
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(media, preferred ? { mimeType: preferred } : undefined);
      recorder.current = rec;
      chunks.current = [];
      rec.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      rec.onerror = () => setError('Microphone recording failed. Please try again.');
      rec.onstop = async () => {
        media.getTracks().forEach((track) => track.stop());
        mediaRef.current = null;
        try {
          const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
          if (!blob.size) { setError('I did not receive audio. Tap the microphone and try again.'); return; }
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
            reader.onerror = () => reject(new Error('Could not read microphone audio.'));
            reader.readAsDataURL(blob);
          });
          const transcript = await transcribeVoiceApi({ base64Audio: base64, mimeType: blob.type || 'audio/webm', language: 'te-IN', incognito });
          if (transcript.trim()) await handleTranscript(transcript);
          else setError('I could not understand that audio. Please speak once more.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'OpenRouter could not transcribe that audio.');
        }
      };
      rec.start(250);
      setListening(true);
    } catch {
      setError('Please allow microphone access to start voice-to-voice practice.');
    }
  };

  const reset = () => {
    if (recorder.current) recorder.current.onstop = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    mediaRef.current?.getTracks().forEach((track) => track.stop());
    audioRef.current?.pause();
    audioRef.current = null;
    turnsRef.current = [];
    setTurns([]);
    setLastHeard('');
    setLastReply(STARTER);
    setListening(false);
    setSpeaking(false);
    setBusy(false);
    setError('');
  };

  const active = listening || busy || speaking;

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col items-center justify-center gap-6">
        <div className="w-full text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-violet-700 dark:text-violet-200"><Sparkles className="h-3.5 w-3.5" /> NAMELESS LABS · VOICE LEARNING</div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">Speak. Learn. Get confident.</h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">100% voice-first English practice, explained naturally in Telugu.</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {(Object.keys(MODE_COPY) as LessonMode[]).map((key) => <button key={key} onClick={() => setMode(key)} disabled={active} className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${mode === key ? 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-200' : 'border-zinc-200 bg-white/60 text-zinc-500 hover:border-violet-300 dark:border-white/10 dark:bg-white/[0.03]'} disabled:opacity-50`}>{MODE_COPY[key].title}</button>)}
          <select aria-label="English level" value={level} onChange={(event) => setLevel(event.target.value)} className="rounded-full border border-zinc-200 bg-white/70 px-3 py-2 text-xs text-zinc-600 outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200"><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select>
        </div>

        <section className="flex w-full max-w-2xl flex-col items-center rounded-[2rem] border border-zinc-200/80 bg-white/80 px-5 py-8 shadow-xl shadow-violet-950/[0.04] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#101016]/80 sm:px-10 sm:py-10">
          <div className={`learn-voice-orb ${listening ? 'is-listening' : speaking ? 'is-speaking' : busy ? 'is-thinking' : ''}`} aria-label={listening ? 'Listening' : speaking ? 'Speaking' : busy ? 'Thinking' : 'Nameless English ready'}>
            <span /><span /><span /><div className="relative z-10 flex h-full w-full items-center justify-center"><AudioLines className="h-10 w-10 text-white" /></div>
          </div>
          <p className="mt-7 text-lg font-semibold text-zinc-900 dark:text-white">{listening ? 'I’m listening…' : busy ? 'Thinking of how to help…' : speaking ? 'Your coach is speaking…' : 'Ready when you are.'}</p>
          <p className="mt-1 max-w-sm text-center text-xs leading-relaxed text-zinc-500">{listening ? 'Speak naturally in Telugu, English, or both. Tap when you finish.' : busy ? 'Your words are being understood and turned into a natural reply.' : speaking ? 'Listen, then tap the microphone to continue.' : 'Tap the microphone, say anything, and hear your English coach reply.'}</p>
          <button onClick={() => listening ? stopRecording() : void startRecording()} disabled={busy || speaking} className={`mt-7 flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition-all duration-300 hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50 ${listening ? 'bg-rose-500 shadow-rose-500/25 ring-8 ring-rose-500/10' : 'bg-violet-600 shadow-violet-600/25 ring-8 ring-violet-500/10 hover:bg-violet-500'}`} aria-label={listening ? 'Finish speaking' : 'Start speaking'}>{listening ? <MicOff className="h-8 w-8" /> : <Mic className="h-8 w-8" />}</button>
          <p className="mt-3 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">{listening ? 'Tap to send your voice' : busy ? 'OpenRouter · processing' : speaking ? 'Audio response' : 'Tap to speak'}</p>

          {error && <div role="alert" className="mt-5 max-w-md rounded-xl border border-rose-400/20 bg-rose-500/[0.06] px-4 py-3 text-center text-xs text-rose-600 dark:text-rose-300">{error}</div>}

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 border-t border-zinc-200/70 pt-5 dark:border-white/[0.07]">
            <button onClick={() => setCaptions((value) => !value)} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"><BookOpen className="h-3.5 w-3.5" /> {captions ? 'Hide captions' : 'Show captions'}</button>
            <button onClick={reset} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"><RotateCcw className="h-3.5 w-3.5" /> New session</button>
            {speaking && <button onClick={() => { audioRef.current?.pause(); setSpeaking(false); }} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"><VolumeX className="h-3.5 w-3.5" /> Stop voice</button>}
          </div>
          {captions && <div ref={scrollRef} className="mt-5 max-h-56 w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-zinc-200/70 bg-zinc-50/80 p-4 text-left dark:border-white/[0.07] dark:bg-white/[0.03]">
            {turns.length === 0 && <p className="text-center text-xs text-zinc-400">Your conversation captions will appear here.</p>}
            {turns.map((turn, index) => <div key={index} className={turn.role === 'user' ? 'text-right' : 'text-left'}><span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-zinc-400">{turn.role === 'user' ? 'You said' : 'Coach said'}</span><p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-200">{turn.text}</p></div>)}
          </div>}
        </section>

        <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-zinc-200/70 bg-white/60 p-4 text-center dark:border-white/[0.07] dark:bg-white/[0.03]"><Mic className="mx-auto mb-2 h-4 w-4 text-violet-500" /><p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">You speak</p><p className="mt-1 text-[10px] text-zinc-500">Telugu, English or both</p></div>
          <div className="rounded-2xl border border-zinc-200/70 bg-white/60 p-4 text-center dark:border-white/[0.07] dark:bg-white/[0.03]"><Sparkles className="mx-auto mb-2 h-4 w-4 text-violet-500" /><p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">AI understands</p><p className="mt-1 text-[10px] text-zinc-500">OpenRouter speech + chat</p></div>
          <div className="rounded-2xl border border-zinc-200/70 bg-white/60 p-4 text-center dark:border-white/[0.07] dark:bg-white/[0.03]"><Volume2 className="mx-auto mb-2 h-4 w-4 text-violet-500" /><p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">AI speaks back</p><p className="mt-1 text-[10px] text-zinc-500">Natural spoken coaching</p></div>
        </div>
      </div>
    </div>
  );
}
