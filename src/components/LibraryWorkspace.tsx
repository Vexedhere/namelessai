import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  Lock,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createFolderApi,
  deleteFolderApi,
  deleteLibraryItemApi,
  fetchLibraryItemContent,
  updateLibraryItemApi,
  uploadLibraryFileApi,
} from '../lib/api';
import type { AuthUserProfile, LibraryFolder, LibraryItem } from '../types';
import {
  ConfirmDialog,
  EmptyState,
  GoogleSignInButton,
  Modal,
  formatBytes,
  formatTimestamp,
  triggerBase64Download,
} from './ui/Primitives';

interface LibraryWorkspaceProps {
  user: AuthUserProfile | null;
  authLoading: boolean;
  incognito: boolean;
  folders: LibraryFolder[];
  items: LibraryItem[];
  totalBytes: number;
  loading: boolean;
  onGoogleSignIn: () => void;
  onRefresh: () => void;
  onSummarizeItemToPdf: (title: string, textContent: string) => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

export function LibraryWorkspace({
  user,
  authLoading,
  incognito,
  folders,
  items,
  totalBytes,
  loading,
  onGoogleSignIn,
  onRefresh,
  onSummarizeItemToPdf,
  onNotify,
}: LibraryWorkspaceProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [renameTarget, setRenameTarget] = useState<LibraryItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [moveFolderId, setMoveFolderId] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<LibraryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [previewState, setPreviewState] = useState<{
    item: LibraryItem;
    text?: string;
    blobUrl?: string;
    base64: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedFolderId !== 'all' && item.folderId !== selectedFolderId) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q) && !(item.summary || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, selectedFolderId, search]);

  const closePreview = () => {
    if (previewState?.blobUrl) {
      URL.revokeObjectURL(previewState.blobUrl);
    }
    setPreviewState(null);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (incognito) {
      onNotify('warning', 'Incognito active', 'Uploads to persistent Library are disabled during Incognito.');
      return;
    }
    setUploading(true);
    try {
      const targetFolder = selectedFolderId === 'all' ? 'uploaded-docs' : selectedFolderId;
      const saved = await uploadLibraryFileApi(file, targetFolder, incognito);
      onRefresh();
      onNotify('success', 'Uploaded to Library', `${saved.name} (${formatBytes(saved.size)})`);
    } catch (err) {
      onNotify('error', 'Upload failed', err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await createFolderApi(newFolderName.trim(), incognito);
      setNewFolderName('');
      setNewFolderOpen(false);
      onRefresh();
      onNotify('success', 'Folder created');
    } catch (err) {
      onNotify('error', 'Folder error', err instanceof Error ? err.message : 'Unable to create folder.');
    }
  };

  const handleDeleteFolder = async (folder: LibraryFolder) => {
    try {
      await deleteFolderApi(folder.id);
      if (selectedFolderId === folder.id) setSelectedFolderId('all');
      onRefresh();
      onNotify('info', 'Folder deleted', `Files in "${folder.name}" were moved to Personal Documents.`);
    } catch (err) {
      onNotify('error', 'Delete failed', err instanceof Error ? err.message : 'Unable to delete folder.');
    }
  };

  const handlePreview = async (item: LibraryItem) => {
    try {
      const data = await fetchLibraryItemContent(item.id);
      let blobUrl: string | undefined;
      if (item.mimeType === 'application/pdf' || item.mimeType.startsWith('image/')) {
        const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
        blobUrl = URL.createObjectURL(new Blob([bytes], { type: item.mimeType }));
      }
      setPreviewState({
        item: data.item,
        text: data.text,
        base64: data.base64,
        blobUrl,
      });
    } catch (err) {
      onNotify('error', 'Preview failed', err instanceof Error ? err.message : 'Unable to load file.');
    }
  };

  const handleDownload = async (item: LibraryItem) => {
    try {
      const data = await fetchLibraryItemContent(item.id);
      triggerBase64Download(data.base64, item.name, item.mimeType);
    } catch (err) {
      onNotify('error', 'Download failed', err instanceof Error ? err.message : 'Unable to download.');
    }
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await updateLibraryItemApi(renameTarget.id, {
        name: renameValue.trim(),
        folderId: moveFolderId || renameTarget.folderId,
      });
      setRenameTarget(null);
      onRefresh();
      onNotify('success', 'File updated');
    } catch (err) {
      onNotify('error', 'Update failed', err instanceof Error ? err.message : 'Unable to update file.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteLibraryItemApi(deleteTarget.id);
      setDeleteTarget(null);
      onRefresh();
      onNotify('info', 'File deleted', deleteTarget.name);
    } catch (err) {
      onNotify('error', 'Delete failed', err instanceof Error ? err.message : 'Unable to delete file.');
    } finally {
      setDeleting(false);
    }
  };

  if (!user) {
    return (
      <div className="h-full flex items-center justify-center px-6">
        <EmptyState
          icon={Lock}
          title="Persistent Library Requires Sign-In"
          description="Guest sessions do not receive persistent account storage. Sign in with Google to organize generated PDFs, uploaded documents, saved responses, and custom folders securely under your account."
          action={<GoogleSignInButton onClick={onGoogleSignIn} loading={authLoading} />}
        />
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* Left Folder Rail */}
      <div className="lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-200/70 dark:border-white/[0.06] p-4 flex flex-col gap-3 bg-white/94 dark:bg-[#0B0B10]/92">
        <div className="flex items-center justify-between">
          <span className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
            Folders
          </span>
          <button
            type="button"
            onClick={() => setNewFolderOpen(true)}
            disabled={incognito}
            title={incognito ? 'Disabled during Incognito' : 'Create custom folder'}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
          <button
            type="button"
            onClick={() => setSelectedFolderId('all')}
            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              selectedFolderId === 'all'
                ? 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-950 dark:text-white font-medium'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.04]'
            }`}
          >
            <span>All Files</span>
            <span className="font-mono tabular-nums text-[11px] opacity-70">{items.length}</span>
          </button>

          {folders.map((folder) => {
            const count = items.filter((i) => i.folderId === folder.id).length;
            const active = selectedFolderId === folder.id;
            return (
              <div
                key={folder.id}
                className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-950 dark:text-white font-medium'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(folder.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <Folder className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{folder.name}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="font-mono tabular-nums text-[11px] opacity-65">{count}</span>
                  {!folder.system && (
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(folder)}
                      aria-label={`Delete folder ${folder.name}`}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-zinc-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden lg:block mt-auto pt-3 border-t border-zinc-200 dark:border-white/[0.07] text-[11px] text-zinc-500">
          <p className="font-mono tabular-nums">
            {items.length} files · {formatBytes(totalBytes)} used
          </p>
          <p className="mt-0.5 truncate">Scoped to {user.email}</p>
        </div>
      </div>

      {/* Main Library Table */}
      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        <div className="px-4 sm:px-6 py-4 border-b border-zinc-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search files by title or summary..."
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111113] pl-9 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500/50"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,image/png,image/jpeg,image/webp"
              onChange={handleUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || incognito}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-12 rounded-lg bg-zinc-100 dark:bg-white/[0.04] animate-pulse"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No files in this view"
              description={
                search
                  ? 'Try clearing your search filter.'
                  : 'Upload documents, generate PDFs in PDF Studio, or save AI responses from Chat.'
              }
            />
          ) : (
            <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-white/[0.07] text-[11px] font-medium text-zinc-500">
                      <th className="py-2.5 px-4">Name</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Source</th>
                      <th className="py-2.5 px-3 text-right">Size</th>
                      <th className="py-2.5 px-3 hidden md:table-cell text-right">Modified</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-white/[0.06] text-xs">
                    {filteredItems.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-zinc-50 dark:hover:bg-white/[0.025] transition-colors"
                      >
                        <td className="py-2.5 px-4 max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => handlePreview(item)}
                            className="flex items-center gap-2.5 text-left min-w-0 w-full cursor-pointer group"
                          >
                            <FileText className="w-4 h-4 text-violet-500 shrink-0" />
                            <div className="min-w-0">
                              <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate group-hover:text-violet-600 dark:group-hover:text-violet-300">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-zinc-500 truncate">
                                {item.mimeType}
                                {item.pageCount ? ` · ${item.pageCount}p` : ''}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 hidden sm:table-cell text-zinc-500 whitespace-nowrap">
                          {item.source || item.category}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                          {formatBytes(item.size)}
                        </td>
                        <td className="py-2.5 px-3 hidden md:table-cell text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                          {formatTimestamp(item.updatedAt)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handlePreview(item)}
                              title="Preview"
                              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownload(item)}
                              title="Download"
                              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenameTarget(item);
                                setRenameValue(item.name);
                                setMoveFolderId(item.folderId);
                              }}
                              title="Rename or move"
                              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              title="Delete"
                              className="p-1.5 rounded-md text-zinc-500 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Folder Modal */}
      <Modal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="New Library Folder"
      >
        <form onSubmit={handleCreateFolder} className="space-y-4">
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="e.g. Client Proposals, Research Briefs"
            className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewFolderOpen(false)}
              className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newFolderName.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              Create Folder
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename / Move Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename or Move File"
      >
        <form onSubmit={handleSaveRename} className="space-y-4">
          <label className="block">
            <span className="block text-[11px] text-zinc-500 mb-1">Filename</span>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
            />
          </label>
          <label className="block">
            <span className="block text-[11px] text-zinc-500 mb-1">Folder</span>
            <select
              value={moveFolderId}
              onChange={(e) => setMoveFolderId(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="px-3.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* File Preview Modal */}
      <Modal
        open={Boolean(previewState)}
        onClose={closePreview}
        title={previewState?.item.name || 'File Preview'}
        description={
          previewState
            ? `${previewState.item.mimeType} · ${formatBytes(previewState.item.size)} · ${formatTimestamp(
                previewState.item.updatedAt
              )}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {previewState && (
          <div className="space-y-4">
            {previewState.item.mimeType === 'application/pdf' && previewState.blobUrl ? (
              <iframe
                src={previewState.blobUrl}
                title={previewState.item.name}
                className="w-full h-[520px] rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-900"
              />
            ) : previewState.item.mimeType.startsWith('image/') && previewState.blobUrl ? (
              <img
                src={previewState.blobUrl}
                alt={previewState.item.name}
                referrerPolicy="no-referrer"
                className="max-h-[480px] mx-auto rounded-lg border border-zinc-200 dark:border-white/10 object-contain"
              />
            ) : previewState.text !== undefined ? (
              <pre className="max-h-[440px] overflow-y-auto rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] p-4 text-xs text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap font-mono leading-relaxed">
                {previewState.text}
              </pre>
            ) : (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Inline preview is not available for this binary format. Download the file to open it.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {previewState.text && (
                <button
                  type="button"
                  onClick={() => {
                    const { item, text } = previewState;
                    closePreview();
                    onSummarizeItemToPdf(item.name, text!);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-violet-500/35 bg-violet-600/10 text-violet-600 dark:text-violet-300 text-xs font-medium cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Summarize to PDF</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  triggerBase64Download(
                    previewState.base64,
                    previewState.item.name,
                    previewState.item.mimeType
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete File Permanently?"
        description={`Are you sure you want to delete "${deleteTarget?.name || ''}" from your Library? This action cannot be undone.`}
        confirmLabel="Delete File"
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
