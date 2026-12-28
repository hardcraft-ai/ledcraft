// SPDX-License-Identifier: Apache-2.0
// The design page in a real browser, as a hand uses it: CHROME=/path/to/chrome node test/page.mjs
// GPU=metal (a Mac) draws with the computer's own graphics instead of in software: much faster
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';

const root = new URL('..', import.meta.url).pathname, types = { html: 'text/html', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm' };
// the form's own server, played: a check that always passes, and what was sent kept
let posted = null;
const server = createServer((q, a) => {
  if (q.url.startsWith('/api/forms/')) {
    if (q.method === 'POST') { let s = ''; q.on('data', b => { s += b; }).on('end', () => { posted = Object.fromEntries(new URLSearchParams(s)); a.writeHead(200, { 'content-type': 'application/json' }); a.end('{"ok":true,"nro":1}'); }); return; }
    const js = q.url.endsWith('.js'); a.writeHead(200, { 'content-type': js ? 'text/javascript' : 'application/json' }); a.end(js ? "customElements.define('altcha-widget', class extends HTMLElement { connectedCallback() { this.innerHTML = '<input type=hidden name=altcha>'; } async verify() { this.firstChild.value = 'passed'; } });" : '{}'); return;
  }
  try { const p = normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'); const b = readFileSync(join(root, p)); a.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'text/plain' }); a.end(b); } catch { a.writeHead(404); a.end(); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.on('listening', r));
const home = mkdtempSync(join(tmpdir(), 'ledcraft-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', ...(process.env.GPU ? [`--use-angle=${process.env.GPU}`] : ['--disable-gpu', '--enable-unsafe-swiftshader']), '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--window-size=1600,1200', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
const set = (sel, v) => run(`{ const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); }`).then(() => rest(400)).then(() => run('new Promise(r => setTimeout(r, 150))'));      // the page's own clock: a slow drawing holds both up
const fact = n => run(`document.querySelectorAll('#facts dd')[${n}].textContent`);

try {
  await send('Runtime.enable'); await send('Page.enable');
  // as iOS 27 does it: a message's source is another object than the window it came from
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'Object.defineProperty(MessageEvent.prototype, "source", { get: () => ({}) })' });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/designer/` }); await rest(1500);
  for (let i = 0; i < 300 && !(await run('!!window.ledcraft?.whole?.world || document.getElementById("whole")?.hidden')); i++) await rest(200);
  // Standard is what one meets first: no LEDs, spectra or PAR to decide on, and what an expert has set is told of
  {
    const seen = s => run(`[...document.querySelectorAll(${JSON.stringify(s)})].some(e => e.getClientRects().length)`), to = n => run(`document.querySelector('[data-go="${n}"]').click()`), use = m => run(`document.querySelector('#modes [data-mode=${m}]').click()`);
    assert.equal(await seen('[data-at="target.par"]'), false); await to(2);
    assert.deepEqual([await seen('#bright'), await seen('#mix'), await seen('#spec'), await seen('#deep'), await seen('#plan'), await seen('[data-at="drive.mA"]'), await seen('#own')], [true, false, false, false, false, false, false]);
    assert.doesNotMatch(await run('document.body.innerText'), /µmol|PAR\b|spectr/i, 'plain words');
    const n = await fact(0); await set('#bright', '1.4'); assert.equal((await design()).target.par, 140); assert.notEqual(await fact(0), n, 'more light, more LEDs');
    await set('#bright', '1'); assert.equal((await design()).target.par, undefined); assert.equal(await fact(0), n);
    await set('#reach', '1'); assert.equal((await design()).target.depth, 50); await set('[data-at="tank.water"]', '60'); assert.equal((await design()).target.depth, 60, 'the bottom stays the bottom');
    await set('#reach', '0.5'); assert.equal((await design()).target.depth, 30); await set('[data-at="tank.water"]', '50'); assert.equal((await design()).target.depth, 25);
    await use('expert'); assert.deepEqual([await seen('#bright'), await seen('#mix'), await seen('#spec'), await seen('#plan')], [false, true, true, true]);
    await set('fieldset[data-for=expert] [data-at="lamp.beam"]', '60'); await use('standard'); assert.ok(await seen('#own')); assert.match(await run('document.getElementById("ownwhat").textContent'), /: lens\.$/); assert.equal((await design()).lamp.beam, 60, 'changing over changes nothing');
    await run('document.getElementById("ownless").click()'); assert.equal((await design()).lamp.beam, undefined); assert.equal(await seen('#own'), false); assert.equal(await fact(0), n);
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
    for (const k of [1, 2, 3, 4, 5]) { await to(k); await rest(200); assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), `nothing runs over the side in step ${k}, Standard`); assert.doesNotMatch(await run('document.body.innerText'), /µmol|mol\/m|PAR\b|spectr/i, `plain words in step ${k}`); }
    await send('Emulation.clearDeviceMetricsOverride'); await use('expert'); await to(1);
  }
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
  assert.match(await run('document.getElementById("boardsum").textContent'), /^\d+ boards? over the tank/);
  // the finished lamp on the tank, and its housing
  const whole = 'window.ledcraft.whole', world = `${whole}?.world`;
  for (let i = 0; i < 150 && !(await run(`!!${world}`)); i++) await rest(200);
  assert.ok(await run(`!!${world}`), `the picture of the lamp: ${await run('document.getElementById("wholenote").textContent')} ${wrong}`);
  assert.ok(await run(`${world}.life.group.children.length > 10 && ${world}.d.house && ${world}.spin.length === 1`), 'life in the tank, a fan in the lamp');
  await run('document.getElementById("apart").click()'); await run('document.getElementById("apart").click()');
  assert.ok(await run(`${whole}.picture().then(b => b.type === 'image/png' && b.size > 20000)`), 'a picture to keep');
  await set('[data-at="housing.frame"]', 'aluminium'); assert.equal((await design()).housing.frame, 'aluminium');
  await run('document.querySelector(\'[data-at="housing.fan"]\').click()'); await rest(400); assert.equal((await design()).housing.fan, false);
  await set('[data-at="housing.frame"]', 'none'); for (let i = 0; i < 50 && await run(`!!${world}.d.house`); i++) await rest(200);
  assert.equal(await run(`${world}.d.house`), null, 'bare boards');
  await run('document.querySelector(\'[data-at="housing.fan"]\').disabled || document.querySelector(\'[data-at="housing.fan"]\').click()'); await set('[data-at="housing.frame"]', 'oak');
  await set('[data-at="board.width"]', '300'); assert.equal((await design()).board.width, 300); assert.match(await run('document.getElementById("boardsum").textContent'), /^[4-9] boards/, 'smaller boards, more of them');
  await set('[data-at="board.build"]', 'tiles'); assert.equal((await design()).board.build, 'tiles');
  await set('[data-at="lamp.clusters"]', '8');
  assert.match(await fact(0), / in 8$/);

  // step 1 shows the tank, step 2 the light, step 3 the boards, step 4 the price
  const shown = sel => run(`!!document.querySelector(${JSON.stringify(sel)}).getClientRects().length`), step = n => run(`document.querySelector('[data-go="${n}"]').click()`);
  assert.deepEqual([await shown('#wholeview'), await shown('#dayview'), await shown('#boardview'), await shown('#costview')], [true, false, false, false]);
  await set('[data-at="camera"]', 'side'); assert.equal((await design()).camera, 'side'); for (let i = 0; i < 50 && !(await run(`!!${world}.all.getObjectByName('camera')`)); i++) await rest(200); assert.ok(await run(`!!${world}.all.getObjectByName('camera')`), 'the camera is in the picture');
  await run('document.getElementById("next").click()'); assert.ok(await shown('#dayview')); await run('document.getElementById("next").click()'); assert.ok(await shown('#boardview') && await shown('#plan') && !(await shown('#dayview')));
  const until = async (what, code, s = 60) => { for (let i = 0; i < s * 5; i++) { if (await run(code)) return; await rest(200); } assert.fail(`${what}: ${await run('document.getElementById("boardnow").textContent + " / " + document.getElementById("took").textContent + " / " + document.getElementById("error").textContent')} ${wrong}`); };
  const busy = 'document.getElementById("make").textContent === "Stop"', next = () => run('document.getElementById("next").click()');
  assert.equal(await run('document.getElementById("wait").hidden'), false, 'the boards are begun at once'); await until('the routing begins', busy);
  await run('document.getElementById("back").click()'); await next(); await rest(300); assert.ok(await run(busy), 'there and back does not stop them');
  await run('document.getElementById("make").click()'); await until('stopped', `document.getElementById("boardnow").textContent === "Stopped." && !(${busy})`);
  await next();
  assert.deepEqual([await shown('#wholeview'), await shown('#dayview'), await shown('#boardview'), await shown('#costview')], [false, false, false, true]);
  assert.match(await run('document.getElementById("costtotal").textContent'), /over the tank only/, 'no price for tiles');
  await set('[data-at="board.build"]', 'panels'); await set('[data-at="board.width"]', '570'); const price = await run('document.getElementById("costtotal").textContent'); assert.match(price, /^€\d+ to \d+$/);
  assert.equal(await run('document.querySelectorAll("#fabs tr").length'), 4); assert.ok(await run('document.querySelectorAll("#camerarows tr").length > 2'));
  await set('[data-at="order.lamps"]', '5'); assert.notEqual(await run('document.getElementById("costtotal").textContent'), price); await set('[data-at="order.lamps"]', '1');
  const was = (await design()).board; await run('document.querySelector("#sizes button").click()'); assert.notDeepEqual((await design()).board, was, 'another size taken'); assert.ok(await run('document.querySelectorAll("#sizes .best").length === 1'), 'and marked');
  await set('[data-at="board.build"]', 'tiles'); await run('document.getElementById("back").click()');
  assert.deepEqual([await shown('#wholeview'), await shown('#dayview'), await shown('#boardview'), await shown('#costview')], [false, false, true, false]);

  // a lamp of 4 by 2 clusters on 100 by 50 cm: the plan's scale as the page works it out
  await run('document.getElementById("plan").scrollIntoView({ block: "center" })'); await rest(200);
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
  await set('#shape', 'trapezoid'); await set('[data-at="tank.back"]', '50');
  assert.equal((await design()).tank.back, 50);

  // a small lamp's board, made and routed in the page; everything saved, and opened again
  await run(`{ window.saved = {}; const make = URL.createObjectURL; URL.createObjectURL = b => { window.last = b; return make(b); }; HTMLAnchorElement.prototype.click = function () { saved[this.download] = last; }; }`);
  const small = { name: 'Nano räf', preset: 'planted-low', tank: { shape: 'trapezoid', width: 80, back: 60, depth_front_back: 30, water: 30 }, drive: { supply: 19, driver: 'analog' } };
  const give = (name, code) => run(`{ const t = new DataTransfer(); t.items.add(new File([${code}], ${JSON.stringify(name)})); const f = document.getElementById('file'); f.files = t.files; f.dispatchEvent(new Event('change')); }`);
  await give('x.json', JSON.stringify(JSON.stringify(small)));
  await until('the design opens', 'document.getElementById("took").textContent.startsWith("Opened x.json")');
  assert.ok(await run('!document.getElementById("noboards").hidden')); await step(3);
  // the view's frame has no size when it opens, as on a tablet: the board must be seen all the same
  await run('document.getElementById("pcb").style.cssText = "width:0;height:0"');
  await run('document.getElementById("make").click()');
  await until('the view opens', 'document.getElementById("pcb").contentWindow?.pcbcraft?.view?.data'); await until('the routing goes on', `${busy} && /laying|taking|shortening/.test(document.getElementById('waitwhat').textContent)`);
  assert.match(await run('document.getElementById("wait").innerText'), /(laying|taking|shortening).*\d+ s/s, 'how far it is, while one waits');
  await run('document.getElementById("pcb").style.cssText = ""'); await rest(500);
  assert.ok(await run('document.getElementById("pcb").contentWindow.pcbcraft.view.camera.position.toArray().every(Number.isFinite)'), 'the camera is at a place, not lost');
  await step(4); await rest(300);                                  // the boards go on being made while one looks at the price
  await until('the board is made', 'document.getElementById("boardnow").textContent.startsWith("✓")');
  assert.equal((await design()).drive.driver, 'pwm', 'the driver the board carries'); assert.ok(await run('document.getElementById("wait").hidden'), 'waited for');
  assert.ok(await run('document.getElementById("noboards").hidden'), 'the boards are in the ZIP'); await step(3); await rest(300);
  const seen = 'document.getElementById("pcb").contentWindow.pcbcraft';
  const shows = (what, kind, n) => until(what, `(() => { const p = ${seen}?.view?.parts; return p && p.filter(q => /${kind}/.test(q.part.footprint)).length >= ${n} && p.some(q => q.model); })()`);
  await shows('the first board in PCBCraft\'s view, with 3D models', 'LDD', 2);
  assert.equal(await run('document.getElementById("boardnotes").textContent.includes("flat instead")'), false, 'seen in 3D');
  assert.equal(await run('document.querySelectorAll("#which input").length'), 2, 'two boards to choose from');
  assert.match(await run('document.getElementById("boardsum").textContent'), /^2 boards over the tank.*each other: \d+ × \d+ mm/, 'what the lamp is made of');
  assert.match(await run('document.getElementById("boardwhat").textContent'), /^Board A: \d+ × \d+ mm/, 'which board is shown');
  if (process.env.SHOT) { await rest(3000); writeFileSync(process.env.SHOT + '-control.png', Buffer.from((await send('Page.captureScreenshot', { captureBeyondViewport: true })).result.data, 'base64')); }
  await run('document.querySelectorAll("#which input")[1].click()'); await shows('the other board', 'LED', 3);
  if (process.env.SHOT) { await rest(3000); writeFileSync(process.env.SHOT + '-leds.png', Buffer.from((await send('Page.captureScreenshot', { captureBeyondViewport: true })).result.data, 'base64')); }
  await run('document.querySelector("[data-get=all]").click()'); await until('the ZIP', 'Object.keys(saved).includes("Nano-ra-f.zip")', 180);      // slow without a graphics card: a minute was too short twice
  await run('document.querySelector("[data-get=board]").click()'); await until('the board', 'Object.keys(saved).includes("Nano-ra-f-board.zip")');
  await run('document.querySelector("[data-get=skills]").click()'); await until('the skills', 'Object.keys(saved).includes("Nano-ra-f-skills.zip")');
  const kept = await design();
  await step(2); await next(); await rest(300); assert.ok(await run('document.getElementById("wait").hidden && document.getElementById("boardnow").textContent.startsWith("✓")'), 'boards made for this design are kept');
  assert.deepEqual([await shown('#make'), await shown('#again')], [false, false], 'nothing more to press when the boards came out right');
  await set('[data-at="tank.width"]', '70');
  assert.match(await run('document.getElementById("boardnow").textContent'), /has changed/);
  await step(3); assert.deepEqual([await shown('#make'), await shown('#again')], [true, false], 'a changed design can be made anew');
  await step(2); await next(); await until('a changed design is made anew', busy); await run('document.getElementById("make").click()'); await until('stopped again', `!(${busy})`);
  await give('all.zip', 'saved["Nano-ra-f.zip"]');
  await until('the ZIP opens', 'document.getElementById("took").textContent.startsWith("Opened all.zip: the design and its board")');
  assert.deepEqual(await design(), { ...kept, name: 'Nano räf' }, 'the same design');
  assert.match(await run('document.getElementById("boardnow").textContent'), /^✓/);
  await run('document.getElementById("again").click()'); await rest(100);
  assert.equal(await run('document.getElementById("wait").hidden'), false); await until('routed again', 'document.getElementById("boardnow").textContent.startsWith("✓")');
  await give('board.zip', 'saved["Nano-ra-f-board.zip"]');
  await until('the board alone opens', 'document.getElementById("took").textContent.startsWith("Opened board.zip: the design and its board")');
  assert.equal((await design()).tank.width, 80);
  await give('bad.zip', '"PK nonsense"'); await until('a broken file is said', '/broken/.test(document.getElementById("took").textContent)');

  assert.ok(await shown('#boardview'), 'a package with boards opens at the boards'); await step(2); await run('document.getElementById("play").click()'); await rest(700);
  const clock = await run('document.getElementById("minuteout").textContent'); await rest(300);
  assert.notEqual(await run('document.getElementById("minuteout").textContent'), clock, 'the day plays');
  await run('document.getElementById("play").click()');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  for (const n of [1, 2, 3, 4]) { await step(n); await rest(200); assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), `nothing runs over the side in step ${n}`); }
  // step 5: the finished lamp close by, in another finish, and somebody asked to build it
  await send('Emulation.clearDeviceMetricsOverride'); await step(4); await next(); assert.deepEqual([await shown('#wholeview'), await shown('#quoteview'), await shown('#costview')], [true, true, false]);
  const press = t => run(`[...document.querySelectorAll('#finishes button')].find(b => b.textContent.startsWith(${JSON.stringify(t)})).click()`), coat = () => run(`${world}?.d.house?.finish.id`);
  const total = await run('document.getElementById("quotetotal").textContent'); assert.match(total, /^€\d+ to \d+$/); assert.equal(await run('document.querySelectorAll("#finishes button").length'), 12);
  await press('Black oak'); assert.equal((await design()).housing.finish, 'black'); assert.notEqual(await run('document.getElementById("quotetotal").textContent'), total, 'another surface, another price');
  for (let i = 0; i < 100 && await coat() !== 'black'; i++) await rest(100); assert.equal(await coat(), 'black', 'the picture follows'); await press('Birch plywood'); assert.equal((await design()).housing.lid, 'plywood');
  for (let i = 0; i < 50 && !(await shown('#quote')); i++) await rest(100); assert.ok(await shown('#quote') && !(await shown('#quoteaway')));
  const ask = () => run('document.querySelector("#quote [type=submit]").click()'), said = () => run('document.getElementById("quotesaid").textContent');
  await ask(); assert.match(await said(), /email address/); assert.equal(posted, null, 'nothing goes without an address');
  await run('{ const f = document.getElementById("quote"); f.email.value = "a@example.com"; f.country.value = "Finland"; }'); await ask(); for (let i = 0; i < 50 && !/^Thank/.test(await said()); i++) await rest(100);
  assert.match(await said(), /^Thank you.*in the queue/); assert.match(await run('document.getElementById("quotequeue").textContent'), /looking for a workshop/); assert.equal(posted.email, 'a@example.com'); assert.equal(posted.altcha, 'passed'); assert.match(posted.lamp, /black oak, birch plywood lid/); assert.match(posted.estimate, /^€/); assert.equal(new URL(posted.link).hash, await run('location.hash'), 'the design goes with it');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true }); await rest(300); assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), 'nothing runs over the side in step 5');
  assert.deepEqual(wrong, []);
  console.log('ok');
} finally {
  chrome.removeAllListeners('exit'); chrome.kill(); server.close(); ws.close();
  await rest(300); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
