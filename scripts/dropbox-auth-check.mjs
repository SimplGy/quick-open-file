#!/usr/bin/env node
// End-to-end Dropbox auth check against the real app in a real (headful) Chrome.
// It drives the app like a person would, pauses for a manual Dropbox sign-in,
// and then verifies the whole session contract:
//
//   1. clean slate -> footer shows "Not connected." + Connect enabled
//   2. click Connect -> authorize URL carries exactly the documented PKCE params
//   3. PAUSE -> you sign in to Dropbox and click Allow in the Chrome window
//   4. tokens saved, callback stripped, exchange + account calls are correct
//   5. the stored refresh token really renews (independent Node call)
//   6. reload -> still connected, no pointless refresh
//   7. expired access token -> silent refresh in the app, still connected
//   8. Disconnect clears the session (then the session is put back)
//
// Usage: node scripts/dropbox-auth-check.mjs [url] [options]
//   url                app URL to test (default http://localhost:5173/)
//   --timeout <sec>    how long to wait for the human sign-in (default 600)
//   --fresh            wipe the dedicated Chrome profile first (forces a real sign-in)
//   --keep-session     skip the Disconnect / restore steps
//
// Env: AUTH_CHECK_LOG (default /tmp/qof-auth-check.log)
//      AUTH_CHECK_PROFILE (default <tmpdir>/qof-auth-check-chrome)
//
// Zero dependencies, like scripts/shot.mjs and scripts/observe.mjs: it talks to
// Chrome over the DevTools protocol (CDP) with Node's built-in WebSocket.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const AUTHORIZE_ENDPOINT = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_ENDPOINT = 'https://api.dropboxapi.com/oauth2/token';
const ACCOUNT_ENDPOINT = 'https://api.dropboxapi.com/2/users/get_current_account';
/** The authorize parameters Dropbox documents for Authorization Code + PKCE + offline access. */
const AUTHORIZE_PARAMS = [
  'client_id',
  'code_challenge',
  'code_challenge_method',
  'redirect_uri',
  'response_type',
  'state',
  'token_access_type',
];

const REPO = fileURLToPath(new URL('..', import.meta.url));
const LOG = process.env.AUTH_CHECK_LOG ?? '/tmp/qof-auth-check.log';
const PROFILE = process.env.AUTH_CHECK_PROFILE ?? join(tmpdir(), 'qof-auth-check-chrome');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const opts = { url: 'http://localhost:5173/', timeout: 600, fresh: false, keepSession: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--timeout') {
      opts.timeout = Number(argv[++i]);
      if (!Number.isFinite(opts.timeout) || opts.timeout <= 0) throw new Error('--timeout needs a positive number of seconds');
    } else if (arg === '--fresh') opts.fresh = true;
    else if (arg === '--keep-session') opts.keepSession = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/dropbox-auth-check.mjs [url] [--timeout <sec>] [--fresh] [--keep-session]');
      process.exit(0);
    } else if (arg.startsWith('--')) throw new Error(`unknown option: ${arg}`);
    else opts.url = arg;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const APP_URL = new URL(opts.url).toString();
const APP_ORIGIN = new URL(APP_URL).origin;

/**
 * What gets logged: the app itself (documents + module loads on its origin), the
 * authorize round trip, and the Dropbox API. Dropbox's login page fires dozens
 * of telemetry calls, so everything else is kept out of the log.
 */
const APP_ORIGIN_RE = APP_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const INTERESTING = new RegExp(`dropboxapi\\.com|www\\.dropbox\\.com/oauth2/|${APP_ORIGIN_RE}`);

writeFileSync(LOG, '');
function log(...parts) {
  const line = `[${new Date().toISOString().slice(11, 23)}] ${parts.join(' ')}`;
  console.log(line);
  appendFileSync(LOG, `${line}\n`);
}

/** Thrown by check() on the first failed assertion so the run stops and reports it. */
class CheckFailed extends Error {}

const results = [];

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  const suffix = detail === undefined || detail === '' ? '' : ` — ${detail}`;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${suffix}`);
  if (!ok) throw new CheckFailed(name);
}

function note(message) {
  console.log(`      ${message}`);
}

/** DROPBOX_APP_KEY from the repo-root .env (it is a public key; the app key is never a secret). */
function envAppKey() {
  const path = join(REPO, '.env');
  if (!existsSync(path)) return undefined;
  const match = readFileSync(path, 'utf8').match(/^\s*DROPBOX_APP_KEY\s*=\s*(.*)$/m);
  const value = match ? match[1].trim().replace(/^["']|["']$/g, '') : '';
  return value || undefined;
}

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

// --- dev server + Chrome + CDP plumbing ---

let vite;
let child;
let ws;
let sessionId;
const pending = new Map();
let nextId = 0;

/** Every request the tab made, keyed by CDP requestId: { url, method, headers, postData, status, failed }. */
const requests = new Map();
const navigations = [];

async function launchChrome() {
  if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}`);
  if (opts.fresh) rmSync(PROFILE, { recursive: true, force: true });
  mkdirSync(PROFILE, { recursive: true });
  child = spawn(
    CHROME,
    [
      '--remote-debugging-port=0',
      `--user-data-dir=${PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=520,940',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`timeout waiting for DevTools\n${buf}`)), 15000);
    child.stderr.on('data', (chunk) => {
      buf += chunk;
      const match = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.on('exit', (code) => reject(new Error(`chrome exited (${code})\n${buf}`)));
  });

  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onclose = () => {
    for (const waiter of pending.values()) waiter.reject(new Error('DevTools connection closed'));
    pending.clear();
  };
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id !== undefined) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(`${message.error.message} (${message.error.code})`));
      else waiter.resolve(message.result);
      return;
    }
    onEvent(message.method, message.params ?? {});
  };

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
  await page('Page.enable');
  await page('Network.enable');
  await page('Runtime.enable');
  await page('Page.bringToFront').catch(() => {});
}

async function close() {
  try {
    await Promise.race([send('Browser.close'), sleep(2000)]);
  } catch {
    /* browser already gone */
  }
  try {
    ws?.close();
  } catch {
    /* ignore */
  }
  try {
    child?.kill();
  } catch {
    /* ignore */
  }
  try {
    vite?.kill();
  } catch {
    /* ignore */
  }
}

async function ensureDevServer() {
  if (await reachable(APP_URL)) return;
  const target = new URL(APP_URL);
  if (target.port !== '5173' || !['localhost', '127.0.0.1'].includes(target.hostname)) {
    throw new Error(`nothing is listening at ${APP_URL}`);
  }
  log('dev server not up; starting vite on 5173');
  vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { cwd: REPO, stdio: 'ignore' });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await reachable(APP_URL)) return;
    await sleep(500);
  }
  throw new Error(`dev server did not come up at ${APP_URL}`);
}

function send(method, params = {}, session) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
  });
}

const page = (method, params = {}) => send(method, params, sessionId);

function onEvent(method, params) {
  switch (method) {
    case 'Page.frameNavigated':
      if (!params.frame.parentId) navigations.push(params.frame.url);
      break;
    case 'Network.requestWillBeSent': {
      const { request, redirectResponse } = params;
      requests.set(params.requestId, {
        url: request.url,
        method: request.method,
        headers: request.headers ?? {},
        postData: request.postData ?? null,
        status: undefined,
      });
      if (redirectResponse && INTERESTING.test(request.url)) {
        log(`net ${redirectResponse.status} -> ${request.method} ${request.url.slice(0, 180)}`);
      }
      break;
    }
    case 'Network.responseReceived': {
      const record = requests.get(params.requestId);
      if (record) record.status = params.response.status;
      if (record && INTERESTING.test(params.response.url)) {
        log(`net ${params.response.status} ${record.method} ${params.response.url.slice(0, 180)}`);
      }
      break;
    }
    case 'Network.loadingFailed': {
      const record = requests.get(params.requestId);
      if (record) record.failed = params.errorText;
      break;
    }
    default:
      break;
  }
}

// --- page helpers ---

async function evaluate(expression) {
  const { result, exceptionDetails } = await page('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function waitForValue(expression, predicate, { timeout = 15000, interval = 150, what = expression } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await evaluate(expression);
      if (predicate(last)) return last;
    } catch {
      /* navigation in flight */
    }
    await sleep(interval);
  }
  throw new Error(`timed out waiting for ${what} (last value: ${JSON.stringify(last)})`);
}

const SNAPSHOT_EXPR = `JSON.stringify({
  href: location.href,
  origin: location.origin,
  search: location.search,
  status: document.querySelector('#status')?.textContent ?? null,
  connect: (() => {
    const button = document.querySelector('#connect');
    return button ? { hidden: button.hidden, disabled: button.hasAttribute('disabled') } : null;
  })(),
  localStorage: Object.fromEntries(Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)])),
  sessionStorage: Object.fromEntries(Object.keys(sessionStorage).map((key) => [key, sessionStorage.getItem(key)])),
})`;

async function snapshot() {
  return JSON.parse(await evaluate(SNAPSHOT_EXPR));
}

async function currentStatus() {
  return evaluate(`document.querySelector('#status')?.textContent ?? ''`).catch(() => '(unreadable)');
}

async function waitForStatus(pattern, timeout = 30000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await evaluate(`document.readyState === 'complete' ? (document.querySelector('#status')?.textContent ?? '') : ''`);
      if (last && last !== 'Loading…' && pattern.test(last)) return last;
    } catch {
      /* navigation in flight */
    }
    await sleep(200);
  }
  throw new Error(`timed out waiting for status ${pattern}; last status: ${JSON.stringify(last)}`);
}

async function reload() {
  const before = navigations.length;
  await page('Page.reload');
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && navigations.length === before) await sleep(100);
  await waitForValue('document.readyState', (value) => value === 'complete', { timeout: 15000, what: 'reload' });
  await sleep(250);
}

async function waitForRequest(predicate, timeout, what) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const record of requests.values()) if (predicate(record)) return record;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

function header(headers, name) {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() === wanted) return value;
  }
  return undefined;
}

// --- flow ---

/**
 * Step 3: the human pause. Polls the tab until it is back on the app origin,
 * printing a heartbeat (with page title/text, so a Dropbox error page is
 * readable from the terminal) so the run never looks hung.
 */
async function waitForHuman(startedAt) {
  const deadline = startedAt + opts.timeout * 1000;
  let lastBeat = 0;
  let errors = 0;
  let sawDropbox = false;
  while (Date.now() < deadline) {
    let here;
    try {
      here = JSON.parse(
        await evaluate(`JSON.stringify({
          origin: location.origin,
          href: location.href,
          title: document.title,
          text: (document.body?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 200),
        })`),
      );
      errors = 0;
    } catch (error) {
      if (++errors >= 20) throw new Error(`browser tab went away while waiting for sign-in (${error.message})`);
      await sleep(500);
      continue;
    }

    if (here.origin === APP_ORIGIN) {
      log(`returned to the app after ${Math.round((Date.now() - startedAt) / 1000)}s`);
      return;
    }
    if (!sawDropbox && here.href.startsWith('https://www.dropbox.com')) {
      sawDropbox = true;
      log(`on dropbox.com: ${here.title}`);
    }
    if (Date.now() - lastBeat > 20000) {
      lastBeat = Date.now();
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      log(`still waiting for sign-in (${elapsed}s) — ${here.href.slice(0, 90)} "${here.title}" — ${here.text}`);
    }
    await sleep(1000);
  }
  throw new Error(`timed out after ${opts.timeout}s waiting for the Dropbox sign-in to redirect back to ${APP_URL}`);
}

/** Step 2: click Connect and grab the PKCE material + the authorize URL it produced. */
async function startLogin() {
  // authorizeUrl() writes the verifier + state synchronously before its first await,
  // so they are readable in the same tick as the click.
  const stored = JSON.parse(
    await evaluate(`(() => {
      document.querySelector('#connect').click();
      return JSON.stringify({
        verifier: sessionStorage.getItem('dropbox:pkce_verifier'),
        state: sessionStorage.getItem('dropbox:oauth_state'),
      });
    })()`),
  );
  const authorize = await waitForRequest((record) => record.url.startsWith(AUTHORIZE_ENDPOINT), 15000, 'authorize request');
  await page('Page.bringToFront').catch(() => {});
  return { stored, authorizeUrl: authorize.url };
}

/** Steps 4-5: the exchange in the browser + an independent refresh + account call from Node. */
async function verifySession(clientId, tokens, statusText, stored) {
  const tokenPosts = [...requests.values()].filter((record) => record.url === TOKEN_ENDPOINT && record.method === 'POST');
  const exchange = tokenPosts.find((record) => record.status === 200);
  check(
    'token exchange POST /oauth2/token returned 200',
    tokenPosts.length === 1 && Boolean(exchange),
    tokenPosts.map((record) => record.status ?? 'no response').join(',') || 'no request seen',
  );
  const exchangeForm = new URLSearchParams(exchange.postData ?? '');
  check(
    'exchange sent grant_type=authorization_code + the verifier stored at Connect',
    exchangeForm.get('grant_type') === 'authorization_code' &&
      Boolean(exchangeForm.get('code')) &&
      exchangeForm.get('code_verifier') === stored.verifier &&
      exchangeForm.get('redirect_uri') === APP_URL &&
      exchangeForm.get('client_id') === clientId,
    [...exchangeForm.keys()].sort().join(','),
  );

  const accountCalls = [...requests.values()].filter((record) => record.url === ACCOUNT_ENDPOINT);
  const accountOk = accountCalls.filter((record) => record.status === 200);
  const bearer = header(accountOk[0]?.headers, 'authorization');
  check(
    'users/get_current_account returned 200 with the new bearer token',
    accountOk.length >= 1 && (bearer === undefined || bearer === `Bearer ${tokens.accessToken}`),
    accountOk.length ? (bearer === undefined ? 'authorization header not exposed by CDP' : 'Bearer matches stored accessToken') : 'no 200 response',
  );

  const refreshResponse = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refreshToken, client_id: clientId }).toString(),
  });
  const refreshBody = await refreshResponse.json().catch(() => ({}));
  check(
    'stored refresh token is valid: grant_type=refresh_token returns 200',
    refreshResponse.status === 200 && typeof refreshBody.access_token === 'string',
    `HTTP ${refreshResponse.status}, expires_in=${refreshBody.expires_in ?? '?'}`,
  );

  const accountResponse = await fetch(ACCOUNT_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${refreshBody.access_token}`, 'Content-Type': 'application/json' },
    body: 'null',
  });
  const account = await accountResponse.json().catch(() => ({}));
  check(
    'refreshed access token works: users/get_current_account returns 200',
    accountResponse.status === 200,
    accountResponse.status === 200 ? `${account.name?.display_name} <${account.email}>` : JSON.stringify(account).slice(0, 200),
  );
  check(
    'Dropbox account matches what the footer displays',
    statusText === `Connected as ${account.name?.display_name}`,
    statusText,
  );
}

async function run() {
  log(`dropbox auth check: ${APP_URL} (profile ${PROFILE})`);
  await ensureDevServer();
  await launchChrome();

  // 1. Clean slate: the app must start signed out.
  await page('Page.navigate', { url: APP_URL });
  await waitForValue('document.readyState', (value) => value === 'complete', { timeout: 15000, what: 'first load' });
  await waitForStatus(/not connected|dropbox_app_key/i, 15000).catch(() => {});
  await evaluate('localStorage.clear(); sessionStorage.clear(); true');
  await reload();
  await waitForStatus(/not connected|dropbox_app_key/i, 15000).catch(() => {});
  const start = await snapshot();
  check('DROPBOX_APP_KEY is configured', !/set dropbox_app_key/i.test(start.status ?? ''), start.status ?? '');
  check(
    'starts signed out with no stored session',
    start.status === 'Not connected.' && start.localStorage['fast-open:dropbox-tokens'] === undefined,
    start.status ?? '',
  );
  check(
    'Connect button is offered',
    start.connect !== null && !start.connect.hidden && !start.connect.disabled,
    JSON.stringify(start.connect),
  );

  // 2. Click Connect and verify the authorize request it produced.
  const { stored, authorizeUrl } = await startLogin();
  const authorize = new URL(authorizeUrl);
  const params = authorize.searchParams;
  const keys = [...params.keys()].sort();
  check(
    'navigates to the Dropbox authorize endpoint',
    authorize.origin + authorize.pathname === AUTHORIZE_ENDPOINT,
    authorize.origin + authorize.pathname,
  );
  check(
    'authorize query carries exactly the documented parameters',
    keys.join(',') === AUTHORIZE_PARAMS.join(','),
    keys.join(','),
  );
  check('response_type=code', params.get('response_type') === 'code', params.get('response_type') ?? '');
  check(
    'token_access_type=offline (asks for a refresh token)',
    params.get('token_access_type') === 'offline',
    params.get('token_access_type') ?? '',
  );
  check('redirect_uri is this app URL', params.get('redirect_uri') === APP_URL, params.get('redirect_uri') ?? '');
  const appKeyFromEnv = envAppKey();
  if (appKeyFromEnv) {
    check('client_id is the DROPBOX_APP_KEY from .env', params.get('client_id') === appKeyFromEnv);
  } else {
    note('no DROPBOX_APP_KEY in .env; client_id not compared');
  }
  check('state in the URL matches the one in sessionStorage', Boolean(stored.state) && params.get('state') === stored.state);
  check(
    'pkce verifier stashed in sessionStorage (43-128 chars of [A-Za-z0-9-._~])',
    /^[A-Za-z0-9\-._~]{43,128}$/.test(stored.verifier ?? ''),
    `${(stored.verifier ?? '').length} chars`,
  );
  const expectedChallenge = createHash('sha256').update(stored.verifier ?? '').digest('base64url');
  check(
    'code_challenge_method=S256 with code_challenge = base64url(SHA-256(verifier))',
    params.get('code_challenge_method') === 'S256' && params.get('code_challenge') === expectedChallenge,
  );

  // 3. Human pause: sign in to Dropbox in the Chrome window.
  console.log('');
  console.log('  ──────────────────────────────────────────────────────────────────────────');
  console.log('  Sign in to Dropbox in the Chrome window that just opened, then click Allow.');
  console.log('  This script resumes by itself when Dropbox redirects back to the app.');
  console.log(`  Ctrl+C here aborts; waiting up to ${opts.timeout}s...`);
  console.log('  ──────────────────────────────────────────────────────────────────────────');
  note(`authorize URL: ${authorizeUrl}`);
  const pauseStart = Date.now();
  await waitForHuman(pauseStart);

  // 4. The callback must have completed the login in the real browser.
  let statusText;
  try {
    statusText = await waitForStatus(/^Connected as /, 60000);
  } catch {
    statusText = await currentStatus();
  }
  check('login round trip completes: footer shows "Connected as <Name>"', /^Connected as .+$/.test(statusText), statusText);

  const connected = await snapshot();
  const tokens = JSON.parse(connected.localStorage['fast-open:dropbox-tokens'] ?? 'null');
  check(
    'fast-open:dropbox-tokens saved with accessToken + refreshToken + expiresAt',
    Boolean(tokens?.accessToken) && Boolean(tokens?.refreshToken) && Number.isFinite(tokens?.expiresAt),
    tokens ? Object.keys(tokens).join(',') : 'missing',
  );
  const secondsLeft = Math.round((tokens.expiresAt - Date.now()) / 1000);
  check('expiresAt lands ~4h out (expires_in=14400 handled)', Math.abs(secondsLeft - 14400) <= 120, `${secondsLeft}s from now`);
  check('callback query string stripped from the URL', connected.search === '' && connected.href === APP_URL, connected.href);
  check(
    'transient PKCE keys removed from sessionStorage',
    !('dropbox:pkce_verifier' in connected.sessionStorage) && !('dropbox:oauth_state' in connected.sessionStorage),
    Object.keys(connected.sessionStorage).join(',') || 'empty',
  );

  // 5. Exchange + account call in the browser, then an independent refresh from Node.
  await verifySession(params.get('client_id'), tokens, statusText, stored);

  // 6. Reload: the session is durable, and a fresh access token is not refreshed again.
  await reload();
  const afterReloadStatus = await waitForStatus(/^Connected as /, 30000).catch(currentStatus);
  const afterReload = await snapshot();
  const tokensAfterReload = JSON.parse(afterReload.localStorage['fast-open:dropbox-tokens'] ?? 'null');
  check(
    'session survives a reload (still connected, same tokens)',
    afterReloadStatus === statusText && tokensAfterReload?.accessToken === tokens.accessToken,
    afterReloadStatus,
  );
  const tokenPostsAfterReload = [...requests.values()].filter((record) => record.url === TOKEN_ENDPOINT);
  check(
    'no pointless refresh on reload while the access token is fresh',
    tokenPostsAfterReload.length === 1,
    `${tokenPostsAfterReload.length} token request(s) so far`,
  );

  // 7. Silent refresh: age the stored access token, reload, expect a refresh + still connected.
  await evaluate(`(() => {
    const tokens = JSON.parse(localStorage.getItem('fast-open:dropbox-tokens'));
    tokens.expiresAt = Date.now() - 1000;
    localStorage.setItem('fast-open:dropbox-tokens', JSON.stringify(tokens));
    return true;
  })()`);
  await reload();
  const afterRefreshStatus = await waitForStatus(/^Connected as /, 30000).catch(currentStatus);
  const refreshed = await snapshot();
  const tokensAfterRefresh = JSON.parse(refreshed.localStorage['fast-open:dropbox-tokens'] ?? 'null');
  check(
    'expired access token is refreshed silently on startup and the UI stays connected',
    afterRefreshStatus === statusText &&
      tokensAfterRefresh?.accessToken !== tokens.accessToken &&
      tokensAfterRefresh?.refreshToken === tokens.refreshToken &&
      tokensAfterRefresh?.expiresAt > Date.now() + 3 * 3600_000,
    afterRefreshStatus,
  );
  const inAppRefresh = [...requests.values()].find((record) => {
    if (record.url !== TOKEN_ENDPOINT || record.method !== 'POST') return false;
    return new URLSearchParams(record.postData ?? '').get('grant_type') === 'refresh_token';
  });
  check(
    'in-app refresh POSTed grant_type=refresh_token with the stored refresh token',
    Boolean(inAppRefresh) && inAppRefresh.status === 200 &&
      new URLSearchParams(inAppRefresh.postData ?? '').get('refresh_token') === tokens.refreshToken,
    inAppRefresh ? `HTTP ${inAppRefresh.status}` : 'no refresh request seen',
  );

  // 8. Disconnect clears the session (then put the session back).
  if (opts.keepSession) {
    note('--keep-session: skipping the Disconnect check');
    return;
  }
  await evaluate(`document.querySelector('#disconnect').click(); true`);
  const signedOut = await snapshot();
  check(
    'Disconnect removes fast-open:dropbox-tokens and offers Connect again',
    signedOut.localStorage['fast-open:dropbox-tokens'] === undefined &&
      /not connected/i.test(signedOut.status ?? '') &&
      signedOut.connect?.hidden === false,
    signedOut.status ?? '',
  );
  await reload();
  await waitForStatus(/not connected/i, 15000).catch(() => {});
  const stillSignedOut = await snapshot();
  check(
    'signed-out state persists across a reload',
    stillSignedOut.localStorage['fast-open:dropbox-tokens'] === undefined && /not connected/i.test(stillSignedOut.status ?? ''),
    stillSignedOut.status ?? '',
  );
  await evaluate(`localStorage.setItem('fast-open:dropbox-tokens', ${JSON.stringify(JSON.stringify(tokensAfterRefresh))}); true`);
  await reload();
  const restored = await waitForStatus(/^Connected as /, 30000).catch(currentStatus);
  check('session restored after the Disconnect check', restored === statusText, restored);
}

/** On failure: dump what the page and the network look like, with tokens redacted. */
async function diagnose() {
  try {
    const snap = await snapshot();
    if (snap.origin === APP_ORIGIN) {
      log(
        'PAGE',
        JSON.stringify({
          href: snap.href,
          status: snap.status,
          localStorage: Object.keys(snap.localStorage),
          sessionStorage: Object.keys(snap.sessionStorage),
        }),
      );
    } else {
      log('PAGE', JSON.stringify({ href: snap.href, status: snap.status }));
    }
  } catch (error) {
    log('PAGE', `unavailable (${error.message})`);
  }
  for (const record of requests.values()) {
    if (!INTERESTING.test(record.url)) continue;
    let body = '';
    if (record.postData && record.url === TOKEN_ENDPOINT) {
      const form = new URLSearchParams(record.postData);
      body = ` grant_type=${form.get('grant_type')} (${[...form.keys()].join(',')})`;
    }
    log('NET', `${record.method} ${record.url.slice(0, 160)} -> ${record.status ?? (record.failed ? `FAILED ${record.failed}` : 'no response')}${body}`);
  }
  log(`full log: ${LOG}`);
}

process.on('SIGINT', () => {
  void close().finally(() => process.exit(130));
});

let failure;
try {
  await run();
} catch (error) {
  failure = error;
  const kind = error instanceof CheckFailed ? `check failed: ${error.message}` : `error: ${error.message}`;
  console.error(`\n${kind}`);
  await diagnose();
} finally {
  await close();
}

const failed = results.filter((result) => !result.ok);
const passed = results.length - failed.length;
console.log('');
console.log('─'.repeat(78));
console.log(`Dropbox auth check: ${passed}/${results.length} checks passed${failed.length || failure ? ' — FAILED' : ' — OK'}`);
for (const result of failed) console.log(`  FAIL  ${result.name} — ${result.detail ?? ''}`);
if (failure && !(failure instanceof CheckFailed)) console.log(`  ERROR ${failure.message}`);
console.log(`log: ${LOG}`);
process.exitCode = failed.length || failure ? 1 : 0;

