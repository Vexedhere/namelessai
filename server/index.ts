import 'dotenv/config';
import express from 'express';
import { Modality } from '@google/genai';
import multer from 'multer';
import type {
  AgentStep,
  Conversation,
  LibraryCategory,
  PdfDocumentSpec,
  PersonalityPreset,
  ResponseStyle,
  UserSettings,
  VoiceLanguage,
  VoiceName,
} from '../src/types.ts';
import { createAgentExecutionPlan, executeAgentStep } from './agentEngine.ts';
import {
  ai,
  buildSystemInstruction,
  callOpenRouterChat,
  generateStructuredPdfDraft,
  getAvailableModels,
  resolveOpenRouterModelId,
  resolveSafeGeminiModel,
  synthesizeSpeechWav,
  transcribeAudioBuffer,
} from './gemini.ts';
import { renderA4Pdf } from './pdfGenerator.ts';
import {
  ALLOWED_UPLOAD_MIMES,
  MAX_UPLOAD_BYTES,
  createRateLimiter,
  optionalAuthMiddleware,
  rejectIfIncognitoWrite,
  requireAuthMiddleware,
  sanitizeFilename,
  securityHeadersMiddleware,
  type AuthedRequest,
} from './security.ts';
import {
  createLibraryFolder,
  deleteLibraryFolder,
  deleteLibraryItem,
  deleteUserConversation,
  getLibrarySnapshot,
  getUserSettings,
  listUserConversations,
  readLibraryFileBuffer,
  saveLibraryFile,
  saveUserSettings,
  updateLibraryItem,
  upsertUserConversation,
} from './storage.ts';
import {
  createGmailDraft,
  readDriveFileContent,
  readGmailMessage,
  searchDriveFiles,
  searchGmailMessages,
  sendGmailMessage,
  uploadFileToDrive,
} from './workspaceApi.ts';

const app = express();

app.disable('x-powered-by');
app.use(securityHeadersMiddleware);
app.use(express.json({ limit: '18mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 45,
  label: 'AI API',
});

const workspaceRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 80,
  label: 'Workspace API',
});

function getGoogleTokenFromRequest(req: express.Request): string | null {
  const token = req.headers['x-google-access-token'];
  if (typeof token !== 'string' || !token.trim() || token.length > 4096) return null;
  return token.trim();
}

// --- Health & Models ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    version: '5.3.0',
    providers: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    },
  });
});

app.get('/api/models', (_req, res) => {
  res.json({ models: getAvailableModels() });
});

// --- Chat Route (Preserved /api/chat contract with SSE streaming + OpenRouter support) ---

app.post('/api/chat', aiRateLimiter, optionalAuthMiddleware, async (req: AuthedRequest, res) => {
  try {
    const body = req.body as {
      messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
        attachments?: Array<{
          name: string;
          mimeType: string;
          base64?: string;
          textPreview?: string;
        }>;
      }>;
      model?: string;
      stream?: boolean;
      aiName?: string;
      personality?: PersonalityPreset;
      responseStyle?: ResponseStyle;
      memoryEnabled?: boolean;
      memoryNotes?: string;
      languageHint?: VoiceLanguage;
    };

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'At least one chat message is required.' });
      return;
    }

    const requestedModel = body.model || 'nameless-v5-core';

    const systemInstruction = buildSystemInstruction({
      aiName: body.aiName,
      personality: body.personality,
      responseStyle: body.responseStyle,
      memoryEnabled: body.memoryEnabled,
      memoryNotes: body.memoryNotes,
      isIncognito: req.isIncognito,
      languageHint: body.languageHint,
      modelId: requestedModel,
    });

    // Optional OpenRouter path when OPENROUTER_API_KEY is configured
    const openRouterTarget = resolveOpenRouterModelId(requestedModel);
    if (openRouterTarget) {
      if (body.stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();
      }
      const reply = await callOpenRouterChat({
        model: openRouterTarget,
        systemInstruction,
        messages: messages.map((m) => {
          const attText = (m.attachments || [])
            .map((att) =>
              att.textPreview
                ? `[Attached file: ${sanitizeFilename(att.name)}]\n${att.textPreview.slice(0, 24000)}\n[/Attached file]`
                : `[Attached binary file: ${sanitizeFilename(att.name)} (${att.mimeType})]`
            )
            .join('\n\n');
          return {
            role: m.role,
            content: [attText, m.content].filter(Boolean).join('\n\n'),
          };
        }),
      });

      if (body.stream) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.write(`data: ${JSON.stringify({ chunk: reply })}\n\n`);
        res.write(`data: ${JSON.stringify({ done: true, model: requestedModel })}\n\n`);
        res.end();
      } else {
        res.json({ text: reply, model: requestedModel });
      }
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'AI provider credentials are not configured on the server.',
      });
      return;
    }

    const geminiModel = resolveSafeGeminiModel(requestedModel);
    const contents = messages.slice(-24).map((m) => {
      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      const hasAttachments = Boolean(m.attachments && m.attachments.length > 0);
      if (m.attachments && m.attachments.length > 0) {
        for (const att of m.attachments.slice(0, 6)) {
          const safeName = sanitizeFilename(att.name, 'attachment');
          const mime = (att.mimeType || 'application/octet-stream').toLowerCase();
          if (
            att.base64 &&
            (mime.startsWith('image/') ||
              mime === 'application/pdf' ||
              mime.startsWith('audio/'))
          ) {
            parts.push({
              text: `[Attached file: ${safeName} (${mime})]`,
            });
            parts.push({
              inlineData: {
                mimeType: mime,
                data: att.base64,
              },
            });
          } else if (att.textPreview) {
            parts.push({
              text: `[Attached file: ${safeName} (${mime})]\n${att.textPreview.slice(0, 36000)}\n[/Attached file]`,
            });
          } else if (att.base64) {
            // Attempt UTF-8 decode for unknown text/code attachments
            const decoded = Buffer.from(att.base64, 'base64').toString('utf-8').slice(0, 24000);
            parts.push({
              text: `[Attached file: ${safeName} (${mime})]\n${decoded}\n[/Attached file]`,
            });
          }
        }
      }

      const trimmedContent = (m.content || '').trim();
      parts.push({
        text:
          trimmedContent ||
          (hasAttachments
            ? 'Analyze the attached file(s) thoroughly: describe or summarize the contents, extract key details or data, and highlight anything important.'
            : 'Hello'),
      });

      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const candidateModels = Array.from(
      new Set([geminiModel, 'gemini-3.8-flash'])
    );

    if (body.stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      let emitted = false;
      let lastErr: unknown = null;
      for (const targetModel of candidateModels) {
        try {
          const streamResponse = await ai.models.generateContentStream({
            model: targetModel,
            contents,
            config: { systemInstruction },
          });
          for await (const chunk of streamResponse) {
            if (chunk.text) {
              emitted = true;
              res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
            }
          }
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (emitted) break;
        }
      }

      if (lastErr) throw lastErr;

      res.write(`data: ${JSON.stringify({ done: true, model: requestedModel })}\n\n`);
      res.end();
      return;
    }

    let response: { text?: string } | null = null;
    let lastErr: unknown = null;
    for (const targetModel of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: targetModel,
          contents,
          config: { systemInstruction },
        });
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (lastErr || !response) throw lastErr || new Error('Chat generation failed.');

    res.json({ text: response.text || '', model: requestedModel });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Chat generation failed.';
    const message =
      rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE')
        ? 'The Nameless AI engine is experiencing brief high demand. Please retry in a moment.'
        : rawMsg.startsWith('{')
          ? 'Unable to complete the response right now. Please try again.'
          : rawMsg;
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: message });
    }
  }
});

// --- Agent Mode Routes ---

app.post('/api/agent/plan', aiRateLimiter, optionalAuthMiddleware, async (req: AuthedRequest, res) => {
  try {
    const { goal, connectedGoogle, model } = req.body as {
      goal?: string;
      connectedGoogle?: boolean;
      model?: string;
    };
    if (!goal || !goal.trim()) {
      res.status(400).json({ error: 'Please describe a goal for Agent Mode.' });
      return;
    }

    const plan = await createAgentExecutionPlan({
      goal: goal.trim().slice(0, 2000),
      connectedGoogle: Boolean(connectedGoogle),
      signedIn: Boolean(req.verifiedUser),
      isIncognito: Boolean(req.isIncognito),
      model,
    });
    res.json({ run: plan });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create agent plan.' });
  }
});

app.post(
  '/api/agent/execute-step',
  aiRateLimiter,
  optionalAuthMiddleware,
  async (req: AuthedRequest, res) => {
    try {
      const { step, priorContext, lastPdfBase64, lastPdfFilename, approved, model } = req.body as {
        step?: AgentStep;
        priorContext?: string;
        lastPdfBase64?: string;
        lastPdfFilename?: string;
        approved?: boolean;
        model?: string;
      };
      if (!step) {
        res.status(400).json({ error: 'Missing step payload.' });
        return;
      }

      const result = await executeAgentStep({
        step,
        priorContext: (priorContext || '').slice(0, 20000),
        lastPdfBase64,
        lastPdfFilename,
        approved: Boolean(approved),
        uid: req.verifiedUser?.uid,
        isIncognito: Boolean(req.isIncognito),
        googleAccessToken: getGoogleTokenFromRequest(req) || undefined,
        model,
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({
        status: 'failed',
        error: err instanceof Error ? err.message : 'Agent step failed.',
      });
    }
  }
);

// --- Real PDF Studio Routes ---

app.post('/api/pdf/draft', aiRateLimiter, optionalAuthMiddleware, async (req: AuthedRequest, res) => {
  try {
    const { prompt, sourceContent, attachment, model } = req.body as {
      prompt?: string;
      sourceContent?: string;
      attachment?: { mimeType: string; base64: string; name: string };
      model?: string;
    };

    if (!prompt?.trim() && !sourceContent?.trim() && !attachment?.base64) {
      res.status(400).json({ error: 'Provide a topic, conversation, or document to generate a PDF.' });
      return;
    }

    const spec = await generateStructuredPdfDraft({
      prompt: (prompt || 'Create a clean, comprehensive executive summary document.').slice(0, 2000),
      sourceContent,
      attachment,
      authorName: req.verifiedUser?.displayName || 'NamelessAI Workspace',
      model,
    });

    res.json({ spec });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to draft PDF content.',
    });
  }
});

app.post('/api/pdf/render', aiRateLimiter, optionalAuthMiddleware, async (req: AuthedRequest, res) => {
  try {
    const { spec, saveToLibrary, folderId } = req.body as {
      spec?: PdfDocumentSpec;
      saveToLibrary?: boolean;
      folderId?: string;
    };

    if (!spec || !spec.title) {
      res.status(400).json({ error: 'A valid document specification with a title is required.' });
      return;
    }

    const { buffer, pageCount } = await renderA4Pdf(spec);
    const slug = sanitizeFilename(spec.title, 'namelessai-document')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64);
    const filename = `${slug || 'namelessai-document'}.pdf`;

    let libraryItem = undefined;
    if (saveToLibrary && req.verifiedUser && !req.isIncognito) {
      libraryItem = saveLibraryFile(req.verifiedUser.uid, {
        name: filename,
        mimeType: 'application/pdf',
        buffer,
        folderId: folderId || 'generated-pdfs',
        category: 'generated-pdfs',
        pageCount,
        summary: spec.summary,
        source: 'PDF Studio',
      });
    }

    res.json({
      filename,
      mimeType: 'application/pdf',
      size: buffer.length,
      pageCount,
      base64: buffer.toString('base64'),
      libraryItem,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to render PDF document.',
    });
  }
});

// --- Voice Routes ---

app.post(
  '/api/voice/transcribe',
  aiRateLimiter,
  optionalAuthMiddleware,
  async (req: AuthedRequest, res) => {
    try {
      const { base64Audio, mimeType, language } = req.body as {
        base64Audio?: string;
        mimeType?: string;
        language?: VoiceLanguage;
      };
      if (!base64Audio) {
        res.status(400).json({ error: 'Missing audio payload.' });
        return;
      }
      const transcript = await transcribeAudioBuffer({
        base64Audio,
        mimeType: mimeType || 'audio/webm',
        language: language === 'te-IN' ? 'te-IN' : 'en-US',
      });
      res.json({ transcript });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Audio transcription failed.',
      });
    }
  }
);

app.post('/api/voice/speak', aiRateLimiter, optionalAuthMiddleware, async (req: AuthedRequest, res) => {
  try {
    const { text, voiceName, language } = req.body as {
      text?: string;
      voiceName?: VoiceName;
      language?: VoiceLanguage;
    };
    if (!text?.trim()) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const result = await synthesizeSpeechWav({
      text,
      voiceName: voiceName || 'Kore',
      language: language === 'te-IN' ? 'te-IN' : 'en-US',
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Speech synthesis failed.',
    });
  }
});


app.post('/api/voice/live-token', aiRateLimiter, optionalAuthMiddleware, async (req: AuthedRequest, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Live voice is unavailable: configure GEMINI_API_KEY on the server.' });
      return;
    }
    const { aiName, language, voiceName } = req.body as {
      aiName?: string; language?: VoiceLanguage; voiceName?: VoiceName;
    };
    const liveClient = new (await import('@google/genai')).GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { apiVersion: 'v1alpha' },
    });
    const lang = language === 'te-IN' ? 'Telugu with natural Telugu-English technical phrasing' : 'natural conversational English';
    const token = await liveClient.authTokens.create({
      config: {
        uses: 1,
        newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        liveConnectConstraints: {
          model: 'gemini-2.5-flash-native-audio-preview-12-2025',
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' } },
            },
            systemInstruction: {
              parts: [{ text: `You are ${(aiName || 'NamelessAI').slice(0, 50)}, a helpful, warm, fast conversational voice assistant from Nameless Labs. Speak naturally in ${lang}. Keep spoken answers clear and concise. Listen continuously, handle interruptions gracefully, and never claim actions you did not perform.` }],
            },
          },
        },
      },
    });
    if (!token.name) throw new Error('Gemini did not return a live session token.');
    res.json({ token: token.name, model: 'gemini-2.5-flash-native-audio-preview-12-2025' });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Could not start a live voice session.',
    });
  }
});

// --- Persistent Account Routes (Signed-in Users Only, Strictly Blocked for Guests & Incognito) ---

app.get('/api/settings', workspaceRateLimiter, requireAuthMiddleware, (req: AuthedRequest, res) => {
  const settings = getUserSettings(req.verifiedUser!.uid);
  res.json({ settings });
});

app.put(
  '/api/settings',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const patch = (req.body?.settings || req.body || {}) as Partial<UserSettings>;
    const settings = saveUserSettings(req.verifiedUser!.uid, patch);
    res.json({ settings });
  }
);

app.get(
  '/api/conversations',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const conversations = listUserConversations(req.verifiedUser!.uid);
    res.json({ conversations });
  }
);

app.put(
  '/api/conversations/:id',
  workspaceRateLimiter,
  requireAuthMiddleware,
  rejectIfIncognitoWrite,
  (req: AuthedRequest, res) => {
    const conv = req.body?.conversation as Conversation | undefined;
    if (!conv) {
      res.status(400).json({ error: 'Conversation payload required.' });
      return;
    }
    const saved = upsertUserConversation(req.verifiedUser!.uid, {
      ...conv,
      id: req.params.id,
    });
    res.json({ conversation: saved });
  }
);

app.delete(
  '/api/conversations/:id',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const ok = deleteUserConversation(req.verifiedUser!.uid, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ deleted: true });
  }
);

// --- Persistent Library Routes ---

app.get('/api/library', workspaceRateLimiter, requireAuthMiddleware, (req: AuthedRequest, res) => {
  const snapshot = getLibrarySnapshot(req.verifiedUser!.uid);
  res.json(snapshot);
});

app.post(
  '/api/library/folders',
  workspaceRateLimiter,
  requireAuthMiddleware,
  rejectIfIncognitoWrite,
  (req: AuthedRequest, res) => {
    try {
      const folder = createLibraryFolder(req.verifiedUser!.uid, String(req.body?.name || ''));
      res.status(201).json({ folder });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid folder name.' });
    }
  }
);

app.delete(
  '/api/library/folders/:id',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const ok = deleteLibraryFolder(req.verifiedUser!.uid, req.params.id);
    if (!ok) {
      res.status(400).json({ error: 'Folder not found or cannot delete system folder.' });
      return;
    }
    res.json({ deleted: true });
  }
);

app.post(
  '/api/library/upload',
  workspaceRateLimiter,
  requireAuthMiddleware,
  rejectIfIncognitoWrite,
  upload.single('file'),
  (req: AuthedRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    if (!ALLOWED_UPLOAD_MIMES.has(file.mimetype)) {
      res.status(400).json({
        error: `Unsupported file type "${file.mimetype}". Supported types: PDF, TXT, Markdown, CSV, JSON, PNG, JPEG, WEBP.`,
      });
      return;
    }

    const folderId = typeof req.body?.folderId === 'string' ? req.body.folderId : 'uploaded-docs';
    const item = saveLibraryFile(req.verifiedUser!.uid, {
      name: file.originalname,
      mimeType: file.mimetype,
      buffer: file.buffer,
      folderId,
      category: 'uploaded-docs',
      source: 'Direct Upload',
    });
    res.status(201).json({ item });
  }
);

app.post(
  '/api/library/save-content',
  workspaceRateLimiter,
  requireAuthMiddleware,
  rejectIfIncognitoWrite,
  (req: AuthedRequest, res) => {
    const { name, mimeType, contentBase64, contentText, folderId, category, pageCount, summary, source } =
      req.body as {
        name?: string;
        mimeType?: string;
        contentBase64?: string;
        contentText?: string;
        folderId?: string;
        category?: LibraryCategory;
        pageCount?: number;
        summary?: string;
        source?: string;
      };

    if (!name || (!contentBase64 && typeof contentText !== 'string')) {
      res.status(400).json({ error: 'Name and file content are required.' });
      return;
    }

    const resolvedMime = mimeType || 'text/markdown';
    if (!ALLOWED_UPLOAD_MIMES.has(resolvedMime)) {
      res.status(400).json({ error: `Unsupported MIME type: ${resolvedMime}` });
      return;
    }

    const buffer = contentBase64
      ? Buffer.from(contentBase64, 'base64')
      : Buffer.from(contentText || '', 'utf-8');

    if (buffer.length > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'File exceeds the 10 MB maximum size limit.' });
      return;
    }

    const item = saveLibraryFile(req.verifiedUser!.uid, {
      name,
      mimeType: resolvedMime,
      buffer,
      folderId,
      category: category || 'personal',
      pageCount,
      summary,
      source,
    });
    res.status(201).json({ item });
  }
);

app.get(
  '/api/library/items/:id/content',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const found = readLibraryFileBuffer(req.verifiedUser!.uid, req.params.id);
    if (!found) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const isText =
      found.item.mimeType.startsWith('text/') || found.item.mimeType === 'application/json';
    res.json({
      item: found.item,
      base64: found.buffer.toString('base64'),
      text: isText ? found.buffer.toString('utf-8') : undefined,
    });
  }
);

app.patch(
  '/api/library/items/:id',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const updated = updateLibraryItem(req.verifiedUser!.uid, req.params.id, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      folderId: typeof req.body?.folderId === 'string' ? req.body.folderId : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.json({ item: updated });
  }
);

app.delete(
  '/api/library/items/:id',
  workspaceRateLimiter,
  requireAuthMiddleware,
  (req: AuthedRequest, res) => {
    const ok = deleteLibraryItem(req.verifiedUser!.uid, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.json({ deleted: true });
  }
);

// --- Live Google Workspace Plugin Routes (Gmail & Google Drive) ---

app.get('/api/workspace/gmail/messages', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to access Gmail.' });
    return;
  }
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const messages = await searchGmailMessages(token, q, 15);
    res.json({ messages });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gmail request failed.' });
  }
});

app.get('/api/workspace/gmail/messages/:id', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to read Gmail messages.' });
    return;
  }
  try {
    const message = await readGmailMessage(token, req.params.id);
    res.json({ message });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gmail read failed.' });
  }
});

app.post('/api/workspace/gmail/draft', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to create Gmail drafts.' });
    return;
  }
  try {
    const { to, subject, body } = req.body as { to?: string; subject?: string; body?: string };
    const result = await createGmailDraft(token, {
      to: to || '',
      subject: subject || '',
      body: body || '',
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create draft.' });
  }
});

app.post('/api/workspace/gmail/send', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to send emails.' });
    return;
  }
  try {
    const { to, subject, body, approvedByUser } = req.body as {
      to?: string;
      subject?: string;
      body?: string;
      approvedByUser?: boolean;
    };
    const result = await sendGmailMessage(token, {
      to: to || '',
      subject: subject || '',
      body: body || '',
      approvedByUser: approvedByUser === true,
    });
    res.json({ sent: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send email.' });
  }
});

app.get('/api/workspace/drive/files', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to browse Google Drive.' });
    return;
  }
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const files = await searchDriveFiles(token, q, 20);
    res.json({ files });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Drive search failed.' });
  }
});

app.get('/api/workspace/drive/files/:id', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to read Drive files.' });
    return;
  }
  try {
    const result = await readDriveFileContent(token, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Drive read failed.' });
  }
});

app.post('/api/workspace/drive/upload', workspaceRateLimiter, async (req, res) => {
  const token = getGoogleTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Connect Google Workspace to upload files to Drive.' });
    return;
  }
  try {
    const { name, mimeType, base64 } = req.body as {
      name?: string;
      mimeType?: string;
      base64?: string;
    };
    if (!name || !base64) {
      res.status(400).json({ error: 'Filename and file content are required.' });
      return;
    }
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'File exceeds the 10 MB upload limit.' });
      return;
    }
    const file = await uploadFileToDrive(token, {
      name,
      mimeType: mimeType || 'application/pdf',
      buffer,
    });
    res.json({ file });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Drive upload failed.' });
  }
});

// Handle multer file size errors cleanly
app.use(
  (
    err: any,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Uploaded file exceeds the 10 MB size limit.' });
      return;
    }
    next(err);
  }
);


// Express API application mounted by the Next.js catch-all route.
export { app };
export default app;
