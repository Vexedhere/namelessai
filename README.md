# NamelessAI V5.3 — Next.js

NamelessAI is a premium AI workspace by Nameless Labs with Chat, Agent Mode, Voice, PDF Studio, Library, Google Workspace plugins, Incognito Mode, and customizable settings.

## Stack

- Next.js App Router + React + TypeScript
- Tailwind CSS v4
- Firebase Authentication (Google sign-in)
- Express API application mounted behind a Next.js Node.js catch-all route
- Gemini and OpenRouter provider support
- PDFKit document rendering

## Project layout

\`\`\`text
app/
  api/[...path]/route.ts   # Next.js API entry; adapts requests to the existing Express API
  layout.tsx
  page.tsx
src/
  App.tsx                  # Client application shell
  components/              # Workspace and shared UI components
  lib/                     # Browser API client and Firebase auth
  types.ts
server/
  index.ts                 # Express API routes
  agentEngine.ts
  gemini.ts
  pdfGenerator.ts
  security.ts
  storage.ts
  workspaceApi.ts
public/
  metadata.json
\`\`\`

## Local development

1. Use Node.js 20.9 or newer.
2. Install dependencies with \`npm install\`.
3. Copy \`.env.example\` to \`.env.local\` and add the server-side provider keys.
4. Run \`npm run dev\`.
5. Open \`http://localhost:3000\`.

## Environment

- \`GEMINI_API_KEY\`: enables Gemini-backed model, agent, PDF drafting, and voice functions in the current server implementation.
- \`OPENROUTER_API_KEY\`: enables the OpenRouter model routes exposed by the current model registry.
- \`APP_URL\`: public app URL used in OpenRouter request metadata.

The Firebase web configuration is in \`firebase-applet-config.json\`. It is a browser-side Firebase project configuration, not a service-account private key. Configure the production domain in Firebase Authentication's authorized domains and configure Google OAuth consent/scopes in Google Cloud.

## Deployment

Use the **Next.js** framework preset on Vercel. Set the environment variables above in the Vercel project, then deploy the \`main\` branch. The catch-all API adapter runs in the Node.js runtime because the existing API uses Express, Multer, PDFKit, and Node APIs.

## Notes

- The API adapter buffers the Express response before returning it to Next.js. The chat endpoint's SSE payload remains compatible with the client parser, but token-by-token delivery is not streamed through this adapter.
- File and Library storage still follows the server storage configuration in \`server/storage.ts\`; configure persistent storage for production rather than relying on ephemeral serverless disk.
