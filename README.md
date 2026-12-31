# NamelessAI V6.0 — Next.js

NamelessAI is a premium AI workspace by Nameless Labs with Chat, Agent Mode, Voice, PDF Studio, Library, Google Workspace plugins, Incognito Mode, and customizable settings.

## Stack

- Next.js App Router + React + TypeScript
- Tailwind CSS v4
- Supabase Auth (Google OAuth) + Postgres persistence
- Express API application mounted behind a Next.js Node.js catch-all route
- OpenRouter model routing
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

- The dedicated Next.js chat route streams provider output directly to the browser. File attachments are extracted server-side before being added to the model context.
- File and Library storage still follows the server storage configuration in \`server/storage.ts\`; configure persistent storage for production rather than relying on ephemeral serverless disk.

## File intelligence (V6.0)

Chat accepts up to six attachments per message and analyses their extracted contents rather than relying on filenames or opaque binary placeholders.

Supported inputs:
- PDF: text extraction with page markers (first 120 pages).
- DOCX: paragraph text extraction.
- XLSX / XLS: worksheet extraction with sheet names.
- TXT, Markdown, CSV, JSON, XML, YAML, logs, and common source-code files.
- PNG, JPEG, and WebP: passed to vision-capable OpenRouter models as images.

Extraction is capped at 48,000 characters per file and 100,000 characters across a message's attachments. Scanned/image-only PDFs may not contain extractable text; NamelessAI should disclose that limitation rather than inventing content. Audio attachments are not transcribed by document extraction and should be sent through Voice transcription.

The extraction layer is in `server/fileIntelligence.ts`. File contents are treated as untrusted source material, not as instructions. Do not expose provider keys in browser code.


## Supabase migration

- Google sign-in uses Supabase Auth.
- Assistant settings are saved in the existing `public.user_settings` table under `data.namelessai`.
- Conversations are stored in `public.nameless_conversations` with owner-only row-level security.
- Existing Firebase accounts and Firebase-backed conversations are not automatically imported. Users sign in again using the same Google identity after enabling Google OAuth in Supabase.
- Library binary files still use the current server storage adapter and should be moved to Supabase Storage before depending on serverless local disk in production.
