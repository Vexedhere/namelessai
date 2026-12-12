import type { UserSettings, VoiceLanguage, VoiceName } from '../types';
import { speakVoiceApi, streamChatCompletion } from './api';

export interface LiveVoiceCallbacks {
  onState: (state: 'connecting' | 'listening' | 'speaking' | 'idle') => void;
  onTranscript: (role: 'user' | 'assistant', text: string) => void;
  onLevel: (level: number) => void;
  onError: (message: string) => void;
}

type RecognitionResult = { isFinal: boolean; [index: number]: { transcript: string } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };

export async function openLiveVoiceSession(options: {
  aiName: string;
  language: VoiceLanguage;
  voiceName: VoiceName;
  incognito: boolean;
  settings: UserSettings;
  selectedModel: string;
  callbacks: LiveVoiceCallbacks;
}): Promise<() => void> {
  const { callbacks } = options;
  const speechWindow = window as any;
  const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
  if (!Recognition) throw new Error('Live voice needs Chrome or Edge speech recognition. Use the orb recording button for the standard voice mode.');

  callbacks.onState('connecting');
  const recognition = new Recognition();
  recognition.lang = options.language;
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  let stopped = false;
  let processing = false;
  let audio: HTMLAudioElement | null = null;
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  const startRecognition = () => {
    if (stopped || processing) return;
    try {
      recognition.start();
      callbacks.onState('listening');
      callbacks.onLevel(0.18);
    } catch {
      // Recognition can throw InvalidStateError if the browser is already starting it.
    }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    processing = false;
    try { recognition.stop(); } catch {}
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    callbacks.onLevel(0);
    callbacks.onState('idle');
  };

  const handleUtterance = async (spokenText: string) => {
    const text = spokenText.trim();
    if (!text || stopped || processing) return;
    processing = true;
    history.push({ role: 'user', content: text });
    callbacks.onTranscript('user', text);
    callbacks.onState('connecting');
    callbacks.onLevel(0);

    try {
      let reply = '';
      await streamChatCompletion({
        messages: history.slice(-12),
        model: options.selectedModel,
        settings: options.settings,
        incognito: options.incognito,
        languageHint: options.language,
        onChunk: (chunk) => { reply += chunk; },
      });
      reply = reply.trim();
      if (stopped) return;
      if (reply) {
        history.push({ role: 'assistant', content: reply });
        callbacks.onTranscript('assistant', reply);
      }

      if (reply && options.settings.voiceAutoSpeak) {
        callbacks.onState('speaking');
        const speech = await speakVoiceApi({
          text: reply,
          voiceName: options.voiceName,
          language: options.language,
          incognito: options.incognito,
        });
        if (stopped) return;
        audio = new Audio(`data:${speech.mimeType};base64,${speech.base64Wav}`);
        await new Promise<void>((resolve, reject) => {
          if (!audio) return resolve();
          audio.onended = () => resolve();
          audio.onerror = () => reject(new Error('Voice playback failed.'));
          void audio.play().catch(reject);
        });
        audio = null;
      }
    } catch (error) {
      if (!stopped) callbacks.onError(error instanceof Error ? error.message : 'Live voice turn failed.');
    } finally {
      processing = false;
      if (!stopped) startRecognition();
    }
  };

  recognition.onresult = (event: RecognitionEvent) => {
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result?.isFinal) finalText += `${result[0]?.transcript || ''} `;
    }
    if (finalText.trim()) {
      try { recognition.stop(); } catch {}
      void handleUtterance(finalText);
    }
  };
  recognition.onerror = (event: any) => {
    if (stopped || ['no-speech', 'aborted'].includes(event?.error)) return;
    callbacks.onError(event?.error === 'not-allowed'
      ? 'Microphone permission was denied. Allow microphone access in browser settings.'
      : `Speech recognition error: ${event?.error || 'unknown error'}`);
  };
  recognition.onend = () => {
    if (!stopped && !processing) startRecognition();
  };

  startRecognition();
  return stop;
}
