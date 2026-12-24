// SPDX-License-Identifier: Apache-2.0
// The design page in a real browser, as a hand uses it: CHROME=/path/to/chrome node test/page.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname, types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const server = createServer((q, a) => {
  try { const p = normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'); const b = readFileSync(join(root, p)); a.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'text/plain' }); a.end(b); } catch { a.writeHead(404); a.end(); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r));
const home = mkdtempSync(join(tmpdir(), 'ledcraft-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--window-size=1600,1200', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((r, no) => { let s = ''; chrome.stderr.on('data', b => { s += b; const m = s.match(/ws:\/\/[^:]+:(\d+)/); if (m) r(m[1]); }); chrome.on('exit', () => no(Error('no browser: ' + s))); });
const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
const ws = new WebSocket(tab.webSocketDebuggerUrl), waits = new Map(), wrong = [];
await new Promise(r => { ws.onopen = r; });
let id = 0;
ws.onmessage = m => { const o = JSON.parse(m.data); if (o.id) waits.get(o.id)(o); else if (o.method === 'Runtime.exceptionThrown') wrong.push(o.params.exceptionDetails.exception?.description || o.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise(r => { waits.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async code => { const r = (await send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true })).result; assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails)); return r.result.value; };
const rest = ms => new Promise(r => setTimeout(r, ms));
const mouse = (type, x, y, n = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: n });
const design = () => run('JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(location.hash.slice(1).replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))))');
const set = (sel, v) => run(`{ const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); }`).then(() => rest(400));
const fact = n => run(`document.querySelectorAll('#facts dd')[${n}].textContent`);

try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/designer/` }); await rest(1500);
  const before = await fact(0);
  assert.match(before, /^\d+ in \d+$/);
  await set('#preset', 'planted-high');
  assert.equal((await design()).preset, 'planted-high'); assert.notEqual(await fact(0), before);
  assert.equal(await run('document.querySelector(\'[data-at="target.par"]\').value'), '100');
  await set('[data-at="tank.water"]', '20');
  assert.equal((await design()).target.depth, 10, 'the target stays in the water');
  await set('[data-at="tank.water"]', '-4');
  assert.match(await run('document.getElementById("error").textContent'), /tank.water/);
  await set('[data-at="tank.water"]', '50');
  assert.equal(await run('document.getElementById("error").textContent'), '');
  await set('[data-at="lamp.clusters"]', '8');
  assert.match(await fact(0), / in 8$/);

  // a lamp of 4 by 2 clusters on 100 by 50 cm: the plan's scale as the page works it out
  const box = await run('(() => { const r = document.getElementById("plan").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()');
  const k = Math.min((box[2] - 68) / 100, (box[3] - 68) / 50), at = (x, y) => [box[0] + (box[2] - 100 * k) / 2 + k * x, box[1] + box[3] - (box[3] - 50 * k) / 2 - k * y];
  const [x0, y0] = at(12.5, 12.5), [x1, y1] = at(20, 20);
  await mouse('mouseMoved', x0, y0); await mouse('mousePressed', x0, y0); await mouse('mouseMoved', (x0 + x1) / 2, (y0 + y1) / 2); await mouse('mouseMoved', x1, y1); await rest(200); await mouse('mouseReleased', x1, y1); await rest(300);
  const moved = (await design()).positions;
  assert.ok(moved?.length === 8 && moved.some(q => Math.hypot(q[0] - 20, q[1] - 20) < 1), `a cluster moved: ${JSON.stringify(moved)}`);
  const [x2, y2] = at(50, 25);
  await mouse('mousePressed', x2, y2, 1); await mouse('mouseReleased', x2, y2, 1); await mouse('mousePressed', x2, y2, 2); await mouse('mouseReleased', x2, y2, 2); await rest(300);
  assert.equal((await design()).positions.length, 9, 'double-click adds a cluster');
  await run('document.getElementById("auto").click()'); await rest(200);
  assert.equal((await design()).positions, undefined);

  await set('#shape', 'corner'); await set('#shape', 'own');
  assert.equal((await design()).tank.outline.length, 3);
  await set('#add', 'cyan');
  assert.ok((await design()).target.mix.cyan > 0);
  await run('document.getElementById("play").click()'); await rest(700);
  const clock = await run('document.getElementById("minuteout").textContent'); await rest(300);
  assert.notEqual(await run('document.getElementById("minuteout").textContent'), clock, 'the day plays');
  await run('document.getElementById("play").click()');
  assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), 'nothing runs over the side');
  assert.deepEqual(wrong, []);
  console.log('ok');
} finally {
  chrome.removeAllListeners('exit'); chrome.kill(); server.close(); ws.close();
  await rest(300); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
