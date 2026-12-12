import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Mic,
  MicOff,
  Send,
  Shield,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { speakVoiceApi, streamChatCompletion, transcribeVoiceApi } from '../lib/api';
import type { UserSettings, VoiceLanguage, VoiceTranscriptEntry } from '../types';
import { VoiceParticleOrb } from './ui/ParticleCanvas';
import { formatTimestamp } from './ui/Primitives';

interface VoiceWorkspaceProps {
  settings: UserSettings;
  selectedModel: string;
  incognito: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSendTranscriptToChat: (text: string) => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

function playOrbCue(state: OrbState) {
  try {
    const AudioContextCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextCtor) return;
    const context = new AudioContextCtor();
    const notes: Record<OrbState, number[]> = {
      idle: [523.25], listening: [659.25, 783.99],
      thinking: [440, 554.37], speaking: [783.99, 987.77],
    };
    notes[state].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime + index * 0.075;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.035, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.2);
    });
    window.setTimeout(() => { void context.close().catch(() => {}); }, 500);
  } catch {
    // Decorative audio must never interrupt the voice session.
  }
}

const VOICE_LABELS: Record<string, string> = {
  Kore: 'Nova',
  Puck: 'Orion',
  Charon: 'Vega',
  Fenrir: 'Lyra',
  Zephyr: 'Aether',
};

export function VoiceWorkspace({
  settings,
  selectedModel,
  incognito,
  onUpdateSettings,
  onSendTranscriptToChat,
  onNotify,
}: VoiceWorkspaceProps) {
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<VoiceTranscriptEntry[]>([]);
  const [liveStatus, setLiveStatus] = useState('Tap the particle orb to speak');
  const [liveActive, setLiveActive] = useState(false);
  const liveModeRef = useRef(false);
  const speechDetectedRef = useRef(false);
  const silenceSinceRef = useRef<number | null>(null);
  const silenceTriggeredRef = useRef(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    return () => {
      stopAllAudioAndRecording();
    };
  }, []);

  useEffect(() => {
    if (settings.soundCuesEnabled && orbState !== 'idle') playOrbCue(orbState);
  }, [orbState, settings.soundCuesEnabled]);

  const stopMetering = () => {
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  };

  const stopAllAudioAndRecording = () => {
    liveModeRef.current = false;
    setLiveActive(false);
    abortRef.current?.abort();
    abortRef.current = null;
    stopMetering();

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      audioElRef.current = null;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    setOrbState('idle');
    setLiveStatus('Ready — tap the particle orb to speak');
  };

  const handleInterrupt = () => {
    stopAllAudioAndRecording();
    onNotify('info', 'Voice stopped', 'Audio playback and listening interrupted.');
  };

  const startMicMetering = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const normalized = Math.min(1, sum / (data.length * 105));
        setAudioLevel(normalized);
        if (liveModeRef.current && mediaRecorderRef.current?.state === 'recording') {
          if (normalized > 0.035) {
            speechDetectedRef.current = true;
            silenceSinceRef.current = null;
          } else if (speechDetectedRef.current) {
            silenceSinceRef.current ??= Date.now();
            if (!silenceTriggeredRef.current && Date.now() - silenceSinceRef.current > 1050) {
              silenceTriggeredRef.current = true;
              stopListeningAndProcess();
            }
          }
        }
        analyserRafRef.current = requestAnimationFrame(tick);
      };
      analyserRafRef.current = requestAnimationFrame(tick);
    } catch {
      // non-fatal if audio context unavailable
    }
  };

  const startListening = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      mediaStreamRef.current = stream;
      speechDetectedRef.current = false;
      silenceSinceRef.current = null;
      silenceTriggeredRef.current = false;
      startMicMetering(stream);

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        stopMetering();
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;

        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size < 400) {
          setOrbState('idle');
          setLiveStatus(liveModeRef.current ? 'Listening — speak naturally' : 'Recording too short — try speaking clearly.');
          if (liveModeRef.current) window.setTimeout(() => { if (liveModeRef.current) void startListening(); }, 250);
          return;
        }
        await processAudioBlob(blob, mime);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setOrbState('listening');
      setLiveStatus(liveModeRef.current
        ? 'Live · listening — speak naturally'
        : settings.voiceLanguage === 'te-IN'
          ? 'Listening (Telugu / English)... Tap orb again to send'
          : 'Listening... Tap orb again to send'
      );
    } catch (err: any) {
      stopMetering();
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setMicPermission('denied');
        setErrorMsg(
          'Microphone permission was denied. Allow microphone access in your browser site settings to use Voice.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start microphone.');
      }
      setOrbState('idle');
      if (liveModeRef.current) {
        liveModeRef.current = false;
        setLiveActive(false);
        setLiveStatus('Live voice stopped — check microphone permission and try again.');
      }
    }
  };

  const stopListeningAndProcess = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      setOrbState('thinking');
      setLiveStatus('Transcribing your voice...');
      mediaRecorderRef.current.stop();
    }
  };

  const processAudioBlob = async (blob: Blob, mimeType: string) => {
    setOrbState('thinking');
    setLiveStatus('Transcribing audio...');
    try {
      const base64Audio = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to encode audio.'));
        reader.readAsDataURL(blob);
      });

      const userText = await transcribeVoiceApi({
        base64Audio,
        mimeType: mimeType.split(';')[0],
        language: settings.voiceLanguage,
        incognito,
      });

      if (!userText.trim()) {
        setOrbState('idle');
        setLiveStatus(liveModeRef.current ? 'No speech detected — listening again' : 'No speech detected. Tap to try again.');
        if (liveModeRef.current) window.setTimeout(() => { if (liveModeRef.current) void startListening(); }, 250);
        return;
      }

      const userEntry: VoiceTranscriptEntry = {
        id: `v_u_${Date.now()}`,
        role: 'user',
        text: userText,
        language: settings.voiceLanguage,
        timestamp: new Date().toISOString(),
      };
      const updatedHistory = [...transcripts, userEntry];
      setTranscripts(updatedHistory);
      setLiveStatus(`${settings.aiName} is thinking...`);

      const controller = new AbortController();
      abortRef.current = controller;

      let replyText = '';
      await streamChatCompletion({
        messages: updatedHistory.slice(-10).map((t) => ({ role: t.role, content: t.text })),
        // Voice conversations always use the configured OpenRouter route, never the Gemini chat route.
        model: selectedModel.startsWith('openrouter/') || selectedModel === 'nameless-atlas' || selectedModel === 'nameless-pulse' ? selectedModel : 'nameless-pulse',
        settings,
        incognito,
        languageHint: settings.voiceLanguage,
        signal: controller.signal,
        onChunk: (chunk) => {
          replyText += chunk;
        },
      });

      const aiEntry: VoiceTranscriptEntry = {
        id: `v_a_${Date.now()}`,
        role: 'assistant',
        text: replyText.trim(),
        language: settings.voiceLanguage,
        timestamp: new Date().toISOString(),
      };
      setTranscripts((prev) => [...prev, aiEntry]);

      if ((settings.voiceAutoSpeak || liveModeRef.current) && replyText.trim()) {
        setOrbState('speaking');
        setLiveStatus('Synthesizing neural voice...');
        try {
          const { base64Wav, mimeType: audioMime } = await speakVoiceApi({
            text: replyText,
            voiceName: settings.voiceName,
            language: settings.voiceLanguage,
            incognito,
          });
          const audio = new Audio(`data:${audioMime};base64,${base64Wav}`);
          audioElRef.current = audio;
          setLiveStatus(`${settings.aiName} is speaking...`);
          audio.onended = () => {
            audioElRef.current = null;
            setOrbState('idle');
            setLiveStatus('Ready — tap the particle orb to speak');
            if (liveModeRef.current || settings.voiceAssistantLoop) {
              window.setTimeout(() => { if (liveModeRef.current || settings.voiceAssistantLoop) void startListening(); }, 220);
            }
          };
          audio.onerror = () => {
            audioElRef.current = null;
            setOrbState('idle');
            setLiveStatus('Audio playback ended.');
            if (liveModeRef.current) window.setTimeout(() => { if (liveModeRef.current) void startListening(); }, 220);
          };
          await audio.play();
        } catch {
          if ('speechSynthesis' in window) {
            const utter = new SpeechSynthesisUtterance(replyText.slice(0, 500));
            utter.lang = settings.voiceLanguage;
            utter.onend = () => {
              setOrbState('idle');
              setLiveStatus(liveModeRef.current ? 'Live · listening — speak naturally' : 'Ready — tap the particle orb to speak');
              if (liveModeRef.current || settings.voiceAssistantLoop) window.setTimeout(() => { if (liveModeRef.current || settings.voiceAssistantLoop) void startListening(); }, 220);
            };
            window.speechSynthesis.speak(utter);
          } else {
            setOrbState('idle');
            setLiveStatus('Response transcribed (audio playback unavailable).');
            if (liveModeRef.current) window.setTimeout(() => { if (liveModeRef.current) void startListening(); }, 220);
          }
        }
      } else {
        setOrbState('idle');
        setLiveStatus('Response ready.');
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Voice processing failed.';
        setErrorMsg(msg);
        onNotify('error', 'Voice error', msg);
      }
      setOrbState('idle');
      setLiveStatus('Ready — tap the particle orb to speak');
    }
  };

  const toggleLiveConversation = async () => {
    if (liveModeRef.current) {
      liveModeRef.current = false;
      setLiveActive(false);
      stopAllAudioAndRecording();
      setLiveStatus('Live conversation ended.');
      return;
    }
    setErrorMsg(null);
    liveModeRef.current = true;
    setLiveActive(true);
    setLiveStatus('Live · listening — speak naturally');
    onNotify('info', 'OpenRouter voice ready', 'Speak naturally. NamelessAI detects pauses, responds, and listens again.');
    await startListening();
  };

  const handleOrbClick = () => {
    if (orbState === 'idle') {
      startListening();
    } else if (orbState === 'listening') {
      stopListeningAndProcess();
    } else {
      handleInterrupt();
    }
  };

  const stateLabel: Record<OrbState, string> = {
    idle: 'Idle',
    listening: 'Listening',
    thinking: 'Thinking',
    speaking: 'Speaking',
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Reactive 3D Particle Voice Orb */}
        <div className="lg:col-span-5 squircle-card voice-live-card border border-zinc-200/80 dark:border-white/[0.09] bg-white/94 dark:bg-[#111117]/92 p-6 flex flex-col items-center text-center">
          <div className="w-full flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
              Nameless Voice
            </span>
            <div className="inline-flex items-center rounded-xl bg-zinc-100 dark:bg-white/[0.05] p-0.5 border border-zinc-200 dark:border-white/[0.07]">
              {(['en-US', 'te-IN'] as VoiceLanguage[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onUpdateSettings({ voiceLanguage: lang })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    settings.voiceLanguage === lang
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {lang === 'en-US' ? 'English' : 'తెలుగు'}
                </button>
              ))}
            </div>
          </div>

          {/* 3D Reactive Particle Sphere Button */}
          <button
            type="button"
            onClick={handleOrbClick}
            aria-label={
              orbState === 'idle'
                ? 'Start voice recording'
                : orbState === 'listening'
                  ? 'Stop recording and send'
                  : 'Interrupt voice assistant'
            }
            className="relative voice-orb-shell w-[240px] h-[240px] rounded-full flex items-center justify-center focus-visible:outline-2 focus-visible:outline-violet-500 cursor-pointer my-1 group"
          >
            <VoiceParticleOrb
              state={orbState}
              audioLevel={audioLevel}
              reducedMotion={settings.reducedMotion}
            />
            <span className="absolute flex flex-col items-center justify-center pointer-events-none">
              <span className="w-12 h-12 rounded-2xl bg-[#09090D]/85 border border-white/15 flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform">
                {orbState === 'listening' ? (
                  <Square className="w-4 h-4 fill-violet-400 text-violet-400" />
                ) : orbState === 'speaking' ? (
                  <Volume2 className="w-5 h-5 text-emerald-400" />
                ) : micPermission === 'denied' ? (
                  <MicOff className="w-5 h-5 text-red-400" />
                ) : (
                  <Mic className="w-5 h-5 text-zinc-100" />
                )}
              </span>
              <span className="text-[10.5px] font-mono text-zinc-200 bg-black/50 backdrop-blur-xs px-2 py-0.5 rounded-md mt-2">
                {stateLabel[orbState]}
              </span>
            </span>
          </button>

          <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 mt-1">{liveStatus}</p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Persona: {VOICE_LABELS[settings.voiceName] || 'Nova'} ·{' '}
            {settings.voiceAutoSpeak ? 'Auto-speak on' : 'Text only'}
          </p>

          <div className="flex items-center justify-center gap-2 mt-5 w-full">
            <button
              type="button"
              onClick={toggleLiveConversation}
              disabled={liveActive && orbState === 'thinking'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                liveActive
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.12)]'
                  : 'border-violet-400/30 bg-violet-500/10 text-violet-700 dark:text-violet-200 hover:bg-violet-500/20'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${liveActive ? 'bg-emerald-400 animate-pulse' : 'bg-violet-400'}`} />
              {liveActive ? 'End Live' : 'Start Live'}
            </button>
            <button
              type="button"
              onClick={handleInterrupt}
              disabled={orbState === 'idle'}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-35 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop / Interrupt</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ voiceAutoSpeak: !settings.voiceAutoSpeak })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
            >
              {settings.voiceAutoSpeak ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-violet-500" />
                  <span>Audio On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 w-full rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-left text-xs text-red-600 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-white/[0.07] w-full flex items-start gap-2 text-left text-[11px] text-zinc-500">
            <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-400" />
            <span>
              Voice permissions stay strictly separate from Agent Mode external actions.
            </span>
          </div>
        </div>

        {/* Right: Live Transcript Feed */}
        <div className="lg:col-span-7 squircle-card border border-zinc-200/80 dark:border-white/[0.09] bg-white/94 dark:bg-[#111117]/92 flex flex-col min-h-[440px] max-h-[640px] overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-zinc-200 dark:border-white/[0.07]">
            <div>
              <h2 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                Voice Transcript
              </h2>
              <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                {transcripts.length} entries · {settings.voiceLanguage}
              </p>
            </div>
            {transcripts.length > 0 && (
              <button
                type="button"
                onClick={() => setTranscripts([])}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs text-zinc-500 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {transcripts.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  No voice transcript yet
                </p>
                <p className="text-xs text-zinc-500 mt-1 max-w-sm leading-relaxed">
                  Tap the 3D particle orb to record in English or Telugu. Audio levels animate the
                  sphere live as you speak.
                </p>
              </div>
            ) : (
              transcripts.map((entry) => (
                <div
                  key={entry.id}
                  className={`rounded-2xl p-4 border ${
                    entry.role === 'user'
                      ? 'border-zinc-200 dark:border-white/[0.08] bg-zinc-50/90 dark:bg-[#09090D]/90'
                      : 'border-violet-500/25 bg-violet-500/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 mb-1.5">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {entry.role === 'user' ? 'You' : settings.aiName}
                    </span>
                    <span className="font-mono tabular-nums">
                      {entry.language} · {formatTimestamp(entry.timestamp)}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {entry.text}
                  </p>
                  <div className="flex items-center gap-2.5 mt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(entry.text);
                        onNotify('success', 'Transcript copied');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendTranscriptToChat(entry.text)}
                      className="inline-flex items-center gap-1 text-[11px] text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>Continue in Chat</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
