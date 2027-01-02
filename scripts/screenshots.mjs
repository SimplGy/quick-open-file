#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VIEWPORT = { width: 400, height: 850, deviceScaleFactor: 1 };
const DEV_URL = process.env.SCREENSHOT_URL ?? 'http://localhost:5173/';
const FALLBACK_DEV_URL = 'http://localhost:5178/';
const OUT_ROOT = join(ROOT, 'screenshots');

const NOW = Date.now();
const HOUR_MS = 3_600_000;
const day = (iso) => Date.parse(`${iso}T12:00:00Z`);

const FILES = {
  'id:thai': {
    id: 'id:thai',
    name: 'Recipe - Thai Green Curry.md',
    path: '/_vault/2. Areas (topics)/Recipes (Food)/Recipe - Thai Green Curry.md',
    modifiedAt: NOW - 2 * HOUR_MS,
  },
  'id:japanese': {
    id: 'id:japanese',
    name: 'Recipe - Japanese Style Curry.md',
    path: '/_vault/2. Areas (topics)/Recipes (Food)/Recipe - Japanese Style Curry.md',
    modifiedAt: day('2026-09-21'),
  },
  'id:meatloaf': {
    id: 'id:meatloaf',
    name: 'Recipe - Meatloaf.md',
    path: '/_vault/2. Areas (topics)/Recipes (Food)/Recipe - Meatloaf.md',
    modifiedAt: day('2026-11-26'),
  },
  'id:meatballs': {
    id: 'id:meatballs',
    name: 'Recipe - Meatballs.md',
    path: '/_vault/2. Areas (topics)/Recipes (Food)/Recipe - Meatballs.md',
    modifiedAt: day('2022-01-16'),
  },
  'id:shopping': {
    id: 'id:shopping',
    name: 'Shopping list.txt',
    path: '/_vault/Notes/Shopping list.txt',
    modifiedAt: day('2026-08-03'),
  },
};

const CONTENT = {
  'id:thai': [
    '# Thai Green Curry',
    '',
    '🍛 A quick weeknight curry that comes together in one pan.',
    '',
    '## Ingredients',
    '',
    '- 2 tbsp green curry paste',
    '- 1 can coconut milk',
    '- 300 g chicken or tofu',
    '- 1 handful basil',
    '',
    '## Steps',
    '',
    '1. Fry the paste until fragrant.',
    '2. Add the coconut milk and simmer.',
    '3. Stir in the protein and basil.',
    '',
    '> Ready in about 20 minutes.',
    '',
    'Adapted from [the original recipe](https://example.com/curry).',
  ].join('\n'),
  'id:japanese': ['# Japanese Style Curry', '', 'A boxed roux curry with carrots, potatoes and onions.'].join('\n'),
  'id:meatloaf': ['# Meatloaf', '', '🍖 Ground beef, onion, breadcrumbs and ketchup.'].join('\n'),
  'id:meatballs': ['# Meatballs', '', 'Serve with the tomato sauce and pasta.'].join('\n'),
  'id:shopping': ['Milk', 'Eggs', 'Coffee beans', 'Basil', 'Curry paste'].join('\n'),
};

const SEARCH = {
  meat: ['id:meatloaf', 'id:meatballs'],
};

const RECENT = ['id:thai', 'id:japanese', 'id:meatloaf', 'id:shopping'];

const FIXTURES = {
  signedOut: { tokens: false, recent: [] },
  appLoading: { account: 'hang', recent: RECENT },
  fresh: { recent: [], searches: [] },
  signedIn: { recent: RECENT, loaded: ['id:thai', 'id:meatloaf'] },
  brokenDownload: { recent: RECENT, fail: ['id:shopping'] },
};

const PAGE_DATA = {
  files: FILES,
  content: CONTENT,
  search: SEARCH,
  account: { name: { display_name: 'Eric' }, email: 'eric@example.com' },
  fixtures: FIXTURES,
};

const PRELUDE = `
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (selector, timeout = 6000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (document.querySelector(selector)) return;
    await wait(20);
  }
  throw new Error('timed out waiting for ' + selector);
};
const untilText = async (text, timeout = 6000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (document.body && document.body.textContent.includes(text)) return;
    await wait(20);
  }
  throw new Error('timed out waiting for text: ' + text);
};
`;

const searchSteps = (query, expectedText) => `
await until('.file-list-screen');
const input = document.querySelector('#search-input');
input.value = ${JSON.stringify(query)};
input.dispatchEvent(new Event('input', { bubbles: true }));
input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
await untilText(${JSON.stringify(expectedText)});
await wait(60);
`;

const openFileSteps = (rowLabel, expectedSelector) => `
await until('.file-row');
const row = [...document.querySelectorAll('.file-row')].find((candidate) => candidate.textContent.includes(${JSON.stringify(rowLabel)}));
if (!row) throw new Error('no row matching ${rowLabel}');
row.click();
await until(${JSON.stringify(expectedSelector)});
await wait(60);
`;

const swipeLeftSteps = (startX, endX) => `
await until('.file-row');
const row = document.querySelector('.file-row');
const send = (type, x) => {
  const touches = type === 'touchend' ? [] : [new Touch({ identifier: 1, target: row, clientX: x, clientY: 120 })];
  row.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches }));
};
send('touchstart', ${startX});
send('touchmove', ${endX});
send('touchend', ${endX});
await until('.file-row-item.open');
await wait(260);
`;

const SCREENS = [
  { name: 'app-loading', fixture: 'appLoading', steps: 'await wait(120);' },
  { name: 'signed-out', fixture: 'signedOut', steps: "await until('footer.signed-out');" },
  { name: 'welcome', fixture: 'fresh', steps: "await until('.file-section-empty');" },
  { name: 'recent', fixture: 'signedIn', steps: "await until('.file-row');" },
  { name: 'search', fixture: 'signedIn', steps: searchSteps('meat', 'Search results') },
  { name: 'search-empty', fixture: 'signedIn', steps: searchSteps('zzz', 'No results.') },
  {
    name: 'recent-delete',
    fixture: 'signedIn',
    steps: swipeLeftSteps(320, 240),
  },
  { name: 'file-view', fixture: 'signedIn', steps: openFileSteps('Thai Green Curry', '.markdown') },
  { name: 'file-view-text', fixture: 'signedIn', steps: openFileSteps('Shopping list', 'pre.file-text') },
  { name: 'file-view-error', fixture: 'brokenDownload', steps: openFileSteps('Shopping list', '.file-notice') },
  {
    name: 'options',
    fixture: 'signedIn',
    steps:
      "await until('.file-row'); document.querySelector('#options').click(); await until('.body'); const revision = document.querySelector('.version'); if (revision) { revision.textContent = ''; revision.style.width = '120px'; revision.style.height = '12px'; revision.style.background = '#000'; }",
  },
];

const PRESEED = `(() => {
  const data = ${JSON.stringify(PAGE_DATA)};
  const name = new URLSearchParams(location.search).get('shot') ?? 'signedOut';
  const fixture = data.fixtures[name] ?? data.fixtures.signedOut;
  const now = Date.now();
  const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const recent = (fixture.recent ?? []).map((id) => ({ ...data.files[id], lastUpdatedAt: now }));
  localStorage.removeItem('fast-open:dropbox-tokens');
  localStorage.removeItem('fast-open:last-session');
  localStorage.removeItem('fast-open:settings');
  save(
    'fast-open:loaded',
    Object.fromEntries(
      (fixture.loaded ?? []).map((id) => [id, { meta: { ...data.files[id], lastUpdatedAt: now }, text: data.content[id] ?? '' }]),
    ),
  );
  if (fixture.tokens !== false) {
    save('fast-open:dropbox-tokens', {
      accessToken: 'shot-access',
      refreshToken: 'shot-refresh',
      expiresAt: now + 3 * 3600_000,
    });
  }
  save('fast-open:opened', recent);
  save('fast-open:searches', fixture.searches ?? []);
  const respondJson = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const body = typeof init?.body === 'string' ? init.body : '';
    if (url.includes('users/get_current_account')) {
      if (fixture.account === 'hang') return new Promise(() => {});
      return respondJson(data.account);
    }
    if (url.includes('files/search_v2')) {
      const query = String(JSON.parse(body).query ?? '').trim().toLowerCase();
      const matches = (data.search[query] ?? []).map((id) => {
        const file = data.files[id];
        return {
          metadata: {
            metadata: {
              '.tag': 'file',
              id: file.id,
              name: file.name,
              path_display: file.path,
              client_modified: new Date(file.modifiedAt).toISOString(),
            },
          },
        };
      });
      return respondJson({ matches, has_more: false });
    }
    if (url.includes('files/download')) {
      const id = JSON.parse(init.headers['Dropbox-API-Arg']).path;
      if ((fixture.fail ?? []).includes(id)) return new Response('server error', { status: 500 });
      const file = data.files[id];
      if (!file) return new Response('not found', { status: 409 });
      const metadata = {
        id: file.id,
        name: file.name,
        path_display: file.path,
        client_modified: new Date(file.modifiedAt).toISOString(),
      };
      return new Response(data.content[id] ?? '', {
        status: 200,
        headers: { 'Dropbox-API-Result': JSON.stringify(metadata) },
      });
    }
    return realFetch(input, init);
  };
})();`;


const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function localDate(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function serverIsUp(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(800) });
    return response.ok;
  } catch {
    return false;
  }
}

function startViteServer() {
  return spawn(
    process.execPath,
    [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', '5178', '--strictPort', '--bypass-lock'],
    { cwd: ROOT, stdio: 'ignore' },
  );
}

async function startDevServer() {
  if (await serverIsUp(DEV_URL)) return { url: DEV_URL, child: undefined };
  const child = startViteServer();
  for (let attempt = 0; attempt < 150; attempt++) {
    if (await serverIsUp(FALLBACK_DEV_URL)) return { url: FALLBACK_DEV_URL, child };
    await sleep(100);
  }
  child.kill();
  throw new Error('dev server did not start');
}

const CHROME_CLOSE_GRACE_MS = 3000;
const DEVTOOLS_TIMEOUT_MS = 30_000;
const LAUNCH_ATTEMPTS = 3;

function waitForDevTools(child) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    let settled = false;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle(value);
    };
    const timer = setTimeout(
      () => finish(reject, new Error(`Chrome printed no DevTools URL in ${DEVTOOLS_TIMEOUT_MS} ms\n${buffer}`)),
      DEVTOOLS_TIMEOUT_MS,
    );
    const scan = (chunk) => {
      buffer += chunk;
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) finish(resolve, match[1]);
    };
    child.stdout.on('data', scan);
    child.stderr.on('data', scan);
    child.on('error', (error) => finish(reject, error));
    child.on('exit', (code, signal) =>
      finish(reject, new Error(`Chrome exited before printing a DevTools URL (code ${code}, signal ${signal})\n${buffer}`)),
    );
  });
}

async function stopChrome(child, profile) {
  const exited = new Promise((resolve) => child.once('exit', resolve));
  if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
  await Promise.race([exited, sleep(CHROME_CLOSE_GRACE_MS)]);
  rmSync(profile, { recursive: true, force: true });
}

async function launchChrome() {
  let lastError;
  for (let attempt = 1; attempt <= LAUNCH_ATTEMPTS; attempt++) {
    const profile = mkdtempSync(join(tmpdir(), 'qof-shots-'));
    const child = spawn(
      CHROME,
      ['--headless', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    try {
      const wsUrl = await waitForDevTools(child);
      return await connectChrome(wsUrl, child, profile);
    } catch (error) {
      lastError = error;
      await stopChrome(child, profile);
      if (attempt < LAUNCH_ATTEMPTS) {
        console.warn(`Chrome launch ${attempt}/${LAUNCH_ATTEMPTS} failed: ${String(error.message).split('\n')[0]} — retrying`);
      }
    }
  }
  throw lastError;
}

async function connectChrome(wsUrl, child, profile) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(`${message.error.message} (${message.error.code})`));
    else waiter.resolve(message.result);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: PRESEED }, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, mobile: true }, sessionId);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
  return {
    sessionId,
    send,
    async close() {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      send('Browser.close').catch(() => {});
      ws.close();
      const killTimer = setTimeout(() => child.kill('SIGKILL'), CHROME_CLOSE_GRACE_MS);
      await Promise.race([exited, sleep(CHROME_CLOSE_GRACE_MS * 2)]);
      clearTimeout(killTimer);
      if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

async function evaluate(chrome, expression) {
  const { exceptionDetails, result } = await chrome.send(
    'Runtime.evaluate',
    { expression, awaitPromise: true, returnByValue: true },
    chrome.sessionId,
  );
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function waitForPage(chrome, url) {
  const expectedSearch = new URL(url).search;
  for (let attempt = 0; attempt < 500; attempt++) {
    try {
      const state = JSON.parse(
        await evaluate(chrome, 'JSON.stringify({ ready: document.readyState, search: location.search })'),
      );
      if (state.ready === 'complete' && state.search === expectedSearch) return;
    } catch {}
    await sleep(20);
  }
  throw new Error(`page did not finish loading: ${url}`);
}

async function capture(chrome, baseUrl, screen, outDir) {
  const url = `${baseUrl}?shot=${encodeURIComponent(screen.fixture)}`;
  await chrome.send('Page.navigate', { url }, chrome.sessionId);
  await waitForPage(chrome, url);
  await evaluate(chrome, `(async () => { ${PRELUDE} ${screen.steps} })()`);
  await sleep(40);
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png' }, chrome.sessionId);
  writeFileSync(join(outDir, `${screen.name}.png`), Buffer.from(data, 'base64'));
}

const started = Date.now();
const outDir = join(OUT_ROOT, localDate(new Date()));
mkdirSync(outDir, { recursive: true });
const server = await startDevServer();
const serverReady = Date.now() - started;
let chrome;
try {
  chrome = await launchChrome();
  const chromeReady = Date.now() - started;
  for (const screen of SCREENS) {
    const shotStarted = Date.now();
    await capture(chrome, server.url, screen, outDir);
    console.log(`${localDate(new Date())}/${screen.name}.png ${Date.now() - shotStarted} ms`);
  }
  const total = Date.now() - started;
  console.log(`dev server ready ${serverReady} ms, chrome ready ${chromeReady} ms`);
  console.log(`${SCREENS.length} screenshots in ${outDir} — total ${total} ms`);
} finally {
  try {
    await chrome?.close();
  } finally {
    server.child?.kill();
  }
}

