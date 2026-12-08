import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  CloudUpload,
  Download,
  Eye,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  draftPdfSpec,
  renderPdfSpec,
  saveLibraryContentApi,
  uploadDriveFileApi,
} from '../lib/api';
import type {
  AuthUserProfile,
  Conversation,
  GeneratedPdfResult,
  PdfDocumentSpec,
  PdfSection,
  UserSettings,
} from '../types';
import {
  ConfirmDialog,
  EmptyState,
  formatBytes,
  triggerBase64Download,
} from './ui/Primitives';

interface PdfStudioProps {
  selectedModel: string;
  settings: UserSettings;
  user: AuthUserProfile | null;
  googleConnected: boolean;
  incognito: boolean;
  activeConversation: Conversation | null;
  pendingSeed: { prompt?: string; sourceContent?: string } | null;
  onConsumeSeed: () => void;
  onRefreshLibrary: () => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

type SourceMode = 'topic' | 'conversation' | 'document';

export function PdfStudio({
  selectedModel,
  settings,
  user,
  googleConnected,
  incognito,
  activeConversation,
  pendingSeed,
  onConsumeSeed,
  onRefreshLibrary,
  onNotify,
}: PdfStudioProps) {
  const [sourceMode, setSourceMode] = useState<SourceMode>('topic');
  const [prompt, setPrompt] = useState('');
  const [uploadedDoc, setUploadedDoc] = useState<{
    name: string;
    mimeType: string;
    size: number;
    base64?: string;
    text?: string;
  } | null>(null);
  const [spec, setSpec] = useState<PdfDocumentSpec | null>(null);
  const [generated, setGenerated] = useState<GeneratedPdfResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [savingLibrary, setSavingLibrary] = useState(false);
  const [confirmDriveOpen, setConfirmDriveOpen] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Clean up blob preview URL on unmount or update
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Handle incoming seed from Chat ("Turn into PDF") or Library ("Summarize to PDF")
  useEffect(() => {
    if (!pendingSeed) return;
    if (pendingSeed.prompt) setPrompt(pendingSeed.prompt);
    if (pendingSeed.sourceContent) {
      setSourceMode('conversation');
      void handleDraftAndRender(
        pendingSeed.prompt || 'Turn this content into a clean, publication-grade A4 report.',
        pendingSeed.sourceContent
      );
    } else if (pendingSeed.prompt) {
      setSourceMode('topic');
      void handleDraftAndRender(pendingSeed.prompt);
    }
    onConsumeSeed();
  }, [pendingSeed]);

  const setBlobPreviewFromBase64 = (base64: string) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'application/pdf' });
    setPreviewUrl(URL.createObjectURL(blob));
  };

  const handleUploadSourceDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onNotify('error', 'File too large', 'Maximum upload size is 10 MB.');
      return;
    }

    if (
      file.type.startsWith('text/') ||
      file.type === 'application/json' ||
      /\.(txt|md|csv|json)$/i.test(file.name)
    ) {
      const text = await file.text();
      setUploadedDoc({
        name: file.name,
        mimeType: file.type || 'text/plain',
        size: file.size,
        text: text.slice(0, 30000),
      });
    } else if (file.type === 'application/pdf' || file.type.startsWith('image/')) {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      setUploadedDoc({
        name: file.name,
        mimeType: file.type,
        size: file.size,
        base64,
      });
    } else {
      onNotify('warning', 'Unsupported file', 'Upload PDF, TXT, Markdown, CSV, JSON, or an image.');
    }
  };

  const handleDraftAndRender = async (overridePrompt?: string, overrideSource?: string) => {
    const effectivePrompt = (overridePrompt ?? prompt).trim();
    let sourceText = overrideSource;
    let attachment: { mimeType: string; base64: string; name: string } | undefined;

    if (!overrideSource && sourceMode === 'conversation') {
      if (!activeConversation || activeConversation.messages.length === 0) {
        onNotify(
          'warning',
          'No active conversation',
          'Start a conversation in Chat first, or switch to Topic mode.'
        );
        return;
      }
      sourceText = activeConversation.messages
        .map((m) => `${m.role === 'user' ? 'User' : settings.aiName}:\n${m.content}`)
        .join('\n\n---\n\n');
    } else if (!overrideSource && sourceMode === 'document') {
      if (!uploadedDoc) {
        onNotify('warning', 'No document uploaded', 'Choose a document to convert into a summary PDF.');
        return;
      }
      if (uploadedDoc.text) {
        sourceText = `Uploaded file "${uploadedDoc.name}":\n\n${uploadedDoc.text}`;
      } else if (uploadedDoc.base64) {
        attachment = {
          mimeType: uploadedDoc.mimeType,
          base64: uploadedDoc.base64,
          name: uploadedDoc.name,
        };
      }
    }

    if (!effectivePrompt && !sourceText && !attachment) {
      onNotify('warning', 'Prompt required', 'Enter a document topic or attach source content.');
      return;
    }

    setDrafting(true);
    try {
      const drafted = await draftPdfSpec({
        prompt:
          effectivePrompt ||
          (sourceMode === 'conversation'
            ? 'Turn this conversation into a clean executive summary PDF with key findings and action items.'
            : 'Convert this uploaded document into a structured, comprehensive summary PDF.'),
        sourceContent: sourceText,
        attachment,
        model: selectedModel,
        incognito,
      });
      setSpec(drafted);

      setRendering(true);
      const result = await renderPdfSpec({
        spec: drafted,
        saveToLibrary: Boolean(user && !incognito && settings.autoSavePdfsToLibrary),
        folderId: settings.defaultLibraryFolderId || 'generated-pdfs',
        incognito,
      });
      setGenerated(result);
      setBlobPreviewFromBase64(result.base64);
      if (result.libraryItem) {
        onRefreshLibrary();
      }
      onNotify(
        'success',
        'A4 PDF generated',
        `${result.filename} · ${result.pageCount} page${result.pageCount === 1 ? '' : 's'} · ${formatBytes(
          result.size
        )}`
      );
    } catch (err) {
      onNotify(
        'error',
        'PDF generation failed',
        err instanceof Error ? err.message : 'Unable to create PDF.'
      );
    } finally {
      setDrafting(false);
      setRendering(false);
    }
  };

  const handleRerenderEditedSpec = async () => {
    if (!spec) return;
    setRendering(true);
    try {
      const result = await renderPdfSpec({
        spec,
        saveToLibrary: false,
        incognito,
      });
      setGenerated(result);
      setBlobPreviewFromBase64(result.base64);
      onNotify(
        'success',
        'PDF preview updated',
        `${result.pageCount} page${result.pageCount === 1 ? '' : 's'} · ${formatBytes(result.size)}`
      );
    } catch (err) {
      onNotify('error', 'Render failed', err instanceof Error ? err.message : 'Render error.');
    } finally {
      setRendering(false);
    }
  };

  const handleSaveToLibrary = async () => {
    if (!generated || !spec) return;
    if (incognito) {
      onNotify('warning', 'Incognito Mode active', 'Saving to Library is disabled during Incognito.');
      return;
    }
    if (!user) {
      onNotify('warning', 'Sign in required', 'Sign in with Google to save PDFs to your Library.');
      return;
    }
    setSavingLibrary(true);
    try {
      await saveLibraryContentApi({
        name: generated.filename,
        mimeType: 'application/pdf',
        contentBase64: generated.base64,
        folderId: settings.defaultLibraryFolderId || 'generated-pdfs',
        category: 'generated-pdfs',
        pageCount: generated.pageCount,
        summary: spec.summary,
        source: 'PDF Studio',
        incognito,
      });
      onRefreshLibrary();
      onNotify('success', 'Saved to Library', generated.filename);
    } catch (err) {
      onNotify('error', 'Save failed', err instanceof Error ? err.message : 'Unable to save PDF.');
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleUploadToDrive = async () => {
    if (!generated) return;
    setUploadingDrive(true);
    try {
      const uploaded = await uploadDriveFileApi({
        name: generated.filename,
        mimeType: 'application/pdf',
        base64: generated.base64,
      });
      setConfirmDriveOpen(false);
      onNotify('success', 'Saved to Google Drive', `"${uploaded.name}" uploaded successfully.`);
    } catch (err) {
      onNotify('error', 'Drive upload failed', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingDrive(false);
    }
  };

  const updateSection = (idx: number, patch: Partial<PdfSection>) => {
    if (!spec) return;
    setSpec({
      ...spec,
      sections: spec.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  const addSection = () => {
    if (!spec) return;
    setSpec({
      ...spec,
      sections: [
        ...spec.sections,
        {
          id: `sec-${Date.now()}`,
          heading: 'New Section',
          level: 1,
          paragraphs: ['Add your section body text here.'],
          bullets: [],
        },
      ],
    });
  };

  const removeSection = (idx: number) => {
    if (!spec) return;
    setSpec({
      ...spec,
      sections: spec.sections.filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-lg font-display font-semibold text-zinc-950 dark:text-zinc-50">
              PDF Studio
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Real A4 PDF generation with headings, tables, running headers, page numbers, and
              inline preview.
            </p>
          </div>
          {generated && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerBase64Download(generated.base64, generated.filename, 'application/pdf')
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToLibrary}
                disabled={savingLibrary || incognito || !user}
                title={
                  incognito
                    ? 'Disabled in Incognito'
                    : !user
                      ? 'Sign in to save to Library'
                      : 'Save PDF to Library'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.05] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>{savingLibrary ? 'Saving...' : 'Save to Library'}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDriveOpen(true)}
                disabled={!googleConnected}
                title={
                  googleConnected
                    ? 'Save PDF directly to Google Drive'
                    : 'Connect Google Drive in Plugin Hub first'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.05] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Save to Drive</span>
              </button>
            </div>
          )}
        </div>

        {/* Source Builder */}
        <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-lg bg-zinc-100 dark:bg-white/[0.05] p-1 border border-zinc-200 dark:border-white/[0.06]">
              {(
                [
                  { id: 'topic', label: 'From Topic' },
                  { id: 'conversation', label: 'From Current Chat' },
                  { id: 'document', label: 'From Uploaded File' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceMode(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    sourceMode === tab.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setSourceMode('topic');
                  setPrompt('Create a comprehensive A4 PDF report about Artificial Intelligence: history, architectures, enterprise applications, safety, and future outlook.');
                }}
                className="px-2.5 py-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.05] cursor-pointer"
              >
                AI Overview
              </button>
              <span className="text-zinc-400">·</span>
              <button
                type="button"
                onClick={() => {
                  setSourceMode('topic');
                  setPrompt('Create a professional Q4 Software Project Report including executive summary, milestone metrics table, architecture decisions, risks, and next-quarter roadmap.');
                }}
                className="px-2.5 py-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.05] cursor-pointer"
              >
                Project Report
              </button>
            </div>
          </div>

          {sourceMode === 'document' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-zinc-50 dark:bg-[#09090B] px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Upload className="w-4 h-4 text-violet-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    {uploadedDoc ? uploadedDoc.name : 'Upload a PDF, TXT, Markdown, CSV, or JSON file'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {uploadedDoc
                      ? `${uploadedDoc.mimeType} · ${formatBytes(uploadedDoc.size)}`
                      : 'Converted into a structured multi-page summary PDF (max 10 MB)'}
                  </p>
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md,.csv,.json,image/png,image/jpeg"
                onChange={handleUploadSourceDoc}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111113] text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
              >
                Choose File
              </button>
            </div>
          )}

          {sourceMode === 'conversation' && (
            <div className="rounded-lg border border-zinc-200 dark:border-white/[0.07] bg-zinc-50 dark:bg-[#09090B] px-3.5 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">
              {activeConversation && activeConversation.messages.length > 0 ? (
                <span>
                  Ready to transform <strong>{activeConversation.title}</strong> (
                  <span className="font-mono tabular-nums">
                    {activeConversation.messages.length}
                  </span>{' '}
                  messages) into a formatted A4 PDF.
                </span>
              ) : (
                <span className="text-zinc-500">
                  No messages in the active conversation yet. Have a chat first or switch to Topic
                  mode.
                </span>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleDraftAndRender();
              }}
              placeholder={
                sourceMode === 'topic'
                  ? 'e.g. Create a PDF about artificial intelligence and enterprise deployment...'
                  : sourceMode === 'conversation'
                    ? 'Optional instructions (e.g. Emphasize decisions and action items)...'
                    : 'Optional instructions (e.g. Executive 2-page summary with key metrics table)...'
              }
              className="flex-1 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3.5 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500/50"
            />
            <button
              type="button"
              onClick={() => handleDraftAndRender()}
              disabled={drafting || rendering}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              {drafting || rendering ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{drafting ? 'Drafting layout...' : 'Rendering A4 PDF...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate A4 PDF</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Two-column Editor + Real PDF Preview */}
        {spec ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Structured Document Editor */}
            <div className="lg:col-span-5 rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-white/[0.07]">
                <h2 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                  Document Structure
                </h2>
                <button
                  type="button"
                  onClick={handleRerenderEditedSpec}
                  disabled={rendering}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[11px] font-medium hover:opacity-90 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <Eye className="w-3 h-3" />
                  <span>{rendering ? 'Updating...' : 'Update Preview'}</span>
                </button>
              </div>

              <div className="space-y-3">
                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Document Title</span>
                  <input
                    type="text"
                    value={spec.title}
                    onChange={(e) => setSpec({ ...spec, title: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />
                </label>

                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Subtitle</span>
                  <input
                    type="text"
                    value={spec.subtitle}
                    onChange={(e) => setSpec({ ...spec, subtitle: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="block text-[11px] text-zinc-500 mb-1">Author</span>
                    <input
                      type="text"
                      value={spec.author}
                      onChange={(e) => setSpec({ ...spec, author: e.target.value })}
                      className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] text-zinc-500 mb-1">Date</span>
                    <input
                      type="text"
                      value={spec.date}
                      onChange={(e) => setSpec({ ...spec, date: e.target.value })}
                      className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Executive Summary</span>
                  <textarea
                    rows={3}
                    value={spec.summary}
                    onChange={(e) => setSpec({ ...spec, summary: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />
                </label>
              </div>

              <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-500">
                    Sections ({spec.sections.length})
                  </span>
                  <button
                    type="button"
                    onClick={addSection}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Section</span>
                  </button>
                </div>

                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {spec.sections.map((section, idx) => (
                    <div
                      key={section.id}
                      className="rounded-lg border border-zinc-200 dark:border-white/[0.07] bg-zinc-50 dark:bg-[#09090B] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={section.heading}
                          onChange={(e) => updateSection(idx, { heading: e.target.value })}
                          className="flex-1 bg-transparent text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removeSection(idx)}
                          aria-label="Remove section"
                          className="text-zinc-400 hover:text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={section.paragraphs.join('\n\n')}
                        onChange={(e) =>
                          updateSection(idx, {
                            paragraphs: e.target.value
                              .split(/\n{2,}/)
                              .map((p) => p.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full rounded-md border border-zinc-200 dark:border-white/[0.07] bg-white dark:bg-[#111113] p-2 text-[11.5px] text-zinc-700 dark:text-zinc-300 focus:outline-none"
                      />
                      {section.table && (
                        <p className="text-[10.5px] font-mono text-zinc-500">
                          Includes table: {section.table.headers.length} columns ×{' '}
                          {section.table.rows.length} rows
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Real A4 Binary PDF Preview */}
            <div className="lg:col-span-7 rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-violet-500 shrink-0" />
                  <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {generated?.filename || 'A4 PDF Preview'}
                  </span>
                </div>
                {generated && (
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-500">
                    <span>A4 Binary PDF</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {generated.pageCount} page{generated.pageCount === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(generated.size)}</span>
                  </div>
                )}
              </div>

              {previewUrl ? (
                <iframe
                  src={previewUrl}
                  title="Generated A4 PDF Preview"
                  className="w-full h-[640px] bg-zinc-900"
                />
              ) : (
                <div className="h-[520px] flex items-center justify-center text-xs text-zinc-500">
                  Click "Update Preview" to render the A4 PDF.
                </div>
              )}
            </div>
          </div>
        ) : (
          <EmptyState
            icon={FileText}
            title="Publication-Grade A4 PDF Engine"
            description="Generate real multi-page PDF documents with headings, wrapped tables, headers, footers, page numbers, and metadata—ready to preview, download, save to Library, or export to Google Drive."
          />
        )}
      </div>

      <ConfirmDialog
        open={confirmDriveOpen}
        title="Upload PDF to Google Drive?"
        description={`This will upload "${generated?.filename || 'document.pdf'}" (${formatBytes(
          generated?.size || 0
        )}) directly into your connected Google Drive account.`}
        confirmLabel="Upload to Drive"
        loading={uploadingDrive}
        onConfirm={handleUploadToDrive}
        onCancel={() => setConfirmDriveOpen(false)}
      />
    </div>
  );
}
