'use client';

import { useState } from 'react';
import type { Chat } from '@/lib/types';
import { MAX_FILES_PER_PROJECT, MAX_FILE_CHARS, MAX_INSTRUCTIONS, MAX_MEMORY, MAX_PROJECTS, newProject, projectToMarkdown, type Project } from '@/lib/projects';

export function ProjectsPanel({
  projects,
  chats,
  activeProjectId,
  onChange,
  onUse,
  onOpenChat,
  onClose,
}: {
  projects: Project[];
  chats: Chat[];
  activeProjectId: string | null;
  onChange: (next: Project[]) => void;
  /** make a project active (new chats join it), or null to leave projects */
  onUse: (id: string | null) => void;
  onOpenChat: (id: string) => void;
  onClose: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const editing = projects.find((p) => p.id === editingId) ?? null;

  const patch = (id: string, change: Partial<Project>) =>
    onChange(projects.map((p) => (p.id === id ? { ...p, ...change, updatedAt: Date.now() } : p)));

  const create = () => {
    if (projects.length >= MAX_PROJECTS) return;
    const p = newProject('New project');
    onChange([p, ...projects]);
    setEditingId(p.id);
  };

  const uploadFiles = async (project: Project, list: FileList | null) => {
    const picked = Array.from(list ?? []).slice(0, Math.max(0, MAX_FILES_PER_PROJECT - project.files.length));
    if (!picked.length) {
      setUploadError(`A project holds up to ${MAX_FILES_PER_PROJECT} files.`);
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      picked.forEach((f) => form.append('files', f));
      const res = await fetch('/api/files', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Upload failed.');
      const docs = (data.documents ?? []) as { name: string; type: string; text: string }[];
      const added = docs
        .filter((d) => d.text?.trim())
        .map((d) => ({
          id: `f_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          name: String(d.name).slice(0, 180),
          type: String(d.type).slice(0, 12),
          text: String(d.text).slice(0, MAX_FILE_CHARS),
          addedAt: Date.now(),
        }));
      if (!added.length) throw new Error('No readable text was found in those files.');
      patch(project.id, { files: [...project.files, ...added] });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const exportProject = (p: Project) => {
    const titles = chats.filter((c) => c.projectId === p.id).map((c) => c.title);
    const url = URL.createObjectURL(new Blob([projectToMarkdown(p, titles)], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.name.replace(/[^\w\- ]+/g, '').trim().slice(0, 40) || 'project'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const remove = (id: string) => {
    if (!window.confirm('Delete this project, including its saved files, memory and instructions? Its chats stay in your history.')) return;
    onChange(projects.filter((p) => p.id !== id));
    if (activeProjectId === id) onUse(null);
    setEditingId(null);
  };

  const field = 'w-full rounded-[14px] border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-violet-400/50';

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label="Projects" className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-white/10 bg-canvas shadow-2xl shadow-black/60">
        <header className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">Projects</h2>
            <p className="text-xs text-zinc-500">Give a set of chats its own instructions and context.</p>
          </div>
          <button onClick={onClose} aria-label="Close projects" className="rounded-xl px-3 py-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white">✕</button>
        </header>

        <div className="grid min-h-0 flex-1 md:grid-cols-[15rem_1fr]">
          <nav aria-label="Project list" className="scroll-thin overflow-y-auto border-b border-white/[0.08] p-3 md:border-b-0 md:border-r">
            <button onClick={create} disabled={projects.length >= MAX_PROJECTS} className="mb-2 w-full rounded-[14px] bg-violet-500 px-3 py-2 text-sm font-semibold text-white transition hover:bg-violet-400 disabled:opacity-50">+ New project</button>
            {projects.length === 0 && <p className="px-2 py-3 text-sm text-zinc-500">No projects yet. Create one to set instructions that apply to every chat inside it.</p>}
            <ul className="space-y-1">
              {projects.map((p) => (
                <li key={p.id}>
                  <button onClick={() => setEditingId(p.id)} className={`flex w-full items-center justify-between gap-2 rounded-[14px] px-3 py-2 text-left text-sm transition ${p.id === editingId ? 'bg-white/[0.09] text-white' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'}`}>
                    <span className="truncate">{p.name}</span>
                    {p.id === activeProjectId && <span className="rounded-md border border-violet-300/30 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-violet-200">Active</span>}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="scroll-thin min-h-0 overflow-y-auto p-5">
            {!editing ? (
              <p className="py-10 text-center text-sm text-zinc-500">Select a project, or create a new one.</p>
            ) : (
              <div className="space-y-4">
                <label className="block text-xs font-medium text-zinc-400">Name
                  <input className={`${field} mt-1.5`} value={editing.name} maxLength={60} onChange={(e) => patch(editing.id, { name: e.target.value })} />
                </label>
                <label className="block text-xs font-medium text-zinc-400">Description
                  <input className={`${field} mt-1.5`} value={editing.description} maxLength={200} placeholder="What is this project for?" onChange={(e) => patch(editing.id, { description: e.target.value })} />
                </label>
                <label className="block text-xs font-medium text-zinc-400">Instructions
                  <textarea className={`${field} mt-1.5 min-h-[9rem] resize-y leading-relaxed`} value={editing.instructions} maxLength={MAX_INSTRUCTIONS} placeholder="Tone, audience, tech stack, rules to follow, background the AI should always know…" onChange={(e) => patch(editing.id, { instructions: e.target.value })} />
                  <span className="mt-1 block text-right text-[11px] text-zinc-600">{editing.instructions.length}/{MAX_INSTRUCTIONS}</span>
                </label>

                <label className="block text-xs font-medium text-zinc-400">Project memory
                  <textarea className={`${field} mt-1.5 min-h-[5rem] resize-y leading-relaxed`} value={editing.memory} maxLength={MAX_MEMORY} placeholder="Facts the AI should remember in this project: decisions, names, deadlines…" onChange={(e) => patch(editing.id, { memory: e.target.value })} />
                  <span className="mt-1 block text-right text-[11px] text-zinc-600">{editing.memory.length}/{MAX_MEMORY} · you write it, nothing is added automatically</span>
                </label>

                <section>
                  <div className="flex items-center justify-between pb-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Documents ({editing.files.length}/{MAX_FILES_PER_PROJECT})</h3>
                    <label className={`cursor-pointer rounded-[12px] border border-white/10 px-3 py-1.5 text-xs text-zinc-200 transition hover:bg-white/[0.06] ${uploading || editing.files.length >= MAX_FILES_PER_PROJECT ? 'pointer-events-none opacity-50' : ''}`}>
                      {uploading ? 'Reading…' : 'Add files'}
                      <input type="file" multiple className="sr-only" disabled={uploading} onChange={(e) => { void uploadFiles(editing, e.target.files); e.target.value = ''; }} />
                    </label>
                  </div>
                  {uploadError && <p role="alert" className="pb-2 text-xs text-red-300">{uploadError}</p>}
                  {editing.files.length === 0 ? (
                    <p className="text-sm text-zinc-600">No documents. Added files are read into text and shared with every chat in this project (the first {MAX_FILE_CHARS.toLocaleString()} characters of each, within a combined limit per message).</p>
                  ) : (
                    <ul className="space-y-1">
                      {editing.files.map((f) => (
                        <li key={f.id} className="flex items-center justify-between gap-3 rounded-[14px] bg-white/[0.03] px-3 py-2 text-sm text-zinc-300">
                          <span className="truncate">{f.name} <span className="text-[11px] text-zinc-600">{f.text.length.toLocaleString()} chars</span></span>
                          <button onClick={() => patch(editing.id, { files: editing.files.filter((x) => x.id !== f.id) })} aria-label={`Remove ${f.name}`} className="shrink-0 text-xs text-zinc-500 transition hover:text-red-300">Remove</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <div className="flex flex-wrap items-center gap-2">
                  {editing.id === activeProjectId ? (
                    <button onClick={() => onUse(null)} className="rounded-[14px] border border-white/10 px-4 py-2 text-sm text-zinc-200 transition hover:bg-white/[0.06]">Stop using this project</button>
                  ) : (
                    <button onClick={() => { onUse(editing.id); onClose(); }} className="rounded-[14px] bg-violet-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-400">Start a chat in this project</button>
                  )}
                  <button onClick={() => exportProject(editing)} className="rounded-[14px] border border-white/10 px-4 py-2 text-sm text-zinc-200 transition hover:bg-white/[0.06]">Export .md</button>
                  <button onClick={() => remove(editing.id)} className="rounded-[14px] px-4 py-2 text-sm text-red-300 transition hover:bg-red-500/10">Delete</button>
                </div>

                <section>
                  <h3 className="pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Recent activity</h3>
                  {(() => {
                    const events = [
                      ...chats.filter((c) => c.projectId === editing.id).map((c) => ({ at: c.updatedAt, text: `Chat updated: ${c.title}` })),
                      ...editing.files.map((f) => ({ at: f.addedAt, text: `File added: ${f.name}` })),
                      { at: editing.createdAt, text: 'Project created' },
                    ].sort((x, y) => y.at - x.at).slice(0, 6);
                    return (
                      <ul className="space-y-1 text-sm text-zinc-400">
                        {events.map((e, i) => (
                          <li key={i} className="flex justify-between gap-3"><span className="truncate">{e.text}</span><time className="shrink-0 text-[11px] text-zinc-600">{new Date(e.at).toLocaleString()}</time></li>
                        ))}
                      </ul>
                    );
                  })()}
                </section>

                <section>
                  <div className="flex items-center justify-between gap-3 pb-2 pt-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Chats in this project</h3>
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search chats…" aria-label="Search project chats" className="w-40 rounded-[12px] border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-violet-400/50" />
                  </div>
                  {(() => {
                    const q = search.trim().toLowerCase();
                    const inProject = chats
                      .filter((c) => c.projectId === editing.id)
                      .filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)))
                      .sort((a, b) => b.updatedAt - a.updatedAt);
                    return inProject.length === 0 ? (
                      <p className="text-sm text-zinc-600">{q ? 'No chats match.' : 'No chats yet.'}</p>
                    ) : (
                      <ul className="space-y-1">
                        {inProject.map((c) => (
                          <li key={c.id}>
                            <button onClick={() => { onOpenChat(c.id); onClose(); }} className="flex w-full items-center justify-between gap-3 rounded-[14px] px-3 py-2 text-left text-sm text-zinc-300 transition hover:bg-white/[0.06]">
                              <span className="truncate">{c.title}</span>
                              <time className="shrink-0 text-[11px] text-zinc-600">{new Date(c.updatedAt).toLocaleDateString()}</time>
                            </button>
                          </li>
                        ))}
                      </ul>
                    );
                  })()}
                </section>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
