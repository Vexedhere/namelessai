import React, { useState } from 'react';
import {
  Bell,
  EyeOff,
  FolderOpen,
  Keyboard,
  Mic,
  Palette,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  User,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AuthUserProfile,
  type AvatarStyle,
  type LibraryFolder,
  type ModelOption,
  type PersonalityPreset,
  type ResponseStyle,
  type UserSettings,
  type VoiceLanguage,
  type VoiceName,
} from '../types';
import {
  AiAvatar,
  GoogleSignInButton,
  ToggleSwitch,
  formatBytes,
} from './ui/Primitives';

interface SettingsWorkspaceProps {
  settings: UserSettings;
  models: ModelOption[];
  folders: LibraryFolder[];
  libraryCount: number;
  libraryBytes: number;
  user: AuthUserProfile | null;
  googleConnected: boolean;
  authLoading: boolean;
  incognito: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onResetSettings: () => void;
  onToggleIncognito: () => void;
  onClearLocalCache: () => void;
  onGoogleSignIn: () => void;
  onDisconnectGoogle: () => void;
  onLogout: () => void;
}

type SettingsSection =
  | 'general'
  | 'appearance'
  | 'ai'
  | 'privacy'
  | 'voice'
  | 'plugins_library'
  | 'notifications_shortcuts'
  | 'account';

const SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'General & Identity', icon: Sliders },
  { id: 'appearance', label: 'Appearance & Access', icon: Palette },
  { id: 'ai', label: 'AI & Personality', icon: Sparkles },
  { id: 'privacy', label: 'Privacy & Incognito', icon: Shield },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'plugins_library', label: 'Plugins & Library', icon: FolderOpen },
  { id: 'notifications_shortcuts', label: 'Alerts & Shortcuts', icon: Bell },
  { id: 'account', label: 'Account', icon: User },
];

const PERSONALITY_OPTIONS: Array<{
  id: PersonalityPreset;
  name: string;
  summary: string;
}> = [
  { id: 'concise', name: 'Concise', summary: 'High-signal, direct answers with zero filler.' },
  { id: 'creative', name: 'Creative', summary: 'Imaginative framing and expressive ideation.' },
  { id: 'socratic', name: 'Socratic', summary: 'Clarifies principles and asks sharp guiding questions.' },
  { id: 'hype', name: 'Hype', summary: 'High-energy, momentum-driven, and encouraging.' },
];

const AVATAR_OPTIONS: AvatarStyle[] = ['violet', 'obsidian', 'graphite', 'emerald', 'amber'];
const VOICE_OPTIONS: Array<{ id: VoiceName; label: string }> = [
  { id: 'Kore', label: 'Nova · Warm Clarity' },
  { id: 'Puck', label: 'Orion · Crisp Studio' },
  { id: 'Charon', label: 'Vega · Deep Resonance' },
  { id: 'Fenrir', label: 'Lyra · Bold Focus' },
  { id: 'Zephyr', label: 'Aether · Calm Fluid' },
];

export function SettingsWorkspace({
  settings,
  models,
  folders,
  libraryCount,
  libraryBytes,
  user,
  googleConnected,
  authLoading,
  incognito,
  onUpdateSettings,
  onResetSettings,
  onToggleIncognito,
  onClearLocalCache,
  onGoogleSignIn,
  onDisconnectGoogle,
  onLogout,
}: SettingsWorkspaceProps) {
  const [section, setSection] = useState<SettingsSection>('general');

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* Left Settings Category Rail */}
      <div className="lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-200/70 dark:border-white/[0.06] p-4 bg-white/94 dark:bg-[#0B0B10]/92">
        <h1 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100 mb-3 px-2">
          Settings Control Center
        </h1>
        <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-violet-600/12 dark:bg-white/[0.09] text-zinc-950 dark:text-white border border-violet-500/20 dark:border-white/[0.09]'
                    : 'text-zinc-600 dark:text-zinc-400 border border-transparent hover:bg-zinc-200/50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-violet-600 dark:text-violet-400' : 'opacity-70'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Settings Canvas */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-2xl space-y-6">
          {/* GENERAL & IDENTITY */}
          {section === 'general' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  General & AI Identity
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Customize how your assistant introduces itself and formats replies.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-5 space-y-5">
                <label className="block">
                  <span className="block text-xs font-medium text-zinc-800 dark:text-zinc-200 mb-1.5">
                    Custom AI Name
                  </span>
                  <input
                    type="text"
                    maxLength={60}
                    value={settings.aiName}
                    onChange={(e) => onUpdateSettings({ aiName: e.target.value })}
                    placeholder="NamelessAI"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3.5 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />
                  <span className="block text-[11px] text-zinc-500 mt-1">
                    Propagates live into Chat headers, Voice replies, and system prompts.
                  </span>
                </label>

                <div>
                  <span className="block text-xs font-medium text-zinc-800 dark:text-zinc-200 mb-2">
                    Assistant Avatar Mark
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {AVATAR_OPTIONS.map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => onUpdateSettings({ avatarStyle: style })}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs capitalize transition-colors cursor-pointer ${
                          settings.avatarStyle === style
                            ? 'border-violet-500 bg-violet-600/10 text-zinc-950 dark:text-white'
                            : 'border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-white/20'
                        }`}
                      >
                        <AiAvatar style={style} size="sm" />
                        <span>{style}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block">
                  <span className="block text-xs font-medium text-zinc-800 dark:text-zinc-200 mb-1.5">
                    Default Response Style
                  </span>
                  <select
                    value={settings.responseStyle}
                    onChange={(e) =>
                      onUpdateSettings({ responseStyle: e.target.value as ResponseStyle })
                    }
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  >
                    <option value="balanced">Balanced — clear prose & structure</option>
                    <option value="detailed">Detailed — thorough depth and examples</option>
                    <option value="executive">Executive Brief — summary & recommendation first</option>
                    <option value="step_by_step">Step-by-step — numbered actionable guide</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* APPEARANCE & ACCESSIBILITY */}
          {section === 'appearance' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  Appearance & Accessibility
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure Obsidian dark or crisp light theme, typography scale, and motion.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 divide-y divide-zinc-200 dark:divide-white/[0.07]">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">Theme</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Obsidian (#09090B) or clean daylight workspace
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-white/[0.05] p-1 border border-zinc-200 dark:border-white/[0.07]">
                    {(['dark', 'light'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onUpdateSettings({ theme: mode })}
                        className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                          settings.theme === mode
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                            : 'text-zinc-500'
                        }`}
                      >
                        {mode === 'dark' ? 'Obsidian' : 'Light'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 border-t border-zinc-200 dark:border-white/[0.07]">
                  <div className="mb-3">
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">Interface Accent</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">Changes the active accent throughout NamelessAI</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_OPTIONS.map((accent) => {
                      const swatches: Record<AvatarStyle, string> = {
                        violet: 'bg-violet-500', obsidian: 'bg-zinc-500', graphite: 'bg-slate-400',
                        emerald: 'bg-emerald-500', amber: 'bg-amber-500',
                      };
                      return (
                        <button key={accent} type="button" aria-pressed={settings.avatarStyle === accent}
                          onClick={() => onUpdateSettings({ avatarStyle: accent })}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs capitalize transition-colors ${settings.avatarStyle === accent ? 'border-violet-500 bg-violet-500/10 text-zinc-950 dark:text-white' : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5'}`}>
                          <span className={`h-3 w-3 rounded-full ${swatches[accent]}`} />{accent}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Reading Text Size
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Adjust message legibility across Chat
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-white/[0.05] p-1 border border-zinc-200 dark:border-white/[0.07]">
                    {(['sm', 'md', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdateSettings({ fontSize: sz })}
                        className={`px-3 py-1 rounded-md text-xs font-medium uppercase cursor-pointer ${
                          settings.fontSize === sz
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                            : 'text-zinc-500'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Compact Message Spacing
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Fit more messages per viewport height
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.compactMode}
                    onChange={(v) => onUpdateSettings({ compactMode: v })}
                    label="Compact message spacing"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Reduced Motion
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Disable smooth scrolling and subtle animations
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.reducedMotion}
                    onChange={(v) => onUpdateSettings({ reducedMotion: v })}
                    label="Reduced motion"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      High-Contrast Focus Rings
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Stronger keyboard navigation outlines across controls
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.highContrastFocus}
                    onChange={(v) => onUpdateSettings({ highContrastFocus: v })}
                    label="High contrast focus rings"
                  />
                </div>
              </div>
            </div>
          )}

          {/* AI & PERSONALITY */}
          {section === 'ai' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  AI Personality, Model & Memory
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Select how NamelessAI reasons, communicates, and recalls workspace preferences.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PERSONALITY_OPTIONS.map((preset) => {
                  const active = settings.personality === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onUpdateSettings({ personality: preset.id })}
                      className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                        active
                          ? 'border-violet-500 bg-violet-600/10'
                          : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111113] hover:border-zinc-300 dark:hover:border-white/20'
                      }`}
                    >
                      <p className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                        {preset.name}
                      </p>
                      <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        {preset.summary}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-5 space-y-4">
                <label className="block">
                  <span className="block text-xs font-medium text-zinc-800 dark:text-zinc-200 mb-1.5">
                    Default Model
                  </span>
                  <select
                    value={settings.defaultModel}
                    onChange={(e) => onUpdateSettings({ defaultModel: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}{m.tier ? ` · ${m.tier}` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        Workspace Memory Context
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Include your persistent preferences in prompts (automatically disabled in
                        Incognito).
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={settings.memoryEnabled}
                      onChange={(v) => onUpdateSettings({ memoryEnabled: v })}
                      label="Enable workspace memory"
                    />
                  </div>

                  <textarea
                    rows={3}
                    disabled={!settings.memoryEnabled}
                    value={settings.memoryNotes}
                    onChange={(e) => onUpdateSettings({ memoryNotes: e.target.value })}
                    placeholder="e.g. I am a full-stack TypeScript engineer. Prefer concise tables and production-grade examples."
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] p-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 disabled:opacity-45 focus:outline-none focus:border-violet-500/50"
                  />
                </div>
              </div>
            </div>
          )}

          {/* PRIVACY & INCOGNITO */}
          {section === 'privacy' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  Privacy & Incognito Controls
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Control local retention, session synchronization, and Incognito safeguards.
                </p>
              </div>

              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-4 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5">
                  <EyeOff className="w-4 h-4 shrink-0" />
                  <span>Accurate Incognito Scope Notice</span>
                </p>
                <p>
                  Incognito Mode prevents NamelessAI from saving conversation history, syncing to
                  your account, auto-saving to Library, or injecting saved memory, and clears
                  temporary client state when the session ends. It cannot guarantee deletion of
                  records retained by external AI model providers, network intermediaries, or
                  infrastructure operational logs.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 divide-y divide-zinc-200 dark:divide-white/[0.07]">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Current Session Mode
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {incognito ? 'Incognito is currently active' : 'Standard workspace mode'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleIncognito}
                    className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    {incognito ? 'Exit Incognito' : 'Enter Incognito'}
                  </button>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Confirm When Entering or Leaving Incognito
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Show a confirmation dialog before switching privacy modes
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.confirmIncognitoToggle}
                    onChange={(v) => onUpdateSettings({ confirmIncognitoToggle: v })}
                    label="Confirm incognito transitions"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Clear Local Browser Preferences Cache
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Removes local UI preference keys stored in this browser
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearLocalCache}
                    className="px-3 py-1.5 rounded-lg border border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    Clear Cache
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VOICE */}
          {section === 'voice' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  Voice Settings
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure speech recognition language, voice persona, and assistant loop mode.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 divide-y divide-zinc-200 dark:divide-white/[0.07]">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Spoken Language
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Supports English and Telugu transcription & responses
                    </p>
                  </div>
                  <select
                    value={settings.voiceLanguage}
                    onChange={(e) =>
                      onUpdateSettings({ voiceLanguage: e.target.value as VoiceLanguage })
                    }
                    className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="en-US">English (en-US)</option>
                    <option value="te-IN">Telugu (te-IN)</option>
                  </select>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Voice Persona
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Nameless Neural Voice speaker profile
                    </p>
                  </div>
                  <select
                    value={settings.voiceName}
                    onChange={(e) =>
                      onUpdateSettings({ voiceName: e.target.value as VoiceName })
                    }
                    className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    {VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Auto-Speak Replies
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Automatically synthesize and play audio replies in Voice mode
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.voiceAutoSpeak}
                    onChange={(v) => onUpdateSettings({ voiceAutoSpeak: v })}
                    label="Auto-speak replies"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Assistant Hands-Free Loop
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Automatically resume listening after NamelessAI finishes speaking
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.voiceAssistantLoop}
                    onChange={(v) => onUpdateSettings({ voiceAssistantLoop: v })}
                    label="Assistant continuous loop"
                  />
                </div>
              </div>
            </div>
          )}

          {/* PLUGINS & LIBRARY */}
          {section === 'plugins_library' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  Plugins, Permissions & Library
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Manage connected Google Workspace scopes and default Library filing rules.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 divide-y divide-zinc-200 dark:divide-white/[0.07]">
                <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Google Workspace (Gmail & Drive)
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {googleConnected
                        ? 'Connected in current session · gmail.readonly, gmail.compose, drive.readonly, drive.file'
                        : 'Disconnected — connect to enable live email & Drive tools'}
                    </p>
                  </div>
                  {googleConnected ? (
                    <button
                      type="button"
                      onClick={onDisconnectGoogle}
                      className="px-3 py-1.5 rounded-lg border border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      Disconnect
                    </button>
                  ) : (
                    <GoogleSignInButton
                      onClick={onGoogleSignIn}
                      loading={authLoading}
                      label="Connect Google"
                    />
                  )}
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Auto-Save Generated PDFs to Library
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Automatically file new PDF Studio exports when signed in (never in Incognito)
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.autoSavePdfsToLibrary}
                    onChange={(v) => onUpdateSettings({ autoSavePdfsToLibrary: v })}
                    label="Auto-save PDFs to library"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Default Library Folder
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Destination folder for newly created PDFs
                    </p>
                  </div>
                  <select
                    value={settings.defaultLibraryFolderId}
                    onChange={(e) => onUpdateSettings({ defaultLibraryFolderId: e.target.value })}
                    className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    {(folders.length > 0
                      ? folders
                      : [{ id: 'generated-pdfs', name: 'Generated PDFs' }]
                    ).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Mandatory Confirmation for External & Destructive Actions
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Enforced for sending Gmail messages, Drive uploads, and file deletions
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={true}
                    disabled={true}
                    onChange={() => {}}
                    label="Mandatory confirmation enforced"
                  />
                </div>
              </div>
            </div>
          )}

          {/* NOTIFICATIONS & KEYBOARD SHORTCUTS */}
          {section === 'notifications_shortcuts' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  Notifications & Keyboard Shortcuts
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Configure workspace feedback and fast navigation keys.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 divide-y divide-zinc-200 dark:divide-white/[0.07]">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      In-App Notifications
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Show toast confirmations for PDF exports, uploads, and agent steps
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.notificationsEnabled}
                    onChange={(v) => onUpdateSettings({ notificationsEnabled: v })}
                    label="Enable toast notifications"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Subtle Completion Sound Cue
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Play a gentle Web Audio chime when PDFs or agent steps finish
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={settings.soundCuesEnabled}
                    onChange={(v) => onUpdateSettings({ soundCuesEnabled: v })}
                    label="Enable sound cues"
                  />
                </div>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                  <Keyboard className="w-4 h-4 text-violet-500" />
                  <span>Active Keyboard Shortcuts</span>
                </div>
                <div className="divide-y divide-zinc-200 dark:divide-white/[0.06] text-xs">
                  {[
                    { action: 'Open Command Palette', keys: '⌘K / Ctrl+K' },
                    { action: 'Start New Conversation', keys: '⌘N / Ctrl+Alt+N' },
                    { action: 'Toggle Incognito Mode', keys: '⌘⇧I / Ctrl+Shift+I' },
                    { action: 'Close Active Dialog / Palette', keys: 'Esc' },
                    { action: 'Send Chat Message', keys: 'Enter' },
                    { action: 'New Line in Chat Composer', keys: 'Shift + Enter' },
                  ].map((row) => (
                    <div key={row.action} className="py-2 flex items-center justify-between gap-4">
                      <span className="text-zinc-600 dark:text-zinc-300">{row.action}</span>
                      <span className="font-mono text-[11px] text-zinc-500">{row.keys}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ACCOUNT */}
          {section === 'account' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-50">
                  Account & Workspace Storage
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Manage your signed-in profile, persistent Library usage, and default settings.
                </p>
              </div>

              <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-5 space-y-4">
                {user ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {user.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt={user.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-white/10"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-violet-600/20 text-violet-400 flex items-center justify-center font-semibold">
                          {user.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {user.displayName}
                        </p>
                        <p className="text-xs text-zinc-500">{user.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onLogout}
                      className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        Guest Session
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Sign in with Google to enable persistent Library, history sync, Gmail, and
                        Google Drive.
                      </p>
                    </div>
                    <GoogleSignInButton onClick={onGoogleSignIn} loading={authLoading} />
                  </div>
                )}

                <div className="pt-4 border-t border-zinc-200 dark:border-white/[0.07] grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <p className="text-[11px] text-zinc-500">Workspace Edition</p>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                      NamelessAI V5.3
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-500">Library Files</p>
                    <p className="font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {user ? libraryCount : 'Guest (0)'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-zinc-500">Storage Used</p>
                    <p className="font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100 mt-0.5">
                      {user ? formatBytes(libraryBytes) : 'Not persistent'}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-200 dark:border-white/[0.07] flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500">
                    Restore all controls to factory defaults (Nameless Core 5.3)
                  </span>
                  <button
                    type="button"
                    onClick={onResetSettings}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Defaults</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
