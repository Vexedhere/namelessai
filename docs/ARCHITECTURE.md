# Architecture notes

The browser UI remains a client-rendered React workspace under \`src/\`, mounted by the Next.js App Router at \`app/page.tsx\`. This preserves the existing workspace state and interactions while making Next.js the application framework.

All existing API endpoints remain implemented in the Express application in \`server/index.ts\`. The Next.js catch-all route in \`app/api/[...path]/route.ts\` adapts incoming Node-runtime requests to that application, so existing \`/api/*\` client calls keep their paths.

Keep server-only modules under \`server/\`; never import them from client components. Browser authentication and API calls belong in \`src/lib/\`. Reusable UI belongs in \`src/components/\`.
