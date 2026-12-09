import { GoogleGenAI, Type } from '@google/genai';
import type {
  ModelOption,
  PdfDocumentSpec,
  PersonalityPreset,
  ResponseStyle,
  VoiceLanguage,
  VoiceName,
} from '../src/types.ts';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function getAvailableModels(): ModelOption[] {
  const hasCore = Boolean(process.env.GEMINI_API_KEY);
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);

  const models: ModelOption[] = [
    {
      id: 'nameless-v5-core',
      name: 'Nameless Core 5.3',
      provider: 'nameless',
      tier: 'Balanced',
      description: 'Flagship reasoning, multimodal file analysis, and workspace execution',
      available: hasCore,
    },
    {
      id: 'nameless-v5-swift',
      name: 'Nameless Swift 5.3',
      provider: 'nameless',
      tier: 'Instant',
      description: 'Ultra-low latency for rapid answers, summaries, and voice dialogue',
      available: hasCore,
    },
    {
      id: 'nameless-v5-deep',
      name: 'Nameless Deep 5.3',
      provider: 'nameless',
      tier: 'Analytical',
      description: 'Thorough multi-step synthesis, architecture reviews, and long documents',
      available: hasCore,
    },
  ];

  if (hasOpenRouter) {
    models.push(
      {
        id: 'nameless-atlas',
        name: 'Nameless Atlas',
        provider: 'openrouter',
        tier: 'External',
        description: 'Extended synthesis route via configured external provider',
        available: true,
      },
      {
        id: 'nameless-pulse',
        name: 'Nameless Pulse',
        provider: 'openrouter',
        tier: 'External',
        description: 'Fast external routing via configured provider',
        available: true,
      }
    );
  }

  return models;
}

const PERSONALITY_PROMPTS: Record<PersonalityPreset, string> = {
  concise:
    'Be crisp, direct, high-signal, and well-structured. Eliminate fluff and filler while keeping accuracy complete.',
  creative:
    'Be imaginative, vivid, and original in framing ideas while remaining practical and clearly organized.',
  socratic:
    'Guide the user thoughtfully: clarify key principles, surface assumptions, and end with 1-2 sharp follow-up questions that deepen understanding.',
  hype:
    'Be high-energy, encouraging, and momentum-focused while still delivering concrete, accurate, actionable output.',
};

const STYLE_PROMPTS: Record<ResponseStyle, string> = {
  balanced: 'Use a balanced mix of concise explanations, headings, and lists when helpful.',
  detailed: 'Provide thorough, in-depth analysis with concrete examples and edge cases.',
  executive: 'Lead with an executive summary, key takeaways, and a crisp recommendation.',
  step_by_step: 'Organize the response into clear, numbered, actionable steps.',
};

export function buildSystemInstruction(options: {
  aiName?: string;
  personality?: PersonalityPreset;
  responseStyle?: ResponseStyle;
  memoryEnabled?: boolean;
  memoryNotes?: string;
  isIncognito?: boolean;
  languageHint?: VoiceLanguage;
  modelId?: string;
}): string {
  const aiName = (options.aiName || 'NamelessAI').slice(0, 60);
  const personality = options.personality || 'concise';
  const style = options.responseStyle || 'balanced';

  const parts = [
    `You are ${aiName}, an advanced AI workspace assistant built by Nameless Labs.`,
    PERSONALITY_PROMPTS[personality] || PERSONALITY_PROMPTS.concise,
    STYLE_PROMPTS[style] || STYLE_PROMPTS.balanced,
    'When the user attaches any image, PDF, code file, spreadsheet, CSV, JSON, or text document, inspect it thoroughly and ground your response directly in its actual contents, details, numbers, or visual elements.',
    'Never fabricate tool execution results, emails sent, or files uploaded. If an action requires an integration or user approval, say so clearly.',
  ];

  if (options.modelId === 'nameless-v5-deep') {
    parts.push(
      'Deep analysis mode is active: reason carefully through nuances, verify edge cases, and organize findings with clear structure.'
    );
  }

  if (options.languageHint === 'te-IN') {
    parts.push(
      'The user has selected Telugu (te-IN) voice mode. Respond naturally in clear Telugu (or Telugu with technical English terms where helpful) so it reads and speaks cleanly.'
    );
  }

  if (!options.isIncognito && options.memoryEnabled && options.memoryNotes?.trim()) {
    parts.push(
      `User workspace preferences & memory context:\n${options.memoryNotes.trim().slice(0, 1500)}`
    );
  }

  return parts.join('\n\n');
}

export function resolveSafeGeminiModel(requestedModel?: string): string {
  switch (requestedModel) {
    case 'nameless-v5-swift':
    case 'gemini-3.1-flash-lite':
      return 'gemini-3.5-flash-lite';
    case 'nameless-v5-deep':
    case 'gemini-4-neon':
      return 'gemini-4-hydrogen';
    case 'nameless-v5-core':
    case 'gemini-4-hydrogen':
    default:
      return 'gemini-3.8-flash';
  }
}

export function resolveOpenRouterModelId(requestedModel: string): string | null {
  if (requestedModel === 'nameless-atlas') return 'anthropic/claude-3.5-sonnet';
  if (requestedModel === 'nameless-pulse') return 'openai/gpt-4o-mini';
  if (requestedModel.startsWith('openrouter/')) return requestedModel.replace(/^openrouter\//, '');
  return null;
}

export async function callOpenRouterChat(params: {
  model: string;
  systemInstruction: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured on the server.');
  }
  const openRouterModel = params.model.replace(/^openrouter\//, '');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'NamelessAI V5.3',
    },
    body: JSON.stringify({
      model: openRouterModel,
      messages: [
        { role: 'system', content: params.systemInstruction },
        ...params.messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter request failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content || '';
}

export async function generateStructuredPdfDraft(params: {
  prompt: string;
  sourceContent?: string;
  attachment?: { mimeType: string; base64: string; name: string };
  authorName?: string;
  model?: string;
}): Promise<PdfDocumentSpec> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing on the server.');
  }

  const model = resolveSafeGeminiModel(params.model);
  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (params.attachment?.base64 && params.attachment?.mimeType) {
    parts.push({
      inlineData: {
        mimeType: params.attachment.mimeType,
        data: params.attachment.base64,
      },
    });
  }

  const instructionText = [
    'Create a comprehensive, publication-grade A4 document blueprint in strict JSON.',
    'Write rich, substantive paragraphs (not thin one-liners), well-structured sections, bullet points where appropriate, at least one structured data/comparison table when relevant, and an executive summary.',
    `User request: ${params.prompt}`,
    params.sourceContent
      ? `Source content to transform/summarize:\n${params.sourceContent.slice(0, 30000)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  parts.push({ text: instructionText });

  const response = await ai.models.generateContent({
    model,
    contents: { parts },
    config: {
      systemInstruction:
        'You are a senior technical writer and editorial document architect for NamelessAI PDF Studio. Output clean, well-researched, accurate document content ready for A4 typesetting.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          subject: { type: Type.STRING },
          summary: { type: Type.STRING },
          sections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                level: { type: Type.INTEGER },
                paragraphs: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                bullets: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                callout: { type: Type.STRING },
                codeBlock: { type: Type.STRING },
                table: {
                  type: Type.OBJECT,
                  properties: {
                    headers: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    rows: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
              required: ['heading', 'paragraphs'],
            },
          },
        },
        required: ['title', 'subtitle', 'summary', 'sections'],
      },
    },
  });

  const rawText = (response.text || '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<PdfDocumentSpec>;

  const today = new Date().toISOString().slice(0, 10);
  const sections = (parsed.sections || []).map((sec, idx) => ({
    id: `sec-${idx + 1}`,
    heading: sec.heading || `Section ${idx + 1}`,
    level: (sec.level === 2 || sec.level === 3 ? sec.level : 1) as 1 | 2 | 3,
    paragraphs: Array.isArray(sec.paragraphs) ? sec.paragraphs.filter(Boolean) : [],
    bullets: Array.isArray(sec.bullets) ? sec.bullets.filter(Boolean) : [],
    callout: sec.callout || undefined,
    codeBlock: sec.codeBlock || undefined,
    table:
      sec.table && Array.isArray(sec.table.headers) && sec.table.headers.length > 0
        ? {
            headers: sec.table.headers.map(String),
            rows: Array.isArray(sec.table.rows)
              ? sec.table.rows.map((r) => (Array.isArray(r) ? r.map(String) : []))
              : [],
          }
        : undefined,
  }));

  return {
    title: parsed.title || 'Untitled Document',
    subtitle: parsed.subtitle || 'Prepared with NamelessAI PDF Studio',
    author: params.authorName || 'NamelessAI Workspace',
    subject: parsed.subject || parsed.title || 'Workspace Report',
    date: today,
    summary: parsed.summary || '',
    sections,
  };
}

export async function transcribeAudioBuffer(params: {
  base64Audio: string;
  mimeType: string;
  language: VoiceLanguage;
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing on the server.');
  }

  const langLabel = params.language === 'te-IN' ? 'Telugu (or Telugu-English)' : 'English';
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType || 'audio/webm',
            data: params.base64Audio,
          },
        },
        {
          text: `Transcribe this spoken audio accurately in ${langLabel}. Output only the clean transcript text without commentary.`,
        },
      ],
    },
  });

  return (response.text || '').trim();
}

export async function synthesizeSpeechWav(params: {
  text: string;
  voiceName: VoiceName;
  language: VoiceLanguage;
}): Promise<{ base64Wav: string; mimeType: string }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing on the server.');
  }

  const cleanText = params.text
    .replace(/```[\s\S]*?```/g, ' (code snippet omitted) ')
    .replace(/[#*_`>]/g, '')
    .trim()
    .slice(0, 1200);

  const validVoices = new Set<VoiceName>(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
  const voice = validVoices.has(params.voiceName) ? params.voiceName : 'Kore';

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: cleanText,
            speechMetadata: {
              style:
                params.language === 'te-IN'
                  ? 'Clear, warm, articulate Telugu and English voice assistant'
                  : 'Clear, composed, warm AI assistant voice',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: voice },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Speech synthesis did not return audio data.');
  }

  return {
    base64Wav: base64Audio,
    mimeType: 'audio/wav',
  };
}
