export type WorkspaceTab =
  | 'chat'
  | 'learn'
  | 'play'
  | 'agent'
  | 'pdf'
  | 'library'
  | 'plugins'
  | 'voice'
  | 'settings';

export type PersonalityPreset = 'concise' | 'creative' | 'socratic' | 'hype';

export type ResponseStyle = 'balanced' | 'detailed' | 'executive' | 'step_by_step';

export type ThemeMode = 'dark' | 'light';

export type VoiceLanguage = 'en-US' | 'te-IN';

export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type AvatarStyle = 'obsidian' | 'violet' | 'graphite' | 'emerald' | 'amber';

export interface UserSettings {
  aiName: string;
  avatarStyle: AvatarStyle;
  theme: ThemeMode;
  fontSize: 'sm' | 'md' | 'lg';
  compactMode: boolean;
  reducedMotion: boolean;
  highContrastFocus: boolean;
  personality: PersonalityPreset;
  responseStyle: ResponseStyle;
  defaultModel: string;
  memoryEnabled: boolean;
  memoryNotes: string;
  confirmIncognitoToggle: boolean;
  defaultIncognito: boolean;
  voiceLanguage: VoiceLanguage;
  voiceName: VoiceName;
  voiceAutoSpeak: boolean;
  voiceAssistantLoop: boolean;
  autoSavePdfsToLibrary: boolean;
  defaultLibraryFolderId: string;
  confirmExternalActions: boolean;
  notificationsEnabled: boolean;
  soundCuesEnabled: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  aiName: 'NamelessAI',
  avatarStyle: 'violet',
  theme: 'dark',
  fontSize: 'md',
  compactMode: false,
  reducedMotion: false,
  highContrastFocus: false,
  personality: 'concise',
  responseStyle: 'balanced',
  defaultModel: 'nameless-v5-core',
  memoryEnabled: true,
  memoryNotes: '',
  confirmIncognitoToggle: true,
  defaultIncognito: false,
  voiceLanguage: 'en-US',
  voiceName: 'Kore',
  voiceAutoSpeak: true,
  voiceAssistantLoop: false,
  autoSavePdfsToLibrary: true,
  defaultLibraryFolderId: 'generated-pdfs',
  confirmExternalActions: true,
  notificationsEnabled: true,
  soundCuesEnabled: false,
};

export interface ModelOption {
  id: string;
  name: string;
  provider: 'nameless' | 'openrouter';
  tier?: string;
  description: string;
  available: boolean;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  base64?: string;
  dataUrl?: string;
  textPreview?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  model?: string;
  attachments?: ChatAttachment[];
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  model: string;
}

export interface PdfSection {
  id: string;
  heading: string;
  level: 1 | 2 | 3;
  paragraphs: string[];
  bullets?: string[];
  callout?: string;
  codeBlock?: string;
  table?: {
    headers: string[];
    rows: string[][];
  };
}

export interface PdfDocumentSpec {
  title: string;
  subtitle: string;
  author: string;
  subject: string;
  date: string;
  summary: string;
  sections: PdfSection[];
}

export interface GeneratedPdfResult {
  filename: string;
  mimeType: 'application/pdf';
  size: number;
  pageCount: number;
  base64: string;
  libraryItem?: LibraryItem;
}

export type LibraryCategory =
  | 'generated-pdfs'
  | 'uploaded-docs'
  | 'saved-responses'
  | 'saved-conversations'
  | 'personal';

export interface LibraryFolder {
  id: string;
  name: string;
  system?: boolean;
  createdAt: string;
}

export interface LibraryItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  folderId: string;
  category: LibraryCategory;
  createdAt: string;
  updatedAt: string;
  pageCount?: number;
  summary?: string;
  source?: string;
}

export type AgentToolName =
  | 'analyze_goal'
  | 'generate_pdf'
  | 'gmail_search'
  | 'gmail_read'
  | 'gmail_draft'
  | 'gmail_send'
  | 'drive_search'
  | 'drive_read'
  | 'drive_upload_pdf'
  | 'library_save_note'
  | 'library_delete'
  | 'computer_control';

export type AgentStepRisk = 'safe' | 'requires_approval' | 'unsupported';

export type AgentStepStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'running'
  | 'completed'
  | 'rejected'
  | 'failed'
  | 'blocked';

export interface AgentStep {
  id: string;
  index: number;
  title: string;
  description: string;
  tool: AgentToolName;
  risk: AgentStepRisk;
  riskReason?: string;
  params: Record<string, unknown>;
  status: AgentStepStatus;
  output?: string;
  error?: string;
  artifact?: {
    type: 'pdf' | 'email_draft' | 'email_sent' | 'drive_file' | 'library_item';
    label: string;
    data?: unknown;
  };
}

export interface AgentRun {
  id: string;
  goal: string;
  summary: string;
  createdAt: string;
  steps: AgentStep[];
  status: 'planning' | 'ready' | 'running' | 'paused_for_approval' | 'completed' | 'failed';
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
  body?: string;
  labelIds?: string[];
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface VoiceTranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language: VoiceLanguage;
  timestamp: string;
}

export interface AuthUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}
