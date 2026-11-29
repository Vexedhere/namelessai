# NamelessAI V5.2 — Your Intelligence Workspace

Changes on top of V5.1 (Arc):

- Version bumped to V5.2 (`lib/version.ts`, `package.json`), new tagline, updated page metadata.
- Sidebar: Home / Chat switcher, pinned chats (synced to the account store for signed-in users), violet accent, softer rounded shapes.
- Collapsible sidebar on desktop (toggle in the top bar).
- Edit a previous message and resend: later messages are replaced by the new run.
- Home: Create shortcut, five recent chats, clearer Chat vs Agent description.

- Projects: create projects with a name, description and instructions (account store, synced when signed in). New chats started inside a project are tagged to it, and the instructions are sent with every message in those chats. The server trims, strips control characters and caps them at 4000 chars, and they are placed below the safety rules so they cannot override them.
- Projects upgrade: per-project memory (user-written notes), uploaded documents (read to text through the existing /api/files hardening, up to 10 per project, 20k characters each, 24k combined per message), chat search inside a project, a recent-activity list built from real chat/file timestamps, Markdown export, and a stronger delete confirmation. Projects saved earlier keep their data; missing fields are filled on load. The server adds memory and documents as reference data below the safety rules.

Not part of V5.2 (planned for V6.0): full redesign of every screen, independent Agent workspace with
pause/resume and task history, project files and memory, Code Studio, Research and Creative studios, chat folders,
branching, sharing, message feedback.

Not verified: `npm install`, lint and `next build` could not run in the packaging environment
(no network). Run `npm install && npm run typecheck && npm run build` before deploying.
