import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);
  const models = [
    { id: "nameless-v5-core", name: "Nameless Core 5.3", provider: "nameless", tier: "Balanced", description: "Fast flagship responses, multimodal analysis, and everyday work", available: hasGemini },
    { id: "nameless-v5-swift", name: "Nameless Swift 5.3", provider: "nameless", tier: "Instant", description: "Low-latency answers and rapid dialogue", available: hasGemini },
    { id: "nameless-v5-deep", name: "Nameless Deep 5.3", provider: "nameless", tier: "Analytical", description: "Deeper synthesis and long-form reasoning", available: hasGemini },
    ...(hasOpenRouter ? [
      { id: "nameless-atlas", name: "Nameless Atlas", provider: "openrouter", tier: "External", description: "Extended synthesis through OpenRouter", available: true },
      { id: "nameless-pulse", name: "Nameless Pulse", provider: "openrouter", tier: "Fast", description: "Fast external routing through OpenRouter", available: true },
    ] : []),
  ];
  return NextResponse.json({ models });
}
