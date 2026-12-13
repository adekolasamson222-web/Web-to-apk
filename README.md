# Orbit

Orbit is a personal AI assistant powered by the official GitHub Copilot SDK. It uses the model selected by your Copilot CLI unless you set an optional model override.

## Run locally

Requires Node.js 20.19+ or 22.12+ and access to GitHub Copilot.

Sign in to Copilot if needed:

```sh
copilot login
```

Install dependencies and run Orbit:

```sh
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000). On first visit, enter the access code printed in the server terminal. Orbit generates a new code on each start; to choose a persistent code, copy `.env.example` to `.env` and set `ORBIT_ACCESS_CODE` to a private value of at least 16 characters. Keep `.env` private. You can also set `COPILOT_MODEL` to a model available to your Copilot account, or choose an available model in Orbit settings.

For a public deployment, set `ORBIT_PUBLIC_MODE=true` in `.env`. Public mode removes the access-code prompt and requires no sign-in cookie. Use it only when the exposed workspace tools and Copilot account should be accessible to everyone.

Each conversation gets a separate, initially empty project workspace. Start a new chat for a new project; it won't show or reuse files from other chats, and older project workspaces are not deleted. Project workspaces are stored under `~/.orbit/projects/`.

Orbit sends chat content, saved memory notes, and attached images to GitHub Copilot to generate replies. It does not need a separate model API key. Chat history and memory notes are saved in your browser. Browser voice dictation may use services provided by your browser.

## Features

- Streaming Copilot replies and conversation context
- Browser-local conversation history and editable personal memories
- Image questions (resized in your browser before being sent)
- Local image resize, rotate, grayscale, and format/quality edits that preserve the source
- Voice dictation and read-aloud when supported by the browser
- Web search with source links, plus read-only project search and file reading
- Responsive layout with suggested prompts
- Full Copilot coding tools, including workspace file editing and shell commands
- Live chat activity showing project actions, safe file paths, and elapsed time while Orbit works
- Interactive permission prompts for shell commands and file changes
- A password-protected browser workbench with a project file explorer, basic text editor, command terminal, theme, and model settings
- Live preview servers started by the AI, with clickable forwarded URLs, plus embedded static HTML previews
- One-click ZIP downloads of the workspace, excluding secrets, hidden files, dependencies, and build output
- Built-in GitHub MCP tools for issues, pull requests, reviews, commits, and repository search
- Workspace symbol search for declarations and code navigation

## Tests

```sh
npm test
```

Web queries are sent to Bing. When Orbit searches or reads a project file, the matching snippets are sent to Copilot as part of the chat request. The project tools exclude hidden files, common secret filenames, dependencies, and build output.

Coding tools run in this workspace with Copilot SDK approvals. Orbit displays shell and file-change requests in the browser and waits for your approval. Approve once, approve for the session, or reject. Orbit is instructed to prefer concise replies, avoid repeated broad searches, and run focused checks. Actual response and build speed still depends on the selected Copilot model, network, approvals, and project dependencies. Long-running AI requests may take up to 30 minutes; tool activity is shown while they run.

During multi-step work, the chat shows a live activity timeline for tool actions and safe project-relative file paths, plus elapsed time during longer operations. If a page reload interrupts a response, Orbit marks it interrupted rather than leaving a stale spinner. Expired permission approvals are reported instead of being treated as successful. Orbit can provide concise progress summaries; private internal reasoning is not shown.

The browser workbench is not the native VS Code application: its editor is a basic text editor, and its manual terminal runs individual commands in the project directory (not a persistent interactive shell), limited to 60 seconds and 100 KB of output. For live apps, the AI can start the project's dev server and return a preview URL; in GitHub Codespaces, the URL uses Codespaces port forwarding. Static HTML can also be previewed inside the workspace, with relative assets served from the same conversation-scoped preview URL. The AI can create ZIP downloads and perform bounded, local image transformations; it does not generate new images. Saving a file or running a manual terminal command requires an explicit confirmation. Workspace browsing and ZIP downloads exclude hidden files, common secrets, dependencies, and build output; only selected `.vscode` configuration files are shown. GitHub MCP actions use your authenticated GitHub/Copilot session and remain subject to SDK permission prompts. Orbit does not expose VS Code's proprietary language-service provider or internal review-comment UI directly; the workspace symbol tool provides a read-only text-based equivalent.

The local server listens on all network interfaces so forwarded ports can reach it. Keep the access code private and use the authenticated forwarded URL; the server issues an HttpOnly, SameSite session cookie and requires same-origin requests for APIs. The generated access code changes after a restart unless you set `ORBIT_ACCESS_CODE`.
