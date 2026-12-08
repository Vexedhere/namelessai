import type { DriveFileItem, GmailMessageSummary } from '../src/types.ts';
import { isValidEmailAddress, sanitizeFilename } from './security.ts';

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf-8');
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function extractBodyFromGmailPayload(payload: any): string {
  if (!payload) return '';
  if (payload.body?.data && payload.mimeType === 'text/plain') {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return decodeBase64Url(part.body.data);
      }
    }
    for (const part of payload.parts) {
      const nested = extractBodyFromGmailPayload(part);
      if (nested) return nested;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

function parseHeader(headers: Array<{ name: string; value: string }> | undefined, name: string): string {
  if (!headers) return '';
  const match = headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return match?.value || '';
}

function buildRawRfc2822Email(params: { to: string; subject: string; body: string }): string {
  const cleanTo = params.to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]/g, '').trim();
  const lines = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body,
  ];
  return encodeBase64Url(lines.join('\r\n'));
}

// --- Gmail Operations ---

export async function searchGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 15
): Promise<GmailMessageSummary[]> {
  const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
  url.searchParams.set('maxResults', String(Math.min(Math.max(1, maxResults), 25)));
  if (query.trim()) {
    url.searchParams.set('q', query.trim().slice(0, 200));
  }

  const listRes = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!listRes.ok) {
    const errBody = await listRes.text();
    throw new Error(`Gmail search failed (${listRes.status}): ${errBody.slice(0, 240)}`);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };
  const refs = listData.messages || [];
  if (refs.length === 0) return [];

  const detailed = await Promise.all(
    refs.slice(0, 15).map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as any;
      const headers = msg.payload?.headers;
      return {
        id: msg.id,
        threadId: msg.threadId,
        from: parseHeader(headers, 'From'),
        to: parseHeader(headers, 'To'),
        subject: parseHeader(headers, 'Subject') || '(No subject)',
        date: parseHeader(headers, 'Date'),
        snippet: msg.snippet || '',
        labelIds: msg.labelIds || [],
      } as GmailMessageSummary;
    })
  );

  return detailed.filter((m): m is GmailMessageSummary => Boolean(m));
}

export async function readGmailMessage(
  accessToken: string,
  messageId: string
): Promise<GmailMessageSummary> {
  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gmail read failed (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const msg = (await res.json()) as any;
  const headers = msg.payload?.headers;
  return {
    id: msg.id,
    threadId: msg.threadId,
    from: parseHeader(headers, 'From'),
    to: parseHeader(headers, 'To'),
    subject: parseHeader(headers, 'Subject') || '(No subject)',
    date: parseHeader(headers, 'Date'),
    snippet: msg.snippet || '',
    body: extractBodyFromGmailPayload(msg.payload) || msg.snippet || '',
    labelIds: msg.labelIds || [],
  };
}

export async function createGmailDraft(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ draftId: string; messageId?: string }> {
  if (!isValidEmailAddress(params.to)) {
    throw new Error('Please provide a valid recipient email address.');
  }
  if (!params.subject.trim()) {
    throw new Error('Email subject cannot be empty.');
  }

  const raw = buildRawRfc2822Email(params);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: { raw } }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gmail draft failed (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const data = (await res.json()) as { id: string; message?: { id: string } };
  return { draftId: data.id, messageId: data.message?.id };
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string; approvedByUser: boolean }
): Promise<{ id: string; threadId: string }> {
  if (params.approvedByUser !== true) {
    throw new Error('Explicit user approval is required before sending any email.');
  }
  if (!isValidEmailAddress(params.to)) {
    throw new Error('Please provide a valid recipient email address.');
  }
  if (!params.subject.trim() || !params.body.trim()) {
    throw new Error('Both email subject and message body are required.');
  }

  const raw = buildRawRfc2822Email(params);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gmail send failed (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const data = (await res.json()) as { id: string; threadId: string };
  return data;
}

// --- Google Drive Operations ---

export async function searchDriveFiles(
  accessToken: string,
  query = '',
  pageSize = 20
): Promise<DriveFileItem[]> {
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('pageSize', String(Math.min(Math.max(1, pageSize), 30)));
  url.searchParams.set(
    'fields',
    'files(id, name, mimeType, size, modifiedTime, webViewLink)'
  );
  url.searchParams.set('orderBy', 'modifiedTime desc');

  const safeQuery = query.replace(/['\\]/g, '').trim().slice(0, 140);
  const qExpr = safeQuery
    ? `trashed = false and name contains '${safeQuery}'`
    : 'trashed = false';
  url.searchParams.set('q', qExpr);

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Google Drive search failed (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

const GOOGLE_WORKSPACE_EXPORT_MIMES: Record<string, { exportMime: string; label: string }> = {
  'application/vnd.google-apps.document': { exportMime: 'text/plain', label: 'Google Doc' },
  'application/vnd.google-apps.spreadsheet': { exportMime: 'text/csv', label: 'Google Sheet' },
  'application/vnd.google-apps.presentation': { exportMime: 'text/plain', label: 'Google Slides' },
};

const READABLE_TEXT_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'text/html',
]);

export async function readDriveFileContent(
  accessToken: string,
  fileId: string
): Promise<{
  file: DriveFileItem;
  supported: boolean;
  contentType: 'text' | 'binary' | 'unsupported';
  text?: string;
  base64?: string;
  reason?: string;
}> {
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,webViewLink`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!metaRes.ok) {
    const errBody = await metaRes.text();
    throw new Error(`Drive metadata lookup failed (${metaRes.status}): ${errBody.slice(0, 220)}`);
  }

  const file = (await metaRes.json()) as DriveFileItem;

  if (file.mimeType === 'application/vnd.google-apps.folder') {
    return {
      file,
      supported: false,
      contentType: 'unsupported',
      reason: 'Folders cannot be read directly as documents. Search for files inside Drive instead.',
    };
  }

  const exportRule = GOOGLE_WORKSPACE_EXPORT_MIMES[file.mimeType];
  if (exportRule) {
    const expRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(exportRule.exportMime)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!expRes.ok) {
      throw new Error(`Failed to export ${exportRule.label} (${expRes.status}).`);
    }
    const text = (await expRes.text()).slice(0, 50000);
    return { file, supported: true, contentType: 'text', text };
  }

  if (READABLE_TEXT_MIMES.has(file.mimeType)) {
    const dlRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!dlRes.ok) {
      throw new Error(`Failed to read text file from Drive (${dlRes.status}).`);
    }
    const text = (await dlRes.text()).slice(0, 50000);
    return { file, supported: true, contentType: 'text', text };
  }

  if (
    file.mimeType === 'application/pdf' ||
    file.mimeType.startsWith('image/')
  ) {
    const sizeNum = Number(file.size || 0);
    if (sizeNum > 10 * 1024 * 1024) {
      return {
        file,
        supported: false,
        contentType: 'unsupported',
        reason: 'This file exceeds the 10 MB inline preview/download limit.',
      };
    }
    const dlRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!dlRes.ok) {
      throw new Error(`Failed to download file from Drive (${dlRes.status}).`);
    }
    const arrayBuf = await dlRes.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString('base64');
    return { file, supported: true, contentType: 'binary', base64 };
  }

  return {
    file,
    supported: false,
    contentType: 'unsupported',
    reason: `Unsupported file type (${file.mimeType}). NamelessAI supports Google Docs, Sheets, Slides, PDFs, plain text, Markdown, CSV, JSON, and images.`,
  };
}

export async function uploadFileToDrive(
  accessToken: string,
  params: { name: string; mimeType: string; buffer: Buffer }
): Promise<DriveFileItem> {
  const safeName = sanitizeFilename(params.name, 'namelessai-document.pdf');
  const boundary = `namelessai_${Date.now().toString(16)}`;
  const metadata = JSON.stringify({
    name: safeName,
    mimeType: params.mimeType,
  });

  const prefix = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`,
    'utf-8'
  );
  const suffix = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
  const body = Buffer.concat([prefix, params.buffer, suffix]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Google Drive upload failed (${res.status}): ${errBody.slice(0, 240)}`);
  }

  return (await res.json()) as DriveFileItem;
}
