import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { GoogleGenAI, ThinkingLevel, Type, type Content, type Part } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

type ModelPresetId = 'nameless-ultra' | 'nameless-pro' | 'nameless-swift' | 'nameless-lite';

interface PresetConfig {
  providerModelId: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  thinkingLevel: ThinkingLevel;
}

const MODEL_PRESETS: Record<ModelPresetId, PresetConfig> = {
  'nameless-ultra': {
    providerModelId: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.HIGH,
  },
  'nameless-pro': {
    providerModelId: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.MEDIUM,
  },
  'nameless-swift': {
    providerModelId: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.LOW,
  },
  'nameless-lite': {
    providerModelId: 'gemini-3.1-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
  },
};

const ALLOWED_INLINE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const ALLOWED_TEXT_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'text/html',
  'text/css',
  'text/javascript',
  'application/javascript',
  'application/xml',
  'text/xml',
]);

interface ServerUsageRecord {
  id: string;
  timestamp: number;
  modelId: ModelPresetId;
  providerModelId: string;
  mode: string;
  status: 'success' | 'error';
  errorCode?: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
}

const usageLedger: ServerUsageRecord[] = [];
const MAX_LEDGER_ITEMS = 250;

function recordUsage(entry: ServerUsageRecord): void {
  usageLedger.unshift(entry);
  if (usageLedger.length > MAX_LEDGER_ITEMS) {
    usageLedger.length = MAX_LEDGER_ITEMS;
  }
}

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyApiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('invalid api key') || lower.includes('400')) {
    if (lower.includes('key') || lower.includes('permission')) {
      return {
        status: 400,
        code: 'API_KEY_INVALID',
        message: 'The Gemini API key appears invalid. Verify your key in Settings > Secrets.',
        retryable: false,
      };
    }
    return {
      status: 400,
      code: 'INVALID_REQUEST',
      message: 'The model rejected the request format or attachment. Try simplifying the input.',
      retryable: false,
    };
  }

  if (lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Access to the requested Gemini model was denied. Check your API key in Settings > Secrets.',
      retryable: false,
    };
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The selected Gemini model endpoint was not found.',
      retryable: false,
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Rate limit or quota exceeded on the Gemini API. Wait briefly or switch to NamelessAI Lite.',
      retryable: true,
    };
  }

  if (
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('unavailable') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  ) {
    return {
      status: 503,
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'The Gemini API is temporarily unavailable. Please retry in a few seconds.',
      retryable: true,
    };
  }

  return {
    status: 500,
    code: 'GENERATION_FAILED',
    message: 'An unexpected error occurred while generating the response. Please retry.',
    retryable: true,
  };
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafePublicUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const configured = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      status: 'ok',
      version: 'V5.1 Stable',
      provider: 'Google Gemini API',
      geminiConfigured: configured,
      models: Object.entries(MODEL_PRESETS).map(([presetId, cfg]) => ({
        presetId,
        providerModelId: cfg.providerModelId,
        thinkingLevel: cfg.thinkingLevel,
      })),
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/usage', (_req: Request, res: Response) => {
    const totalRequests = usageLedger.length;
    const successCount = usageLedger.filter((u) => u.status === 'success').length;
    const errorCount = totalRequests - successCount;
    const totalPromptTokens = usageLedger.reduce((acc, u) => acc + u.promptTokens, 0);
    const totalOutputTokens = usageLedger.reduce((acc, u) => acc + u.outputTokens, 0);
    const totalTokens = usageLedger.reduce((acc, u) => acc + u.totalTokens, 0);
    const avgLatencyMs =
      totalRequests > 0
        ? Math.round(usageLedger.reduce((acc, u) => acc + u.latencyMs, 0) / totalRequests)
        : 0;

    res.json({
      summary: {
        totalRequests,
        successCount,
        errorCount,
        totalPromptTokens,
        totalOutputTokens,
        totalTokens,
        avgLatencyMs,
      },
      entries: usageLedger.slice(0, 50),
    });
  });

  app.delete('/api/usage', (_req: Request, res: Response) => {
    usageLedger.length = 0;
    res.json({ cleared: true });
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const requestId = `req_${startedAt}_${Math.random().toString(36).slice(2, 8)}`;

    const body = req.body as {
      modelId?: string;
      mode?: string;
      systemInstruction?: string;
      enableWebSearch?: boolean;
      urls?: string[];
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      message?: string;
      attachments?: Array<{
        name: string;
        mimeType: string;
        size: number;
        base64Data: string;
      }>;
    };

    const safeUrls = Array.isArray(body.urls)
      ? body.urls
          .filter((u): u is string => typeof u === 'string' && isSafePublicUrl(u.trim()))
          .map((u) => u.trim())
          .slice(0, 5)
      : [];

    const presetKey: ModelPresetId =
      body.modelId && body.modelId in MODEL_PRESETS
        ? (body.modelId as ModelPresetId)
        : 'nameless-ultra';
    const preset = MODEL_PRESETS[presetKey];
    const mode = typeof body.mode === 'string' ? body.mode.slice(0, 32) : 'chat';
    const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
    const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 5) : [];

    if (!userMessage && attachments.length === 0) {
      res.status(400).json({
        code: 'EMPTY_PROMPT',
        message: 'Enter a message or attach a file before sending.',
        retryable: false,
      });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      recordUsage({
        id: requestId,
        timestamp: startedAt,
        modelId: presetKey,
        providerModelId: preset.providerModelId,
        mode,
        status: 'error',
        errorCode: 'MISSING_API_KEY',
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startedAt,
      });
      res.status(503).json({
        code: 'MISSING_API_KEY',
        message:
          'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to enable live AI responses.',
        retryable: false,
      });
      return;
    }

    // Build validated multimodal user parts
    const userParts: Part[] = [];
    for (const att of attachments) {
      if (!att || typeof att.base64Data !== 'string' || typeof att.mimeType !== 'string') {
        continue;
      }
      const cleanName = String(att.name || 'attachment').slice(0, 120);
      const mime = att.mimeType.toLowerCase();
      // Rough base64 size cap (~10MB base64 ~ 7.5MB binary)
      if (att.base64Data.length > 10_500_000) {
        res.status(413).json({
          code: 'ATTACHMENT_TOO_LARGE',
          message: `Attachment "${cleanName}" exceeds the 7.5 MB upload limit.`,
          retryable: false,
        });
        return;
      }

      if (ALLOWED_INLINE_MIMES.has(mime)) {
        userParts.push({
          inlineData: {
            mimeType: mime,
            data: att.base64Data,
          },
        });
      } else if (ALLOWED_TEXT_MIMES.has(mime) || mime.startsWith('text/')) {
        try {
          const decoded = Buffer.from(att.base64Data, 'base64').toString('utf-8').slice(0, 60_000);
          userParts.push({
            text: `\n[Attached file: ${cleanName} (${mime})]\n\`\`\`\n${decoded}\n\`\`\`\n`,
          });
        } catch {
          // Skip undecodable text file
        }
      }
    }

    const urlPrefix =
      safeUrls.length > 0
        ? `Reference URLs to read and analyze:\n${safeUrls.map((u) => `- ${u}`).join('\n')}\n\n`
        : '';

    if (userMessage) {
      userParts.push({ text: `${urlPrefix}${userMessage}` });
    } else if (safeUrls.length > 0) {
      userParts.push({
        text: `${urlPrefix}Please read and summarize the key points from the provided URL(s).`,
      });
    } else if (userParts.length > 0) {
      userParts.push({ text: 'Please inspect and summarize the attached file(s).' });
    }

    // Build prior conversation history safely (capped to last 16 turns)
    const contents: Content[] = [];
    if (Array.isArray(body.history)) {
      const recent = body.history.slice(-16);
      for (const turn of recent) {
        if (!turn || typeof turn.content !== 'string' || !turn.content.trim()) continue;
        contents.push({
          role: turn.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: turn.content.slice(0, 24_000) }],
        });
      }
    }
    contents.push({ role: 'user', parts: userParts });

    // Setup SSE response headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const useSearch = Boolean(body.enableWebSearch) && (mode === 'agent' || mode === 'research');
    const useUrlContext = safeUrls.length > 0;

    if (mode === 'agent' || mode === 'research' || useUrlContext) {
      sendEvent('stage', {
        label: useUrlContext
          ? `Reading ${safeUrls.length} attached web ${safeUrls.length === 1 ? 'page' : 'pages'}`
          : 'Analyzing objective and conversation context',
        status: 'active',
      });
    }

    const config: Record<string, unknown> = {
      thinkingConfig: {
        thinkingLevel: preset.thinkingLevel,
      },
    };

    if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
      config.systemInstruction = body.systemInstruction.trim().slice(0, 8000);
    }

    const toolsList: Array<Record<string, unknown>> = [];
    if (useSearch) toolsList.push({ googleSearch: {} });
    if (useUrlContext) toolsList.push({ urlContext: {} });
    if (toolsList.length > 0) {
      config.tools = toolsList;
    }

    let promptTokens = 0;
    let outputTokens = 0;
    let totalTokens = 0;
    const groundingMap = new Map<string, { title: string; uri: string }>();

    const maxAttempts = 2;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (mode === 'agent' || mode === 'research') {
          sendEvent('stage', {
            label: useSearch
              ? 'Querying Google Search grounding & reasoning'
              : 'Structuring multi-step agent plan',
            status: 'active',
          });
        }

        const stream = await ai.models.generateContentStream({
          model: preset.providerModelId,
          contents,
          config,
        });

        let receivedFirstChunk = false;

        for await (const chunk of stream) {
          if (!receivedFirstChunk) {
            receivedFirstChunk = true;
            if (mode === 'agent' || mode === 'research') {
              sendEvent('stage', {
                label: 'Synthesizing grounded response',
                status: 'active',
              });
            }
          }

          if (chunk.text) {
            sendEvent('chunk', { text: chunk.text });
          }

          if (chunk.usageMetadata) {
            promptTokens = chunk.usageMetadata.promptTokenCount ?? promptTokens;
            outputTokens = chunk.usageMetadata.candidatesTokenCount ?? outputTokens;
            totalTokens =
              chunk.usageMetadata.totalTokenCount ?? promptTokens + outputTokens;
          }

          const gChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
          if (Array.isArray(gChunks)) {
            for (const item of gChunks) {
              const uri = item?.web?.uri;
              const title = item?.web?.title;
              if (typeof uri === 'string' && isSafeHttpUrl(uri) && !groundingMap.has(uri)) {
                groundingMap.set(uri, {
                  title: typeof title === 'string' && title.trim() ? title.trim() : uri,
                  uri,
                });
              }
            }
          }
        }

        const latencyMs = Date.now() - startedAt;
        const groundingSources = Array.from(groundingMap.values());
        if (groundingSources.length > 0) {
          sendEvent('grounding', { sources: groundingSources });
        }

        const usagePayload = {
          promptTokens,
          outputTokens,
          totalTokens: totalTokens || promptTokens + outputTokens,
          latencyMs,
          providerModelId: preset.providerModelId,
        };

        recordUsage({
          id: requestId,
          timestamp: startedAt,
          modelId: presetKey,
          providerModelId: preset.providerModelId,
          mode,
          status: 'success',
          promptTokens: usagePayload.promptTokens,
          outputTokens: usagePayload.outputTokens,
          totalTokens: usagePayload.totalTokens,
          latencyMs,
        });

        sendEvent('usage', usagePayload);
        sendEvent('done', { ok: true });
        res.end();
        return;
      } catch (err) {
        lastError = err;
        const classified = classifyApiError(err);
        if (attempt < maxAttempts && classified.status === 503) {
          await new Promise((r) => setTimeout(r, 700 * attempt));
          continue;
        }
        break;
      }
    }

    const classified = classifyApiError(lastError);
    recordUsage({
      id: requestId,
      timestamp: startedAt,
      modelId: presetKey,
      providerModelId: preset.providerModelId,
      mode,
      status: 'error',
      errorCode: classified.code,
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      latencyMs: Date.now() - startedAt,
    });

    sendEvent('error', {
      code: classified.code,
      message: classified.message,
      retryable: classified.retryable,
    });
    res.end();
  });

  // Voice transcription via gemini-3.5-transcribe
  app.post('/api/voice/transcribe', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = req.body as { mimeType?: string; base64Audio?: string };
    const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const allowedAudioMimes = new Set([
      'audio/webm',
      'audio/mp4',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/ogg',
    ]);
    const mimeType = allowedAudioMimes.has(rawMime) ? rawMime : 'audio/webm';
    const base64Audio = typeof body.base64Audio === 'string' ? body.base64Audio : '';

    if (!base64Audio || base64Audio.length > 12_000_000) {
      res.status(400).json({
        code: 'INVALID_AUDIO',
        message: 'Audio payload is missing or exceeds the 9 MB limit.',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType, data: base64Audio } },
            { text: 'Transcribe this audio accurately. Return only the spoken words.' },
          ],
        },
      });
      res.json({ text: (response.text ?? '').trim() });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json(classified);
    }
  });

  // Text-to-Speech via gemini-3.8-flash-lite-tts (returns complete WAV file as base64)
  app.post('/api/voice/tts', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = req.body as { text?: string; voiceName?: string; style?: string };
    const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
    const voiceName =
      typeof body.voiceName === 'string' && allowedVoices.has(body.voiceName)
        ? body.voiceName
        : 'Charon';

    const rawText = typeof body.text === 'string' ? body.text : '';
    const cleanedText = rawText
      .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
      .replace(/[*_`#>~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1600);

    if (!cleanedText) {
      res.status(400).json({ code: 'EMPTY_TEXT', message: 'No text provided to synthesize.' });
      return;
    }

    const style =
      typeof body.style === 'string' && body.style.trim()
        ? body.style.trim().slice(0, 160)
        : 'Clear, natural, intelligent assistant voice';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanedText,
                speechMetadata: { style },
              } as Part,
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({
          code: 'NO_AUDIO_GENERATED',
          message: 'Voice synthesis returned no audio data.',
        });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json(classified);
    }
  });

  // Prompt enhancer via gemini-3.1-flash-lite
  app.post('/api/prompt/enhance', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = req.body as { prompt?: string; mode?: string };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const mode = typeof body.mode === 'string' ? body.mode.slice(0, 32) : 'chat';
    if (!prompt) {
      res.status(400).json({ code: 'EMPTY_PROMPT', message: 'Prompt is empty.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Rewrite the following user prompt for "${mode}" mode so it is clearer, more specific, and better structured while preserving the exact user intent. Return ONLY the improved prompt text with no quotes or preamble.\n\nUser prompt:\n${prompt}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
      res.json({ enhanced: (response.text ?? prompt).trim() });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json(classified);
    }
  });

  // Smart contextual follow-up suggestions via gemini-3.1-flash-lite
  app.post('/api/chat/suggestions', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.json({ suggestions: [] });
      return;
    }

    const body = req.body as {
      userMessage?: string;
      assistantMessage?: string;
      assistantReply?: string;
    };
    const userMsg = typeof body.userMessage === 'string' ? body.userMessage.slice(0, 600) : '';
    const rawAssistant =
      typeof body.assistantMessage === 'string'
        ? body.assistantMessage
        : typeof body.assistantReply === 'string'
          ? body.assistantReply
          : '';
    const assistantMsg = rawAssistant.slice(0, 1400);

    if (!assistantMsg) {
      res.json({ suggestions: [] });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Based on this exchange, suggest exactly 3 concise, high-value follow-up prompts (each under 10 words) the user might naturally ask next.\n\nUser: ${userMsg}\nAssistant: ${assistantMsg}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '[]').trim());
      const suggestions = Array.isArray(parsed)
        ? parsed
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 80))
            .slice(0, 3)
        : [];
      res.json({ suggestions });
    } catch {
      res.json({ suggestions: [] });
    }
  });

  // Extract durable personal memory facts from a conversation
  app.post('/api/memory/extract', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        code: 'MISSING_API_KEY',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = req.body as {
      messages?: Array<{ role: string; content: string }>;
    };
    const transcript = Array.isArray(body.messages)
      ? body.messages
          .slice(-12)
          .map((m) => `${m.role}: ${String(m.content || '').slice(0, 600)}`)
          .join('\n')
      : '';

    if (!transcript.trim()) {
      res.status(400).json({ code: 'EMPTY_TRANSCRIPT', message: 'No conversation content to analyze.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Extract 1 to 3 concise, durable facts, preferences, or ongoing project details about the user from this conversation that would help an AI assistant personalize future chats. Ignore transient questions. Each item must be under 120 characters.\n\nConversation:\n${transcript}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                content: { type: Type.STRING },
                category: { type: Type.STRING },
              },
              required: ['content', 'category'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim());
      const allowedCats = new Set(['preference', 'project', 'fact', 'style']);
      const items = Array.isArray(parsed)
        ? parsed
            .filter((item) => item && typeof item.content === 'string' && item.content.trim())
            .slice(0, 3)
            .map((item) => ({
              content: String(item.content).trim().slice(0, 140),
              category: allowedCats.has(String(item.category).toLowerCase())
                ? String(item.category).toLowerCase()
                : 'fact',
            }))
        : [];
      res.json({ memories: items });
    } catch (err) {
      const classified = classifyApiError(err);
      res.status(classified.status).json(classified);
    }
  });

  // Safe allowlisted source-code ZIP export (excludes .env, node_modules, dist, .git)
  app.get('/api/export/source-zip', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      const rootDir = path.resolve(__dirname);

      const allowlistedRootFiles = [
        'index.html',
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'server.ts',
        'metadata.json',
        '.env.example',
        '.gitignore',
      ];

      for (const fileName of allowlistedRootFiles) {
        const fullPath = path.resolve(rootDir, fileName);
        if (
          fullPath.startsWith(rootDir + path.sep) &&
          fs.existsSync(fullPath) &&
          fs.statSync(fullPath).isFile()
        ) {
          zip.file(fileName, fs.readFileSync(fullPath));
        }
      }

      const srcDir = path.resolve(rootDir, 'src');
      const walkSrc = (currentDir: string) => {
        if (!fs.existsSync(currentDir)) return;
        for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
          if (entry.name.startsWith('.')) continue;
          const full = path.resolve(currentDir, entry.name);
          if (!full.startsWith(srcDir + path.sep)) continue;
          if (entry.isDirectory()) {
            walkSrc(full);
          } else if (entry.isFile()) {
            const rel = path.relative(rootDir, full).replace(/\\/g, '/');
            zip.file(rel, fs.readFileSync(full));
          }
        }
      };
      walkSrc(srcDir);

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="NamelessAI-V5.1-Stable.zip"'
      );
      res.send(buffer);
    } catch (err) {
      console.error('ZIP export failed:', err);
      res.status(500).json({
        code: 'EXPORT_FAILED',
        message: 'Could not generate project ZIP archive.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NamelessAI V5.1 Stable server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start NamelessAI server:', err);
  process.exit(1);
});
