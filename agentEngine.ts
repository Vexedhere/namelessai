import crypto from 'crypto';
import { Type } from '@google/genai';
import type { AgentRun, AgentStep, AgentStepRisk, AgentToolName } from '../src/types.ts';
import { ai, generateStructuredPdfDraft, resolveSafeGeminiModel } from './gemini.ts';
import { renderA4Pdf } from './pdfGenerator.ts';
import { deleteLibraryItem, saveLibraryFile } from './storage.ts';
import {
  createGmailDraft,
  readDriveFileContent,
  readGmailMessage,
  searchDriveFiles,
  searchGmailMessages,
  sendGmailMessage,
  uploadFileToDrive,
} from './workspaceApi.ts';

const RISKY_TOOLS = new Set<AgentToolName>([
  'gmail_send',
  'gmail_draft',
  'drive_upload_pdf',
  'library_delete',
]);

function classifyRisk(tool: AgentToolName): { risk: AgentStepRisk; reason?: string } {
  if (tool === 'computer_control') {
    return {
      risk: 'unsupported',
      reason:
        'Local OS / computer control is unavailable in this web runtime. No system command or screen automation will be executed.',
    };
  }
  if (RISKY_TOOLS.has(tool)) {
    const reasons: Partial<Record<AgentToolName, string>> = {
      gmail_send: 'Sends an actual email from your connected Gmail account.',
      gmail_draft: 'Creates a new email draft inside your connected Gmail account.',
      drive_upload_pdf: 'Uploads a document into your connected Google Drive.',
      library_delete: 'Permanently deletes a file from your NamelessAI Library.',
    };
    return { risk: 'requires_approval', reason: reasons[tool] };
  }
  return { risk: 'safe' };
}

export async function createAgentExecutionPlan(params: {
  goal: string;
  connectedGoogle: boolean;
  signedIn: boolean;
  isIncognito: boolean;
  model?: string;
}): Promise<AgentRun> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing on the server.');
  }

  const model = resolveSafeGeminiModel(params.model);
  const availableToolsContext = `
Available tools:
- analyze_goal: Reason, synthesize research, draft content, or verify results. Params: { "prompt": string }
- generate_pdf: Generate a real A4 PDF document from a topic or prior context. Params: { "topic": string, "filename": string }
- gmail_search: Search user's Gmail inbox (requires Google connected). Params: { "query": string }
- gmail_read: Read a specific Gmail message by ID (requires Google connected). Params: { "messageId": string }
- gmail_draft: Create a Gmail draft (RISKY - requires approval & Google connected). Params: { "to": string, "subject": string, "body": string }
- gmail_send: Send an email through Gmail (RISKY - requires explicit approval & Google connected). Params: { "to": string, "subject": string, "body": string }
- drive_search: Search user's Google Drive files (requires Google connected). Params: { "query": string }
- drive_read: Read a Google Drive file by ID (requires Google connected). Params: { "fileId": string }
- drive_upload_pdf: Upload the generated PDF to Google Drive (RISKY - requires approval & Google connected). Params: { "filename": string }
- library_save_note: Save markdown summary to user's Library (requires signed-in, non-incognito). Params: { "filename": string, "content": string }
- library_delete: Delete a file from Library by ID (RISKY - requires approval). Params: { "fileId": string }
- computer_control: Use ONLY if the user explicitly asks to control their local OS, mouse, keyboard, terminal, or desktop apps. This will be flagged as unsupported because local OS control is not available in the web workspace. Params: { "requestedAction": string }

Current runtime capabilities:
- Signed in: ${params.signedIn}
- Google Gmail & Drive connected: ${params.connectedGoogle}
- Incognito mode active: ${params.isIncognito}
`;

  const response = await ai.models.generateContent({
    model,
    contents: `${availableToolsContext}\n\nUser goal: ${params.goal}\n\nCreate a crisp, realistic 2 to 5 step execution plan. Only include tools genuinely needed for the goal. If sending an email is requested, include concrete 'to', 'subject', and 'body' fields so the user can review the full message before approving.`,
    config: {
      systemInstruction:
        'You are the Agent Mode task planner for NamelessAI V5.3. Break complex user goals into clear, verifiable tool steps. Never invent fake desktop/OS access; map any OS/desktop control request to the computer_control tool so the UI transparently discloses unavailability.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          steps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                tool: { type: Type.STRING },
                paramsJson: {
                  type: Type.STRING,
                  description: 'Valid JSON object string containing parameters for this tool.',
                },
              },
              required: ['title', 'description', 'tool', 'paramsJson'],
            },
          },
        },
        required: ['summary', 'steps'],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim()) as {
    summary?: string;
    steps?: Array<{
      title: string;
      description: string;
      tool: string;
      paramsJson: string;
    }>;
  };

  const validTools = new Set<AgentToolName>([
    'analyze_goal',
    'generate_pdf',
    'gmail_search',
    'gmail_read',
    'gmail_draft',
    'gmail_send',
    'drive_search',
    'drive_read',
    'drive_upload_pdf',
    'library_save_note',
    'library_delete',
    'computer_control',
  ]);

  const steps: AgentStep[] = (parsed.steps || []).slice(0, 6).map((s, idx) => {
    const tool = validTools.has(s.tool as AgentToolName)
      ? (s.tool as AgentToolName)
      : 'analyze_goal';
    const { risk, reason } = classifyRisk(tool);
    let parsedParams: Record<string, unknown> = {};
    try {
      const obj = JSON.parse(s.paramsJson || '{}');
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        parsedParams = obj as Record<string, unknown>;
      }
    } catch {
      parsedParams = {};
    }

    return {
      id: `step_${crypto.randomBytes(4).toString('hex')}`,
      index: idx + 1,
      title: s.title || `Step ${idx + 1}`,
      description: s.description || '',
      tool,
      risk,
      riskReason: reason,
      params: parsedParams,
      status: risk === 'unsupported' ? 'blocked' : 'pending',
      error: risk === 'unsupported' ? reason : undefined,
    };
  });

  return {
    id: `run_${crypto.randomBytes(5).toString('hex')}`,
    goal: params.goal,
    summary: parsed.summary || 'Structured execution plan ready.',
    createdAt: new Date().toISOString(),
    steps,
    status: 'ready',
  };
}

export async function executeAgentStep(params: {
  step: AgentStep;
  priorContext: string;
  lastPdfBase64?: string;
  lastPdfFilename?: string;
  approved: boolean;
  uid?: string;
  isIncognito: boolean;
  googleAccessToken?: string;
  model?: string;
}): Promise<{
  status: 'completed' | 'failed' | 'blocked';
  output?: string;
  error?: string;
  artifact?: AgentStep['artifact'];
}> {
  const { step } = params;

  if (step.tool === 'computer_control') {
    return {
      status: 'blocked',
      error:
        'Local computer-control runtime is not available in this browser workspace. NamelessAI will not simulate OS actions.',
    };
  }

  if (RISKY_TOOLS.has(step.tool) && !params.approved) {
    return {
      status: 'blocked',
      error: 'Explicit user approval is required before executing this action.',
    };
  }

  try {
    switch (step.tool) {
      case 'analyze_goal': {
        const prompt = String(step.params.prompt || step.description || step.title);
        const res = await ai.models.generateContent({
          model: resolveSafeGeminiModel(params.model),
          contents: [
            params.priorContext ? `Prior step context:\n${params.priorContext}\n\n` : '',
            `Task step: ${step.title}\nInstructions: ${prompt}`,
          ].join(''),
          config: {
            systemInstruction:
              'You are executing a verified step inside NamelessAI Agent Mode. Deliver clear, concrete, directly usable output.',
          },
        });
        return { status: 'completed', output: res.text || 'Completed analysis.' };
      }

      case 'generate_pdf': {
        const topic = String(step.params.topic || step.description || step.title);
        const draft = await generateStructuredPdfDraft({
          prompt: topic,
          sourceContent: params.priorContext || undefined,
          model: params.model,
        });
        const { buffer, pageCount } = await renderA4Pdf(draft);
        const filename = `${String(step.params.filename || draft.title || 'agent-report')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 60) || 'agent-report'}.pdf`;

        let savedItem: unknown = undefined;
        if (params.uid && !params.isIncognito) {
          savedItem = saveLibraryFile(params.uid, {
            name: filename,
            mimeType: 'application/pdf',
            buffer,
            folderId: 'generated-pdfs',
            category: 'generated-pdfs',
            pageCount,
            summary: draft.summary,
            source: 'Agent Mode',
          });
        }

        return {
          status: 'completed',
          output: `Generated A4 PDF "${filename}" (${pageCount} page${pageCount === 1 ? '' : 's'}, ${(
            buffer.length / 1024
          ).toFixed(1)} KB)${savedItem ? ' and saved to Library.' : '.'}`,
          artifact: {
            type: 'pdf',
            label: filename,
            data: {
              filename,
              base64: buffer.toString('base64'),
              size: buffer.length,
              pageCount,
              libraryItem: savedItem,
            },
          },
        };
      }

      case 'gmail_search': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Gmail is not connected. Sign in with Google in Plugin Hub to grant Gmail access.',
          };
        }
        const query = String(step.params.query || '');
        const messages = await searchGmailMessages(params.googleAccessToken, query, 8);
        const summary =
          messages.length === 0
            ? `No Gmail messages found matching "${query || 'recent inbox'}".`
            : messages
                .map(
                  (m, i) =>
                    `${i + 1}. [${m.id}] ${m.subject} — From: ${m.from} (${m.date})\n   Snippet: ${m.snippet}`
                )
                .join('\n');
        return { status: 'completed', output: summary };
      }

      case 'gmail_read': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Gmail is not connected. Sign in with Google first.',
          };
        }
        const messageId = String(step.params.messageId || '');
        if (!messageId) {
          return { status: 'failed', error: 'Missing Gmail messageId parameter.' };
        }
        const msg = await readGmailMessage(params.googleAccessToken, messageId);
        return {
          status: 'completed',
          output: `Subject: ${msg.subject}\nFrom: ${msg.from}\nDate: ${msg.date}\n\n${(
            msg.body || msg.snippet
          ).slice(0, 4000)}`,
        };
      }

      case 'gmail_draft': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Gmail is not connected. Sign in with Google first.',
          };
        }
        const to = String(step.params.to || '');
        const subject = String(step.params.subject || '');
        const body = String(step.params.body || params.priorContext || '');
        const draft = await createGmailDraft(params.googleAccessToken, { to, subject, body });
        return {
          status: 'completed',
          output: `Created Gmail draft (ID: ${draft.draftId}) addressed to ${to} with subject "${subject}".`,
          artifact: {
            type: 'email_draft',
            label: `Draft to ${to}`,
            data: draft,
          },
        };
      }

      case 'gmail_send': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Gmail is not connected. Sign in with Google first.',
          };
        }
        const to = String(step.params.to || '');
        const subject = String(step.params.subject || '');
        const body = String(step.params.body || '');
        const sent = await sendGmailMessage(params.googleAccessToken, {
          to,
          subject,
          body,
          approvedByUser: params.approved,
        });
        return {
          status: 'completed',
          output: `Email sent successfully via Gmail (Message ID: ${sent.id}) to ${to}.`,
          artifact: {
            type: 'email_sent',
            label: `Sent to ${to}`,
            data: sent,
          },
        };
      }

      case 'drive_search': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Google Drive is not connected. Sign in with Google first.',
          };
        }
        const query = String(step.params.query || '');
        const files = await searchDriveFiles(params.googleAccessToken, query, 10);
        const summary =
          files.length === 0
            ? `No Google Drive files found matching "${query || 'recent files'}".`
            : files
                .map((f, i) => `${i + 1}. [${f.id}] ${f.name} (${f.mimeType})`)
                .join('\n');
        return { status: 'completed', output: summary };
      }

      case 'drive_read': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Google Drive is not connected. Sign in with Google first.',
          };
        }
        const fileId = String(step.params.fileId || '');
        if (!fileId) {
          return { status: 'failed', error: 'Missing Google Drive fileId parameter.' };
        }
        const result = await readDriveFileContent(params.googleAccessToken, fileId);
        if (!result.supported) {
          return { status: 'failed', error: result.reason || 'Unsupported Drive file type.' };
        }
        return {
          status: 'completed',
          output:
            result.contentType === 'text'
              ? `Read "${result.file.name}":\n\n${(result.text || '').slice(0, 4000)}`
              : `Downloaded binary file "${result.file.name}" (${result.file.mimeType}).`,
        };
      }

      case 'drive_upload_pdf': {
        if (!params.googleAccessToken) {
          return {
            status: 'failed',
            error: 'Google Drive is not connected. Sign in with Google first.',
          };
        }
        if (!params.lastPdfBase64) {
          return {
            status: 'failed',
            error: 'No generated PDF is available from an earlier step to upload to Drive.',
          };
        }
        const filename = String(
          step.params.filename || params.lastPdfFilename || 'namelessai-report.pdf'
        );
        const uploaded = await uploadFileToDrive(params.googleAccessToken, {
          name: filename.endsWith('.pdf') ? filename : `${filename}.pdf`,
          mimeType: 'application/pdf',
          buffer: Buffer.from(params.lastPdfBase64, 'base64'),
        });
        return {
          status: 'completed',
          output: `Uploaded "${uploaded.name}" to Google Drive (ID: ${uploaded.id}).`,
          artifact: {
            type: 'drive_file',
            label: uploaded.name,
            data: uploaded,
          },
        };
      }

      case 'library_save_note': {
        if (params.isIncognito) {
          return {
            status: 'blocked',
            error: 'Saving to Library is disabled while Incognito Mode is active.',
          };
        }
        if (!params.uid) {
          return {
            status: 'failed',
            error: 'Sign in with Google to save files to persistent Library storage.',
          };
        }
        const filename = String(step.params.filename || 'agent-summary.md');
        const content = String(step.params.content || params.priorContext || step.description);
        const item = saveLibraryFile(params.uid, {
          name: filename.endsWith('.md') ? filename : `${filename}.md`,
          mimeType: 'text/markdown',
          buffer: Buffer.from(content, 'utf-8'),
          folderId: 'saved-responses',
          category: 'saved-responses',
          summary: content.slice(0, 200),
          source: 'Agent Mode',
        });
        return {
          status: 'completed',
          output: `Saved "${item.name}" to Library (${item.size} bytes).`,
          artifact: {
            type: 'library_item',
            label: item.name,
            data: item,
          },
        };
      }

      case 'library_delete': {
        if (!params.uid) {
          return { status: 'failed', error: 'Sign in required to delete Library items.' };
        }
        const fileId = String(step.params.fileId || '');
        const ok = deleteLibraryItem(params.uid, fileId);
        if (!ok) {
          return { status: 'failed', error: `Library file "${fileId}" was not found.` };
        }
        return { status: 'completed', output: `Deleted Library file (${fileId}).` };
      }

      default:
        return { status: 'failed', error: `Unsupported tool "${step.tool}".` };
    }
  } catch (err) {
    return {
      status: 'failed',
      error: err instanceof Error ? err.message : 'Step execution failed unexpectedly.',
    };
  }
}
