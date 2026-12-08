# Google integrations (Gmail + Drive)

NamelessAI uses Google OAuth 2.0 Authorization Code flow. Users must explicitly connect their own Google account. Tokens are encrypted with AES-256-GCM before being stored in Supabase; the service-role key is used only in server routes. Never expose OAuth secrets, the service-role key, or the token-encryption key to the browser.

## Environment variables

Set these in Vercel (Production, Preview and Development as appropriate):

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI` — exact callback URL, e.g. `https://app.namlesslabs.in.net/api/integrations/google/callback`
- `INTEGRATION_STATE_SECRET` — long random secret used to sign short-lived OAuth state values
- `INTEGRATION_TOKEN_ENCRYPTION_KEY` — 64 hexadecimal characters (32 random bytes) for AES-256-GCM
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SITE_URL` — e.g. `https://app.namlesslabs.in.net`

Generate independent secrets with a password manager or a secure local generator. Do not commit real values.

## Google Cloud setup

1. Create/select a Google Cloud project and enable Gmail API and Google Drive API.
2. Configure the OAuth consent screen and add the app's authorized domains.
3. Create a Web application OAuth client.
4. Add the exact callback URL above as an Authorized redirect URI.
5. Request only the scopes the product needs. This initial implementation requests Gmail read/send and Drive read/file-create access.
6. Configure Google's test users while the consent screen is in Testing. Gmail scopes can require Google verification before general public distribution.

## Database

Run `supabase/google-integrations.sql` in the project's Supabase SQL Editor.

## Current server endpoints

- `POST /api/integrations/google/connect` — requires a Supabase bearer session; returns the Google consent URL.
- `GET /api/integrations/google/callback` — validates signed, expiring OAuth state and stores encrypted tokens.
- `GET /api/integrations/google/status` — connection status for the signed-in user.
- `POST /api/integrations/google/disconnect` — removes stored tokens.
- `POST /api/integrations/google/gmail/send` — sends a plain-text email from the connected user's Gmail account.
- `GET /api/integrations/google/drive?q=...` — lists/searches Drive files.
- `POST /api/integrations/google/drive` — uploads a file up to 10 MB.
- `GET /api/integrations/google/drive/[fileId]` — downloads a Drive file (Google Workspace files can export as PDF).
- Agent tools `google_drive_search` and `google_drive_read` — allow the model to search Drive and read Google Docs/text files.

## Safety contract

The Gmail send endpoint performs the requested send; it does not silently draft or ask for confirmation itself. The calling UI/agent must show the exact recipient, subject and body and obtain an explicit user approval immediately before calling it. Never let a model call the send endpoint directly without a human approval step. Drive search/list/read and upload/download endpoints are available. The agent can search and read text/Google Docs files; PDF and image extraction still belongs in the separate Library/PDF processing pipeline.
