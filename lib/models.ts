// Shared, client-safe model catalogue. The real OpenRouter slugs live server-side
// in app/api/chat/route.ts so they can be changed without touching the UI.

export type ModelDef = {
  id: string;
  name: string;
  badge: string;
  tagline: string;
  /** [from, to] gradient colours used for the model orb */
  accent: [string, string];
  /** whether the underlying model reliably supports tool calling (agent actions) */
  tools: boolean;
};

export const MODELS: ModelDef[] = [
  {
    id: 'nameless-ai',
    name: 'NamelessAI Core',
    badge: 'Custom',
    tagline: 'Our default assistant, powered by the configured base model and workspace tools.',
    accent: ['#22d3ee', '#a78bfa'],
    tools: true,
  },
  {
    id: 'pulse-nano',
    name: 'Pulse 5.2 Nano',
    badge: 'Free',
    tagline: 'Free · Fast answers, quick drafts, and everyday questions.',
    accent: ['#34d399', '#22d3ee'],
    tools: false,
  },
  {
    id: 'lyric-flash',
    name: 'Lyric 5.2 Flash',
    badge: 'Free',
    tagline: 'Free · Your everyday assistant for writing, learning, and ideas.',
    accent: ['#60a5fa', '#818cf8'],
    tools: true,
  },
  {
    id: 'vega-mini',
    name: 'Vega 5.2 Mini',
    badge: 'Base',
    tagline: 'Base · Stronger reasoning for structured work and code.',
    accent: ['#f472b6', '#fb923c'],
    tools: true,
  },
  {
    id: 'aether-pro',
    name: 'Aether 5.2 Pro',
    badge: 'Plus',
    tagline: 'Plus · Premium quality for demanding writing and coding.',
    accent: ['#a78bfa', '#f472b6'],
    tools: true,
  },
  {
    id: 'quasar-apex',
    name: 'Quasar 5.2 Apex',
    badge: 'Pro',
    tagline: 'Pro · Deep reasoning for complex, multi-step problems.',
    accent: ['#fbbf24', '#f87171'],
    tools: false,
  },
];

export const DEFAULT_MODEL_ID = 'lyric-flash';

export const MODEL_IDS = new Set(MODELS.map((m) => m.id));

export function getModel(id: string): ModelDef {
  return MODELS.find((m) => m.id === id) ?? MODELS[0];
}

