import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_SETTINGS,
  type Conversation,
  type LibraryCategory,
  type LibraryFolder,
  type LibraryItem,
  type UserSettings,
} from '../src/types.ts';
import { isSafeId, sanitizeFilename } from './security.ts';

const DATA_ROOT = path.resolve(process.cwd(), '.nameless-data', 'users');

const SYSTEM_FOLDERS: LibraryFolder[] = [
  { id: 'generated-pdfs', name: 'Generated PDFs', system: true, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'uploaded-docs', name: 'Uploaded Documents', system: true, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'saved-responses', name: 'Saved Responses', system: true, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'saved-conversations', name: 'Saved Conversations', system: true, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'personal', name: 'Personal Documents', system: true, createdAt: '2026-01-01T00:00:00.000Z' },
];

interface LibraryIndex {
  folders: LibraryFolder[];
  items: Array<LibraryItem & { storageName: string }>;
}

function getUserDir(uid: string): string {
  if (!isSafeId(uid)) {
    throw new Error('Invalid user identifier.');
  }
  fs.mkdirSync(DATA_ROOT, { recursive: true });
  const resolved = path.resolve(DATA_ROOT, uid);
  if (!resolved.startsWith(DATA_ROOT + path.sep)) {
    throw new Error('Path traversal rejected.');
  }
  fs.mkdirSync(resolved, { recursive: true });
  fs.mkdirSync(path.join(resolved, 'files'), { recursive: true });
  return resolved;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, data: unknown): void {
  const tempPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempPath, filePath);
}

// --- Settings ---

export function getUserSettings(uid: string): UserSettings {
  const userDir = getUserDir(uid);
  const stored = readJsonFile<Partial<UserSettings>>(path.join(userDir, 'settings.json'), {});
  return { ...DEFAULT_SETTINGS, ...stored };
}

export function saveUserSettings(uid: string, patch: Partial<UserSettings>): UserSettings {
  const userDir = getUserDir(uid);
  const current = getUserSettings(uid);
  const merged: UserSettings = {
    ...current,
    ...patch,
    aiName: String(patch.aiName ?? current.aiName).trim().slice(0, 60) || 'NamelessAI',
    memoryNotes: String(patch.memoryNotes ?? current.memoryNotes).slice(0, 2000),
  };
  writeJsonFile(path.join(userDir, 'settings.json'), merged);
  return merged;
}

// --- Conversations ---

export function listUserConversations(uid: string): Conversation[] {
  const userDir = getUserDir(uid);
  const list = readJsonFile<Conversation[]>(path.join(userDir, 'conversations.json'), []);
  return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function upsertUserConversation(uid: string, conv: Conversation): Conversation {
  const userDir = getUserDir(uid);
  const list = listUserConversations(uid);
  const safeConv: Conversation = {
    ...conv,
    id: isSafeId(conv.id) ? conv.id : `conv_${crypto.randomBytes(6).toString('hex')}`,
    title: String(conv.title || 'New Conversation').slice(0, 140),
    messages: (conv.messages || []).slice(-120).map((m) => ({
      ...m,
      attachments: m.attachments?.map((att) => ({
        id: att.id,
        name: att.name,
        mimeType: att.mimeType,
        size: att.size,
        textPreview: att.textPreview?.slice(0, 600),
      })),
    })),
    updatedAt: new Date().toISOString(),
  };

  const idx = list.findIndex((c) => c.id === safeConv.id);
  if (idx >= 0) {
    list[idx] = safeConv;
  } else {
    list.unshift(safeConv);
  }
  writeJsonFile(path.join(userDir, 'conversations.json'), list.slice(0, 100));
  return safeConv;
}

export function deleteUserConversation(uid: string, convId: string): boolean {
  if (!isSafeId(convId)) return false;
  const userDir = getUserDir(uid);
  const list = listUserConversations(uid);
  const filtered = list.filter((c) => c.id !== convId);
  if (filtered.length === list.length) return false;
  writeJsonFile(path.join(userDir, 'conversations.json'), filtered);
  return true;
}

// --- Library ---

function readLibraryIndex(uid: string): LibraryIndex {
  const userDir = getUserDir(uid);
  const stored = readJsonFile<LibraryIndex>(path.join(userDir, 'library.json'), {
    folders: [...SYSTEM_FOLDERS],
    items: [],
  });
  // Ensure system folders always exist
  const folderIds = new Set(stored.folders.map((f) => f.id));
  const mergedFolders = [
    ...SYSTEM_FOLDERS,
    ...stored.folders.filter((f) => !SYSTEM_FOLDERS.some((sf) => sf.id === f.id)),
  ];
  for (const sf of SYSTEM_FOLDERS) {
    if (!folderIds.has(sf.id)) {
      folderIds.add(sf.id);
    }
  }
  return {
    folders: mergedFolders,
    items: stored.items || [],
  };
}

function writeLibraryIndex(uid: string, index: LibraryIndex): void {
  const userDir = getUserDir(uid);
  writeJsonFile(path.join(userDir, 'library.json'), index);
}

export function getLibrarySnapshot(uid: string): {
  folders: LibraryFolder[];
  items: LibraryItem[];
  totalBytes: number;
} {
  const index = readLibraryIndex(uid);
  const items: LibraryItem[] = index.items
    .map(({ storageName: _s, ...rest }) => rest)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const totalBytes = items.reduce((acc, item) => acc + (item.size || 0), 0);
  return { folders: index.folders, items, totalBytes };
}

export function createLibraryFolder(uid: string, name: string): LibraryFolder {
  const cleanName = name.trim().slice(0, 60);
  if (!cleanName) throw new Error('Folder name is required.');
  const index = readLibraryIndex(uid);
  const folder: LibraryFolder = {
    id: `fld_${crypto.randomBytes(5).toString('hex')}`,
    name: cleanName,
    system: false,
    createdAt: new Date().toISOString(),
  };
  index.folders.push(folder);
  writeLibraryIndex(uid, index);
  return folder;
}

export function deleteLibraryFolder(uid: string, folderId: string): boolean {
  if (!isSafeId(folderId)) return false;
  const index = readLibraryIndex(uid);
  const target = index.folders.find((f) => f.id === folderId);
  if (!target || target.system) return false;
  index.folders = index.folders.filter((f) => f.id !== folderId);
  // Move orphaned files to Personal Documents
  index.items = index.items.map((item) =>
    item.folderId === folderId ? { ...item, folderId: 'personal' } : item
  );
  writeLibraryIndex(uid, index);
  return true;
}

export function saveLibraryFile(
  uid: string,
  params: {
    name: string;
    mimeType: string;
    buffer: Buffer;
    folderId?: string;
    category: LibraryCategory;
    pageCount?: number;
    summary?: string;
    source?: string;
  }
): LibraryItem {
  const userDir = getUserDir(uid);
  const filesDir = path.join(userDir, 'files');
  const index = readLibraryIndex(uid);

  const id = `file_${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = sanitizeFilename(params.name, 'untitled');
  const extMatch = /\.([a-zA-Z0-9]{1,8})$/.exec(cleanName);
  const safeExt = extMatch ? extMatch[1].toLowerCase() : 'bin';
  const storageName = `${id}.${safeExt}`;

  const filePath = path.resolve(filesDir, storageName);
  if (!filePath.startsWith(filesDir + path.sep)) {
    throw new Error('Invalid file storage path.');
  }

  fs.writeFileSync(filePath, params.buffer);

  const folderExists = index.folders.some((f) => f.id === params.folderId);
  const folderId = folderExists && params.folderId ? params.folderId : params.category;

  const now = new Date().toISOString();
  const entry = {
    id,
    name: cleanName,
    mimeType: params.mimeType,
    size: params.buffer.length,
    folderId,
    category: params.category,
    createdAt: now,
    updatedAt: now,
    pageCount: params.pageCount,
    summary: params.summary?.slice(0, 320),
    source: params.source?.slice(0, 120),
    storageName,
  };

  index.items.unshift(entry);
  writeLibraryIndex(uid, index);

  const { storageName: _s, ...publicItem } = entry;
  return publicItem;
}

export function readLibraryFileBuffer(
  uid: string,
  fileId: string
): { item: LibraryItem; buffer: Buffer } | null {
  if (!isSafeId(fileId)) return null;
  const userDir = getUserDir(uid);
  const filesDir = path.join(userDir, 'files');
  const index = readLibraryIndex(uid);
  const entry = index.items.find((i) => i.id === fileId);
  if (!entry) return null;

  const filePath = path.resolve(filesDir, entry.storageName);
  if (!filePath.startsWith(filesDir + path.sep) || !fs.existsSync(filePath)) {
    return null;
  }

  const buffer = fs.readFileSync(filePath);
  const { storageName: _s, ...publicItem } = entry;
  return { item: publicItem, buffer };
}

export function updateLibraryItem(
  uid: string,
  fileId: string,
  patch: { name?: string; folderId?: string }
): LibraryItem | null {
  if (!isSafeId(fileId)) return null;
  const index = readLibraryIndex(uid);
  const entry = index.items.find((i) => i.id === fileId);
  if (!entry) return null;

  if (patch.name) {
    entry.name = sanitizeFilename(patch.name, entry.name);
  }
  if (patch.folderId && index.folders.some((f) => f.id === patch.folderId)) {
    entry.folderId = patch.folderId;
  }
  entry.updatedAt = new Date().toISOString();
  writeLibraryIndex(uid, index);

  const { storageName: _s, ...publicItem } = entry;
  return publicItem;
}

export function deleteLibraryItem(uid: string, fileId: string): boolean {
  if (!isSafeId(fileId)) return false;
  const userDir = getUserDir(uid);
  const filesDir = path.join(userDir, 'files');
  const index = readLibraryIndex(uid);
  const entry = index.items.find((i) => i.id === fileId);
  if (!entry) return false;

  const filePath = path.resolve(filesDir, entry.storageName);
  if (filePath.startsWith(filesDir + path.sep) && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  index.items = index.items.filter((i) => i.id !== fileId);
  writeLibraryIndex(uid, index);
  return true;
}
