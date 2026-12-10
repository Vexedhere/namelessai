import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  const [session, setSession] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [captions, setCaptions] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const mediaRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  const sessionRef = useRef(false);
  const mutedRef = useRef(false);
  const busyRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const silenceSinceRef = useRef<number | null>(null);
  const speechStartedRef = useRef<number | null>(null);
  const heardSpeechRef = useRef(false);
  const startedAtRef = useRef(0);
  const startListeningRef = useRef<() => void>(() => {});
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { turnsRef.current = turns; }, [turns]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => () => {
    sessionRef.current = false;
    cancelAnimationFrame(rafRef.current);
    if (recorder.current && recorder.current.state === 'recording') {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    mediaRef.current?.getTracks().forEach((track) => track.stop());
    try { audioSourceRef.current?.stop(); } catch { /* source may already have ended */ }
    audioSourceRef.current = null;
    void audioContextRef.current?.close();
  }, []);

  const coachPrompt = [
    'You are Nameless English, a friendly, highly capable voice-first English tutor built by Nameless Labs for Telugu speakers.',
    'This is a live spoken conversation. Understand Telugu script, Roman Telugu and English, including natural code-switching.',
    'Use natural conversational Andhra/Telangana Telugu when explaining a correction. Never shame the learner.',
    'Learner level: ' + level + '. Activity: ' + MODE_COPY[mode].instruction,
    'Correct only one or two useful mistakes, briefly explain in Telugu, give a natural English phrase, then ask one short follow-up question.',
    'Keep replies concise and natural to speak aloud. No markdown, bullets, emojis, headings, or long written lessons.',
    'Never claim to score pronunciation from a transcript. Encourage the learner warmly.',
  ].join('\n');

  const startListening = useCallback(() => {
    if (!sessionRef.current || mutedRef.current || busyRef.current || !mediaRef.current) return;
    try {
      const stream = mediaRef.current;
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      const rec = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined);
      recorder.current = rec;
      chunks.current = [];
      heardSpeechRef.current = false;
      silenceSinceRef.current = null;
      speechStartedRef.current = null;
      startedAtRef.current = Date.now();
      rec.ondataavailable = (event) => { if (event.data.size > 0) chunks.current.push(event.data); };
      rec.onerror = () => setError('Microphone recording failed. Please check your microphone and try again.');
      rec.onstop = async () => {
        cancelAnimationFrame(rafRef.current);
        setListening(false);
        if (!sessionRef.current) return;
        const blob = new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' });
        if (!blob.size || !heardSpeechRef.current) {
          if (sessionRef.current) window.setTimeout(() => startListeningRef.current(), 250);
          return;
        }
        setBusy(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
            reader.onerror = () => reject(new Error('Could not read microphone audio.'));
            reader.readAsDataURL(blob);
          });
          const transcript = await transcribeVoiceApi({ base64Audio: base64, mimeType: blob.type || 'audio/webm', language: 'te-IN', incognito });
          setBusy(false);
          if (transcript.trim()) await handleTranscript(transcript);
          else if (sessionRef.current) startListeningRef.current();
        } catch (err) {
          setBusy(false);
          setError(err instanceof Error ? err.message : 'OpenRouter could not understand that audio.');
          if (sessionRef.current) window.setTimeout(() => startListeningRef.current(), 700);
        }
      };
      rec.start(250);
      setListening(true);
      const analyser = analyserRef.current;
      if (analyser) {
        const samples = new Uint8Array(analyser.fftSize);
        const monitor = () => {
          if (!sessionRef.current || recorder.current !== rec || rec.state !== 'recording') return;
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i++) { const value = (samples[i] - 128) / 128; sum += value * value; }
          const rms = Math.sqrt(sum / samples.length);
          const now = Date.now();
          // Calibrated permissive VAD: laptop microphones often produce RMS below 0.02.
          if (rms > 0.008) {
            if (speechStartedRef.current === null) speechStartedRef.current = now;
            if (now - speechStartedRef.current > 180) heardSpeechRef.current = true;
            silenceSinceRef.current = null;
          } else {
            speechStartedRef.current = null;
            if (heardSpeechRef.current && silenceSinceRef.current === null) silenceSinceRef.current = now;
          }
          const silenceDone = silenceSinceRef.current !== null && now - silenceSinceRef.current > 1500;
          const maxLength = now - startedAtRef.current > 22000;
          if ((silenceDone && now - startedAtRef.current > 900) || maxLength) rec.stop();
          else rafRef.current = requestAnimationFrame(monitor);
        };
        rafRef.current = requestAnimationFrame(monitor);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the microphone.');
    }
  }, [incognito]);
  useEffect(() => { startListeningRef.current = startListening; }, [startListening]);

  const speak = async (text: string) => {
    try {
      const context = audioContextRef.current;
      if (!context) throw new Error('Audio session is not ready. End the session and start again.');
      setSpeaking(true);
      await context.resume();
      const audio = await speakVoiceApi({ text: text.slice(0, 1100), voiceName: settings.voiceName, language: 'te-IN', incognito });
      if (!audio.base64Wav) throw new Error('The speech service returned an empty audio response.');
      const binary = atob(audio.base64Wav);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const audioBuffer = await context.decodeAudioData(bytes.buffer.slice(0));
      if (!sessionRef.current) { setSpeaking(false); return; }
      const source = context.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(context.destination);
      audioSourceRef.current = source;
      source.onended = () => {
        if (audioSourceRef.current === source) audioSourceRef.current = null;
        setSpeaking(false);
        if (sessionRef.current && !mutedRef.current) window.setTimeout(() => startListeningRef.current(), 300);
      };
      source.start(0);
    } catch (err) {
      setSpeaking(false);
      onNotify('error', 'Could not play the voice reply', err instanceof Error ? err.message : 'Check the OpenRouter speech model and API key.');
      if (sessionRef.current && !mutedRef.current) window.setTimeout(() => startListeningRef.current(), 500);
    }
  };

  const handleTranscript = async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean || busyRef.current) return;
    setError('');
    const next = [...turnsRef.current, { role: 'user' as const, text: clean }];
    turnsRef.current = next;
    setTurns(next);
    busyRef.current = true;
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
      busyRef.current = false;
      setBusy(false);
      await speak(answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach Nameless English through OpenRouter.');
      turnsRef.current = turnsRef.current.slice(0, -1);
      setTurns(turnsRef.current);
      busyRef.current = false;
      setBusy(false);
      if (sessionRef.current) window.setTimeout(() => startListeningRef.current(), 800);
    }
  };

  const startSession = async () => {
    setError('');
    try {
      const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) throw new Error('This browser does not support live audio.');
      // Unlock Web Audio immediately inside the Start button gesture, before permission prompts.
      const context = new AudioContextClass();
      audioContextRef.current = context;
      await context.resume();
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      mediaRef.current = media;
      const source = context.createMediaStreamSource(media);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      // Keep the analyser in the audio graph without feeding microphone audio to speakers.
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      analyser.connect(silentGain);
      silentGain.connect(context.destination);
      analyserRef.current = analyser;
      sessionRef.current = true;
      setSession(true);
      setMuted(false);
      // Let the tutor welcome the learner before opening the microphone loop.
      await speak('Hey! Welcome to Nameless English. Shall we start our session today? We can practise slowly, in English or Telugu. Tell me, how are you feeling today?');
    } catch (err) {
      mediaRef.current?.getTracks().forEach((track) => track.stop());
      mediaRef.current = null;
      void audioContextRef.current?.close();
      audioContextRef.current = null;
      setError(err instanceof Error ? err.message : 'Please allow microphone access to start your voice session.');
    }
  };

  const endSession = () => {
    sessionRef.current = false;
    setSession(false);
    setListening(false);
    setSpeaking(false);
    busyRef.current = false;
    setBusy(false);
    cancelAnimationFrame(rafRef.current);
    if (recorder.current?.state === 'recording') {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    mediaRef.current?.getTracks().forEach((track) => track.stop());
    mediaRef.current = null;
    try { audioSourceRef.current?.stop(); } catch { /* source may already have ended */ }
    audioSourceRef.current = null;
    void audioContextRef.current?.close();
    audioContextRef.current = null;
    analyserRef.current = null;
  };

  const toggleMute = () => {
    if (muted) {
      setMuted(false);
      mutedRef.current = false;
      if (sessionRef.current) startListeningRef.current();
    } else {
      setMuted(true);
      mutedRef.current = true;
      if (recorder.current?.state === 'recording') {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      cancelAnimationFrame(rafRef.current);
      setListening(false);
    }
  };

  const reset = () => {
    endSession();
    turnsRef.current = [];
    setTurns([]);
    setError('');
  };

  const active = listening || busy || speaking;
  const status = speaking ? 'Speaking' : busy ? 'Thinking' : listening ? 'Listening' : muted ? 'Microphone muted' : session ? 'Ready' : 'Ready to connect';

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center gap-7">
        <div className="w-full text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-violet-700 dark:text-violet-200"><Sparkles className="h-3.5 w-3.5" /> NAMELESS LABS · LIVE ENGLISH</div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">Just talk. We’re listening.</h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">A natural Telugu + English conversation. No typing. No repeated tap-to-talk.</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          {(Object.keys(MODE_COPY) as LessonMode[]).map((key) => <button key={key} onClick={() => setMode(key)} disabled={active} className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${mode === key ? 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-200' : 'border-zinc-200 bg-white/60 text-zinc-500 hover:border-violet-300 dark:border-white/10 dark:bg-white/[0.03]'} disabled:opacity-50`}>{MODE_COPY[key].title}</button>)}
          <select aria-label="English level" value={level} onChange={(event) => setLevel(event.target.value)} disabled={session} className="rounded-full border border-zinc-200 bg-white/70 px-3 py-2 text-xs text-zinc-600 outline-none dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 disabled:opacity-50"><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select>
        </div>

        <section className="flex w-full max-w-2xl flex-col items-center rounded-[2rem] border border-zinc-200/80 bg-white/80 px-5 py-9 shadow-xl shadow-violet-950/[0.04] backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#101016]/80 sm:px-10 sm:py-12">
          <div className={`learn-voice-orb learn-voice-orb-live ${listening ? 'is-listening' : speaking ? 'is-speaking' : busy ? 'is-thinking' : ''} ${session && !active ? 'is-idle' : ''}`} role="img" aria-label={status}>
            <span /><span /><span />
            <div className="learn-voice-core"><AudioLines className="h-10 w-10 text-white" /></div>
          </div>
          <p className="mt-8 text-xl font-semibold text-zinc-900 dark:text-white">{status}</p>
          <p className="mt-1 max-w-sm text-center text-xs leading-relaxed text-zinc-500">{!session ? 'Connect once, allow microphone access, and start talking. The conversation will flow automatically.' : muted ? 'Your microphone is paused. Unmute whenever you want to continue.' : listening ? 'Speak naturally. I’ll know when you finish and reply automatically.' : busy ? 'Understanding you and preparing a spoken reply…' : speaking ? 'Listen. I’ll automatically hear you again when I finish.' : 'I’m here. Say hello whenever you’re ready.'}</p>

          {!session ? (
            <button onClick={() => void startSession()} className="mt-8 inline-flex items-center gap-2 rounded-full bg-violet-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:scale-[1.03] hover:bg-violet-500"><Mic className="h-4 w-4" /> Start talking</button>
          ) : (
            <div className="mt-8 flex items-center gap-3">
              <button onClick={toggleMute} className={`flex h-12 w-12 items-center justify-center rounded-full border transition ${muted ? 'border-rose-400/30 bg-rose-500/10 text-rose-500' : 'border-zinc-200 bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200'}`} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}>{muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}</button>
              <button onClick={endSession} className="rounded-full border border-rose-400/25 bg-rose-500/10 px-5 py-3 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/15 dark:text-rose-300">End conversation</button>
            </div>
          )}
          {error && <div role="alert" className="mt-5 max-w-md rounded-xl border border-rose-400/20 bg-rose-500/[0.06] px-4 py-3 text-center text-xs text-rose-600 dark:text-rose-300">{error}</div>}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 border-t border-zinc-200/70 pt-5 dark:border-white/[0.07]">
            <button onClick={() => setCaptions((value) => !value)} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"><BookOpen className="h-3.5 w-3.5" /> {captions ? 'Hide captions' : 'Optional captions'}</button>
            <button onClick={reset} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"><RotateCcw className="h-3.5 w-3.5" /> New session</button>
            {speaking && <button onClick={() => { try { audioSourceRef.current?.stop(); } catch { /* source may already have ended */ } audioSourceRef.current = null; setSpeaking(false); if (sessionRef.current && !mutedRef.current) startListeningRef.current(); }} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-white/[0.05]"><VolumeX className="h-3.5 w-3.5" /> Stop reply</button>}
          </div>
          {captions && <div ref={scrollRef} className="mt-5 max-h-56 w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-zinc-200/70 bg-zinc-50/80 p-4 text-left dark:border-white/[0.07] dark:bg-white/[0.03]">
            {turns.length === 0 && <p className="text-center text-xs text-zinc-400">Your live conversation captions will appear here.</p>}
            {turns.map((turn, index) => <div key={index} className={turn.role === 'user' ? 'text-right' : 'text-left'}><span className="mb-1 block text-[9px] font-semibold uppercase tracking-wider text-zinc-400">{turn.role === 'user' ? 'You said' : 'Nameless English'}</span><p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-200">{turn.text}</p></div>)}
          </div>}
        </section>
        <p className="text-center text-[11px] text-zinc-400"><Volume2 className="mr-1 inline h-3.5 w-3.5" /> OpenRouter voice · Telugu + English · Hands-free turn taking</p>
      </div>
    </div>
  );
}
