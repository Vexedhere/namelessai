// Projects: a named workspace with its own instructions. Stored in the account store (lib/store.ts), so
// signed-in users get them synced to their own Supabase row and guests keep them in memory only.
import { storeGet, storeSet } from './store';

export type ProjectFile = { id: string; name: string; type: string; text: string; addedAt: number };

export type Project = {
  id: string;
  name: string;
  description: string;
  /** sent with every message in the project's chats (capped server-side at 4000 chars) */
  instructions: string;
  /** short notes the user wants the AI to remember inside this project */
  memory: string;
  /** extracted text of uploaded documents (the binary is never stored) */
  files: ProjectFile[];
  createdAt: number;
  updatedAt: number;
};

const KEY = 'projects';
export const MAX_PROJECTS = 30;
export const MAX_INSTRUCTIONS = 4000;
export const MAX_MEMORY = 2000;
export const MAX_FILES_PER_PROJECT = 10;
export const MAX_FILE_CHARS = 20_000;
/** total characters of project documents sent with one request */
export const MAX_CONTEXT_CHARS = 24_000;

export const loadProjects = (): Project[] => {
  const raw = storeGet<unknown>(KEY, []);
  return Array.isArray(raw)
    ? (raw as Partial<Project>[])
        .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
        // projects saved by earlier versions have no memory/files: fill the gaps, keep everything else
        .map((p) => ({
          ...(p as Project),
          description: p.description ?? '',
          instructions: p.instructions ?? '',
          memory: typeof p.memory === 'string' ? p.memory : '',
          files: Array.isArray(p.files) ? p.files.filter((f) => f && typeof f.text === 'string') : [],
        }))
    : [];
};

export const saveProjects = (projects: Project[]) => storeSet(KEY, projects.slice(0, MAX_PROJECTS));

export function newProject(name: string, description = '', instructions = ''): Project {
  const now = Date.now();
  return {
    id: `p_${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim().slice(0, 60) || 'Untitled project',
    description: description.trim().slice(0, 200),
    instructions: instructions.slice(0, MAX_INSTRUCTIONS),
    memory: '',
    files: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Memory and document text that goes to the model with every message of a project chat. */
export function buildProjectContext(p: Project | undefined): string {
  if (!p) return '';
  const parts: string[] = [];
  if (p.memory.trim()) parts.push(`PROJECT MEMORY (notes from the user):\n${p.memory.trim()}`);
  let left = MAX_CONTEXT_CHARS;
  for (const f of p.files) {
    if (left <= 200) break;
    const text = f.text.slice(0, left);
    left -= text.length;
    parts.push(`--- PROJECT FILE: ${f.name.slice(0, 120)} ---\n${text}`);
  }
  return parts.join('\n\n');
}

export function projectToMarkdown(p: Project, chatTitles: string[]): string {
  const lines = [`# ${p.name}`, ''];
  if (p.description) lines.push(p.description, '');
  if (p.instructions) lines.push('## Instructions', '', p.instructions, '');
  if (p.memory) lines.push('## Memory', '', p.memory, '');
  if (p.files.length) lines.push('## Files', '', ...p.files.map((f) => `- ${f.name} (${f.text.length.toLocaleString()} characters)`), '');
  if (chatTitles.length) lines.push('## Chats', '', ...chatTitles.map((t) => `- ${t}`), '');
  return lines.join('\n');
}
