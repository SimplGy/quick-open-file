# Project Name

A personal, local-first web/iOS app designed to simply open a text file (Dropbox storage focused),

Because it's a PWA, a key challenge and goal is durable storage for user data and sessions.

## Overview

- **Platform target:** iOS (Home Screen-installed PWA)
- **Primary stack:** JavaScript/TypeScript, static frontend build

## Dropbox setup

The app is a public OAuth client (Authorization Code flow with PKCE). No client secret is ever needed or stored. In the [Dropbox App Console](https://www.dropbox.com/developers/apps):

1. Create an app: **Scoped access**, **Full Dropbox**.
2. **Permissions** tab: enable `account_info.read`, `files.metadata.read`, `files.content.read`.
3. **Settings** tab: add redirect URIs `http://localhost:5173/` (dev) and `https://www.simple.gy/quick-open-file/` (deployed; the app derives this from `location`).
4. **Settings** tab: copy the **App key** into `.env` as `DROPBOX_APP_KEY=...` (gitignored).

For the deployed GitHub Pages build, add the same value as a repository secret named `DROPBOX_APP_KEY` (Settings -> Secrets and variables -> Actions); `deploy.yml` passes it to `npm run build`. The key is public (it ends up in the bundle and the authorize URL); the App **secret** is never used or stored.












--- AI Authored Below ---



## Architecture: Long-Term Persistence (Logins & User Data)

iOS WebKit can reclaim or reset browser storage under disk pressure, OS quirks, or cleared website data. To keep logins and user data intact for as long as possible without paying for heavy infrastructure, this project uses a layered persistence strategy:

### 1. Client Storage (Fast Local Cache)
- **Home Screen install required:** Install via Safari (**Share → Add to Home Screen** with **Open as Web App** enabled) so the app runs in an isolated container exempt from Safari's 7-day ITP tab sweep.
- **Persistent storage request:** On startup, call `navigator.storage.persist()` and log the result from `navigator.storage.persisted()`. Treat a `true` result as a helpful signal, not a guarantee.

### Storage Design: Flat Key-Value Model

This app prioritizes a simple, flat key-value storage model rather than complex relational tables or heavy client databases. Every piece of persisted state is stored under a predictable key:

- **Auth & session state:** Per-user Dropbox credentials (such as access and refresh tokens, plus any related OAuth metadata needed for renewal).
- **Recent file index:** A bounded recency list mapping file IDs to metadata (such as names), sized around the last 10–30 opened files.
- **Recent file contents cache:** Keyed directly by file ID (e.g., `file:<id>:content`), capped to a small working set such as the 2 most recently opened files.

Even when a value holds structured JSON (like a recency list or cached file entry), the storage layer itself stays uniform: key in, value out, with explicit pruning when lists exceed their cap.

- **Security note:** Keep OAuth tokens isolated from general app caches, avoid committing secrets, and treat cached file contents as a convenience cache that can always be re-fetched from Dropbox.

### 2. Authentication & Credential Persistence
- **Never rely on Safari-to-PWA cookie sync:** Cookies are copied once at install time and do not stay in two-way sync.
- **Token lifecycle:** Use short-lived access tokens paired with long-lived refresh tokens (HTTP-only secure cookies where backed by a server, or scoped OAuth refresh flows). Handle silent refresh on app resume and degrade gracefully to a single re-auth prompt if expired.
- **Passkeys / WebAuthn (preferred when a backend is present):** Reduces password friction and survives browser cache clears better than session-only logins.
- **Zero-secret client rule:** Never commit API keys, OAuth secrets, or tokens to this repository. Keep local overrides in `.env` (gitignored).

### 4. Future Escape Hatch (If Native Storage Becomes Required)
If browser storage limits or WebKit quirks ever become too restrictive, the headless JS core can be wrapped in:
- **Capacitor** (`@capacitor/preferences`, `@capacitor/filesystem`, or SQLite) for true native app container storage, or
- **Scriptable** (iOS) reading/writing directly to **iCloud Drive** and **iOS Keychain**.
