# Project Name

A personal, local-first web/iOS app designed to simply open a text file (Dropbox storage focused),

Because it's a PWA, a key challenge and goal is durable storage for user data and sessions.

## Overview

- **Platform target:** iOS (Home Screen-installed PWA)
- **Primary stack:** JavaScript/TypeScript, static frontend build

## Home screen icon (PWA metadata)

The head metadata is in `src/index.html`, the web app manifest is `src/public/manifest.webmanifest` (name, colours, standalone display, icons), and the icons live in `src/public/icons/` — all downscaled from the `assets/quick-doc.png` master.

`npm run icons` (`scripts/gen-icons.mjs`) regenerates the set from the master; re-run it if the artwork changes. The PNGs are committed, so `npm run build` does not run it.

Vite's root is `src/`, so everything in `src/public/` is copied into `dist/` as-is, and the paths stay relative so the app also works from the GitHub Pages sub-path.

## Major app screens

There are three screens: the signed-out splash, the file view, and the file list. Everything auth-related that is not the connected state is a variant of screen 1. Each screen has its own module in `src/ui/screens/`, and `src/ui/main.ts` is the controller that decides which one is on screen.

| # | Screen | Module | Purpose |
|---|---|---|---|
| 1 | Not logged in (splash) | `src/ui/screens/signed-out.ts` | Exactly one thing to do: connect Dropbox |
| 2 | Main file view | `src/ui/screens/file-view.ts` | Read the text file you picked |
| 3 | File list | `src/ui/screens/file-list.ts` | Search results (while searching) over recently opened files |

### 1. Not logged in (splash screen)

Shown whenever there is no Dropbox session: signed out, app key missing, or an auth error.

- The footer becomes the whole screen, with the content centered.
- One line of copy above a single **Connect Dropbox** button, which is disabled when the app key is missing.
- Connect is the only thing the user can do here, so it is the only thing on screen; tapping it starts the Authentication flow below.

### 2. Main file view

Shown once you have picked a file to view.

- **Main area:** a full-screen reading view — the footer is hidden while a file is open and comes back when it is closed. A sticky header holds the file name (without extension) and a close button; the file's text scrolls underneath. Opening a row shows a cached copy of the file straight away when there is one, and in any case downloads it from Dropbox by its id — so renames and moves on Dropbox's side don't matter — updating the view only if something changed; with no cached copy it starts with a `Loading…` notice, and a failed download shows `Could not load the file: …` unless a cached copy is already on screen. Closing returns to the file list with the search still active. With no file open the screen shows the `No file open.` empty state.
- **Persistent bottom stack** (visible on the list screen only — it sits below the scrolling screens area rather than floating over it):
  1. **Search bar** — one big input with no suggestions and no corrections: the query can be anything the user types. Submitting records the query in the recent searches, asks Dropbox for **filename matches only**, and shows them in the file list's "🔍 Search results" section. An empty search box means no search, so emptying it any way (submitting empty, the clear button, deleting the text) clears the active search.
  2. **Status line** — one tiny muted line, left-aligned: `Connected as <Name>` with an underlined `Options` link.
- **Options** opens the options screen, where **Disconnect from Dropbox** (under Advanced) clears the session and returns to screen 1.

### 3. File list

The signed-in home screen shows the search results while a search is active, and the recent files otherwise.

- **"🔍 Search results" (only while a search is active):** the matches for the submitted query; a search with zero matches shows `No results.` under the heading. Tapping a row opens that file in the file view (screen 2).
- **"🕘 Recent files" (only when there is no active search):** the recently opened files, newest first. The Dropbox file id is the identity, so reopening a file moves it to the front instead of duplicating it. The section is left out entirely when nothing has been opened yet.
- **Rows:** the file name **without its extension** as the title, the full path underneath, and a `Modified:` line for files changed in the last 7 days — relative for the last week, a plain date beyond that. The line only appears when Dropbox reported a modification time. When the file's contents are in the loaded-files cache and an emoji appears near the start of the file, that emoji is shown as a prefix to the title.
- **Scrolling:** each screen is its own scroll container and every render replaces the screen's element, so new content always starts at the top (a newly submitted search shows the top of its results).

### Screen flow

```mermaid
flowchart LR
    Splash["1. Not logged in (splash)"]
    File["2. Main file view"]
    List["3. File list (search results over recent files)"]

    Splash -->|"Connect Dropbox + Allow"| List
    List -->|"search (matches appear in the search-results section)"| List
    List -->|"tap a file"| File
    File -->|"Disconnect"| Splash
    List -->|"Disconnect"| Splash
```

## Routing

The URL is the app's state. There is no router library: `src/utils/route.ts` parses and formats the URL, and `src/ui/router.ts` pushes history entries and reports changes.

| Screen | URL |
|---|---|
| File list | `/` |
| Search for `meat` | `/?s=meat` |
| Options | `/#/options` |
| File view | `/#/file/<file id>` |

- **`s` is the search**. It changes on Enter (a new history entry, so Back steps through searches) and when the box is cleared. Loading a URL with `s` fills the box and runs the search.

## Dropbox setup

The app is a public OAuth client (Authorization Code flow with PKCE). No client secret is ever needed or stored. In the [Dropbox App Console](https://www.dropbox.com/developers/apps):

1. Create an app: **Scoped access**, **Full Dropbox**.
2. **Permissions** tab: enable `account_info.read`, `files.metadata.read`, `files.content.read`.
3. **Settings** tab: add redirect URIs `http://localhost:5173/` (dev) and `https://www.simple.gy/quick-open-file/` (deployed; the app derives this from `location`).
4. **Settings** tab: copy the **App key** into `.env` as `DROPBOX_APP_KEY=...` (gitignored).

For the deployed GitHub Pages build, add the same value as a repository secret named `DROPBOX_APP_KEY` (Settings -> Secrets and variables -> Actions); `deploy.yml` passes it to `npm run build`. The key is public (it ends up in the bundle and the authorize URL); the App **secret** is never used or stored.

## Authentication flow (Dropbox OAuth + PKCE)

The app is a public OAuth client: Authorization Code flow with PKCE and `token_access_type=offline`, following Dropbox's documented recipe (https://developers.dropbox.com/oauth-guide#implementing-pkce). No client secret exists anywhere. Everything auth-related hangs off three storage keys:

| Key | Where | Lifetime | What it is |
|---|---|---|---|
| `fast-open:dropbox-tokens` | `localStorage` | until `disconnect()` or storage eviction | `{ accessToken, refreshToken, expiresAt }` — the durable session |
| `dropbox:pkce_verifier` | `sessionStorage` | only during a login round trip | PKCE secret for the current login attempt |
| `dropbox:oauth_state` | `sessionStorage` | only during a login round trip | CSRF `state` echoed back by Dropbox |

Access tokens expire after `expires_in` (14,400 s = 4 h) and are renewed silently; the **refresh token** is the long-lived credential that keeps the user logged in.

### Auth states

| State | `fast-open:dropbox-tokens` | What the UI shows | Next |
|---|---|---|---|
| **A. No app key** | — | `Set DROPBOX_APP_KEY in .env to enable Dropbox.`, Connect disabled | set key, reload |
| **B. Never tried** | absent | `Not connected.` + Connect button | click Connect → C |
| **C. Login pending** (browser on dropbox.com) | absent (an existing token set is left untouched) | — (user is on dropbox.com) | Dropbox redirects back → D |
| **D. Callback** (`?code=…&state=…` in URL) | unchanged while exchanging | `Connected. Checking Dropbox…` | success → E; failure → error message, tokens untouched |
| **E. Connected — valid key** | present, more than 5 min left on access token | `Connected as <Name>` + an `Options` link — one tiny line in the status bar | token used as-is; later → F |
| **F. Connected — old key** | present, access token expiring/expired | (silent refresh) | `refresh_token` grant → E, or `invalid_grant` → H |
| **G. API said 401** | present | (silent retry) | forced refresh → E + one retry; `invalid_grant` → H |
| **H. Session revoked** | deleted by `disconnect()` | `Dropbox access was revoked; connect again.` + Connect | click Connect → C |

### State diagram

```mermaid
stateDiagram-v2
    direction LR

    state "A. No app key" as NoKey
    state "B. Never tried (no dropbox tokens)" as NoSession
    state "C. Login pending (user on dropbox.com)" as LoginPending
    state "D. Callback (code and state in URL)" as Callback
    state "E. Connected - valid key" as ValidKey
    state "F. Connected - old key (refresh)" as StaleKey
    state "G. API 401 expired access token (forced refresh)" as Unauthorized
    state "H. Session revoked" as Revoked

    [*] --> NoKey: load, DROPBOX_APP_KEY missing
    [*] --> NoSession: load, no dropbox tokens
    [*] --> ValidKey: load, tokens fresh
    [*] --> StaleKey: load, tokens within 5 min of expiry

    NoKey --> NoSession: key configured
    NoSession --> LoginPending: click Connect (authorizeUrl writes verifier and state)
    LoginPending --> Callback: Dropbox redirects back
    LoginPending --> NoSession: error param (user denied)
    Callback --> ValidKey: state ok, code exchanged, tokens saved
    Callback --> NoSession: state mismatch or code rejected (old tokens untouched)

    ValidKey --> StaleKey: now reaches expiry minus 5 min
    ValidKey --> Unauthorized: API 401 expired_access_token
    StaleKey --> ValidKey: refresh ok, tokens re-saved
    StaleKey --> Revoked: refresh rejected with invalid_grant
    Unauthorized --> ValidKey: forced refresh ok, request retried
    Unauthorized --> Revoked: refresh rejected with invalid_grant

    Revoked --> NoSession: disconnect removed dropbox tokens
    ValidKey --> NoSession: user clicks Disconnect from Dropbox
    StaleKey --> NoSession: user clicks Disconnect from Dropbox
```

### Login round trip (sequence)

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant App as App (browser)
    participant SS as sessionStorage
    participant LS as localStorage
    participant Auth as dropbox.com oauth2 authorize
    participant API as api.dropboxapi.com

    U->>App: click Connect
    App->>SS: write pkce_verifier + oauth_state
    App->>Auth: GET authorize with client_id, response_type=code, redirect_uri, token_access_type=offline, state, code_challenge, code_challenge_method=S256
    U->>Auth: sign in + Allow
    Auth-->>App: redirect to app URL with code + state
    App->>SS: read verifier + state, then delete both
    App->>API: POST /oauth2/token (grant_type=authorization_code, code, client_id, code_verifier, redirect_uri)
    API-->>App: access_token, refresh_token, expires_in
    App->>LS: save accessToken, refreshToken, expiresAt
    App->>App: history.replaceState strips code from URL
    App->>API: POST /2/users/get_current_account with Bearer access token
    API-->>App: name.display_name, email
    App->>U: footer shows Connected as Name
```

### On every app start / resume

```mermaid
flowchart TD
    S(["start, or app becomes visible again"]) --> Q0{"URL has error= or code="}
    Q0 -->|"error= present"| E0["strip query from URL"]
    E0 --> ERR["show error message, tokens unchanged"]
    Q0 -->|"code= present"| C0["strip query from URL"]
    C0 --> Q1{"verifier present and state matches?"}
    Q1 -->|no| ERR2["show 'Dropbox login state mismatch; start over.' (tokens unchanged)"]
    Q1 -->|yes| EX["POST /oauth2/token: exchange code"]
    EX --> Q2{"exchange ok and refresh token returned?"}
    Q2 -->|no| ERR3["show error message (tokens unchanged)"]
    Q2 -->|yes| SAVE["save tokens"]
    Q0 -->|neither| Q3
    SAVE --> Q3{"dropbox tokens present?"}
    ERR --> Q3
    ERR2 --> Q3
    ERR3 --> Q3
    Q3 -->|no| OUT1["show 'Not connected.' + Connect button"]
    Q3 -->|yes| CALL["getCurrentAccount via rpc"]
    CALL --> Q4{"request ok?"}
    Q4 -->|yes| OUT2["show 'Connected as Name' + Options link + search bar"]
    Q4 -->|no| OUT3["show error message + Connect button"]
```

### Every API call (`rpc()`), including old keys

```mermaid
flowchart LR
    R["rpc(route, args)"] --> T{"getAccessToken()"}
    T -->|"more than 5 min left and not forced"| P1["POST /2/route with stored accessToken"]
    T -->|"within 5 min, expired, or forced"| RF["POST /oauth2/token grant_type=refresh_token"]
    RF -->|ok| P1
    RF -->|"400 invalid_grant"| KILL["disconnect(): delete dropbox tokens"]
    P1 --> C{"HTTP 401?"}
    C -->|no| DONE["return JSON"]
    C -->|yes| TAG{"body says expired_access_token or invalid_access_token?"}
    TAG -->|no| FAIL["throw error, tokens untouched (e.g. missing_scope)"]
    TAG -->|yes| T2["getAccessToken(force)"]
    T2 --> P2["retry the same request once"]
    P2 --> DONE
    T2 -->|"400 invalid_grant"| KILL
```

### Notes / quirks

- **Old tokens are never deleted by the login round trip.** A failed callback (`error=`, state mismatch, rejected code) leaves `fast-open:dropbox-tokens` exactly as it was; it only surfaces an error message.
- **Tokens are deleted in exactly two places:** the **Disconnect from Dropbox** link in the options screen, and a refresh rejected with `400 invalid_grant` (or an empty stored refresh token). A network failure during refresh does not clear tokens.
- **The callback URL is one-shot.** The verifier, state and `?code`/`?error` are cleared before any network call, so a failed or repeated start cannot re-process the same code.
- **Startup and resume can overlap** (`visibilitychange` → visible) without racing: they share one exchange.
- **Only 401s whose body names `expired_access_token` / `invalid_access_token` trigger a forced refresh + retry.** Other 401s (e.g. `missing_scope`) fail fast without refreshing.
- **A session is never saved without a refresh token.** If the code exchange returns no `refresh_token`, login fails with an error instead of storing an unrefreshable session.
- **Dropbox's authorize page must be opened in the system browser, never a web-view** — relevant for users who sign in to Dropbox with their Google account.

### Testing

`npm test` runs Vitest headlessly in a plain Node environment — no DOM, no browser. Tests that are coupled to one source file are **co-located** next to it as `<file>.test.ts` (Vitest picks up `src/**/*.test.ts` and `tests/**/*.test.ts`); shared fixtures and the Dropbox response / browser-global mocks stay in `tests/mocks/`.













--- AI Authored Below ---



## Architecture: Long-Term Persistence (Logins & User Data)

iOS WebKit can reclaim or reset browser storage under disk pressure, OS quirks, or cleared website data. To keep logins and user data intact for as long as possible without paying for heavy infrastructure, this project uses a layered persistence strategy:

### 1. Client Storage (Fast Local Cache)
- **Home Screen install required:** Install via Safari (**Share → Add to Home Screen** with **Open as Web App** enabled) so the app runs in an isolated container exempt from Safari's 7-day ITP tab sweep.
- **Persistent storage request:** On startup, call `navigator.storage.persist()` and log the result from `navigator.storage.persisted()`. Treat a `true` result as a helpful signal, not a guarantee.

### Storage Design: Flat Key-Value Model

The app keeps a simple, flat key-value model. Local, on your device only:

- **Auth & session state:** the Dropbox tokens from the auth flow above.
- **Recent files:** the most recently opened files, newest first, capped. A file is identified by its Dropbox id, so reopening a file moves it to the front instead of duplicating it, and a rename or move refreshes its single entry.
- **Recent searches:** the last few executed queries, newest first; repeating a query moves it to the front instead of duplicating it.
- **Small app state:** the last-session stamp and the user's settings.
- **Loaded files cache:** the full files (metadata + text) most recently loaded, keyed by file id and capped at twenty. The file view shows a cached copy immediately and refreshes it from Dropbox in the background, repainting only if something changed.

Even when a value holds structured JSON, the storage layer stays uniform: key in, value out, with explicit pruning when lists exceed their cap. `src/data/localstore.ts` owns every key and the JSON encoding, so the data modules go through it and never touch `localStorage` directly — renaming a key is a one-file change.

The value shapes live in `src/data/types/` as declaration files, imported with `import type` so they emit no runtime code.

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
