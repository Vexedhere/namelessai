import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUp,
  BookmarkPlus,
  Bot,
  Check,
  Code2,
  Copy,
  EyeOff,
  FileDown,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  Paperclip,
  Sparkles,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { speakVoiceApi, transcribeVoiceApi } from '../lib/api';
import type {
  AuthUserProfile,
  ChatAttachment,
  ChatMessage,
  Conversation,
  ModelOption,
  UserSettings,
  WorkspaceTab,
} from '../types';
import { AiAvatar, formatBytes, formatTimestamp } from './ui/Primitives';

interface ChatWorkspaceProps {
  conversation: Conversation;
  settings: UserSettings;
  models: ModelOption[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  incognito: boolean;
  user: AuthUserProfile | null;
  streaming: boolean;
  onSendMessage: (content: string, attachments: ChatAttachment[]) => void;
  onStopStreaming: () => void;
  onSaveResponseToLibrary: (message: ChatMessage) => void;
  onSaveConversationToLibrary: (conv: Conversation) => void;
  onConvertConversationToPdf: (conv: Conversation, customPrompt?: string) => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
}

const WELCOME_QUOTES: Array<{ text: string; author: string }> = [
  { text: 'Simplicity is the ultimate sophistication.', author: 'Leonardo da Vinci' },
  { text: 'The best way to predict the future is to invent it.', author: 'Alan Kay' },
  { text: 'Make it work, make it right, make it fast.', author: 'Kent Beck' },
  { text: 'Clarity precedes mastery.', author: 'Robin Sharma' },
  { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { text: 'Action is the foundational key to all success.', author: 'Pablo Picasso' },
  { text: 'Details are not the details. They make the design.', author: 'Charles Eames' },
  { text: 'Stay hungry, stay foolish.', author: 'Steve Jobs' },
  { text: 'What you do every day matters more than what you do once in a while.', author: 'Gretchen Rubin' },
  { text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
  { text: 'Creativity is intelligence having fun.', author: 'Albert Einstein' },
  { text: 'Do one thing every day that pushes your craft forward.', author: 'Nameless Labs' },
  { text: 'Great things are done by a series of small things brought together.', author: 'Vincent van Gogh' },
  { text: 'Focus is a matter of deciding what things you are not going to do.', author: 'John Carmack' },
  { text: 'First, solve the problem. Then, write the code.', author: 'John Johnson' },
  { text: 'Inspiration exists, but it has to find you working.', author: 'Pablo Picasso' },
  { text: 'Quality is not an act, it is a habit.', author: 'Aristotle' },
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'Build something people genuinely love using.', author: 'Nameless Labs' },
  { text: 'Curiosity is the wick in the candle of learning.', author: 'William Arthur Ward' },
  { text: 'Progress, not perfection, builds momentum.', author: 'Nameless Labs' },
  { text: 'Good design is as little design as possible.', author: 'Dieter Rams' },
  { text: 'Every expert was once a beginner who refused to quit.', author: 'Helen Hayes' },
  { text: 'Think deeply, ship cleanly, iterate relentlessly.', author: 'Nameless Labs' },
];

const LAST_QUOTE_KEY = 'namelessai_last_quote_idx';

function pickFreshQuote(): { text: string; author: string } {
  try {
    const lastIdx = Number(localStorage.getItem(LAST_QUOTE_KEY));
    let nextIdx = Math.floor(Math.random() * WELCOME_QUOTES.length);
    if (Number.isInteger(lastIdx) && nextIdx === lastIdx) {
      nextIdx = (nextIdx + 1) % WELCOME_QUOTES.length;
    }
    localStorage.setItem(LAST_QUOTE_KEY, String(nextIdx));
    return WELCOME_QUOTES[nextIdx];
  } catch {
    return WELCOME_QUOTES[Math.floor(Math.random() * WELCOME_QUOTES.length)];
  }
}

const STARTER_CARDS = [
  {
    title: 'Generate an A4 PDF Report',
    subtitle: 'Structured sections, tables & executive summary',
    icon: FileDown,
    prompt:
      'Create a comprehensive PDF report about autonomous AI workspaces, architectural benchmarks, and security best practices.',
  },
  {
    title: 'Analyze Files, Code & Visuals',
    subtitle: 'Drop screenshots, PDFs, CSVs, or code right below',
    icon: ImageIcon,
    prompt:
      'Explain how to design a zero-trust multi-tenant API architecture with rate limiting, token verification, and a comparison table.',
  },
  {
    title: 'Plan an Agent Workflow',
    subtitle: 'Approval-gated Gmail, Drive & PDF automation',
    icon: Bot,
    actionTab: 'agent' as WorkspaceTab,
  },
  {
    title: 'Launch Live Voice Orb',
    subtitle: 'Speak in English or Telugu with neural voice replies',
    icon: Sparkles,
    actionTab: 'voice' as WorkspaceTab,
  },
];

const TEXT_EXTENSIONS = /\.(txt|md|markdown|csv|tsv|json|ts|tsx|js|jsx|mjs|cjs|py|java|go|rs|cpp|c|h|cs|rb|php|sql|html|htm|css|scss|xml|yaml|yml|toml|ini|env|sh|bash|log)$/i;

function isSafeHref(href?: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function detectsPdfRequest(text: string): boolean {
  return /\b(create|generate|make|turn|export|convert)\b[\s\S]{0,45}\bpdf\b/i.test(text);
}

function resolveModelLabel(modelId: string | undefined, models: ModelOption[]): string {
  if (!modelId) return 'Nameless Core 5.3';
  const match = models.find((m) => m.id === modelId);
  if (match) return match.name;
  if (modelId.includes('swift') || modelId.includes('lite')) return 'Nameless Swift 5.3';
  if (modelId.includes('deep')) return 'Nameless Deep 5.3';
  if (modelId.includes('atlas')) return 'Nameless Atlas';
  if (modelId.includes('pulse')) return 'Nameless Pulse';
  return 'Nameless Core 5.3';
}

export function ChatWorkspace({
  conversation,
  settings,
  models,
  selectedModel,
  onSelectModel,
  incognito,
  user,
  streaming,
  onSendMessage,
  onStopStreaming,
  onSaveResponseToLibrary,
  onSaveConversationToLibrary,
  onConvertConversationToPdf,
  onNavigate,
  onNotify,
  onUpdateSettings,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nameAiOpen, setNameAiOpen] = useState(false);
  const [draftAiName, setDraftAiName] = useState(settings.aiName);
  const [draftAvatar, setDraftAvatar] = useState(settings.avatarStyle);
  const [draftPersonality, setDraftPersonality] = useState(settings.personality);

  // Pick a fresh non-repeating quote on every page visit / refresh
  const quote = useMemo(() => pickFreshQuote(), []);

  // Inline Voice Dictation inside Squircle Chatbox
  const [dictating, setDictating] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  // Inline Message Read-Aloud (TTS)
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

  const composerShellRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: settings.reducedMotion ? 'auto' : 'smooth' });
  }, [conversation.messages.length, streaming, settings.reducedMotion]);

  useEffect(() => {
    setAttachments([]);
  }, [incognito]);

  useEffect(() => {
    return () => {
      stopMessageAudio();
      stopDictationCleanup();
    };
  }, []);

  // Zero-re-render pointer tracking for smooth edge glow around the squircle chatbox
  const handleComposerPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = composerShellRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const stopDictationCleanup = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const stopMessageAudio = () => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.currentTime = 0;
      ttsAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setLoadingTtsId(null);
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id || loadingTtsId === msg.id) {
      stopMessageAudio();
      return;
    }
    stopMessageAudio();
    setLoadingTtsId(msg.id);
    try {
      const { base64Wav, mimeType } = await speakVoiceApi({
        text: msg.content,
        voiceName: settings.voiceName,
        language: settings.voiceLanguage,
        incognito,
      });
      const audio = new Audio(`data:${mimeType};base64,${base64Wav}`);
      ttsAudioRef.current = audio;
      setLoadingTtsId(null);
      setSpeakingMsgId(msg.id);
      audio.onended = () => {
        ttsAudioRef.current = null;
        setSpeakingMsgId(null);
      };
      audio.onerror = () => {
        ttsAudioRef.current = null;
        setSpeakingMsgId(null);
      };
      await audio.play();
    } catch {
      setLoadingTtsId(null);
      if ('speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(msg.content.slice(0, 600));
        utter.lang = settings.voiceLanguage;
        utter.onend = () => setSpeakingMsgId(null);
        setSpeakingMsgId(msg.id);
        window.speechSynthesis.speak(utter);
      } else {
        onNotify('error', 'Voice playback unavailable');
      }
    }
  };

  const handleToggleDictation = async () => {
    if (transcribing) return;
    if (dictating) {
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      }
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setDictating(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      onNotify('error', 'Microphone unsupported', 'This browser does not support audio recording.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blobMime = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(chunksRef.current, { type: blobMime });
        if (blob.size < 350) {
          onNotify('info', 'Recording too short', 'Speak clearly and tap the orb again to transcribe.');
          return;
        }
        setTranscribing(true);
        try {
          const base64Audio = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const s = String(reader.result || '');
              resolve(s.includes(',') ? s.split(',')[1] : s);
            };
            reader.onerror = () => reject(new Error('Audio encoding failed.'));
            reader.readAsDataURL(blob);
          });
          const transcript = await transcribeVoiceApi({
            base64Audio,
            mimeType: blobMime,
            language: settings.voiceLanguage,
            incognito,
          });
          if (transcript.trim()) {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()));
            setTimeout(() => {
              if (textareaRef.current) {
                textareaRef.current.focus();
                textareaRef.current.style.height = 'auto';
                textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
              }
            }, 20);
          } else {
            onNotify('info', 'No speech detected');
          }
        } catch (err) {
          onNotify(
            'error',
            'Voice transcription failed',
            err instanceof Error ? err.message : 'Unable to transcribe audio.'
          );
        } finally {
          setTranscribing(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setDictating(true);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        onNotify(
          'error',
          'Microphone permission denied',
          'Allow microphone access in your browser to dictate messages.'
        );
      } else {
        onNotify('error', 'Microphone error', err instanceof Error ? err.message : 'Unable to record.');
      }
    }
  };

  const ingestFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const next: ChatAttachment[] = [];
    for (const file of files.slice(0, 6)) {
      if (file.size > 10 * 1024 * 1024) {
        onNotify('error', 'File too large', '"' + file.name + '" exceeds the 10 MB attachment limit.');
        continue;
      }
      const id = 'att_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const extension = file.name.toLowerCase().split('.').pop() || '';
      const mimeType = file.type || (
        extension === 'pdf' ? 'application/pdf' :
        extension === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' :
        extension === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' :
        extension === 'xls' ? 'application/vnd.ms-excel' : 'application/octet-stream'
      );
      const isImage = file.type.startsWith('image/');
      const isAudio = file.type.startsWith('audio/');
      const isTextLike = file.type.startsWith('text/') || file.type === 'application/json' ||
        file.type === 'application/xml' || TEXT_EXTENSIONS.test(file.name);
      try {
        if (isImage) {
          const bitmap = await createImageBitmap(file);
          const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Image processing is unavailable in this browser.');
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          const blob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Could not compress image.')), 'image/jpeg', 0.58);
          });
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Could not read compressed image.'));
            reader.readAsDataURL(blob);
          });
          if (blob.size > 200 * 1024) throw new Error('Compressed image is still too large. Please use a smaller image.');
          next.push({ id, name: file.name, mimeType: 'image/jpeg', size: blob.size, base64: dataUrl.split(',')[1], dataUrl });
          continue;
        }
        if (isAudio) {
          onNotify('warning', 'Use Voice transcription', '"' + file.name + '" should be transcribed in Voice before attaching its transcript to chat.');
          continue;
        }
        if (isTextLike) {
          const text = await file.text();
          next.push({ id, name: file.name, mimeType, size: file.size, textPreview: text.slice(0, 60000) });
          continue;
        }
        if (extension === 'pdf') {
          const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
          // The browser build needs an explicit, version-matched worker URL.
          // Without this PDF.js throws: "No GlobalWorkerOptions.workerSrc specified".
          pdfjs.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/5.4.394/pdf.worker.min.mjs';
          const pdf = await pdfjs.getDocument({
            data: new Uint8Array(await file.arrayBuffer()),
          }).promise;
          const pages: string[] = [];
          try {
            const count = Math.min(pdf.numPages, 120);
            for (let pageNumber = 1; pageNumber <= count; pageNumber += 1) {
              const page = await pdf.getPage(pageNumber);
              const content = await page.getTextContent();
              pages.push('[Page ' + pageNumber + ']\n' + content.items.map((item: any) => typeof item.str === 'string' ? item.str : '').filter(Boolean).join(' '));
              page.cleanup();
            }
            if (pdf.numPages > count) pages.push('[Only the first ' + count + ' of ' + pdf.numPages + ' pages were extracted.]');
          } finally { await pdf.destroy(); }
          const extracted = pages.join('\n\n').trim();
          next.push({ id, name: file.name, mimeType, size: file.size, textPreview: extracted || '[No selectable text found. This PDF may be scanned or image-only; OCR is required.]' });
          continue;
        }
        if (extension === 'docx') {
          const mammoth = await import('mammoth/mammoth.browser');
          const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
          next.push({ id, name: file.name, mimeType, size: file.size, textPreview: result.value.slice(0, 60000) });
          continue;
        }
        if (extension === 'xlsx' || extension === 'xls') {
          const XLSX = await import('xlsx');
          const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
          const extracted = workbook.SheetNames.slice(0, 30).map((sheetName) =>
            '[Sheet: ' + sheetName + ']\n' + XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName], { blankrows: false })
          ).join('\n\n');
          next.push({ id, name: file.name, mimeType, size: file.size, textPreview: extracted.slice(0, 60000) });
          continue;
        }
        onNotify('warning', 'Unsupported attachment format', '"' + file.name + '" is not supported. Attach PDF, Word, Excel, images, CSV, JSON, Markdown, or code/text files.');
      } catch (error) {
        onNotify('error', 'Could not read file', '"' + file.name + '": ' + (error instanceof Error ? error.message : 'unknown error') + ' Try refreshing NamelessAI and attaching the PDF again.');
      }
    }
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, 6));
      onNotify('success', next.length + ' file' + (next.length === 1 ? '' : 's') + ' attached', 'Documents are extracted on your device; only compact text and compressed images are sent to NamelessAI.');
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await ingestFiles(files);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      await ingestFiles(pastedFiles);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingOver(false);
    const files = Array.from(e.dataTransfer?.files || []);
    await ingestFiles(files);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (streaming || dictating || transcribing) return;
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;
    onSendMessage(trimmed, attachments);
    setInput('');
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify('error', 'Clipboard unavailable');
    }
  };

  const fontSizeClass =
    settings.fontSize === 'sm'
      ? 'text-[13.5px]'
      : settings.fontSize === 'lg'
        ? 'text-[16px]'
        : 'text-[14.5px]';

  const hasMessages = conversation.messages.length > 0;
  const activeModelName = resolveModelLabel(selectedModel, models);
  const firstName = user?.displayName?.trim().split(/\s+/)[0];

  return (
    <div className="liquid-chat-workspace flex flex-col h-full min-h-0 relative">
      {/* Incognito disclosure banner */}
      {incognito && (
        <div className="px-4 sm:px-6 py-2 bg-amber-500/12 border-b border-amber-500/25 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300 min-w-0">
            <EyeOff className="w-4 h-4 shrink-0" />
            <p className="truncate sm:whitespace-normal">
              <strong className="font-semibold">Incognito Mode active.</strong> History, Library
              auto-save, and memory are paused locally. External providers and network logs may
              still retain records.
            </p>
          </div>
        </div>
      )}

      {/* Conversation Action Bar */}
      {hasMessages && (
        <div className="px-4 sm:px-6 py-2 border-b border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-3 shrink-0 bg-white/90 dark:bg-[#0B0B10]/88">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
            <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
              {conversation.title}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {conversation.messages.length} msgs
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              ·
            </span>
            <span className="hidden sm:inline capitalize whitespace-nowrap">
              {settings.personality}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onConvertConversationToPdf(conversation)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-violet-500" />
              <span className="hidden sm:inline">Export PDF</span>
            </button>
            {user && !incognito && (
              <button
                type="button"
                onClick={() => onSaveConversationToLibrary(conversation)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Save Chat</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Upper Viewport: Welcome + Fresh Quote + Starter Cards OR Message Thread */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 overflow-y-auto px-4 sm:px-6">
        {!hasMessages ? (
          <div className="min-h-full max-w-3xl mx-auto py-8 sm:py-12 flex flex-col items-center justify-center text-center">
            {/* Sculpted Nameless Emblem */}
            <div className="w-12 h-12 rounded-[18px] border border-violet-500/35 bg-zinc-900 dark:bg-[#13131A] flex items-center justify-center shadow-lg mb-5">
              <span className="font-display font-bold text-lg tracking-tight text-white">N</span>
            </div>

            {/* Welcome Greeting */}
            <div className="storm-hero">
              <p className="mb-4 text-[10px] font-semibold uppercase tracking-[.28em] text-sky-300/85">A quieter kind of intelligence</p>
              <h1 className="text-3xl sm:text-5xl font-display font-semibold tracking-tight text-white text-balance"><span>Let the ideas</span><br /><span className="storm-hero-accent">find their light.</span></h1>
              <p className="mt-5 text-sm sm:text-base text-slate-300/80">A thought, a question, a wild idea. Start anywhere.</p>
            </div>

            {/* Fresh Quote on Every Visit / Refresh */}
            <figure className="mt-4 max-w-xl px-4">
              <blockquote className="text-sm sm:text-[15.5px] font-medium text-zinc-700 dark:text-zinc-300 leading-relaxed italic">
                “{quote.text}”
              </blockquote>
              <figcaption className="mt-1.5 text-[11.5px] font-mono tracking-wide text-zinc-500 dark:text-zinc-400">
                — {quote.author}
              </figcaption>
            </figure>

            <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-4">
              {settings.aiName} · {activeModelName} · {settings.personality} mode ·{' '}
              {incognito ? 'Incognito session' : user ? 'Workspace synced' : 'Guest workspace'}
            </p>
            <button type="button" onClick={() => { setDraftAiName(settings.aiName); setDraftAvatar(settings.avatarStyle); setDraftPersonality(settings.personality); setNameAiOpen(true); }} className="name-ai-entry mt-6 inline-flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all hover:-translate-y-0.5">
              <span className="name-ai-orb"><Sparkles className="h-5 w-5" /></span>
              <span><span className="block text-xs font-semibold text-white">Name your AI</span><span className="mt-1 block text-[11px] text-slate-400">Give it an identity, avatar and personality</span></span><span className="ml-2 text-sky-200">↗</span>
            </button>

            {/* Starter Cards positioned cleanly in the upper workspace above the bottom chatbox */}
            <div className="w-full max-w-2xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-left mt-8">
              {STARTER_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.title}
                    type="button"
                    onClick={() => {
                      if (card.actionTab) {
                        onNavigate(card.actionTab);
                      } else if (card.prompt) {
                        onSendMessage(card.prompt, []);
                      }
                    }}
                    className="squircle-card border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111117]/90 p-4 hover:border-violet-500/50 hover:-translate-y-0.5 transition-all cursor-pointer group flex items-start gap-3"
                  >
                    <div className="w-8 h-8 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100/80 dark:bg-white/[0.04] flex items-center justify-center text-violet-500 shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors">
                        {card.title}
                      </p>
                      <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug">
                        {card.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className={`max-w-3xl mx-auto py-6 ${
              settings.compactMode ? 'space-y-4' : 'space-y-6'
            }`}
          >
            {conversation.messages.map((msg) => {
              const isUser = msg.role === 'user';
              const showPdfSuggestion = !isUser && detectsPdfRequest(msg.content);
              const isSpeakingThis = speakingMsgId === msg.id;
              const isLoadingThisTts = loadingTtsId === msg.id;

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="mt-0.5">
                      <AiAvatar style={settings.avatarStyle} size="md" />
                    </div>
                  )}

                  <div
                    className={`min-w-0 ${
                      isUser
                        ? 'max-w-[85%] squircle-bubble bg-zinc-900 dark:bg-[#1A1A24] text-zinc-50 border border-zinc-800 dark:border-white/[0.11] px-4.5 py-3.5 shadow-md'
                        : 'flex-1 max-w-full rounded-[22px] border border-zinc-200/80 nameless-message-enter dark:border-white/[0.08] bg-white/95 dark:bg-[#111117]/92 px-5 py-4'
                    }`}
                  >
                    {!isUser && (
                      <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {settings.aiName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{resolveModelLabel(msg.model, models)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTimestamp(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    {/* Rich attachment previews inside message */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-3">
                        {msg.attachments.map((att) =>
                          att.dataUrl ? (
                            <div
                              key={att.id}
                              className="rounded-2xl overflow-hidden border border-white/15 bg-black/25 max-w-[200px]"
                            >
                              <img
                                src={att.dataUrl}
                                alt={att.name}
                                referrerPolicy="no-referrer"
                                className="max-h-36 w-full object-cover"
                              />
                              <p className="px-2.5 py-1 text-[10.5px] text-zinc-300 truncate">
                                {att.name}
                              </p>
                            </div>
                          ) : (
                            <div
                              key={att.id}
                              className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.07] px-2.5 py-1.5 text-[11px] text-zinc-200"
                            >
                              <FileText className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                              <span className="truncate max-w-[180px]">{att.name}</span>
                              <span className="font-mono text-zinc-400">
                                {formatBytes(att.size)}
                              </span>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    {isUser ? (
                      <p className={`${fontSizeClass} leading-relaxed whitespace-pre-wrap break-words`}>
                        {msg.content}
                      </p>
                    ) : msg.error ? (
                      <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-300">
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        className={`nameless-prose ${fontSizeClass} text-zinc-800 dark:text-zinc-200 break-words`}
                      >
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            a: ({ href, children }) =>
                              isSafeHref(href) ? (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-violet-600 dark:text-violet-400 underline underline-offset-2 hover:text-violet-500"
                                >
                                  {children}
                                </a>
                              ) : (
                                <span>{children}</span>
                              ),
                          }}
                        >
                          {msg.content || (streaming ? 'Synthesizing...' : '')}
                        </ReactMarkdown>
                      </div>
                    )}

                    {/* Assistant Actions: Copy, Read Aloud (Voice), To PDF, Save */}
                    {!isUser && msg.content && !msg.error && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-3 pt-2.5 border-t border-zinc-200/60 dark:border-white/[0.06]">
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSpeakMessage(msg)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] transition-colors cursor-pointer ${
                            isSpeakingThis
                              ? 'bg-violet-600/15 text-violet-600 dark:text-violet-300 font-medium'
                              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07]'
                          }`}
                        >
                          {isLoadingThisTts ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Loading audio...</span>
                            </>
                          ) : isSpeakingThis ? (
                            <>
                              <Square className="w-3 h-3 fill-current" />
                              <span>Stop Voice</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onConvertConversationToPdf(
                              conversation,
                              `Format this response into a clean publication-grade A4 PDF:\n\n${msg.content.slice(0, 6000)}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                        >
                          <FileDown className="w-3 h-3" />
                          <span>{showPdfSuggestion ? 'Generate Real PDF' : 'To PDF'}</span>
                        </button>

                        {user && !incognito && (
                          <button
                            type="button"
                            onClick={() => onSaveResponseToLibrary(msg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
                          >
                            <BookmarkPlus className="w-3 h-3" />
                            <span>Save to Library</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
        </div>

        {/* Desktop File Intelligence rail */}
        <aside className="hidden xl:flex w-[286px] 2xl:w-[310px] shrink-0 flex-col gap-4 border-l border-zinc-200/70 dark:border-white/[0.07] bg-zinc-50/70 dark:bg-[#0D0D12]/90 px-4 py-5 overflow-y-auto">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-violet-500/12 text-violet-500 flex items-center justify-center"><FileText className="w-4 h-4" /></span>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">File Intelligence</h2>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2">Your documents, understood.</p>
            </div>
            <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500">{attachments.length}/6</span>
          </div>
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={streaming || attachments.length >= 6} className="group rounded-2xl border border-dashed border-violet-500/35 bg-violet-500/[0.045] dark:bg-violet-500/[0.07] hover:bg-violet-500/[0.09] hover:border-violet-500/60 px-4 py-5 text-center transition-all disabled:opacity-50 disabled:cursor-not-allowed">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/12 text-violet-500 group-hover:scale-105 transition-transform"><Upload className="w-5 h-5" /></span>
            <span className="block text-xs font-semibold text-zinc-800 dark:text-zinc-100">Add files to analyse</span>
            <span className="block mt-1.5 text-[10px] leading-relaxed text-zinc-500 dark:text-zinc-400">PDF, Word, Excel, images, code and data</span>
          </button>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-semibold tracking-[0.14em] text-zinc-500 dark:text-zinc-400">CURRENT FILES</h3>
              {attachments.length > 0 && <button type="button" onClick={() => setAttachments([])} className="text-[10px] text-zinc-500 hover:text-red-400 transition-colors">Clear all</button>}
            </div>
            {attachments.length === 0 ? (
              <div className="rounded-xl border border-zinc-200/80 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.025] px-3 py-4">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">Files you attach appear here with their extraction status, ready to use in your conversation.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {attachments.map((att) => (
                  <div key={att.id} className="flex items-center gap-2.5 rounded-xl border border-zinc-200/80 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.035] p-2.5 min-w-0">
                    <span className="w-8 h-9 shrink-0 rounded-lg bg-violet-500/10 text-violet-500 flex items-center justify-center">
                      {att.mimeType === 'application/pdf' ? <FileText className="w-4 h-4" /> : att.dataUrl ? <ImageIcon className="w-4 h-4" /> : <Code2 className="w-4 h-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-medium text-zinc-800 dark:text-zinc-200">{att.name}</span>
                      <span className="block mt-0.5 text-[9.5px] text-zinc-500 dark:text-zinc-400">
                        {att.textPreview
                          ? att.textPreview.startsWith('[No selectable text') ? 'Scanned · OCR needed' : att.textPreview.length.toLocaleString() + ' chars extracted'
                          : att.dataUrl ? 'Image optimised' : formatBytes(att.size)}
                      </span>
                    </span>
                    <button type="button" onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))} aria-label={'Remove ' + att.name} className="p-1 rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"><X className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-2 pt-1">
            <h3 className="text-[10px] font-semibold tracking-[0.14em] text-zinc-500 dark:text-zinc-400">QUICK ACTIONS</h3>
            {[
              { title: 'Summarise files', detail: 'Get the key points and takeaways.', prompt: 'Summarise the attached files. Give me the key points, important details and actionable takeaways.' },
              { title: 'Compare documents', detail: 'Find differences and overlapping facts.', prompt: 'Compare the attached files. Highlight differences, overlaps, contradictions and important changes.' },
              { title: 'Ask your files', detail: 'Get answers grounded in attachments.', prompt: 'Analyse the attached files and answer my questions using evidence from the documents. Cite page or section references where possible.' },
            ].map((action) => (
              <button key={action.title} type="button" disabled={attachments.length === 0 || streaming} onClick={() => { setInput(action.prompt); textareaRef.current?.focus(); }} className="w-full flex items-start gap-3 rounded-xl border border-zinc-200/80 dark:border-white/[0.07] bg-white/75 dark:bg-white/[0.025] hover:border-violet-500/35 hover:bg-violet-500/[0.045] px-3 py-3 text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                <Sparkles className="w-4 h-4 mt-0.5 text-violet-500 shrink-0" />
                <span className="min-w-0"><span className="block text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">{action.title}</span><span className="block mt-1 text-[10px] leading-relaxed text-zinc-500 dark:text-zinc-400">{action.detail}</span></span>
              </button>
            ))}
          </div>
          <div className="mt-auto rounded-xl border border-zinc-200/70 dark:border-white/[0.06] bg-white/60 dark:bg-white/[0.02] px-3 py-2.5">
            <p className="text-[9.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">Up to 6 files · 10 MB each. Documents are extracted locally where supported before compact context is sent.</p>
          </div>
        </aside>
      </div>

      {/* Bottom-Anchored Edge-Glowing Squircle Chatbox */}
      <div className="px-4 sm:px-6 pb-4 pt-2 shrink-0">
        <div
          ref={composerShellRef}
          onMouseMove={handleComposerPointerMove}
          className={`w-full max-w-3xl mx-auto squircle-composer-shell ${
            incognito ? 'is-incognito' : ''
          }`}
        >
          <form
            onSubmit={handleSubmit}
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingOver(true);
            }}
            onDragLeave={() => setDraggingOver(false)}
            onDrop={handleDrop}
            className={`relative w-full squircle-composer bg-white dark:bg-[#121218] ${
              draggingOver ? 'ring-2 ring-violet-500/50' : ''
            }`}
          >
            {/* Drag & drop overlay */}
            {draggingOver && (
              <div className="absolute inset-0 z-20 rounded-[26.5px] bg-violet-950/85 flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                <Upload className="w-6 h-6 text-violet-300" />
                <p className="text-xs font-medium text-violet-100">
                  Drop images, PDFs, code, or data files to analyze
                </p>
              </div>
            )}

            {/* Rich Attachment Previews */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 px-4 pt-3.5 pb-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-2.5 rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-100 dark:bg-white/[0.05] pl-2 pr-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {att.dataUrl ? (
                      <img
                        src={att.dataUrl}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                    ) : att.mimeType === 'application/pdf' ? (
                      <div className="w-8 h-8 rounded-lg bg-violet-500/15 text-violet-400 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-zinc-500/15 text-zinc-400 flex items-center justify-center shrink-0">
                        <Code2 className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 max-w-[160px]">
                      <p className="text-[11.5px] font-medium truncate">{att.name}</p>
                      <p className="text-[10px] font-mono text-zinc-500">
                        {att.textPreview
                          ? (att.textPreview.startsWith('[No selectable text') ? 'Scanned PDF · OCR needed' : att.textPreview.length.toLocaleString() + ' chars extracted')
                          : att.mimeType.startsWith('image/') ? 'Image · optimized' : formatBytes(att.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      aria-label={`Remove ${att.name}`}
                      className="p-1 rounded-full text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Live Voice Dictation Banner */}
            {(dictating || transcribing) && (
              <div className="mx-4 mt-3 px-3.5 py-2 rounded-2xl border border-violet-500/30 bg-violet-500/10 flex items-center justify-between gap-3 text-xs text-violet-700 dark:text-violet-200">
                <div className="flex items-center gap-2.5">
                  {dictating ? (
                    <div className="flex items-end gap-0.5 h-3.5">
                      <span className="w-0.5 h-full bg-violet-400 rounded-full animate-eq-1" />
                      <span className="w-0.5 h-full bg-violet-400 rounded-full animate-eq-2" />
                      <span className="w-0.5 h-full bg-violet-400 rounded-full animate-eq-3" />
                    </div>
                  ) : (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-400" />
                  )}
                  <span className="font-medium">
                    {dictating
                      ? `Listening (${settings.voiceLanguage === 'te-IN' ? 'Telugu' : 'English'}) — tap orb to finish`
                      : 'Transcribing speech...'}
                  </span>
                </div>
                {dictating && (
                  <span className="font-mono tabular-nums text-[11px]">
                    0:{String(recordSeconds).padStart(2, '0')}
                  </span>
                )}
              </div>
            )}

            {/* Main Squircle Textarea */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onPaste={handlePaste}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                incognito
                  ? `Message ${settings.aiName} privately — attach files or tap the Voice Orb...`
                  : `Message ${settings.aiName} — drop a file or tap the Voice Orb...`
              }
              className="w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[14.5px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none max-h-44 leading-relaxed"
            />

            {/* Bottom Squircle Control Bar */}
            <div className="flex items-center justify-between gap-2 px-3.5 pb-3 pt-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.xlsx,.xls,.txt,.md,.csv,.json,.ts,.tsx,.js,.py,.html,.css,.sql,.xml,.yaml,.yml,.log,image/*,audio/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={streaming}
                  title="Attach PDF, Word, Excel, images, code, CSV, JSON, or audio (drag & drop or paste supported)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Attach</span>
                </button>

                {/* Inline Custom Model Picker */}
                <select
                  aria-label="Choose Nameless model"
                  value={selectedModel}
                  onChange={(e) => onSelectModel(e.target.value)}
                  className="max-w-[155px] sm:max-w-[185px] rounded-2xl bg-zinc-100 dark:bg-white/[0.05] hover:bg-zinc-200/70 dark:hover:bg-white/[0.09] border border-zinc-200/80 dark:border-white/[0.07] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer truncate"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id} className="bg-white dark:bg-[#121218]">
                      {m.name}
                    </option>
                  ))}
                </select>

                {detectsPdfRequest(input) && (
                  <button
                    type="button"
                    onClick={() => {
                      onConvertConversationToPdf(conversation, input.trim());
                      setInput('');
                    }}
                    className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl text-xs font-medium text-violet-600 dark:text-violet-300 bg-violet-600/12 hover:bg-violet-600/20 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Create PDF</span>
                  </button>
                )}
              </div>

              {/* Right Voice Orb + Send Controls */}
              <div className="flex items-center gap-2 shrink-0">
                {/* Inline Dictation Mic */}
                <button
                  type="button"
                  onClick={handleToggleDictation}
                  disabled={streaming || transcribing}
                  title={
                    dictating
                      ? 'Stop voice dictation'
                      : 'Voice dictate into chat (English / Telugu)'
                  }
                  aria-label={dictating ? 'Stop voice dictation' : 'Voice dictate into chat'}
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                    dictating
                      ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.07]'
                  }`}
                >
                  {dictating ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                {/* Signature Luminous Voice Orb Button */}
                <button
                  type="button"
                  onClick={() => onNavigate('voice')}
                  title="Open Live Voice Orb"
                  aria-label="Open Live Voice Orb"
                  className={`relative inline-flex items-center justify-center w-9 h-9 voice-mini-orb cursor-pointer ${
                    dictating ? 'is-listening' : ''
                  }`}
                >
                  <span className="voice-mini-orb-ring" aria-hidden="true" />
                  <span className="sr-only">Voice Orb</span>
                </button>

                {/* Send / Stop */}
                {streaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-2xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={(!input.trim() && attachments.length === 0) || dictating || transcribing}
                    aria-label="Send message"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-600/25 disabled:opacity-35 disabled:shadow-none transition-all cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
      {nameAiOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#020711]/80 p-4 backdrop-blur-xl" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setNameAiOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="name-ai-title" className="name-ai-dialog w-full max-w-lg rounded-[30px] p-6">
            <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.24em] text-sky-300">Make it yours</p><h2 id="name-ai-title" className="mt-2 text-2xl font-semibold tracking-tight text-white">Name your AI</h2><p className="mt-1 text-sm text-slate-400">Give your assistant an identity that feels like yours.</p></div><button type="button" onClick={() => setNameAiOpen(false)} aria-label="Close" className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button></div>
            <label className="mt-6 block text-xs font-medium text-slate-300">Assistant name<input autoFocus maxLength={60} value={draftAiName} onChange={(event) => setDraftAiName(event.target.value)} placeholder="e.g. Jarvis, Nova, Atlas" className="mt-2 w-full rounded-2xl border border-sky-100/15 bg-black/25 px-4 py-3 text-sm text-white outline-none focus:border-sky-300/60" /></label>
            <div className="mt-5"><p className="text-xs font-medium text-slate-300">Choose its aura</p><div className="mt-3 flex flex-wrap gap-2">{(['obsidian','violet','graphite','emerald','amber'] as const).map((avatar) => <button key={avatar} type="button" onClick={() => setDraftAvatar(avatar)} aria-pressed={draftAvatar === avatar} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs capitalize transition ${draftAvatar === avatar ? 'border-sky-300/50 bg-sky-300/10 text-white' : 'border-white/10 bg-white/[.03] text-slate-400 hover:border-white/20'}`}><AiAvatar style={avatar} size="sm" />{avatar}</button>)}</div></div>
            <label className="mt-5 block text-xs font-medium text-slate-300">Personality<select value={draftPersonality} onChange={(event) => setDraftPersonality(event.target.value as UserSettings['personality'])} className="mt-2 w-full rounded-2xl border border-sky-100/15 bg-[#0b1728] px-4 py-3 text-sm text-white outline-none focus:border-sky-300/60"><option value="concise">Concise — clear and direct</option><option value="creative">Creative — imaginative and expressive</option><option value="socratic">Socratic — asks thoughtful questions</option><option value="hype">Hype — energetic and encouraging</option></select></label>
            <button type="button" onClick={() => { onUpdateSettings({ aiName: draftAiName.trim() || 'NamelessAI', avatarStyle: draftAvatar, personality: draftPersonality }); setNameAiOpen(false); onNotify('success','AI identity updated','Your assistant will use this name and personality in future chats.'); }} className="mt-7 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-300 to-indigo-300 px-4 py-3 text-sm font-semibold text-[#07111e] shadow-[0_12px_40px_-18px_rgba(105,211,240,.75)] transition hover:brightness-110"><Sparkles className="h-4 w-4" />Save identity</button>
          </section>
        </div>
      )}
  );
}
