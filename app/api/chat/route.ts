import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type ChatMessage = {
  role: "user" | "assistant";
  content?: string;
  attachments?: Array<{ name?: string; mimeType?: string; base64?: string; textPreview?: string }>;
};

function modelFor(id: string) {
  if (id === "nameless-v5-swift") return "gemini-3.5-flash-lite";
  if (id === "nameless-v5-deep") return "gemini-4-hydrogen";
  return "gemini-3.8-flash";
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

function geminiContents(messages: ChatMessage[]) {
  return messages.slice(-24).map((message) => {
    const parts: Array<Record<string, any>> = [];
    for (const attachment of (message.attachments || []).slice(0, 6)) {
      const name = String(attachment.name || "attachment").replace(/[\\/]/g, "_").slice(0, 120);
      const mime = String(attachment.mimeType || "application/octet-stream").toLowerCase();
      if (attachment.base64 && (mime.startsWith("image/") || mime === "application/pdf" || mime.startsWith("audio/"))) {
        parts.push({ text: `Attached file: ${name} (${mime})` });
        parts.push({ inlineData: { mimeType: mime, data: attachment.base64 } });
      } else if (attachment.textPreview) {
        parts.push({ text: `[Attached file: ${name}]\n${attachment.textPreview.slice(0, 24000)}` });
      } else if (attachment.base64) {
        parts.push({ text: `[Attached file: ${name}]\n${Buffer.from(attachment.base64, "base64").toString("utf8").slice(0, 24000)}` });
      }
    }
    if (message.content?.trim()) parts.push({ text: message.content.slice(0, 24000) });
    if (!parts.length) parts.push({ text: "Please analyze the attached file." });
    return { role: message.role === "assistant" ? "model" : "user", parts };
  });
}

function openRouterModel(id: string): string | null {
  if (id === "nameless-atlas") return "anthropic/claude-3.5-sonnet";
  if (id === "nameless-pulse") return "openai/gpt-4o-mini";
  if (id.startsWith("openrouter/")) return id.slice("openrouter/".length);
  return null;
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const messages = Array.isArray(body.messages) ? body.messages as ChatMessage[] : [];
  if (!messages.length) return NextResponse.json({ error: "At least one chat message is required." }, { status: 400 });

  const requestedModel = String(body.model || "nameless-v5-core");
  const openRouter = openRouterModel(requestedModel);
  const apiKey = openRouter ? process.env.OPENROUTER_API_KEY : process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: openRouter ? "OPENROUTER_API_KEY is not configured." : "GEMINI_API_KEY is not configured." }, { status: 503 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("The AI provider took too long to respond. Please retry.")), 48_000);
  try {
    const upstream = openRouter
      ? await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": process.env.APP_URL || "https://app.namlesslabs.in.net",
            "X-Title": "NamelessAI Core 5.3",
          },
          body: JSON.stringify({
            model: openRouter,
            stream: true,
            messages: [
              { role: "system", content: systemPrompt({ ...body, isIncognito: request.headers.get("x-nameless-incognito") === "true" }) },
              ...messages.map((m) => ({
                role: m.role,
                content: [
                  ...(m.attachments || []).map((attachment) =>
                    attachment.textPreview
                      ? `[Attached file: ${attachment.name || "file"}]\n${attachment.textPreview.slice(0, 24000)}`
                      : `[Attached binary file: ${attachment.name || "file"} (${attachment.mimeType || "unknown type"})]`
                  ),
                  m.content || "",
                ].filter(Boolean).join("\n\n"),
              })),
            ],
          }),
        })
      : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelFor(requestedModel)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt({ ...body, isIncognito: request.headers.get("x-nameless-incognito") === "true" }) }] },
            contents: geminiContents(messages),
            generationConfig: { maxOutputTokens: requestedModel === "nameless-v5-deep" ? 4096 : 2048 },
          }),
        });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      return NextResponse.json({ error: `AI provider request failed (${upstream.status}): ${detail.slice(0, 220)}` }, { status: 502 });
    }

    const stream = new ReadableStream<Uint8Array>({
      async start(output) {
        const reader = upstream.body!.getReader();
        const decoder = new TextDecoder();
        const encoder = new TextEncoder();
        let buffer = "";
        let fullText = "";
        const emit = (value: string) => {
          if (!value) return;
          fullText += value;
          output.enqueue(encoder.encode(`data: ${JSON.stringify({ chunk: value })}\n\n`));
        };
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
              try {
                const item = JSON.parse(payload);
                if (openRouter) {
                  const delta = item.choices?.[0]?.delta?.content;
                  if (typeof delta === "string") emit(delta);
                  else if (Array.isArray(delta)) emit(delta.map((part: any) => part.text || "").join(""));
                  if (item.error?.message) throw new Error(item.error.message);
                } else {
                  const text = item.candidates?.[0]?.content?.parts?.map((part: any) => part.text || "").join("") || "";
                  emit(text);
                }
              } catch (error) {
                if (error instanceof Error && error.message !== "Unexpected end of JSON input") throw error;
              }
            }
          }
          output.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: requestedModel })}\n\n`));
          output.close();
        } catch (error) {
          output.enqueue(encoder.encode(`data: ${JSON.stringify({ error: error instanceof Error ? error.message : "AI stream failed." })}\n\n`));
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
      ? "The AI provider timed out. Please retry or switch to Nameless Swift."
      : error instanceof Error ? error.message : "Chat request failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
