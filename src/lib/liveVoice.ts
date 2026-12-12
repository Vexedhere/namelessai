import { GoogleGenAI, Modality } from '@google/genai';
import type { VoiceLanguage, VoiceName } from '../types';
import { createLiveVoiceToken } from './api';

export interface LiveVoiceCallbacks {
  onState: (state: 'connecting' | 'listening' | 'speaking' | 'idle') => void;
  onTranscript: (role: 'user' | 'assistant', text: string) => void;
  onLevel: (level: number) => void;
  onError: (message: string) => void;
}

export async function openLiveVoiceSession(options: {
  aiName: string;
  language: VoiceLanguage;
  voiceName: VoiceName;
  incognito: boolean;
  callbacks: LiveVoiceCallbacks;
}): Promise<() => void> {
  const { callbacks } = options;
  callbacks.onState('connecting');
  const { token, model } = await createLiveVoiceToken(options);
  const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: 'v1alpha' } });
  let session: any;
  let stream: MediaStream | null = null;
  let inputContext: AudioContext | null = null;
  let outputContext: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let mutedGain: GainNode | null = null;
  let stopped = false;
  let playbackCursor = 0;
  const activeSources = new Set<AudioBufferSourceNode>();

  const stop = () => {
    if (stopped) return;
    stopped = true;
    try { processor?.disconnect(); source?.disconnect(); mutedGain?.disconnect(); } catch {}
    stream?.getTracks().forEach((track) => track.stop());
    activeSources.forEach((node) => { try { node.stop(); } catch {} });
    activeSources.clear();
    void inputContext?.close().catch(() => {});
    void outputContext?.close().catch(() => {});
    try { session?.close(); } catch {}
    callbacks.onLevel(0);
    callbacks.onState('idle');
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    inputContext = new AudioContext({ sampleRate: 16000 });
    outputContext = new AudioContext({ sampleRate: 24000 });
    await Promise.all([inputContext.resume(), outputContext.resume()]);

    session = await ai.live.connect({
      model,
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
      callbacks: {
        onmessage: (message: any) => {
          if (stopped) return;
          const server = message.serverContent;
          const inputText = server?.inputTranscription?.text;
          const outputText = server?.outputTranscription?.text;
          if (inputText) callbacks.onTranscript('user', inputText);
          if (outputText) callbacks.onTranscript('assistant', outputText);
          if (server?.interrupted) {
            activeSources.forEach((node) => { try { node.stop(); } catch {} });
            activeSources.clear();
            playbackCursor = outputContext?.currentTime || 0;
            callbacks.onState('listening');
          }
          const parts = server?.modelTurn?.parts || [];
          for (const part of parts) {
            const encoded = part.inlineData?.data;
            if (!encoded || !outputContext) continue;
            const binary = atob(encoded);
            const pcm = new Int16Array(binary.length / 2);
            for (let i = 0; i < pcm.length; i++) {
              pcm[i] = (binary.charCodeAt(i * 2) & 255) | (binary.charCodeAt(i * 2 + 1) << 8);
            }
            const buffer = outputContext.createBuffer(1, pcm.length, 24000);
            const channel = buffer.getChannelData(0);
            for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i] / 32768;
            const player = outputContext.createBufferSource();
            player.buffer = buffer;
            player.connect(outputContext.destination);
            const startAt = Math.max(outputContext.currentTime + 0.025, playbackCursor);
            playbackCursor = startAt + buffer.duration;
            activeSources.add(player);
            player.onended = () => {
              activeSources.delete(player);
              if (!stopped && activeSources.size === 0) callbacks.onState('listening');
            };
            player.start(startAt);
            callbacks.onState('speaking');
          }
          if (server?.turnComplete && activeSources.size === 0) callbacks.onState('listening');
        },
        onerror: (event: any) => callbacks.onError(event?.message || 'Live voice connection failed.'),
        onclose: () => { if (!stopped) callbacks.onState('idle'); },
      },
    });

    source = inputContext.createMediaStreamSource(stream);
    processor = inputContext.createScriptProcessor(4096, 1, 1);
    mutedGain = inputContext.createGain();
    mutedGain.gain.value = 0;
    source.connect(processor);
    processor.connect(mutedGain);
    mutedGain.connect(inputContext.destination);
    processor.onaudioprocess = (event) => {
      if (stopped || !session) return;
      const input = event.inputBuffer.getChannelData(0);
      let energy = 0;
      const pcm = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const sample = Math.max(-1, Math.min(1, input[i]));
        pcm[i] = sample < 0 ? sample * 32768 : sample * 32767;
        energy += sample * sample;
      }
      callbacks.onLevel(Math.min(1, Math.sqrt(energy / input.length) * 5));
      const bytes = new Uint8Array(pcm.buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      session.sendRealtimeInput({ audio: { data: btoa(binary), mimeType: 'audio/pcm;rate=16000' } });
    };
    callbacks.onState('listening');
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
