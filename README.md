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

Orbit sends chat content, saved memory notes, and attached images to GitHub Copilot to generate replies. It does not need a separate model API key. Chat history and memory notes are saved in your browser. Browser voice dictation may use services provided by your browser.

## Features

- Streaming Copilot replies and conversation context
- Browser-local conversation history and editable personal memories
- Image questions (resized in your browser before being sent)
- Voice dictation and read-aloud when supported by the browser
- Web search with source links, plus read-only project search and file reading
- Responsive layout with suggested prompts
- Full Copilot coding tools, including workspace file editing and shell commands
- Interactive permission prompts for shell commands and file changes
- A password-protected browser workbench with a project file explorer, basic text editor, command terminal, theme, and model settings
- Built-in GitHub MCP tools for issues, pull requests, reviews, commits, and repository search
- Workspace symbol search for declarations and code navigation

## Tests

```sh
npm test
```

Web queries are sent to Bing. When Orbit searches or reads a project file, the matching snippets are sent to Copilot as part of the chat request. The project tools exclude hidden files, common secret filenames, dependencies, and build output.

Coding tools run in this workspace with Copilot SDK approvals. Orbit displays shell and file-change requests in the browser and waits for your approval. Approve once, approve for the session, or reject.

The browser workbench is not the native VS Code application: its editor is a basic text editor, and its terminal runs individual commands in the project directory (not a persistent interactive shell). Saving a file or running a command requires an explicit confirmation, and terminal commands are limited to 60 seconds and 100 KB of output. Workspace browsing excludes hidden files, common secrets, dependencies, and build output; only selected `.vscode` configuration files are shown. GitHub MCP actions use your authenticated GitHub/Copilot session and remain subject to SDK permission prompts. Orbit does not expose VS Code's proprietary language-service provider or internal review-comment UI directly; the workspace symbol tool provides a read-only text-based equivalent.

The local server listens on all network interfaces so forwarded ports can reach it. Keep the access code private and use the authenticated forwarded URL; the server issues an HttpOnly, SameSite session cookie and requires same-origin requests for APIs. The generated access code changes after a restart unless you set `ORBIT_ACCESS_CODE`.
