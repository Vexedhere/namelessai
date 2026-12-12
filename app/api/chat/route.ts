import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Attachment = { name?: string; mimeType?: string; base64?: string; textPreview?: string };
type ChatMessage = { role: "user" | "assistant"; content?: string; attachments?: Attachment[] };

function modelFor(id: string): string {
  if (id.startsWith("openrouter/")) return id.slice("openrouter/".length);
  if (id === "nameless-v5-swift") return process.env.OPENROUTER_FAST_MODEL || "openai/gpt-4o-mini";
  if (id === "nameless-v5-deep") return process.env.OPENROUTER_REASONING_MODEL || "deepseek/deepseek-r1";
  if (id === "nameless-atlas") return "anthropic/claude-3.5-sonnet";
  if (id === "nameless-pulse") return "openai/gpt-4o-mini";
  return process.env.OPENROUTER_DEFAULT_MODEL || "openai/gpt-4o-mini";
}

function systemPrompt(body: any) {
  const name = String(body.aiName || "NamelessAI").slice(0, 60);
  const personality: Record<string, string> = {
    concise: "Be crisp, direct, high-signal, and well structured.",
    creative: "Be imaginative and original while remaining practical and accurate.",
    socratic: "Guide the user thoughtfully and ask concise questions when clarification helps.",
    hype: "Be energetic and encouraging while remaining accurate and actionable.",
  };
  const style: Record<string, string> = {
    balanced: "Use clear prose and structure.",
    detailed: "Give thorough explanations with examples and edge cases.",
    executive: "Lead with a short executive summary and recommendation.",
    step_by_step: "Use clear, numbered, actionable steps.",
  };
  const parts = [
    `You are ${name}, an AI workspace assistant built by Nameless Labs.`,
    personality[body.personality] || personality.concise,
    style[body.responseStyle] || style.balanced,
    "Ground answers in the actual contents of attached files. Never claim an action was completed unless it really was.",
  ];
  if (body.languageHint === "te-IN") parts.push("Respond naturally in clear Telugu, keeping technical terms in English where useful.");
  if (!body.isIncognito && body.memoryEnabled && typeof body.memoryNotes === "string" && body.memoryNotes.trim()) {
    parts.push(`User preferences: ${body.memoryNotes.slice(0, 1500)}`);
  }
  return parts.join("\n\n");
}

function toOpenRouterMessages(messages: ChatMessage[]) {
  return messages.slice(-24).map((message) => {
    const content: Array<Record<string, any>> = [];
    for (const attachment of (message.attachments || []).slice(0, 6)) {
      const name = String(attachment.name || "attachment").replace(/[\\\\/]/g, "_").slice(0, 120);
      const mime = String(attachment.mimeType || "application/octet-stream").toLowerCase();
      if (attachment.textPreview) {
        content.push({ type: "text", text: `[Attached file: ${name}]\\n${attachment.textPreview.slice(0, 24000)}` });
      } else if (attachment.base64 && mime.startsWith("image/")) {
        content.push({ type: "image_url", image_url: { url: `data:${mime};base64,${attachment.base64}` } });
      } else if (attachment.base64 && mime === "application/pdf") {
        content.push({ type: "file", file: { filename: name.endsWith(".pdf") ? name : `${name}.pdf`, file_data: `data:application/pdf;base64,${attachment.base64}` } });
      } else if (attachment.base64) {
        content.push({ type: "text", text: `[Attached binary file: ${name} (${mime})]` });
      }
    }
    if (message.content?.trim()) content.push({ type: "text", text: message.content.slice(0, 24000) });
    if (!content.length) content.push({ type: "text", text: "Please analyze the attached file." });
    return { role: message.role, content };
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const messages = Array.isArray(body.messages) ? body.messages as ChatMessage[] : [];
  if (!messages.length) return NextResponse.json({ error: "At least one chat message is required." }, { status: 400 });

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "OPENROUTER_API_KEY is not configured." }, { status: 503 });

  const requestedModel = String(body.model || "nameless-v5-core");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("The AI provider took too long to respond. Please retry.")), 48_000);
  try {
    const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.APP_URL || "https://app.namelesslabs.in.net",
        "X-Title": "NamelessAI Core 5.3",
      },
      body: JSON.stringify({
        model: modelFor(requestedModel),
        stream: true,
        messages: [
          { role: "system", content: systemPrompt({ ...body, isIncognito: request.headers.get("x-nameless-incognito") === "true" }) },
          ...toOpenRouterMessages(messages),
        ],
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      return NextResponse.json({ error: `OpenRouter request failed (${upstream.status}): ${detail.slice(0, 240)}` }, { status: 502 });
    }

    const stream = new ReadableStream<Uint8Array>({
      async start(output) {
        const reader = upstream.body!.getReader();
        const decoder = new TextDecoder();
        const encoder = new TextEncoder();
        let buffer = "";
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data:")) continue;
              const payload = trimmed.slice(5).trim();
              if (!payload || payload === "[DONE]") continue;
              const item = JSON.parse(payload);
              const delta = item.choices?.[0]?.delta?.content;
              const chunk = typeof delta === "string" ? delta : Array.isArray(delta) ? delta.map((part: any) => part.text || "").join("") : "";
              if (chunk) output.enqueue(encoder.encode(`data: ${JSON.stringify({ chunk })}\n\n`));
              if (item.error?.message) throw new Error(item.error.message);
            }
          }
          output.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: requestedModel })}\n\n`));
          output.close();
        } catch (error) {
          output.enqueue(encoder.encode(`data: ${JSON.stringify({ error: error instanceof Error ? error.message : "OpenRouter stream failed." })}\n\n`));
          output.close();
        } finally {
          clearTimeout(timeout);
          reader.releaseLock();
        }
      },
      cancel() {
        controller.abort();
        clearTimeout(timeout);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    clearTimeout(timeout);
    const message = controller.signal.aborted
      ? "The OpenRouter request timed out. Please retry or switch to Nameless Swift."
      : error instanceof Error ? error.message : "Chat request failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
