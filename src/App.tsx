import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EyeOff, Menu, Search } from 'lucide-react';
import {
  deleteConversationApi,
  draftPdfSpec,
  renderPdfSpec,
  fetchConversations,
  fetchLibrary,
  fetchModels,
  fetchRemoteSettings,
  saveConversation,
  saveLibraryContentApi,
  saveRemoteSettings,
  streamChatCompletion,
} from './lib/api';
import {
  disconnectGooglePlugins,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  DEFAULT_SETTINGS,
  type AuthUserProfile,
  type ChatAttachment,
  type ChatMessage,
  type Conversation,
  type LibraryFolder,
  type LibraryItem,
  type ModelOption,
  type ToastMessage,
  type UserSettings,
  type WorkspaceTab,
} from './types';
import { AgentWorkspace } from './components/AgentWorkspace';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CommandPalette } from './components/CommandPalette';
import { LibraryWorkspace } from './components/LibraryWorkspace';
import { PdfStudio } from './components/PdfStudio';
import { PluginHub } from './components/PluginHub';
import { SettingsWorkspace } from './components/SettingsWorkspace';
import { Sidebar } from './components/Sidebar';
import { WorkspaceParticles } from './components/ui/ParticleCanvas';
import { ConfirmDialog, ToastContainer } from './components/ui/Primitives';
import { VoiceWorkspace } from './components/VoiceWorkspace';
import { LearnWorkspace } from './components/LearnWorkspace';
import { PlayWorkspace } from './components/PlayWorkspace';

const LOCAL_SETTINGS_KEY = 'namelessai_v53_prefs';

const DEFAULT_CUSTOM_MODELS: ModelOption[] = [
  {
    id: 'nameless-v5-core',
    name: 'Nameless Core 5.3',
    provider: 'nameless',
    tier: 'Flagship',
    description: 'Balanced flagship reasoning, code, and multimodal vision',
    available: true,
  },
  {
    id: 'nameless-v5-swift',
    name: 'Nameless Swift 5.3',
    provider: 'nameless',
    tier: 'Instant',
    description: 'Ultra-low latency for rapid answers and live voice',
    available: true,
  },
  {
    id: 'nameless-v5-deep',
    name: 'Nameless Deep 5.3',
    provider: 'nameless',
    tier: 'Analytical',
    description: 'Thorough multi-step synthesis, audits, and dense documents',
    available: true,
  },
];

function normalizeModelId(id?: string): string {
  if (!id) return DEFAULT_SETTINGS.defaultModel;
  if (id === 'nameless-v5-core' || id === 'nameless-v5-swift' || id === 'nameless-v5-deep' || id === 'nameless-atlas' || id === 'nameless-pulse') {
    return id;
  }
  if (id.includes('flash-lite')) return 'nameless-v5-swift';
  return 'nameless-v5-core';
}

function loadLocalSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    return {
      ...parsed,
      defaultModel: normalizeModelId(parsed.defaultModel),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function createEmptyConversation(model: string): Conversation {
  const now = new Date().toISOString();
  return {
    id: `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Conversation',
    messages: [],
    createdAt: now,
    updatedAt: now,
    model,
  };
}

function playSubtleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    gain.gain.setValueAtTime(0.03, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
  } catch {
    // ignore audio autoplay limits
  }
}

const TAB_LABELS: Record<WorkspaceTab, string> = {
  chat: 'Chat',
  learn: 'Nameless English',
  play: 'Play & Learn',
  agent: 'Agent Mode',
  pdf: 'PDF Studio',
  library: 'Library',
  plugins: 'Plugin Hub',
  voice: 'Voice',
  settings: 'Settings',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  // Settings & Theme
  const [settings, setSettings] = useState<UserSettings>(loadLocalSettings);
  const [models, setModels] = useState<ModelOption[]>(DEFAULT_CUSTOM_MODELS);
  const [selectedModel, setSelectedModel] = useState<string>(settings.defaultModel);

  // Auth & Google Workspace
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Incognito Mode
  const [incognito, setIncognito] = useState<boolean>(settings.defaultIncognito);
  const [incognitoDialogOpen, setIncognitoDialogOpen] = useState(false);
  const [incognitoConversation, setIncognitoConversation] = useState<Conversation>(() =>
    createEmptyConversation(settings.defaultModel)
  );

  // Standard Conversations
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [draftConversation, setDraftConversation] = useState<Conversation>(() =>
    createEmptyConversation(settings.defaultModel)
  );
  const [streaming, setStreaming] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Library
  const [libraryFolders, setLibraryFolders] = useState<LibraryFolder[]>([]);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [libraryBytes, setLibraryBytes] = useState(0);
  const [libraryLoading, setLibraryLoading] = useState(false);

  // Cross-workspace PDF Studio seed
  const [pdfSeed, setPdfSeed] = useState<{ prompt?: string; sourceContent?: string } | null>(null);

  // Notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      if (!settings.notificationsEnabled && type === 'info') return;
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      if (settings.soundCuesEnabled && type === 'success') {
        playSubtleChime();
      }
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [settings.notificationsEnabled, settings.soundCuesEnabled]
  );

  // Apply theme & accessibility classes to <html>
  useEffect(() => {
    const html = document.documentElement;
    if (settings.theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    html.dataset.accent = settings.avatarStyle;
    html.dataset.fontSize = settings.fontSize;
    html.dataset.compact = settings.compactMode ? 'true' : 'false';
    html.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
    if (settings.highContrastFocus) {
      html.classList.add('high-contrast-focus');
    } else {
      html.classList.remove('high-contrast-focus');
    }
  }, [settings.theme, settings.highContrastFocus, settings.avatarStyle, settings.fontSize, settings.compactMode, settings.reducedMotion]);

  // Fetch server-available models
  useEffect(() => {
    fetchModels()
      .then((list) => {
        if (list.length > 0) setModels(list);
      })
      .catch(() => {
        // fallback defaults already set
      });
  }, []);

  const refreshLibrary = useCallback(async () => {
    if (!user) {
      setLibraryFolders([]);
      setLibraryItems([]);
      setLibraryBytes(0);
      return;
    }
    setLibraryLoading(true);
    try {
      const snap = await fetchLibrary();
      setLibraryFolders(snap.folders);
      setLibraryItems(snap.items);
      setLibraryBytes(snap.totalBytes);
    } catch {
      // ignore transient auth race
    } finally {
      setLibraryLoading(false);
    }
  }, [user]);

  // Firebase Auth subscription
  useEffect(() => {
    const unsub = initAuth(async ({ user: authUser, googleConnected: connected }) => {
      setUser(authUser);
      setGoogleConnected(connected);
      if (authUser) {
        try {
          const [remoteSettings, convs, lib] = await Promise.all([
            fetchRemoteSettings(),
            fetchConversations(),
            fetchLibrary(),
          ]);
          const normalizedRemote: UserSettings = {
            ...remoteSettings,
            defaultModel: normalizeModelId(remoteSettings.defaultModel),
          };
          setSettings(normalizedRemote);
          setSelectedModel(normalizedRemote.defaultModel);
          setConversations(convs);
          setLibraryFolders(lib.folders);
          setLibraryItems(lib.items);
          setLibraryBytes(lib.totalBytes);
        } catch {
          // keep local defaults if initial fetch fails
        }
      } else {
        setConversations([]);
        setActiveConversationId(null);
        setLibraryFolders([]);
        setLibraryItems([]);
        setLibraryBytes(0);
      }
    });
    return unsub;
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (meta && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        requestToggleIncognito();
      } else if (meta && e.key.toLowerCase() === 'n' && !e.shiftKey) {
        // Avoid hijacking browser New Window on Ctrl+N unless inside app intent with Alt or Meta
        if (e.metaKey || e.altKey) {
          e.preventDefault();
          handleNewChat();
          setActiveTab('chat');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [incognito, settings.confirmIncognitoToggle]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (patch.defaultModel) {
          setSelectedModel(patch.defaultModel);
        }
        try {
          localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        if (user) {
          void saveRemoteSettings(patch).catch(() => {});
        }
        return next;
      });
    },
    [user]
  );

  const handleResetSettings = () => {
    handleUpdateSettings(DEFAULT_SETTINGS);
    notify('info', 'Settings reset', 'Restored default NamelessAI V5.3 preferences.');
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setGoogleConnected(Boolean(result.accessToken));
      notify(
        'success',
        `Signed in as ${result.user.displayName}`,
        result.accessToken
          ? 'Library sync, Gmail, and Google Drive are now active.'
          : 'Account connected.'
      );
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        notify(
          'error',
          'Google sign-in failed',
          err instanceof Error ? err.message : 'Unable to authenticate with Google.'
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDisconnectGoogle = () => {
    disconnectGooglePlugins();
    setGoogleConnected(false);
    notify('info', 'Google plugins disconnected', 'In-memory Gmail and Drive access tokens cleared.');
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setGoogleConnected(false);
    setConversations([]);
    setActiveConversationId(null);
    setDraftConversation(createEmptyConversation(selectedModel));
    setLibraryFolders([]);
    setLibraryItems([]);
    setLibraryBytes(0);
    notify('info', 'Signed out', 'Returned to Guest session.');
  };

  // Incognito Mode Controls
  const applyIncognitoChange = (nextState: boolean) => {
    abortControllerRef.current?.abort();
    setStreaming(false);
    setIncognito(nextState);
    // Strictly wipe temporary incognito conversation when entering or leaving
    setIncognitoConversation(createEmptyConversation(selectedModel));
    setIncognitoDialogOpen(false);
    notify(
      nextState ? 'warning' : 'info',
      nextState ? 'Incognito Mode enabled' : 'Incognito Mode ended',
      nextState
        ? 'History saving, account sync, and Library auto-save are paused.'
        : 'Temporary Incognito session data was cleared from memory.'
    );
  };

  const requestToggleIncognito = () => {
    if (settings.confirmIncognitoToggle) {
      setIncognitoDialogOpen(true);
    } else {
      applyIncognitoChange(!incognito);
    }
  };

  // Active conversation resolution
  const activeConversation: Conversation = incognito
    ? incognitoConversation
    : conversations.find((c) => c.id === activeConversationId) || draftConversation;

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    setStreaming(false);
    if (incognito) {
      setIncognitoConversation(createEmptyConversation(selectedModel));
    } else {
      setActiveConversationId(null);
      setDraftConversation(createEmptyConversation(selectedModel));
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConversationId === convId) {
      setActiveConversationId(null);
      setDraftConversation(createEmptyConversation(selectedModel));
    }
    if (user) {
      try {
        await deleteConversationApi(convId);
      } catch {
        // ignore
      }
    }
  };

  const handleSendMessage = async (content: string, attachments: ChatAttachment[]) => {
    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `m_u_${Date.now()}`,
      role: 'user',
      content: content || 'Please analyze the attached file(s).',
      createdAt: now,
      attachments: attachments.length > 0 ? attachments : undefined,
    };

    const assistantMsgId = `m_a_${Date.now() + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now,
      model: selectedModel,
    };

    const derivedTitle =
      activeConversation.messages.length === 0
        ? (content || attachments[0]?.name || 'New Conversation').slice(0, 64)
        : activeConversation.title;

    const updatedConv: Conversation = {
      ...activeConversation,
      title: derivedTitle,
      model: selectedModel,
      updatedAt: now,
      messages: [...activeConversation.messages, userMsg, placeholderAssistant],
    };

    const commitConvState = (conv: Conversation) => {
      if (incognito) {
        setIncognitoConversation(conv);
      } else {
        setActiveConversationId(conv.id);
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          return exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev];
        });
      }
    };

    commitConvState(updatedConv);
    setStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let accumulated = '';
    try {
      await streamChatCompletion({
        messages: [...activeConversation.messages, userMsg].map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        })),
        model: selectedModel,
        settings,
        incognito,
        signal: controller.signal,
        onChunk: (chunk) => {
          accumulated += chunk;
          const patched: Conversation = {
            ...updatedConv,
            updatedAt: new Date().toISOString(),
            messages: updatedConv.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, content: accumulated } : m
            ),
          };
          commitConvState(patched);
        },
      });

      // A direct PDF request is a file-generation action, not a request for instructions.
      // Draft and render the document through the existing OpenRouter + PDFKit pipeline.
      const requestsPdf =
        /\b(?:pdf|export\s+(?:this|it|the|as)|download\s+(?:this|it|as)|create\s+(?:a\s+)?(?:document|file)|make\s+(?:a\s+)?(?:document|file))\b/i.test(content) ||
        /\b(?:save|turn|convert)\b[\s\S]{0,50}\b(?:pdf|document)\b/i.test(content);

      if (requestsPdf) {
        try {
          notify('info', 'Creating your PDF', 'NamelessAI is drafting and rendering your downloadable document…');
          const spec = await draftPdfSpec({
            prompt: [
              'Create the actual requested document as a polished, complete, publication-quality A4 PDF.',
              'Do not write instructions about using Word or Google Docs. Produce the requested content itself.',
              'User request:',
              content,
              'Use the assistant response as source material where relevant, but correct any refusal or claim that PDF export is unavailable.',
            ].join('\n\n'),
            sourceContent: accumulated.trim() ? accumulated : undefined,
            model: selectedModel,
            incognito,
          });
          const result = await renderPdfSpec({
            spec,
            saveToLibrary: settings.autoSavePdfsToLibrary,
            folderId: settings.defaultLibraryFolderId,
            incognito,
          });
          const binary = atob(result.base64);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
          const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = result.filename || 'namelessai-document.pdf';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
          if (result.libraryItem) void refreshLibrary();
          accumulated = `${accumulated.trim()}\n\n**PDF generated:** ${result.filename} (${result.pageCount} pages). Your download should begin automatically.`;
          notify('success', 'PDF ready', `${result.filename} · ${result.pageCount} pages · downloaded${result.libraryItem ? ' and saved to Library' : ''}.`);
        } catch (pdfError) {
          notify('error', 'PDF generation failed', pdfError instanceof Error ? pdfError.message : 'Unable to create the PDF.');
        }
      }

      const finalConv: Conversation = {
        ...updatedConv,
        updatedAt: new Date().toISOString(),
        messages: updatedConv.messages.map((m) =>
          m.id === assistantMsgId ? { ...m, content: accumulated || '(Empty response)' } : m
        ),
      };
      commitConvState(finalConv);

      // Persist ONLY when signed in AND strictly NOT in Incognito Mode
      if (user && !incognito) {
        void saveConversation(finalConv, false).catch(() => {});
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        notify('info', 'Generation stopped');
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI backend.';
        const errored: Conversation = {
          ...updatedConv,
          messages: updatedConv.messages.map((m) =>
            m.id === assistantMsgId ? { ...m, content: msg, error: true } : m
          ),
        };
        commitConvState(errored);
        notify('error', 'Chat error', msg);
      }
    } finally {
      setStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleSaveResponseToLibrary = async (msg: ChatMessage) => {
    if (!user || incognito) return;
    try {
      const slug = msg.content
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim()
        .slice(0, 40)
        .replace(/\s+/g, '-')
        .toLowerCase();
      await saveLibraryContentApi({
        name: `${slug || 'saved-response'}.md`,
        mimeType: 'text/markdown',
        contentText: msg.content,
        folderId: 'saved-responses',
        category: 'saved-responses',
        summary: msg.content.slice(0, 180),
        source: 'Chat Response',
        incognito,
      });
      void refreshLibrary();
      notify('success', 'Saved response to Library');
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : 'Unable to save.');
    }
  };

  const handleSaveConversationToLibrary = async (conv: Conversation) => {
    if (!user || incognito) return;
    try {
      const md = [
        `# ${conv.title}`,
        `Date: ${conv.updatedAt}`,
        '',
        ...conv.messages.map(
          (m) => `## ${m.role === 'user' ? 'User' : settings.aiName}\n\n${m.content}\n`
        ),
      ].join('\n');
      const slug = conv.title
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim()
        .slice(0, 42)
        .replace(/\s+/g, '-')
        .toLowerCase();
      await saveLibraryContentApi({
        name: `${slug || 'conversation'}.md`,
        mimeType: 'text/markdown',
        contentText: md,
        folderId: 'saved-conversations',
        category: 'saved-conversations',
        summary: `${conv.messages.length} messages exported from Chat`,
        source: 'Saved Conversation',
        incognito,
      });
      void refreshLibrary();
      notify('success', 'Conversation saved to Library');
    } catch (err) {
      notify('error', 'Save failed', err instanceof Error ? err.message : 'Unable to save.');
    }
  };

  const handleConvertToPdf = async (conv: Conversation, customPrompt?: string) => {
    const transcript = conv.messages
      .map((m) => `${m.role === 'user' ? 'User' : settings.aiName}:\\n${m.content}`)
      .join('\\n\\n---\\n\\n');
    try {
      notify('info', 'Creating your PDF', 'Drafting the document and rendering the downloadable file…');
      const spec = await draftPdfSpec({
        prompt: customPrompt || `Create a polished, publication-grade A4 PDF for "${conv.title}" with a clear title, useful sections, and key takeaways.`,
        sourceContent: transcript || undefined,
        model: selectedModel,
        incognito,
      });
      const result = await renderPdfSpec({
        spec,
        saveToLibrary: settings.autoSavePdfsToLibrary,
        folderId: settings.defaultLibraryFolderId,
        incognito,
      });
      const binary = atob(result.base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.filename || 'namelessai-document.pdf';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      if (result.libraryItem) void refreshLibrary();
      notify('success', 'PDF ready', `${result.filename} · ${result.pageCount} pages · downloaded${result.libraryItem ? ' and saved to Library' : ''}.`);
    } catch (error) {
      notify('error', 'PDF generation failed', error instanceof Error ? error.message : 'Unable to create the PDF.');
    }
  };

  const handleSummarizeTextToPdf = (title: string, textContent: string) => {
    setPdfSeed({
      prompt: `Convert "${title}" into a clean, structured A4 executive summary PDF with key takeaways and structured sections.`,
      sourceContent: textContent,
    });
    setActiveTab('pdf');
  };

  return (
    <div className="nameless-shell relative h-screen w-screen overflow-hidden flex bg-[#F8F8FA] dark:bg-[#08080C] text-zinc-900 dark:text-zinc-100">
      {/* Interactive Ambient Stardust & Constellation Field */}
      <WorkspaceParticles
        theme={settings.theme}
        reducedMotion={settings.reducedMotion}
        incognito={incognito}
      />

      {/* Collapsible Sidebar */}
      <div className="relative z-20 flex h-full shrink-0">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          conversations={conversations}
          activeConversationId={activeConversationId}
          onSelectConversation={(id) => setActiveConversationId(id)}
          onNewChat={handleNewChat}
          onDeleteConversation={handleDeleteConversation}
          user={user}
          googleConnected={googleConnected}
          authLoading={authLoading}
          onGoogleSignIn={handleGoogleSignIn}
          onLogout={handleLogout}
          incognito={incognito}
          onToggleIncognito={requestToggleIncognito}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />
      </div>

      {/* Main Content Viewport */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col h-full">
        {/* Crisp Top Header Bar */}
        <header className="nameless-topbar h-16 shrink-0 border-b border-zinc-200/70 dark:border-white/[0.06] bg-white/90 dark:bg-[#09090D]/88 px-4 sm:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="font-display font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                {TAB_LABELS[activeTab]}
              </span>
              {incognito && (
                <>
                  <span className="text-zinc-400" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={requestToggleIncognito}
                    className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium whitespace-nowrap hover:underline cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Incognito</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(activeTab === 'chat' || activeTab === 'learn' || activeTab === 'agent' || activeTab === 'pdf' || activeTab === 'voice') && (
              <select
                aria-label="Select AI model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="max-w-[180px] sm:max-w-[220px] rounded-2xl border border-zinc-200/80 dark:border-white/[0.09] bg-white dark:bg-[#121218] px-3 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500/50 cursor-pointer truncate"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id} className="bg-white dark:bg-[#111115]">
                    {m.name}
                  </option>
                ))}
              </select>
            )}

            {activeTab !== 'voice' && (
              <button
                type="button"
                onClick={() => setActiveTab('voice')}
                title="Open Live Voice Orb"
                className="inline-flex items-center gap-2 pl-2 pr-3 py-1 rounded-full border border-violet-500/30 bg-violet-500/10 text-xs font-medium text-violet-700 dark:text-violet-200 hover:bg-violet-500/18 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="w-4 h-4 voice-mini-orb shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Voice Orb</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl border border-zinc-200/80 dark:border-white/[0.09] bg-white dark:bg-[#121218] text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
              <span className="font-mono text-[10px] opacity-70">⌘K</span>
            </button>
          </div>
        </header>

        {/* Workspace Viewports */}
        <main className="nameless-main flex-1 min-h-0 overflow-hidden bg-transparent">
          {activeTab === 'chat' && (
            <ChatWorkspace
              conversation={activeConversation}
              settings={settings}
              models={models}
              selectedModel={selectedModel}
              onSelectModel={setSelectedModel}
              incognito={incognito}
              user={user}
              streaming={streaming}
              onSendMessage={handleSendMessage}
              onStopStreaming={() => abortControllerRef.current?.abort()}
              onSaveResponseToLibrary={handleSaveResponseToLibrary}
              onSaveConversationToLibrary={handleSaveConversationToLibrary}
              onConvertConversationToPdf={handleConvertToPdf}
              onNavigate={setActiveTab}
              onNotify={notify}
              onUpdateSettings={handleUpdateSettings}
            />
          )}

          {activeTab === 'learn' && (
            <LearnWorkspace
              settings={settings}
              selectedModel={selectedModel}
              incognito={incognito}
              onNotify={notify}
            />
          )}

          {activeTab === 'play' && <PlayWorkspace />}

          {activeTab === 'agent' && (
            <AgentWorkspace
              selectedModel={selectedModel}
              user={user}
              googleConnected={googleConnected}
              incognito={incognito}
              onRefreshLibrary={refreshLibrary}
              onNotify={notify}
            />
          )}

          {activeTab === 'pdf' && (
            <PdfStudio
              selectedModel={selectedModel}
              settings={settings}
              user={user}
              googleConnected={googleConnected}
              incognito={incognito}
              activeConversation={activeConversation}
              pendingSeed={pdfSeed}
              onConsumeSeed={() => setPdfSeed(null)}
              onRefreshLibrary={refreshLibrary}
              onNotify={notify}
            />
          )}

          {activeTab === 'library' && (
            <LibraryWorkspace
              user={user}
              authLoading={authLoading}
              incognito={incognito}
              folders={libraryFolders}
              items={libraryItems}
              totalBytes={libraryBytes}
              loading={libraryLoading}
              onGoogleSignIn={handleGoogleSignIn}
              onRefresh={refreshLibrary}
              onSummarizeItemToPdf={handleSummarizeTextToPdf}
              onNotify={notify}
            />
          )}

          {activeTab === 'plugins' && (
            <PluginHub
              user={user}
              googleConnected={googleConnected}
              authLoading={authLoading}
              onConnectGoogle={handleGoogleSignIn}
              onDisconnectGoogle={handleDisconnectGoogle}
              onSummarizeTextToPdf={handleSummarizeTextToPdf}
              onNotify={notify}
            />
          )}

          {activeTab === 'voice' && (
            <VoiceWorkspace
              settings={settings}
              selectedModel={selectedModel}
              incognito={incognito}
              onUpdateSettings={handleUpdateSettings}
              onSendTranscriptToChat={(text) => {
                setActiveTab('chat');
                void handleSendMessage(text, []);
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsWorkspace
              settings={settings}
              models={models}
              folders={libraryFolders}
              libraryCount={libraryItems.length}
              libraryBytes={libraryBytes}
              user={user}
              googleConnected={googleConnected}
              authLoading={authLoading}
              incognito={incognito}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
              onToggleIncognito={requestToggleIncognito}
              onClearLocalCache={() => {
                localStorage.removeItem(LOCAL_SETTINGS_KEY);
                notify('info', 'Local cache cleared');
              }}
              onGoogleSignIn={handleGoogleSignIn}
              onDisconnectGoogle={handleDisconnectGoogle}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      {/* Global Command Palette */}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        conversations={conversations}
        libraryItems={libraryItems}
        incognito={incognito}
        theme={settings.theme}
        onNavigate={setActiveTab}
        onSelectConversation={(id) => setActiveConversationId(id)}
        onNewChat={handleNewChat}
        onToggleIncognito={requestToggleIncognito}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
      />

      {/* Incognito Enter / Exit Confirmation */}
      <ConfirmDialog
        open={incognitoDialogOpen}
        title={incognito ? 'Exit Incognito Mode?' : 'Enter Incognito Mode?'}
        description={
          incognito
            ? 'Exiting Incognito Mode will immediately clear all temporary Incognito messages and attachments from browser memory and return you to your normal workspace.'
            : 'While Incognito Mode is active, NamelessAI will not save conversation history, sync to your account, inject workspace memory, or auto-save files to Library.'
        }
        details={
          !incognito ? (
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.07] p-3 text-[11.5px] text-amber-900 dark:text-amber-200 leading-relaxed">
              Note: Incognito Mode controls local and account storage inside NamelessAI, but cannot
              guarantee deletion of records retained by external AI providers, network services, or
              infrastructure operational logs.
            </div>
          ) : undefined
        }
        confirmLabel={incognito ? 'Clear & Exit Incognito' : 'Start Incognito Session'}
        variant={incognito ? 'default' : 'warning'}
        onConfirm={() => applyIncognitoChange(!incognito)}
        onCancel={() => setIncognitoDialogOpen(false)}
      />

      {/* Toast Notifications */}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
