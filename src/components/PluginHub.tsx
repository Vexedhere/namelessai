import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Github,
  HardDrive,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Unplug,
  Upload,
} from 'lucide-react';
import {
  createGmailDraftApi,
  readDriveFileApi,
  readGmailApi,
  searchDriveApi,
  searchGmailApi,
  sendGmailApi,
  uploadDriveFileApi,
} from '../lib/api';
import type { AuthUserProfile, DriveFileItem, GmailMessageSummary } from '../types';
import {
  ConfirmDialog,
  GoogleSignInButton,
  formatBytes,
  formatTimestamp,
  triggerBase64Download,
} from './ui/Primitives';

interface PluginHubProps {
  user: AuthUserProfile | null;
  googleConnected: boolean;
  authLoading: boolean;
  onConnectGoogle: () => void;
  onDisconnectGoogle: () => void;
  onSummarizeTextToPdf: (title: string, content: string) => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

interface ExtensiblePluginDescriptor {
  id: string;
  name: string;
  category: string;
  description: string;
  permissions: string[];
  status: 'connected' | 'available_oauth' | 'requires_external_setup';
  icon: React.ComponentType<{ className?: string }>;
}

export function PluginHub({
  user,
  googleConnected,
  authLoading,
  onConnectGoogle,
  onDisconnectGoogle,
  onSummarizeTextToPdf,
  onNotify,
}: PluginHubProps) {
  const [activePlugin, setActivePlugin] = useState<'gmail' | 'drive' | 'catalog'>('gmail');

  // Gmail State
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<GmailMessageSummary | null>(null);
  const [readingEmail, setReadingEmail] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [draftSaving, setDraftSaving] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Google Drive State
  const [driveQuery, setDriveQuery] = useState('');
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [drivePreview, setDrivePreview] = useState<{
    file: DriveFileItem;
    supported: boolean;
    contentType: 'text' | 'binary' | 'unsupported';
    text?: string;
    base64?: string;
    reason?: string;
  } | null>(null);
  const [readingDrive, setReadingDrive] = useState(false);
  const [pendingDriveUpload, setPendingDriveUpload] = useState<{
    name: string;
    mimeType: string;
    size: number;
    base64: string;
  } | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  const driveUploadRef = useRef<HTMLInputElement>(null);

  const loadGmail = async (q = gmailQuery) => {
    if (!googleConnected) return;
    setGmailLoading(true);
    try {
      const msgs = await searchGmailApi(q);
      setGmailMessages(msgs);
    } catch (err) {
      onNotify('error', 'Gmail error', err instanceof Error ? err.message : 'Unable to load Gmail.');
    } finally {
      setGmailLoading(false);
    }
  };

  const loadDrive = async (q = driveQuery) => {
    if (!googleConnected) return;
    setDriveLoading(true);
    try {
      const files = await searchDriveApi(q);
      setDriveFiles(files);
    } catch (err) {
      onNotify('error', 'Google Drive error', err instanceof Error ? err.message : 'Unable to load Drive.');
    } finally {
      setDriveLoading(false);
    }
  };

  useEffect(() => {
    if (googleConnected && activePlugin === 'gmail' && gmailMessages.length === 0) {
      void loadGmail('');
    } else if (googleConnected && activePlugin === 'drive' && driveFiles.length === 0) {
      void loadDrive('');
    }
  }, [googleConnected, activePlugin]);

  const handleOpenEmail = async (msg: GmailMessageSummary) => {
    setReadingEmail(true);
    try {
      const full = await readGmailApi(msg.id);
      setSelectedEmail(full);
    } catch (err) {
      onNotify('error', 'Read failed', err instanceof Error ? err.message : 'Unable to read email.');
    } finally {
      setReadingEmail(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!composeTo.trim() || !composeSubject.trim()) {
      onNotify('warning', 'Missing fields', 'Enter a recipient email and subject to save a draft.');
      return;
    }
    setDraftSaving(true);
    try {
      const res = await createGmailDraftApi({
        to: composeTo.trim(),
        subject: composeSubject.trim(),
        body: composeBody,
      });
      onNotify('success', 'Gmail draft saved', `Draft ID: ${res.draftId}`);
    } catch (err) {
      onNotify('error', 'Draft failed', err instanceof Error ? err.message : 'Unable to save draft.');
    } finally {
      setDraftSaving(false);
    }
  };

  const handleConfirmedSendEmail = async () => {
    setSendingEmail(true);
    try {
      const result = await sendGmailApi({
        to: composeTo.trim(),
        subject: composeSubject.trim(),
        body: composeBody,
        approvedByUser: true,
      });
      setConfirmSendOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      onNotify('success', 'Email sent via Gmail', `Message ID: ${result.id}`);
      void loadGmail();
    } catch (err) {
      onNotify('error', 'Send failed', err instanceof Error ? err.message : 'Unable to send email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleReadDriveFile = async (file: DriveFileItem) => {
    setReadingDrive(true);
    try {
      const res = await readDriveFileApi(file.id);
      setDrivePreview(res);
    } catch (err) {
      onNotify('error', 'Drive read failed', err instanceof Error ? err.message : 'Unable to read file.');
    } finally {
      setReadingDrive(false);
    }
  };

  const handlePickDriveUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onNotify('error', 'File too large', 'Maximum Drive upload size is 10 MB.');
      return;
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        resolve(str.includes(',') ? str.split(',')[1] : str);
      };
      reader.onerror = () => reject(new Error('Failed to encode file.'));
      reader.readAsDataURL(file);
    });
    setPendingDriveUpload({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      base64,
    });
  };

  const handleConfirmedDriveUpload = async () => {
    if (!pendingDriveUpload) return;
    setUploadingDrive(true);
    try {
      const uploaded = await uploadDriveFileApi({
        name: pendingDriveUpload.name,
        mimeType: pendingDriveUpload.mimeType,
        base64: pendingDriveUpload.base64,
      });
      setPendingDriveUpload(null);
      onNotify('success', 'Uploaded to Google Drive', uploaded.name);
      void loadDrive();
    } catch (err) {
      onNotify('error', 'Upload failed', err instanceof Error ? err.message : 'Drive upload failed.');
    } finally {
      setUploadingDrive(false);
    }
  };

  const catalogPlugins: ExtensiblePluginDescriptor[] = [
    {
      id: 'gmail',
      name: 'Gmail',
      category: 'Google Workspace',
      description: 'Search and read inbox messages, create drafts, and send approval-gated emails.',
      permissions: ['gmail.readonly', 'gmail.compose'],
      status: googleConnected ? 'connected' : 'available_oauth',
      icon: Mail,
    },
    {
      id: 'drive',
      name: 'Google Drive',
      category: 'Google Workspace',
      description: 'Search Drive files, read Docs/Sheets/PDFs, download files, and save generated PDFs.',
      permissions: ['drive.readonly', 'drive.file'],
      status: googleConnected ? 'connected' : 'available_oauth',
      icon: HardDrive,
    },
    {
      id: 'calendar',
      name: 'Google Calendar',
      category: 'Planned Integration',
      description: 'Inspect schedules, create meetings, and check free/busy windows.',
      permissions: ['calendar.events (not yet enabled)'],
      status: 'requires_external_setup',
      icon: Calendar,
    },
    {
      id: 'github',
      name: 'GitHub',
      category: 'Planned Integration',
      description: 'Search repositories, review pull requests, and open structured issues.',
      permissions: ['Requires GitHub OAuth App credentials'],
      status: 'requires_external_setup',
      icon: Github,
    },
    {
      id: 'notion',
      name: 'Notion',
      category: 'Planned Integration',
      description: 'Query databases and publish formatted reports directly into Notion pages.',
      permissions: ['Requires Notion OAuth integration token'],
      status: 'requires_external_setup',
      icon: FileText,
    },
    {
      id: 'slack',
      name: 'Slack',
      category: 'Planned Integration',
      description: 'Summarize channels and post approval-gated updates to Slack workspaces.',
      permissions: ['Requires Slack App OAuth client'],
      status: 'requires_external_setup',
      icon: MessageSquare,
    },
  ];

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Bar + Connection Status */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-white/[0.07]">
          <div>
            <h1 className="text-lg font-display font-semibold text-zinc-950 dark:text-zinc-50">
              Plugin Hub
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {googleConnected && user
                ? `Connected to Google Workspace as ${user.email} · Tokens held strictly in session memory`
                : 'Connect your Google account for live Gmail & Google Drive access.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {googleConnected ? (
              <button
                type="button"
                onClick={onDisconnectGoogle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
              >
                <Unplug className="w-3.5 h-3.5 text-red-500" />
                <span>Disconnect Google Plugins</span>
              </button>
            ) : (
              <GoogleSignInButton
                onClick={onConnectGoogle}
                loading={authLoading}
                label="Connect Gmail & Drive"
              />
            )}
          </div>
        </div>

        {/* Plugin Sub-Navigation */}
        <div className="inline-flex items-center rounded-lg bg-zinc-100 dark:bg-white/[0.05] p-1 border border-zinc-200 dark:border-white/[0.06]">
          {(
            [
              { id: 'gmail', label: 'Gmail' },
              { id: 'drive', label: 'Google Drive' },
              { id: 'catalog', label: 'All Plugins' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActivePlugin(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activePlugin === tab.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* GMAIL WORKSPACE */}
        {activePlugin === 'gmail' && (
          !googleConnected ? (
            <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-10 text-center max-w-lg mx-auto">
              <Mail className="w-8 h-8 text-violet-500 mx-auto mb-3" />
              <h2 className="text-sm font-display font-semibold text-zinc-900 dark:text-zinc-100">
                Gmail Not Connected
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed mb-5">
                Connect your Google account to search and read emails, save drafts, and send
                messages with mandatory preview and approval before delivery.
              </p>
              <GoogleSignInButton
                onClick={onConnectGoogle}
                loading={authLoading}
                label="Connect Google Account"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Inbox Search & List */}
              <div className="lg:col-span-6 rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 overflow-hidden">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadGmail(gmailQuery);
                  }}
                  className="p-3 border-b border-zinc-200 dark:border-white/[0.07] flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={gmailQuery}
                      onChange={(e) => setGmailQuery(e.target.value)}
                      placeholder="Search Gmail (e.g. from:github, subject:invoice)..."
                      className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={gmailLoading}
                    className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    title="Refresh inbox"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
                  </button>
                </form>

                <div className="divide-y divide-zinc-200 dark:divide-white/[0.06] max-h-[540px] overflow-y-auto">
                  {gmailLoading && gmailMessages.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500">Loading Gmail...</div>
                  ) : gmailMessages.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500">
                      No messages matched your query.
                    </div>
                  ) : (
                    gmailMessages.map((msg) => (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => handleOpenEmail(msg)}
                        className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                          selectedEmail?.id === msg.id
                            ? 'bg-violet-600/10'
                            : 'hover:bg-zinc-50 dark:hover:bg-white/[0.025]'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {msg.subject}
                          </p>
                          <span className="text-[10.5px] font-mono text-zinc-500 shrink-0">
                            {msg.date.slice(0, 16)}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">{msg.from}</p>
                        <p className="text-[11.5px] text-zinc-600 dark:text-zinc-400 line-clamp-2 mt-1">
                          {msg.snippet}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Right Column: Email Reader + Composer */}
              <div className="lg:col-span-6 space-y-5">
                {selectedEmail && (
                  <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-zinc-200 dark:border-white/[0.07]">
                      <div className="min-w-0">
                        <h3 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                          {selectedEmail.subject}
                        </h3>
                        <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                          From: {selectedEmail.from} · {selectedEmail.date}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onSummarizeTextToPdf(
                            selectedEmail.subject,
                            `From: ${selectedEmail.from}\nDate: ${selectedEmail.date}\nSubject: ${selectedEmail.subject}\n\n${selectedEmail.body || selectedEmail.snippet}`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-violet-500/30 bg-violet-600/10 text-violet-600 dark:text-violet-300 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>To PDF</span>
                      </button>
                    </div>
                    {readingEmail ? (
                      <div className="py-6 flex justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                      </div>
                    ) : (
                      <pre className="text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                        {selectedEmail.body || selectedEmail.snippet}
                      </pre>
                    )}
                  </div>
                )}

                {/* Draft & Approval-Gated Send Composer */}
                <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                      Compose & Send via Gmail
                    </h3>
                    <span className="text-[11px] text-zinc-500">Approval modal required</span>
                  </div>

                  <input
                    type="email"
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder="Recipient email (e.g. colleague@company.com)"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />
                  <input
                    type="text"
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder="Subject"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />
                  <textarea
                    rows={5}
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="Write your message..."
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      disabled={draftSaving || !composeTo.trim() || !composeSubject.trim()}
                      className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      {draftSaving ? 'Saving...' : 'Save Gmail Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSendOpen(true)}
                      disabled={!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Review & Send</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )
        )}

        {/* GOOGLE DRIVE WORKSPACE */}
        {activePlugin === 'drive' && (
          !googleConnected ? (
            <div className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-10 text-center max-w-lg mx-auto">
              <HardDrive className="w-8 h-8 text-violet-500 mx-auto mb-3" />
              <h2 className="text-sm font-display font-semibold text-zinc-900 dark:text-zinc-100">
                Google Drive Not Connected
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed mb-5">
                Connect your Google account to search Drive files, read Google Docs/Sheets/PDFs,
                download files, and upload generated reports.
              </p>
              <GoogleSignInButton
                onClick={onConnectGoogle}
                loading={authLoading}
                label="Connect Google Account"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-6 rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 overflow-hidden">
                <div className="p-3 border-b border-zinc-200 dark:border-white/[0.07] flex items-center gap-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadDrive(driveQuery);
                    }}
                    className="relative flex-1"
                  >
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      placeholder="Search Drive files by name..."
                      className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500/50"
                    />
                  </form>
                  <input
                    ref={driveUploadRef}
                    type="file"
                    onChange={handlePickDriveUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => driveUploadRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => loadDrive(driveQuery)}
                    className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 cursor-pointer"
                    title="Refresh Drive"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="divide-y divide-zinc-200 dark:divide-white/[0.06] max-h-[540px] overflow-y-auto">
                  {driveLoading && driveFiles.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500">Loading Drive...</div>
                  ) : driveFiles.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500">
                      No Drive files found.
                    </div>
                  ) : (
                    driveFiles.map((file) => (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => handleReadDriveFile(file)}
                        className={`w-full text-left p-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          drivePreview?.file.id === file.id
                            ? 'bg-violet-600/10'
                            : 'hover:bg-zinc-50 dark:hover:bg-white/[0.025]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {file.mimeType === 'application/vnd.google-apps.folder' ? (
                            <FolderOpen className="w-4 h-4 text-zinc-400 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-violet-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {file.name}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {file.mimeType}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                          {file.modifiedTime ? formatTimestamp(file.modifiedTime) : ''}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Drive File Inspector */}
              <div className="lg:col-span-6 rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 min-h-[320px]">
                {readingDrive ? (
                  <div className="h-64 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 animate-spin text-zinc-400" />
                  </div>
                ) : !drivePreview ? (
                  <div className="h-64 flex flex-col items-center justify-center text-center text-xs text-zinc-500">
                    <HardDrive className="w-6 h-6 mb-2 opacity-60" />
                    <p>Select a Google Drive file to inspect, download, or summarize to PDF.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-white/[0.07]">
                      <div className="min-w-0">
                        <h3 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {drivePreview.file.name}
                        </h3>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {drivePreview.file.mimeType}
                          {drivePreview.file.size
                            ? ` · ${formatBytes(Number(drivePreview.file.size))}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {drivePreview.file.webViewLink && (
                          <a
                            href={drivePreview.file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-md border border-zinc-200 dark:border-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                            title="Open in Google Drive"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {drivePreview.supported && drivePreview.text && (
                          <button
                            type="button"
                            onClick={() =>
                              onSummarizeTextToPdf(drivePreview.file.name, drivePreview.text!)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-violet-600/10 border border-violet-500/30 text-violet-600 dark:text-violet-300 text-[11px] font-medium cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Summarize PDF</span>
                          </button>
                        )}
                        {drivePreview.supported && (drivePreview.base64 || drivePreview.text) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (drivePreview.base64) {
                                triggerBase64Download(
                                  drivePreview.base64,
                                  drivePreview.file.name,
                                  drivePreview.file.mimeType
                                );
                              } else if (drivePreview.text) {
                                const b64 = btoa(
                                  unescape(encodeURIComponent(drivePreview.text))
                                );
                                triggerBase64Download(
                                  b64,
                                  `${drivePreview.file.name}.txt`,
                                  'text/plain'
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {!drivePreview.supported ? (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>{drivePreview.reason}</p>
                      </div>
                    ) : drivePreview.text !== undefined ? (
                      <pre className="max-h-[420px] overflow-y-auto rounded-lg border border-zinc-200 dark:border-white/[0.07] bg-zinc-50 dark:bg-[#09090B] p-3.5 text-xs text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap font-sans leading-relaxed">
                        {drivePreview.text}
                      </pre>
                    ) : (
                      <p className="text-xs text-zinc-500">
                        Binary document loaded cleanly. Use the Download button above to save it
                        locally.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        )}

        {/* SCALABLE PLUGIN CATALOG */}
        {activePlugin === 'catalog' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {catalogPlugins.map((plugin) => {
              const Icon = plugin.icon;
              return (
                <div
                  key={plugin.id}
                  className="rounded-[22px] border border-zinc-200/80 dark:border-white/[0.08] bg-white/94 dark:bg-[#111116]/90 p-4 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] flex items-center justify-center text-zinc-700 dark:text-zinc-200">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-xs font-display font-semibold text-zinc-900 dark:text-zinc-100">
                            {plugin.name}
                          </h3>
                          <p className="text-[11px] text-zinc-500">{plugin.category}</p>
                        </div>
                      </div>
                      {plugin.status === 'connected' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Connected</span>
                        </span>
                      ) : plugin.status === 'available_oauth' ? (
                        <span className="text-[11px] text-zinc-500">Ready</span>
                      ) : (
                        <span className="text-[11px] text-zinc-500">Not configured</span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-3 leading-relaxed">
                      {plugin.description}
                    </p>
                    <p className="text-[11px] font-mono text-zinc-500 mt-2.5">
                      Permissions: {plugin.permissions.join(', ')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-zinc-200 dark:border-white/[0.06] flex items-center justify-between">
                    {plugin.status === 'connected' ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActivePlugin(plugin.id === 'drive' ? 'drive' : 'gmail')
                        }
                        className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                      >
                        Open {plugin.name}
                      </button>
                    ) : plugin.status === 'available_oauth' ? (
                      <button
                        type="button"
                        onClick={onConnectGoogle}
                        className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                      >
                        Connect via Google
                      </button>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        External OAuth app required
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Gmail Send Approval Modal */}
      <ConfirmDialog
        open={confirmSendOpen}
        title="Confirm Sending Email via Gmail"
        description="Review the exact recipient, subject, and message body below before approving delivery from your connected Gmail account."
        confirmLabel="Approve & Send Email"
        variant="warning"
        loading={sendingEmail}
        onConfirm={handleConfirmedSendEmail}
        onCancel={() => setConfirmSendOpen(false)}
        details={
          <div className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#09090B] p-3.5 space-y-2 text-xs">
            <p>
              <span className="text-zinc-500">To:</span>{' '}
              <span className="font-mono text-zinc-900 dark:text-zinc-100">{composeTo}</span>
            </p>
            <p>
              <span className="text-zinc-500">Subject:</span>{' '}
              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                {composeSubject}
              </span>
            </p>
            <div className="pt-2 border-t border-zinc-200 dark:border-white/[0.07]">
              <p className="text-[11px] text-zinc-500 mb-1">Full Message:</p>
              <pre className="whitespace-pre-wrap font-sans text-zinc-800 dark:text-zinc-200 max-h-48 overflow-y-auto">
                {composeBody}
              </pre>
            </div>
          </div>
        }
      />

      {/* Explicit Drive Upload Approval Modal */}
      <ConfirmDialog
        open={Boolean(pendingDriveUpload)}
        title="Upload File to Google Drive?"
        description={
          pendingDriveUpload
            ? `Upload "${pendingDriveUpload.name}" (${formatBytes(
                pendingDriveUpload.size
              )}) into your connected Google Drive account?`
            : ''
        }
        confirmLabel="Upload to Drive"
        loading={uploadingDrive}
        onConfirm={handleConfirmedDriveUpload}
        onCancel={() => setPendingDriveUpload(null)}
      />
    </div>
  );
}
