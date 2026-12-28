#!/usr/bin/env node
// Attach to a Chrome started with --remote-debugging-port=9222 and write a live
// log of: top-level navigations, document + dropbox network requests/redirects,
// console output, page exceptions, and localStorage/sessionStorage snapshots.
// Usage: node scripts/observe.mjs   (CDP_PORT / OBSERVE_LOG env vars optional)
import { appendFileSync } from 'node:fs';

const PORT = process.env.CDP_PORT ?? '9222';
const OUT = process.env.OBSERVE_LOG ?? '/tmp/qof-observe.log';
const HOST = `http://127.0.0.1:${PORT}`;
const INTERESTING = /dropboxapi\.com|dropbox\.com|localhost:5173|simple\.gy/;

function log(...parts) {
  const line = `[${new Date().toISOString().slice(11, 23)}] ${parts.join(' ')}`;
  console.log(line);
  appendFileSync(OUT, `${line}\n`);
}

const attached = new Set();
const requestUrls = new Map();
const COOKIE_INTEREST = /verify_session|ajax_login|authorize|login|oauth2|session/;

function cookieNames(headerValue) {
  if (!headerValue) return '(none)';
  return String(headerValue)
    .split(/;\s*/)
    .map((pair) => pair.split('=')[0])
    .join(',');
}

function snapshotExpression() {
  return `JSON.stringify({
    href: location.href,
    title: document.title,
    ls: Object.keys(localStorage).map((k) => k + '=' + String(localStorage.getItem(k)).slice(0, 120)),
    ss: Object.keys(sessionStorage).map((k) => k + '=' + String(sessionStorage.getItem(k)).slice(0, 60)),
  })`;
}

async function attach(target) {
  if (attached.has(target.id)) return;
  attached.add(target.id);
  log('ATTACH', target.type, target.url.slice(0, 140));

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let nextId = 0;
  const pending = new Map();
  const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++nextId, method, params }));
  const evaluate = (expression) =>
    new Promise((resolve) => {
      const id = ++nextId;
      pending.set(id, (msg) => resolve(msg.result?.result?.value));
      ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    });

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id !== undefined) {
      const waiter = pending.get(msg.id);
      if (waiter) {
        pending.delete(msg.id);
        waiter(msg);
      }
      return;
    }
    const p = msg.params ?? {};
    switch (msg.method) {
      case 'Page.frameNavigated':
        if (!p.frame.parentId) {
          log('NAV', p.frame.url);
          if (p.frame.url.includes('localhost:5173')) {
            setTimeout(async () => {
              try {
                log('STORAGE', await evaluate(snapshotExpression()));
              } catch {
                /* tab closed */
              }
            }, 1500);
          }
        }
        break;
      case 'Network.requestWillBeSent': {
        const { request, type, redirectResponse } = p;
        requestUrls.set(p.requestId, request.url);
        if (redirectResponse && INTERESTING.test(request.url)) {
          log(`REDIRECT ${redirectResponse.status} -> ${request.url.slice(0, 180)}`);
        }
        if (type === 'Document' || INTERESTING.test(request.url)) {
          log(`REQ ${request.method} ${request.url.slice(0, 220)}`);
        }
        break;
      }
      case 'Network.requestWillBeSentExtraInfo': {
        const url = requestUrls.get(p.requestId) ?? '';
        if (/dropbox\.com/.test(url) && COOKIE_INTEREST.test(url)) {
          log('REQ-COOKIES', url.slice(0, 100), '->', cookieNames(p.headers?.cookie ?? p.headers?.Cookie));
        }
        break;
      }
      case 'Network.responseReceivedExtraInfo': {
        const url = requestUrls.get(p.requestId) ?? '';
        if (/dropbox\.com/.test(url) && COOKIE_INTEREST.test(url)) {
          const setCookie = p.headers?.['set-cookie'] ?? p.headers?.['Set-Cookie'];
          if (setCookie) log('SET-COOKIE', url.slice(0, 100), '::', String(setCookie).slice(0, 400));
        }
        if (p.blockedCookies?.length) {
          log('BLOCKED-COOKIES', url.slice(0, 100), JSON.stringify(p.blockedCookies).slice(0, 400));
        }
        break;
      }
      case 'Network.responseReceived': {
        const { response, type } = p;
        if (type === 'Document' || INTERESTING.test(response.url)) {
          const location = response.headers?.location ?? response.headers?.Location;
          log(`RES ${response.status} ${response.url.slice(0, 180)}${location ? ` LOCATION=${String(location).slice(0, 160)}` : ''}`);
        }
        break;
      }
      case 'Network.loadingFailed':
        log('NETFAIL', p.errorText ?? '', p.blockedReason ?? '');
        break;
      case 'Runtime.consoleAPICalled': {
        const text = (p.args ?? []).map((a) => a.value ?? a.description ?? a.type).join(' ');
        log(`CONSOLE.${p.type}`, text.slice(0, 500));
        break;
      }
      case 'Runtime.exceptionThrown': {
        const details = p.exceptionDetails ?? {};
        log('EXCEPTION', details.text ?? '', (details.exception?.description ?? '').slice(0, 400));
        break;
      }
      case 'Log.entryAdded':
        log(`LOG.${p.entry.level}`, String(p.entry.text ?? '').slice(0, 400), p.entry.url ?? '');
        break;
      default:
        break;
    }
  };

  ws.onclose = () => {
    log('DETACH', target.url.slice(0, 120));
    attached.delete(target.id);
  };

  send('Page.enable');
  send('Network.enable');
  send('Runtime.enable');
  send('Log.enable');
}

async function poll() {
  try {
    const response = await fetch(`${HOST}/json/list`);
    const targets = await response.json();
    for (const target of targets) {
      if (target.type === 'page' && target.webSocketDebuggerUrl) await attach(target);
    }
  } catch (error) {
    if (!String(error).includes('fetch failed')) log('POLL-ERROR', String(error));
  }
}

log(`observer started for ${HOST} -> ${OUT}`);
await poll();
setInterval(poll, 1000);
