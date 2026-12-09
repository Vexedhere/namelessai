# NamelessAI Desktop

Windows desktop companion for NamelessAI Core 5.3.

## Local development

1. Install Node.js 22 or newer.
2. Run `npm install` in this directory.
3. Run `npm run dev`.

The desktop shell currently loads the production NamelessAI web workspace and exposes a restricted local bridge for approved app launching and user-selected file operations.

## Windows packaging

The GitHub Actions workflow builds:
- NSIS installer: `NamelessAI-Desktop-5.3.0-x64.exe`
- Portable ZIP: `NamelessAI-Desktop-5.3.0-x64.zip`

The workflow runs on changes to this directory or can be started manually from the Actions tab.

## Safety model

The renderer has no Node.js access. The preload exposes only narrow IPC methods. App launching is allowlisted; file access requires native OS dialogs. Destructive or sensitive actions are not exposed as automatic commands.
