#!/usr/bin/env node
// Screenshot the app with headless Chrome at a real phone viewport.
// Chrome's `--window-size` clamps width to 500px on macOS, so we set the
// viewport through the DevTools protocol (zero deps; uses Node's WebSocket).
//
// Usage: node scripts/shot.mjs [url] [out.png] [width] [height]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = process.argv[3] ?? '/tmp/qof-shot.png';
const width = Number(process.argv[4] ?? 390);
const height = Number(process.argv[5] ?? 844);
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const profile = mkdtempSync(join(tmpdir(), 'qof-chrome-'));
const child = spawn(
  chrome,
  ['--headless', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  let settled = false;
  const finish = (settle, value) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    settle(value);
  };
  const timer = setTimeout(() => {
    child.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
    finish(reject, new Error(`Chrome printed no DevTools URL in 30000 ms\n${buf}`));
  }, 30_000);
  const scan = (chunk) => {
    buf += chunk;
    const match = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) finish(resolve, match[1]);
  };
  child.stdout.on('data', scan);
  child.stderr.on('data', scan);
  child.on('error', (error) => {
    rmSync(profile, { recursive: true, force: true });
    finish(reject, error);
  });
  child.on('exit', (code, signal) => {
    rmSync(profile, { recursive: true, force: true });
    finish(reject, new Error(`Chrome exited before printing a DevTools URL (code ${code}, signal ${signal})\n${buf}`));
  });
});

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
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true }, sessionId);
await send('Emulation.setTouchEmulationEnabled', { enabled: true }, sessionId);
await send('Page.navigate', { url }, sessionId);

// Wait for the page to finish loading and let JS/network settle.
for (let i = 0; i < 100; i++) {
  const { result } = await send('Runtime.evaluate', { expression: 'document.readyState' }, sessionId);
  if (result.value === 'complete') break;
  await new Promise((r) => setTimeout(r, 100));
}
await new Promise((r) => setTimeout(r, 1200));

const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
writeFileSync(out, Buffer.from(data, 'base64'));

const exited = new Promise((resolve) => child.once('exit', resolve));
send('Browser.close').catch(() => {});
ws.close();
const killTimer = setTimeout(() => child.kill('SIGKILL'), 3000);
await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 6000))]);
clearTimeout(killTimer);
if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
rmSync(profile, { recursive: true, force: true });
console.log(`wrote ${out} (${width}x${height} @2x)`);
