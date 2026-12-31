import { getSupabaseAccessToken, getGoogleAccessToken } from './supabaseAuth';
import type {
  AgentRun,
  AgentStep,
  ChatAttachment,
  Conversation,
  DriveFileItem,
  GeneratedPdfResult,
  GmailMessageSummary,
  LibraryCategory,
  LibraryFolder,
  LibraryItem,
  ModelOption,
  PdfDocumentSpec,
  UserSettings,
  VoiceLanguage,
  VoiceName,
} from '../types';

async function buildHeaders(options?: {
  incognito?: boolean;
  includeGoogleToken?: boolean;
  json?: boolean;
}): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (options?.json !== false) {
    headers['Content-Type'] = 'application/json';
  }
  const idToken = await getSupabaseAccessToken();
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  if (options?.includeGoogleToken) {
    const gToken = getGoogleAccessToken();
    if (gToken) {
      headers['X-Google-Access-Token'] = gToken;
    }
  }
  if (options?.incognito) {
    headers['X-Nameless-Incognito'] = 'true';
  }
  return headers;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `Request failed (${res.status})` };
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export async function fetchModels(): Promise<ModelOption[]> {
  const res = await fetch('/api/models');
  const data = await parseResponse<{ models: ModelOption[] }>(res);
  return data.models;
}

export async function streamChatCompletion(params: {
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: ChatAttachment[];
  }>;
  model: string;
  settings: UserSettings;
  incognito: boolean;
  languageHint?: VoiceLanguage;
  signal?: AbortSignal;
  onChunk: (chunk: string) => void;
}): Promise<string> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      // Only the newest user turn needs binary image bytes. Older document attachments
      // already carry extracted text; re-sending historical images causes payload growth.
      messages: params.messages.map((message, index) => ({
        ...message,
        attachments: message.attachments?.map((attachment) => {
          const isLatestTurn = index === params.messages.length - 1;
          if (isLatestTurn || !attachment.base64) return attachment;
          return { ...attachment, base64: undefined, dataUrl: undefined };
        }),
      })),
      model: params.model,
      stream: true,
      aiName: params.settings.aiName,
      personality: params.settings.personality,
      responseStyle: params.settings.responseStyle,
      memoryEnabled: params.settings.memoryEnabled,
      memoryNotes: params.settings.memoryNotes,
      languageHint: params.languageHint,
    }),
  });

  if (!res.ok || !res.body) {
    const err = await parseResponse<{ error?: string }>(res);
    throw new Error(err.error || 'Chat request failed.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;
      const parsed = JSON.parse(jsonStr) as { chunk?: string; error?: string; done?: boolean };
      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.chunk) {
        fullText += parsed.chunk;
        params.onChunk(parsed.chunk);
      }
    }
  }

  return fullText;
}

// --- Settings & Conversations ---

export async function fetchRemoteSettings(): Promise<UserSettings> {
  const headers = await buildHeaders();
  const res = await fetch('/api/settings', { headers });
  const data = await parseResponse<{ settings: UserSettings }>(res);
  return data.settings;
}

export async function saveRemoteSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
  const headers = await buildHeaders();
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers,
    body: JSON.stringify({ settings: patch }),
  });
  const data = await parseResponse<{ settings: UserSettings }>(res);
  return data.settings;
}

export async function fetchConversations(): Promise<Conversation[]> {
  const headers = await buildHeaders();
  const res = await fetch('/api/conversations', { headers });
  const data = await parseResponse<{ conversations: Conversation[] }>(res);
  return data.conversations;
}

export async function saveConversation(
  conv: Conversation,
  incognito: boolean
): Promise<Conversation> {
  const headers = await buildHeaders({ incognito });
  const res = await fetch(`/api/conversations/${encodeURIComponent(conv.id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ conversation: conv }),
  });
  const data = await parseResponse<{ conversation: Conversation }>(res);
  return data.conversation;
}

export async function deleteConversationApi(convId: string): Promise<void> {
  const headers = await buildHeaders();
  const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}`, {
    method: 'DELETE',
    headers,
  });
  await parseResponse(res);
}

// --- PDF Studio ---

export async function draftPdfSpec(params: {
  prompt: string;
  sourceContent?: string;
  attachment?: { mimeType: string; base64: string; name: string };
  model: string;
  incognito: boolean;
}): Promise<PdfDocumentSpec> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/pdf/draft', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt: params.prompt,
      sourceContent: params.sourceContent,
      attachment: params.attachment,
      model: params.model,
    }),
  });
  const data = await parseResponse<{ spec: PdfDocumentSpec }>(res);
  return data.spec;
}

export async function renderPdfSpec(params: {
  spec: PdfDocumentSpec;
  saveToLibrary: boolean;
  folderId?: string;
  incognito: boolean;
}): Promise<GeneratedPdfResult> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/pdf/render', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      spec: params.spec,
      saveToLibrary: params.saveToLibrary && !params.incognito,
      folderId: params.folderId,
    }),
  });
  return parseResponse<GeneratedPdfResult>(res);
}

// --- Library ---

export async function fetchLibrary(): Promise<{
  folders: LibraryFolder[];
  items: LibraryItem[];
  totalBytes: number;
}> {
  const headers = await buildHeaders();
  const res = await fetch('/api/library', { headers });
  return parseResponse(res);
}

export async function createFolderApi(name: string, incognito: boolean): Promise<LibraryFolder> {
  const headers = await buildHeaders({ incognito });
  const res = await fetch('/api/library/folders', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name }),
  });
  const data = await parseResponse<{ folder: LibraryFolder }>(res);
  return data.folder;
}

export async function deleteFolderApi(folderId: string): Promise<void> {
  const headers = await buildHeaders();
  const res = await fetch(`/api/library/folders/${encodeURIComponent(folderId)}`, {
    method: 'DELETE',
    headers,
  });
  await parseResponse(res);
}

export async function uploadLibraryFileApi(
  file: File,
  folderId: string,
  incognito: boolean
): Promise<LibraryItem> {
  const headers = await buildHeaders({ incognito, json: false });
  const form = new FormData();
  form.append('file', file);
  form.append('folderId', folderId);
  const res = await fetch('/api/library/upload', {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await parseResponse<{ item: LibraryItem }>(res);
  return data.item;
}

export async function saveLibraryContentApi(params: {
  name: string;
  mimeType: string;
  contentBase64?: string;
  contentText?: string;
  folderId?: string;
  category: LibraryCategory;
  pageCount?: number;
  summary?: string;
  source?: string;
  incognito: boolean;
}): Promise<LibraryItem> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/library/save-content', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseResponse<{ item: LibraryItem }>(res);
  return data.item;
}

export async function fetchLibraryItemContent(fileId: string): Promise<{
  item: LibraryItem;
  base64: string;
  text?: string;
}> {
  const headers = await buildHeaders();
  const res = await fetch(`/api/library/items/${encodeURIComponent(fileId)}/content`, {
    headers,
  });
  return parseResponse(res);
}

export async function updateLibraryItemApi(
  fileId: string,
  patch: { name?: string; folderId?: string }
): Promise<LibraryItem> {
  const headers = await buildHeaders();
  const res = await fetch(`/api/library/items/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  const data = await parseResponse<{ item: LibraryItem }>(res);
  return data.item;
}

export async function deleteLibraryItemApi(fileId: string): Promise<void> {
  const headers = await buildHeaders();
  const res = await fetch(`/api/library/items/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers,
  });
  await parseResponse(res);
}

// --- Agent Mode ---

export async function planAgentRun(params: {
  goal: string;
  connectedGoogle: boolean;
  model: string;
  incognito: boolean;
}): Promise<AgentRun> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/agent/plan', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      goal: params.goal,
      connectedGoogle: params.connectedGoogle,
      model: params.model,
    }),
  });
  const data = await parseResponse<{ run: AgentRun }>(res);
  return data.run;
}

export async function executeAgentStepApi(params: {
  step: AgentStep;
  priorContext: string;
  lastPdfBase64?: string;
  lastPdfFilename?: string;
  approved: boolean;
  model: string;
  incognito: boolean;
}): Promise<{
  status: 'completed' | 'failed' | 'blocked';
  output?: string;
  error?: string;
  artifact?: AgentStep['artifact'];
}> {
  const headers = await buildHeaders({
    incognito: params.incognito,
    includeGoogleToken: true,
  });
  const res = await fetch('/api/agent/execute-step', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      step: params.step,
      priorContext: params.priorContext,
      lastPdfBase64: params.lastPdfBase64,
      lastPdfFilename: params.lastPdfFilename,
      approved: params.approved,
      model: params.model,
    }),
  });
  return parseResponse(res);
}

// --- Voice ---

export async function transcribeVoiceApi(params: {
  base64Audio: string;
  mimeType: string;
  language: VoiceLanguage;
  incognito: boolean;
}): Promise<string> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/voice/transcribe', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseResponse<{ transcript: string }>(res);
  return data.transcript;
}

export async function speakVoiceApi(params: {
  text: string;
  voiceName: VoiceName;
  language: VoiceLanguage;
  incognito: boolean;
}): Promise<{ base64Wav: string; mimeType: string }> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/voice/speak', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseResponse(res);
}


export async function createLiveVoiceToken(params: {
  aiName: string;
  language: VoiceLanguage;
  voiceName: VoiceName;
  incognito: boolean;
}): Promise<{ token: string; model: string }> {
  const headers = await buildHeaders({ incognito: params.incognito });
  const res = await fetch('/api/voice/live-token', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseResponse(res);
}

// --- Google Workspace Plugins (Gmail & Drive) ---

export async function searchGmailApi(query = ''): Promise<GmailMessageSummary[]> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch(`/api/workspace/gmail/messages?q=${encodeURIComponent(query)}`, {
    headers,
  });
  const data = await parseResponse<{ messages: GmailMessageSummary[] }>(res);
  return data.messages;
}

export async function readGmailApi(messageId: string): Promise<GmailMessageSummary> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch(`/api/workspace/gmail/messages/${encodeURIComponent(messageId)}`, {
    headers,
  });
  const data = await parseResponse<{ message: GmailMessageSummary }>(res);
  return data.message;
}

export async function createGmailDraftApi(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ draftId: string }> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch('/api/workspace/gmail/draft', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseResponse(res);
}

export async function sendGmailApi(params: {
  to: string;
  subject: string;
  body: string;
  approvedByUser: boolean;
}): Promise<{ sent: boolean; id: string; threadId: string }> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch('/api/workspace/gmail/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseResponse(res);
}

export async function searchDriveApi(query = ''): Promise<DriveFileItem[]> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch(`/api/workspace/drive/files?q=${encodeURIComponent(query)}`, {
    headers,
  });
  const data = await parseResponse<{ files: DriveFileItem[] }>(res);
  return data.files;
}

export async function readDriveFileApi(fileId: string): Promise<{
  file: DriveFileItem;
  supported: boolean;
  contentType: 'text' | 'binary' | 'unsupported';
  text?: string;
  base64?: string;
  reason?: string;
}> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch(`/api/workspace/drive/files/${encodeURIComponent(fileId)}`, {
    headers,
  });
  return parseResponse(res);
}

export async function uploadDriveFileApi(params: {
  name: string;
  mimeType: string;
  base64: string;
}): Promise<DriveFileItem> {
  const headers = await buildHeaders({ includeGoogleToken: true });
  const res = await fetch('/api/workspace/drive/upload', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await parseResponse<{ file: DriveFileItem }>(res);
  return data.file;
}
