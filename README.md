# Project Name

A personal, local-first web/iOS app designed to simply open a text file (Dropbox storage focused),

Because it's a PWA, a key challenge and goal is durable storage for user data and sessions.

## Overview

- **Platform target:** iOS (Home Screen-installed PWA)
- **Primary stack:** JavaScript/TypeScript, static frontend build

## Home screen icon (PWA metadata)

The metadata lives in `src/index.html` plus a web app manifest at `src/public/manifest.webmanifest`:

- **Manifest** — `name` `Quick Open File` / `short_name` `Quick Open` (the label iOS and Android put under the icon), `start_url`/`scope` `"."` and `id` `"./"` (all resolved relative to the manifest, so the GitHub Pages sub-path `/quick-open-file/` works), `display: "standalone"`, `background_color` `#ffffff` (the white `body` while the app launches) and `theme_color` `#0162f8` (the blue of the icon artwork; the same value is in `<meta name="theme-color">`).
- **Icons** (`src/public/icons/`, all downscaled from the `assets/quick-doc.png` master, 1254x1254):

  | File | Size | Used for |
  |---|---|---|
  | `icon-192.png` | 192x192 | manifest `purpose: "any"` — Chrome's installability minimum |
  | `icon-512.png` | 512x512 | manifest `purpose: "any"` — install / launch splash |
  | `icon-maskable-512.png` | 512x512 | manifest `purpose: "maskable"` — the artwork shrunk into the inner 80% safe zone with the border filled by extending the outer pixels, so Android's circle/squircle crop never cuts into the document |
  | `apple-touch-icon.png` | 180x180 | `<link rel="apple-touch-icon">` — the iOS home screen icon |
  | `favicon-32.png` | 32x32 | `<link rel="icon">` — browser tab |

- Also in the head: `mobile-web-app-capable` / `apple-mobile-web-app-capable` (launch without browser chrome) and `apple-mobile-web-app-title` (`Quick Open`).

`npm run icons` (`scripts/gen-icons.mjs`) regenerates the whole set from the master: zero dependencies (a small PNG decoder/resampler/encoder on Node's `zlib`, area-average downscale, plus the maskable padding). Replace `assets/quick-doc.png` with new artwork and re-run it if the icon changes; the PNGs are committed, so `npm run build` does not run it.

**How they reach `dist/`:** Vite's root here is `src/`, so `src/public/` is Vite's `publicDir` and everything in it is copied to the build output unchanged (`dist/manifest.webmanifest`, `dist/icons/…`) — no bundling config beyond the existing `outDir: '../dist'`. In `src/index.html` the paths are written root-absolute (`/manifest.webmanifest`, `/icons/…`); because `base` is `'./'`, Vite rewrites them to relative (`./manifest.webmanifest`, `./icons/…`) in the build, which keeps them working under the `/quick-open-file/` sub-path. Paths inside the manifest (`icons/icon-192.png`) are relative to the manifest file itself.

## Major app screens

There are three screens: the signed-out splash, the file view, and the file list. Everything auth-related that is not the connected state is a variant of screen 1. Each screen has its own module in `src/ui/screens/`, and `src/ui/main.ts` is the controller that decides which one is on screen.

| # | Screen | Module | Purpose | Status |
|---|---|---|---|---|
| 1 | Not logged in (splash) | `src/ui/screens/signed-out.ts` | Exactly one thing to do: connect Dropbox | built |
| 2 | Main file view | `src/ui/screens/file-view.ts` | Read the text file you picked | skeleton (empty state + file text rendering); file loading not implemented yet |
| 3 | File list | `src/ui/screens/file-list.ts` | Search results (while searching) over recently opened files | search + recents sections wired; opening a file body not implemented yet |

### 1. Not logged in (splash screen)

Shown whenever there is no `fast-open:dropbox-tokens` session — the `signed-out`, `no-app-key` and `error` forms of `resolveConnection()`.

- The footer becomes the whole screen (`signed-out` on `<footer>`): dark blue, content centered vertically and horizontally.
- One line of copy (`Not connected.`, an auth error message, or `Set DROPBOX_APP_KEY in .env to enable Dropbox.`) above one big white **Connect Dropbox** button; the button is disabled when the app key is missing.
- No search bar, no status bar, no main content: the Connect button is the only thing on screen, because it is the only thing the user can do.
- Tapping **Connect Dropbox** writes the PKCE state and leaves for `https://www.dropbox.com/oauth2/authorize` (see the auth flow above).

### 2. Main file view

Shown once you have picked a file to view (from the file list, or from a search that matched exactly one file).

- **Main area:** a full-screen reading view — the footer (search bar + status line) is hidden while a file is open, and comes back when it is closed. A sticky header bar holds the file name (without extension, no path) and a close button in the top right, then the text contents of the picked file, full width, scrolling inside the file view (`article.file-view`) underneath the pinned header. Tapping a row in the file list calls `downloadFile(file)` — `files/download` on the content host with `Dropbox-API-Arg: {"path": "id:…"}`, i.e. by Dropbox id, so renames/moves don't matter — and shows what it returns: `showFileView({ file, notice: 'Loading…', onClose })` first, then `showFileView({ file, text, onClose })`. A failed download shows `Could not load the file: …` as the notice instead. The close button calls `onClose`, which takes you back to the file list (search results stay active if a search was open) and shows the footer again. With no file open the screen shows the `No file open.` empty state. The footer is hidden by `main.ts` toggling a `viewing-file` class on `<footer>` (`display: none`) when a file opens and removing it in `showFiles()`/`showSplash()`.
- **Persistent bottom stack** (always visible on the list screen while signed in — the footer is the last row of the `100dvh` column, sitting below the scrolling screens area rather than `position: fixed`; hidden while a file is open in the full-screen file view):
  1. **Search bar** — a `<search>` landmark with one big input (`placeholder="Search"`), `autocomplete="off"`, `autocorrect="off"`, `autocapitalize="off"`, `spellcheck="false"`. No suggestions and no corrections: the query can be anything the user types. Submitting it (Enter) records the query in the recent searches (`fast-open:searches`), asks Dropbox `files/search_v2` for **filename matches only** (`options: { filename_only: true, max_results: 10 }`, `src/data/dropbox/search.ts`), and shows the matches in the file list's "🔍 Search results" section (`searchFiles()` returns `{ files, raw }`; both are still logged to the console). Submitting an empty query clears the active search — and so does emptying the field any other way (the native × clear button or deleting the text), since an empty search box means no search.
  2. **Status line** — one tiny muted line, left-aligned: `Connected as <Name> (Disconnect)`, with `Disconnect` styled as an underlined link. `#status` holds just the name text; the parentheses are CSS around the link button.
- **Disconnect** in the status line clears the session and returns to screen 1.

### 3. File list

The signed-in home screen shows one section — the search results while a search is active, the recent files otherwise.

- **"🔍 Search results" (only while a search is active):** shown after a query is submitted; recent files are not shown at all while searching. Tapping a row opens that file in the file view (screen 2). A search with zero matches shows `No results.` under the heading.
- **"🕘 Recent files" (only when there is no active search):** the recently opened files, newest first — a stack of the last `MAX_RECENT_FILES` (30) opened files in `localStorage` under `fast-open:opened` (`src/data/recent-files.ts`; the Dropbox file id is the identity, so reopening a file moves it to the front instead of duplicating it). The whole section is left out when there are no recent files (a fresh install before any file has been opened) — so on that first run the screen is empty.
- **Rows:** one tappable button per file — the file name **without its extension** as the bold title (`Recipe - Thai Green Curry`), the full path in small muted text underneath, file name and extension included (`/_vault/…/Recipe - Thai Green Curry.md`), and a third small muted line `Modified: <time>`. That time is relative for anything modified in the last 7 days — `3 hours, 12 minutes ago` under 24 hours, `2 days, 3 hours ago` from 24 hours up to 7 days (`relativeTime()` in `src/utils/time.ts`, tested by the co-located `src/utils/time.test.ts`) — and a locale-formatted date beyond that (`formatDate()` in `src/utils/format.ts`, e.g. `Modified: 12/20/2026` in en-US). The line only appears when Dropbox sent a `client_modified` (`FileRef.modifiedAt`). A file with no `path` falls back to its full name in the subtitle. Match highlighting is a later refinement.
- The search bar and status line stay pinned in the footer, so the query can be edited without leaving the screen; submitting an empty query — or emptying the field with the native × clear button or by deleting the text — clears the active search, so the recent-files section comes back.
- **Scrolling:** `body` is a `100dvh` flex column that never scrolls itself; `<main id="screen">` takes the space above the footer and doesn't scroll either — each screen's own element (`.file-section` for the list, `.file-view` for a file) is its own scroll container. Because every render creates a fresh element and replaces the old one, new content always starts scrolled to the top (a newly submitted search shows the top of its results) with no scrolling code.
- `showFileList({ search, recent, onPick })`: `search` is the active query's `FileRef[]` or `null` (show recent files instead), `recent` is the recent-files stack (ignored while searching, omitted when empty), `onPick(file)` fires on tap. Entries are `FileRef`s (`src/data/types/file.d.ts`): Dropbox file `id`, pretty `name`, optional `path`, optional `modifiedAt` (content modification time from Dropbox's `client_modified`, integer epoch ms) and `lastUpdatedAt` (integer epoch ms of the last server check — `0` means never checked).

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
| **E. Connected — valid key** | present, more than 5 min left on access token | `Connected as <Name> (Disconnect)` — one tiny line in the status bar, Disconnect styled as a link | token used as-is; later → F |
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
    ValidKey --> NoSession: user clicks Disconnect
    StaleKey --> NoSession: user clicks Disconnect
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

### On every app start / resume (`resolveConnection()`, driven by `render()`)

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
    Q4 -->|yes| OUT2["show 'Connected as Name (Disconnect)' + search bar"]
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

### What happens in each state (code path)

- **A / B** — `render()` → `resolveConnection()`: `completeLogin()` returns `false` (no `code` in URL), then `isConnected()` is false → `{ status: 'no-app-key' | 'signed-out' }` → `showSignedOut(...)`.
- **C** — the Connect click handler calls `authorizeUrl()`, which writes `dropbox:pkce_verifier` + `dropbox:oauth_state` to `sessionStorage` and navigates to Dropbox with `location.assign(...)`. (Dropbox's docs require this page to be opened in the system browser, never a web-view — relevant for users who sign in to Dropbox with their Google account.)
- **D** — on the return load, `render()` → `completeLogin()`: reads `code`/`state`, deletes the transient keys and **strips the query string with `history.replaceState` up front** (the callback URL is one-shot), validates `state`, POSTs the code + `code_verifier` to `/oauth2/token`, then `saveTokens(...)` (refuses if no `refresh_token` came back).
- **E** — `resolveConnection()` → `getCurrentAccount()` → `rpc()` → `getAccessToken()` returns the stored access token unchanged; result `{ status: 'connected', account }`.
- **F** — `getAccessToken()` sees `now ≥ expiresAt − 5 min` (or an empty stored refresh token, which is treated as revoked) → `refresh()` → POST `grant_type=refresh_token` → `saveTokens(...)` (keeps the old refresh token unless Dropbox returns a new one) → request proceeds.
- **G** — `rpc()` gets a 401 whose body names `expired_access_token` / `invalid_access_token` → `getAccessToken(true)` forces one refresh → the same request is retried once. Any other 401 (e.g. `missing_scope`) is thrown as an error without touching tokens.
- **H** — a refresh returns `400 invalid_grant` → `AuthRevokedError` → `getAccessToken()` calls `disconnect()` (deletes `fast-open:dropbox-tokens`) → UI shows `Dropbox access was revoked; connect again.` + Connect.

### Notes / quirks

- **Old tokens are never deleted by the login round trip.** A failed callback (`error=`, state mismatch, rejected code) leaves `fast-open:dropbox-tokens` exactly as it was; it only surfaces an error message.
- **Tokens are deleted in exactly two places:** the Disconnect button, and `getAccessToken()` when Dropbox rejects a refresh with `400 invalid_grant` (or the stored refresh token is empty). A network failure during refresh does not clear tokens.
- **The callback URL is one-shot.** `completeLogin()` strips `?code`/`?error` from the URL and deletes the `sessionStorage` verifier + state *before* any network call, so a failed or repeated `render()` cannot re-process the same code.
- **`render()` runs on startup and on every `visibilitychange` → visible.** `completeLogin()` is single-flight and `render()` is serialized, so overlapping startup + visibility triggers share one exchange instead of racing.
- **Only 401s whose body names `expired_access_token` / `invalid_access_token` trigger a forced refresh + retry.** Other 401s (e.g. `missing_scope`) fail fast without refreshing.
- **A session is never saved without a refresh token.** If the code-exchange response lacks `refresh_token`, login fails with an error instead of storing an unrefreshable session (a previously stored empty-refresh-token session is treated as revoked).

### Testing the auth flow

`npm test` runs Vitest headlessly in a plain Node environment — no DOM, no browser: tests call the exported functions (`authorizeUrl`, `completeLogin`, `getAccessToken`, `rpc`, `resolveConnection`, `disconnect`) and assert returned values. `src/ui/main.ts` is only a thin mapper from `ConnectionState` onto elements.

Tests that are coupled to one source file are **co-located**: they sit next to it as `<file>.test.ts` (Vitest picks up `src/**/*.test.ts` and `tests/**/*.test.ts`). Shared fixtures stay in `tests/mocks/`; `tests/` itself is for tests that are not tied to a single file (for example whole-app UI flows).

- `tests/mocks/dropbox.ts` — every mocked Dropbox response: token endpoint 200s (authorization_code with/without `refresh_token`, refresh with/without rotation), 400s (`invalid_grant` code / refresh, `invalid_request`, `invalid_client`), redirect errors (`access_denied`, `invalid_request`), API 200 (`users/get_current_account`), API 401s (`expired_access_token`, `invalid_access_token`, `missing_scope`), 500s, network failure, plus a fetch recorder capturing URL, bearer header and form params.
- `tests/mocks/globals.ts` — fake `location` / `history` and in-memory `localStorage` / `sessionStorage` globals, so URL handling and storage are asserted as values.
- `src/data/dropbox/auth.test.ts` — `authorizeUrl()`, every `completeLogin()` outcome, and `getAccessToken()` / refresh outcomes.
- `src/data/dropbox/api.test.ts` — `rpc()` / `get_current_account` outcomes, and `downloadFile()` (`files/download` on the content host: `Dropbox-API-Arg` with the file id, text response, 401 refresh-retry, error statuses).
- `src/data/dropbox/search.test.ts` — `searchFiles()`: the `files/search_v2` request (query + `filename_only`), match → `FileRef` mapping (folders/deleted skipped, optional path, `client_modified` → `modifiedAt` epoch ms, fresh `lastUpdatedAt`), the raw response handed back alongside the files, empty query, paging (`has_more` ignored for now), API errors, 401 refresh-retry.
- `src/data/dropbox/connection.test.ts` — the A–H states via `resolveConnection()`, including a full `authorizeUrl()` → callback → connected run.
The request-level tests assert the documented contract exactly: authorize URL carries only the documented parameters (`client_id`, `response_type=code`, `redirect_uri`, `state`, `code_challenge`, `code_challenge_method=S256`, `token_access_type=offline`) with a spec-shaped verifier (43–128 chars of `[A-Za-z0-9-._~]`); token exchange is a form-encoded `POST https://api.dropboxapi.com/oauth2/token` with exactly `code`, `grant_type=authorization_code`, `client_id`, `redirect_uri`, `code_verifier`; refresh is the same endpoint with exactly `grant_type=refresh_token`, `refresh_token`, `client_id`.

### Real-browser auth check (manual Dropbox login)

`npm run auth:check` (`scripts/dropbox-auth-check.mjs`) is the repeatable end-to-end check against the *real* Dropbox service: it drives a real (headful) Chrome window over the DevTools protocol — the same zero-dependency approach as `scripts/shot.mjs` — and pauses for you to sign in.

1. Open your dev server (`npm run dev`); the script starts Vite on 5173 itself if nothing is listening there.
2. Run `npm run auth:check` (options: `npm run auth:check -- <url>`, `--timeout <sec>` default 600, `--fresh` to wipe the dedicated Chrome profile, `--keep-session` to skip the Disconnect steps). Chrome launches with its own profile at `<tmpdir>/qof-auth-check-chrome`, so the Dropbox login cookie survives between runs.
3. The script clears app storage, checks the signed-out UI, clicks **Connect**, and verifies the authorize URL (params, `state`, `code_challenge` recomputed from the verifier with `node:crypto`).
4. It then **pauses**: sign in to Dropbox in the Chrome window and click **Allow**. It prints a heartbeat every 20s (with the page title/text, so a Dropbox error page is visible from the terminal) and resumes by itself when Dropbox redirects back.
5. On return it verifies, in the browser: footer shows `Connected as …`, `fast-open:dropbox-tokens` shape, `expiresAt ≈ now + 14400s`, callback query stripped, PKCE keys removed, exchange POST body (`grant_type=authorization_code`, `code_verifier` matches the browser's), and the `users/get_current_account` bearer call.
6. Independently from Node: `grant_type=refresh_token` with the stored refresh token returns 200, and the refreshed access token calls `users/get_current_account` for the same account the footer shows.
7. Reload → still connected with no extra token request; then the stored `expiresAt` is aged and the page reloaded → the silent refresh keeps it connected and keeps the refresh token.
8. **Disconnect** → `fast-open:dropbox-tokens` gone and it stays gone after a reload → then the session is restored so the app is left connected.

Exit code is 0 only when every check passed; the full run log is written to `/tmp/qof-auth-check.log` (`AUTH_CHECK_LOG`), including a page + network dump on failure.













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
- **Recent searches:** `fast-open:searches` — the last `MAX_SEARCH_HISTORY` (30) executed queries, newest first, JSON array of strings. Capped/evicted on every push (`src/data/search-history.ts`, tested by the co-located `src/data/search-history.test.ts`); a repeated query moves to the front instead of duplicating.
- **Recent files:** `fast-open:opened` — the last `MAX_RECENT_FILES` (30) opened files, newest first, JSON array of `{ id, name, path?, modifiedAt?, lastUpdatedAt }` (a `FileRef` from `src/data/types/file.d.ts`: Dropbox file id, pretty file name, optional display path, optional content modification time from Dropbox's `client_modified`, and the epoch-ms timestamp of the last server check). Capped/evicted on every open (`src/data/recent-files.ts`, tested by the co-located `src/data/recent-files.test.ts`); the Dropbox `id` is the identity, so reopening a file moves it to the front instead of duplicating it, and a rename or move refreshes the single entry's name, path and `modifiedAt`. Entries without a valid integer `lastUpdatedAt` are dropped on read; an invalid `modifiedAt` is left out of the entry rather than rejecting it. This is what the file list shows when there is no search.
- **Recent file contents cache:** Keyed directly by file ID (e.g., `file:<id>:content`), capped to a small working set such as the 2 most recently opened files.

Even when a value holds structured JSON (like a recency list or cached file entry), the storage layer itself stays uniform: key in, value out, with explicit pruning when lists exceed their cap.

Every key and the JSON encoding live in one file: `src/data/localstore.ts` (the persistence service, tested by the co-located `src/data/localstore.test.ts`). It exposes `STORAGE_KEYS` plus `getItem(key)` / `setItem(key, value)` / `removeItem(key)` addressed by logical name (`'searchHistory'`, `'openedFiles'`, `'dropboxTokens'`); the data modules (`search-history.ts`, `recent-files.ts`, `dropbox/auth.ts`) and their tests go through it and never touch `localStorage` directly, so renaming a key is a one-file change.

The shapes of those values live in `src/data/types/` as declaration files: `file.d.ts` (`FileRef` — Dropbox `id`, pretty `name`, optional `path`, optional `modifiedAt` from `client_modified`, `lastUpdatedAt` in epoch ms), `search.d.ts` (`SearchFilesResult` — mapped `files` plus Dropbox's `raw` response) and `dropbox.d.ts` (`Account`, `TokenSet`, `ConnectionState`). Every consumer pulls them in with `import type`, so the type files emit no runtime code.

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
