// SPDX-License-Identifier: Apache-2.0
// The design page: the form, the pictures and the files. What it shows is worked out in engine.js.
import { DRIVERS, EMITTERS, PRESETS } from './data.js';
import * as B from './board.js';
import * as C from './cost.js';
import * as E from './engine.js';
import { FINISHES, FRAMES, LID_FINISHES } from './housing.js';
import * as K from './pack.js';
import { routing } from './router.js';

const $ = id => document.getElementById(id), form = $('form'), tip = $('tip');
let input = {}, d = null, minute = 900, showDepth = null, units = new Map(), turn = { yaw: -0.55, pitch: 0.42 }, playing = 0;

// ---- the design in hand; kept in the address, which stays in the browser (after the #)

const pack = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
const get = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
function put(path, v) { const k = path.split('.'), last = k.pop(); let o = input; for (const q of k) o = o[q] ??= {}; if (v === null || v === '') delete o[last]; else o[last] = v; }

function update(fresh) {
  let next;
  try { next = E.design(input); $('error').textContent = ''; } catch (e) { $('error').textContent = e.message; return false; }
  d = next; units.clear();
  if (fresh || showDepth === null) showDepth = d.target.depth;
  showDepth = Math.min(showDepth, d.tank.water);
  history.replaceState(null, '', '#' + pack(input));
  fill(); draw(); words(); stale(); wholeSoon(); money();
  return true;
}
function fill() {
  for (const el of form.querySelectorAll('[data-at]')) if (el !== document.activeElement || el.tagName === 'SELECT') {
    const own = get(input, el.dataset.at);
    if (el.type === 'checkbox') el.checked = get(d, el.dataset.at); else el.value = el.dataset.at === 'lamp.clusters' ? (input.positions ? input.positions.length : own ?? '') : get(d, el.dataset.at) ?? '';
  }
  if (input.tank?.outline) { const b = E.bounds(d.tank.outline); form.querySelector('[data-at="tank.width"]').value = Math.round(b.x1 - b.x0); form.querySelector('[data-at="tank.depth_front_back"]').value = Math.round(b.y1 - b.y0); }
  $('shape').value = input.tank?.outline ? 'own' : d.tank.shape;
  for (const p of ['width', 'depth_front_back']) form.querySelector(`[data-at="tank.${p}"]`).disabled = !!input.tank?.outline;
  $('backwidth').hidden = !!input.tank?.outline || d.tank.shape !== 'trapezoid';
  $('auto').hidden = !input.counts && !input.positions;
  plainly();
  $('depth').max = d.tank.water; $('depth').value = showDepth; $('minute').value = minute;
  if (!$('mix').contains(document.activeElement)) {
    const all = Object.values(d.target.mix).reduce((a, b) => a + b, 0) || 1;
    $('mix').tBodies[0].replaceChildren(...d.channels.map(c => {
      const tr = document.createElement('tr'), e = d.set[c];
      tr.append(cell(dot(e), e.name), cell(number(c, 'mix', Math.round(100 * (d.target.mix[c] || 0) / all))), cell(number(c, 'counts', d.counts[c])), cell(`${Math.round(d.peak[c])} %`));
      return tr;
    }));
    $('add').replaceChildren(new Option('another LED…', ''), ...Object.keys(d.set).filter(k => !d.channels.includes(k)).map(k => new Option(d.set[k].name, k)));
  }
}
const cell = (...what) => { const td = document.createElement('td'); td.append(...what); return td; };
function dot(e) { const s = document.createElement('span'); s.className = 'dot' + (/white/i.test(e.name) ? ' pale' : ''); s.style.background = e.colour; s.textContent = e.mark; return s; }
function number(c, kind, v) { const i = document.createElement('input'); i.type = 'number'; i.min = 0; i.max = 500; i.value = v; i.dataset.led = c; i.dataset.kind = kind; i.setAttribute('aria-label', `${d.set[c].name}, ${kind === 'mix' ? 'share of light in per cent' : 'count'}`); return i; }

// ---- light, by channel at full current once for a depth, then at any levels

const step = () => Math.max(1.5, Math.sqrt(E.area(d.tank.outline) / 900));
function unit(depth) {
  const key = Math.round(depth);
  if (!units.has(key)) units.set(key, rim(d.field(key, Object.fromEntries(d.channels.map(c => [c, 100])), step())));
  return units.get(key);
}
// The squares to paint: those of the grid, and those at the edge whose middle is outside, as their neighbour is
function rim(f) {
  const g = f.grid, at = new Map(g.pts.map((q, i) => [q[2] + q[3] * g.nx, i])), all = g.pts.map((q, i) => [q[0], q[1], i]);
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (!at.has(i + j * g.nx))
    near: for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const k = i + a >= 0 && i + a < g.nx ? at.get(i + a + (j + b) * g.nx) : undefined;
      if (k !== undefined) { all.push([g.x0 + (i + 0.5) * g.sx, g.y0 + (j + 0.5) * g.sy, k]); break near; }
    }
  f.squares = all;
  return f;
}
const levels = () => E.levelsAt(d, minute);
function light(depth, l) { const u = unit(depth); return u.grid.pts.map((_, i) => d.channels.reduce((s, c, k) => s + u.by[k][i] * l[c] / 100, 0)); }

// one hue, from deep to pale: more light is lighter
const RAMP = [[16, 42, 67], [24, 78, 119], [42, 120, 170], [104, 170, 208], [172, 212, 232], [236, 247, 251]];
function ramp(f) { f = Math.max(0, Math.min(0.9999, f)) * (RAMP.length - 1); const i = f | 0, t = f - i; return RAMP[i].map((v, k) => Math.round(v + (RAMP[i + 1][k] - v) * t)); }
const top = () => 2 * d.target.par;

function canvas(el) {
  const r = devicePixelRatio || 1, w = el.clientWidth, h = el.clientHeight;
  if (el.width !== Math.round(w * r) || el.height !== Math.round(h * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r); }
  const g = el.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
  return [g, w, h];
}
let map = null;                             // the plan's scale: pixels for a centimetre and the corner
function drawPlan() {
  const [g, w, h] = canvas($('plan')), b = E.bounds(d.tank.outline), pad = 34, k = Math.min((w - 2 * pad) / (b.x1 - b.x0), (h - 2 * pad) / (b.y1 - b.y0));
  map = { k, x: (w - k * (b.x1 - b.x0)) / 2 - k * b.x0, y: h - (h - k * (b.y1 - b.y0)) / 2 + k * b.y0 };
  const X = x => map.x + k * x, Y = y => map.y - k * y, l = levels(), par = light(showDepth, l), whole = unit(showDepth), u = whole.grid;
  const path = () => { g.beginPath(); d.tank.outline.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.closePath(); };
  g.save(); path(); g.clip(); g.fillStyle = `rgb(${ramp(0)})`; g.fillRect(0, 0, w, h);
  whole.squares.forEach(([x, y, i]) => { g.fillStyle = `rgb(${ramp(par[i] / top())})`; g.fillRect(X(x - u.sx / 2) - 0.5, Y(y + u.sy / 2) - 0.5, k * u.sx + 1, k * u.sy + 1); });
  g.restore(); g.lineWidth = 3; g.strokeStyle = '#2a241b'; path(); g.stroke();
  g.fillStyle = '#6a6050'; g.font = '12px system-ui'; g.textAlign = 'center';
  g.fillText(`${(b.x1 - b.x0).toFixed(0)} cm`, X((b.x0 + b.x1) / 2), Y(b.y0) + 20);
  g.save(); g.translate(X(b.x0) - 14, Y((b.y0 + b.y1) / 2)); g.rotate(-Math.PI / 2); g.fillText(`${(b.y1 - b.y0).toFixed(0)} cm`, 0, 0); g.restore();
  if ($('leds').checked) {
    if (!d.tile && !d.panels) d.clusters.forEach(([x, y]) => { g.beginPath(); g.arc(X(x), Y(y), Math.max(9, k * d.lamp.emitter_pitch * 2.4), 0, 7); g.fillStyle = '#f4eddc55'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#f4eddc'; g.stroke(); });
    const r = Math.max(2.2, k * Math.min(0.42, d.lamp.emitter_pitch * 0.45));
    for (const q of d.leds) {
      const e = d.set[q.channel];
      g.beginPath(); g.arc(X(q.x), Y(q.y), r, 0, 7); g.fillStyle = e.colour; g.fill(); g.lineWidth = 1; g.strokeStyle = '#fff'; g.stroke();
      if (r > 5.5) { g.fillStyle = /white/i.test(e.name) ? '#222' : '#fff'; g.font = `700 ${r * 1.2}px system-ui`; g.textBaseline = 'middle'; g.fillText(e.mark, X(q.x), Y(q.y) + 0.5); g.textBaseline = 'alphabetic'; }
    }
  }
  if ($('leds').checked && d.tile) { g.font = '700 12px system-ui'; g.fillStyle = '#f4eddc'; g.textAlign = 'left'; const t = d.tile; d.clusters.forEach(([x, y], i) => { const w = k * t.half / 10, h = k * t.tall / 10; g.lineWidth = 1.5; g.strokeStyle = '#f4eddc'; g.strokeRect(X(x) - w, Y(y) - h, 2 * w, 2 * h); g.fillText(i + 1, X(x) - w + 4, Y(y) - h + 13); }); }
  if ($('leds').checked && d.panels) { g.font = '700 12px system-ui'; g.textAlign = 'left'; g.lineWidth = 1.5; g.strokeStyle = g.fillStyle = '#f4eddc'; d.panels.list.forEach((p, i, all) => { g.beginPath(); p.line.forEach(([x, y], k) => k ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.closePath(); g.stroke(); if (all.length > 1) { const m = E.bounds(p.line); g.fillText(i + 1, X((m.x0 + m.x1) / 2), Y((m.y0 + m.y1) / 2)); } }); }
  if (input.tank?.outline) d.tank.outline.forEach(([x, y]) => { g.fillStyle = '#f4eddc'; g.strokeStyle = '#176f41'; g.lineWidth = 2; g.fillRect(X(x) - 6, Y(y) - 6, 12, 12); g.strokeRect(X(x) - 6, Y(y) - 6, 12, 12); });
  $('depthout').textContent = `${showDepth} cm`;
  const mean = par.reduce((a, b) => a + b, 0) / par.length;
  $('planwhat').textContent = `${showDepth} cm down at ${E.clock(minute)}: mean ${mean.toFixed(0)}, from ${Math.min(...par).toFixed(0)} to ${Math.max(...par).toFixed(0)} µmol/m²/s`;
  $('scale').replaceChildren('0', Object.assign(document.createElement('i'), { style: `background:linear-gradient(90deg,${RAMP.map(c => `rgb(${c})`)})` }), `${top()} µmol/m²/s and more`);
}

function drawTank() {
  const [g, w, h] = canvas($('tank')), b = E.bounds(d.tank.outline), H = d.tank.water, L = d.lamp.height, eye = form.ownerDocument.querySelector('[name=look]:checked').value === 'eye';
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, size = Math.hypot(b.x1 - b.x0, b.y1 - b.y0, H + L), far = size * 3.2;
  let zoom = 1, ox = 0, oy = 0;
  const ca = Math.cos(turn.yaw), sa = Math.sin(turn.yaw), cp = Math.cos(turn.pitch), sp = Math.sin(turn.pitch);
  // z up from the surface; the viewer stands at the front (small y)
  const P = (x, y, z) => {
    const u = (x - cx) * ca - (y - cy) * sa, v = (x - cx) * sa + (y - cy) * ca, q = z + (H - L) / 2, dist = far + v * cp - q * sp;
    return [ox + u * zoom / dist, oy - (q * cp + v * sp) * zoom / dist, dist];
  };
  const ends = d.tank.outline.flatMap(p => [P(...p, L), P(...p, -H)]), lo = [0, 1].map(i => Math.min(...ends.map(p => p[i]))), hi = [0, 1].map(i => Math.max(...ends.map(p => p[i])));
  zoom = Math.min((w - 90) / (hi[0] - lo[0]), (h - 24) / (hi[1] - lo[1])); ox = w / 2 - zoom * (lo[0] + hi[0]) / 2; oy = h / 2 - zoom * (lo[1] + hi[1]) / 2;
  const poly = (pts, fill, stroke, width = 1) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); } };
  const o = d.tank.outline, walls = o.map((a, i) => { const c = o[(i + 1) % o.length]; return [P(...a, 0), P(...c, 0), P(...c, -H), P(...a, -H)]; }).sort((p, q) => q[0][2] + q[1][2] - p[0][2] - p[1][2]);
  g.lineJoin = 'round';
  poly(o.map(p => P(...p, -H)), '#1a2733');
  for (const q of walls) poly(q, '#1a2733', '#1a2733');
  // the light, plane by plane from the bottom up: added together, as light is
  const l = levels(), planes = 20;
  g.save(); g.globalCompositeOperation = 'lighter';
  for (let n = 0; n <= planes; n++) {
    const depth = Math.round(H * (1 - n / planes)), whole = unit(depth), u = whole.grid, par = light(depth, l), bottom = n === 0;
    g.save(); poly(o.map(p => P(...p, -depth))); g.clip();
    let hue = E.rgb(E.spectrumAt(d, depth, l)).map(v => v ** 0.27);
    for (const [x, y, i] of whole.squares) {
      const f = Math.min(1, par[i] / top()), c = eye ? hue.map(v => v * 255) : ramp(f), a = eye ? f ** 0.6 * (bottom ? 0.9 : 0.055) : (bottom ? 0.8 : 0.07) * (0.25 + f);
      if (a < 0.004) continue;
      const sx = u.sx / 2, sy = u.sy / 2;
      poly([P(x - sx, y - sy, -depth), P(x + sx, y - sy, -depth), P(x + sx, y + sy, -depth), P(x - sx, y + sy, -depth)], `rgba(${c.map(Math.round)},${a})`);
    }
    g.restore();
  }
  g.restore();
  for (const q of walls) poly(q, null, '#2a241bb0', 1.5);
  poly(o.map(p => P(...p, 0)), '#bfe3f222', '#dff2fa', 1.5);
  poly(o.map(p => P(...p, -d.target.depth)), null, '#f4eddc88', 1);
  const mark = o.map(p => P(...p, -d.target.depth)).reduce((a, p) => p[0] > a[0] ? p : a); g.fillStyle = '#2a241b'; g.font = '12px system-ui'; g.fillText(`${d.target.depth} cm`, mark[0] + 6, mark[1] + 4);
  // the lamp: its board and the LEDs, bright as they are now
  const m = Math.min(d.lamp.margin, 5), board = o.map(([x, y]) => [cx + (x - cx) * (1 - m / 60), cy + (y - cy) * (1 - m / 60)]);
  const beams = !d.panels ? d.clusters : d.leds.filter((_, i) => i % Math.ceil(d.leds.length / 24) === 0).map(q => [q.x, q.y]);
  for (const [x, y] of beams) {
    const s = P(x, y, L), r = L * Math.tan(d.lamp.beam / 2 * Math.PI / 180) * 0.5, on = d.channels.some(c => l[c] > 0);
    if (!on) continue;
    const e1 = P(x - r * ca, y + r * sa, 0), e2 = P(x + r * ca, y - r * sa, 0), c = E.rgb(E.spectrumAt(d, 0, l)).map(v => Math.round(v ** 0.27 * 255)), gr = g.createLinearGradient(s[0], s[1], s[0], e1[1]);
    gr.addColorStop(0, `rgba(${c},.38)`); gr.addColorStop(1, `rgba(${c},.02)`); poly([s, e1, e2], gr);
  }
  for (const q of d.panels ? d.panels.list.map(p => p.line) : [board]) poly(q.map(p => P(...p, L)), '#d9d3c4cc', '#6a6050', 1.5);
  for (const q of d.leds) { const p = P(q.x, q.y, L), v = l[q.channel] / 100; g.beginPath(); g.arc(p[0], p[1], Math.max(1.6, 0.35 * zoom / p[2]), 0, 7); g.globalAlpha = 0.35 + 0.65 * v; g.fillStyle = d.set[q.channel].colour; g.fill(); g.globalAlpha = 1; }
}

// ---- charts

const NS = 'http://www.w3.org/2000/svg';
function S(parent, name, at, text) { const e = document.createElementNS(NS, name); for (const k in at) e.setAttribute(k, at[k]); if (text !== undefined) e.textContent = text; parent.append(e); return e; }
function frame(id, { x, y, xticks, yticks, xname = String, yname = String, unit: what }) {
  const svg = $(id), w = svg.clientWidth || 400, h = svg.clientHeight || 220, L = 38, R = 14, T = 20, B = 22;
  svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const X = v => L + (v - x[0]) / (x[1] - x[0]) * (w - L - R), Y = v => T + (v - y[0]) / (y[1] - y[0]) * (h - T - B);
  for (const t of yticks) { S(svg, 'line', { x1: L, x2: w - R, y1: Y(t), y2: Y(t), stroke: '#d2c7ae' }); S(svg, 'text', { x: L - 6, y: Y(t) + 4, 'text-anchor': 'end' }, yname(t)); }
  for (const t of xticks) S(svg, 'text', { x: X(t), y: h - 5, 'text-anchor': 'middle' }, xname(t));
  if (what) S(svg, 'text', { x: L, y: 11 }, what);
  return { svg, X, Y, w, h, L, R, T, B, back: v => x[0] + (v - L) / (w - L - R) * (x[1] - x[0]), up: v => y[0] + (v - T) / (h - T - B) * (y[1] - y[0]) };
}
const line = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
const nice = m => { const p = 10 ** Math.floor(Math.log10(m)), q = m / p; return p * (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10); };
function hover(f, text) {
  const on = S(f.svg, 'line', { y1: f.T, y2: f.h - f.B, stroke: '#2a241b', 'stroke-width': 1, visibility: 'hidden' });
  f.svg.onpointermove = e => { const r = f.svg.getBoundingClientRect(), px = e.clientX - r.left; if (px < f.L || px > f.w - f.R) return f.svg.onpointerleave(); if (f.flat) { on.setAttribute('visibility', 'hidden'); } else { on.setAttribute('x1', px); on.setAttribute('x2', px); on.setAttribute('visibility', 'visible'); } show(e, text(f.back(px), f.up(e.clientY - r.top))); };
  f.svg.onpointerleave = () => { on.setAttribute('visibility', 'hidden'); tip.hidden = true; };
}
function show(e, text) { tip.textContent = text; tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.min(e.clientX + 14, innerWidth - r.width - 6) + 'px'; tip.style.top = Math.min(e.clientY + 14, innerHeight - r.height - 6) + 'px'; }

let dayFrame = null;
function drawDay() {
  const f = dayFrame = frame('day', { x: [0, 1440], y: [100, 0], xticks: [0, 4, 8, 12, 16, 20, 24].map(h => h * 60), yticks: [0, 50, 100], xname: t => `${t / 60}:00`, yname: t => `${t}`, unit: '% of full current' });
  d.channels.forEach((c, i) => {
    const pts = []; for (let m = 0; m <= 1440; m += 5) pts.push([f.X(m), f.Y(E.levelsAt(d, m % 1440)[c])]);
    S(f.svg, 'path', { d: line(pts), fill: 'none', stroke: d.set[c].colour, 'stroke-width': 2, 'stroke-linejoin': 'round' });
    const x = f.L + 150 + i * Math.min(170, (f.w - f.L - 160) / d.channels.length);
    S(f.svg, 'circle', { cx: x, cy: 7, r: 5, fill: d.set[c].colour }); S(f.svg, 'text', { x: x + 9, y: 11 }, d.set[c].name);
  });
  f.now = S(f.svg, 'line', { y1: f.T, y2: f.h - f.B, stroke: '#176f41', 'stroke-width': 2 });
  hover(f, x => { const m = Math.max(0, Math.min(1439, Math.round(x))), l = E.levelsAt(d, m); return `${E.clock(m)}\n` + d.channels.map(c => `${d.set[c].name}  ${l[c].toFixed(1)} %`).join('\n'); });
  f.svg.onclick = e => { minute = Math.max(0, Math.min(1439, Math.round(f.back(e.clientX - f.svg.getBoundingClientRect().left)))); $('minute').value = minute; drawNow(); };
  $('daywhat').textContent = `${d.target.hours} h from half light to half light` + (mode === 'expert' ? `, ${d.dli.toFixed(1)} mol/m² a day at ${d.target.depth} cm` : '');
}
function drawDeep() {
  const at = Array.from({ length: 12 }, (_, i) => Math.round(d.tank.water * i / 11)), rows = at.map(z => { const p = light(z, d.peak); return { z, min: Math.min(...p), max: Math.max(...p), mean: p.reduce((a, b) => a + b, 0) / p.length }; });
  const most = nice(Math.max(...rows.map(r => r.max))), f = frame('deep', { x: [0, most], y: [0, d.tank.water], xticks: [0, most / 2, most], yticks: [0, 0.25, 0.5, 0.75, 1].map(v => v * d.tank.water), yname: v => v.toFixed(0), unit: 'cm down, by µmol/m²/s at midday' });
  S(f.svg, 'path', { d: line([...rows.map(r => [f.X(r.min), f.Y(r.z)]), ...rows.toReversed().map(r => [f.X(r.max), f.Y(r.z)])]) + 'Z', fill: '#2a78aa', opacity: 0.2 });
  S(f.svg, 'path', { d: line(rows.map(r => [f.X(r.mean), f.Y(r.z)])), fill: 'none', stroke: '#184e77', 'stroke-width': 2 });
  S(f.svg, 'line', { x1: f.L, x2: f.w - f.R, y1: f.Y(d.target.depth), y2: f.Y(d.target.depth), stroke: '#176f41', 'stroke-dasharray': '5 4' });
  S(f.svg, 'text', { x: f.w - f.R, y: f.Y(d.target.depth) - 5, 'text-anchor': 'end' }, `wanted: ${d.target.par}`);
  S(f.svg, 'text', { x: f.w - f.R, y: f.h - f.B - 6, 'text-anchor': 'end' }, 'line: mean; band: darkest to brightest place');
  f.flat = true;
  hover(f, (_, y) => { const r = rows.reduce((a, q) => Math.abs(q.z - y) < Math.abs(a.z - y) ? q : a); return `${r.z} cm down\nmean ${r.mean.toFixed(0)}, ${r.min.toFixed(0)} to ${r.max.toFixed(0)}`; });
}
function drawSpec() {
  const a = E.spectrumAt(d, 0, d.peak), b = E.spectrumAt(d, d.tank.water, d.peak), most = Math.max(...a), f = frame('spec', { x: [400, 700], y: [1, 0], xticks: [400, 450, 500, 550, 600, 650, 700], yticks: [0, 0.5, 1], yname: v => `${v * 100}`, unit: '% of peak, by nm' });
  E.NM.forEach((nm, i) => { if (i === 30) return; const c = E.rgb(E.NM.map((_, j) => j === i ? 1 : 0)).map(v => Math.round(255 * v ** 0.45)), y0 = f.Y(0); S(f.svg, 'path', { d: `M${f.X(nm)} ${y0}L${f.X(nm)} ${f.Y(a[i] / most)}L${f.X(nm + 10) + 0.4} ${f.Y(a[i + 1] / most)}L${f.X(nm + 10) + 0.4} ${y0}Z`, fill: `rgb(${c})`, opacity: 0.55 }); });
  S(f.svg, 'path', { d: line(a.map((v, i) => [f.X(E.NM[i]), f.Y(v / most)])), fill: 'none', stroke: '#2a241b', 'stroke-width': 2 });
  S(f.svg, 'path', { d: line(b.map((v, i) => [f.X(E.NM[i]), f.Y(v / most)])), fill: 'none', stroke: '#2a241b', 'stroke-width': 2, 'stroke-dasharray': '4 4' });
  S(f.svg, 'text', { x: f.w - f.R, y: 11, 'text-anchor': 'end' }, 'line: surface; dashes: bottom');
  hover(f, x => { const i = Math.max(0, Math.min(30, Math.round((x - 400) / 10))); return `${E.NM[i]} nm\nsurface ${(100 * a[i] / most).toFixed(0)} %\nbottom ${(100 * b[i] / most).toFixed(0)} %`; });
}
function words() {
  const w = d.watts.sink, facts = [[d.panels ? 'LEDs on boards' : d.tile ? 'LEDs in LED boards' : 'LEDs in clusters', `${d.leds.length} in ${d.clusters.length}`], ['Drivers', d.strings.length], ['Mean light at the target', `${d.target_field.mean.toFixed(0)} µmol/m²/s`], ['Darkest place there', `${Math.round(100 * d.target_field.min / d.target_field.mean)} % of the mean`],
    ['Mean at the bottom', `${d.floor.mean.toFixed(0)} µmol/m²/s`], ['Power at midday', `${d.watts.day.toFixed(0)} W`], ['Power with all LEDs full', `${d.watts.full.toFixed(0)} W`], ['Heat at midday', `${w.day.toFixed(0)} W`], ...(d.panels ? [['Heatsink', 'none'], ...(d.house ? [['Housing', `${d.house.frame.name.toLowerCase()}, ${d.house.fans.length ? `${d.house.fans.length} fan${d.house.fans.length > 1 ? 's' : ''} at ${Math.round(100 * w.fan)} %` : 'no fan'}, ${d.house.kg.toFixed(1)} kg`]] : [['Housing', 'none, open air']])] : [['Heatsink', `${w.need.toFixed(2)} K/W or less`], ['or a dark 3 mm aluminium sheet', `${(w.dark / 100).toFixed(0)} dm²`]]), [d.panels ? 'Boards at midday' : 'LED boards at midday', `${w.board.toFixed(0)} °C, chips ${w.chip.toFixed(0)} °C`], ['Supply', `${d.drive.supply} V, ${d.watts.supply} W or more`]];
  $('facts').replaceChildren(...facts.flatMap(([a, b]) => [Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b })]));
  const n = d.clusters.length, t = d.tile;            // what the whole lamp is made of: the board shown below is one of these
  const p = d.panels, mm = q => `${Math.round(q.w * 10)} × ${Math.round(q.h * 10)} mm`;
  document.querySelectorAll('.sheets').forEach(e => { e.hidden = !p; }); document.querySelectorAll('.clustered').forEach(e => { e.hidden = !!p; });
  $('boardsum').textContent = p ? p.list.length > 1 ? `${p.list.length} boards over the tank, numbered in "From above", that plug into each other: ${p.types.map(q => `${q.boards.length > 1 ? `${q.boards.length} of ` : ''}${mm(q)}`).join(', ')}` : `one board over the tank, ${mm(p.types[0])}` : t ? `${n} LED board${n > 1 ? 's' : ''} of ${Math.round(2 * t.half)} × ${Math.round(2 * t.tall)} mm ${n > 1 ? 'spread over the tank, where "From above" shows them' : 'over the tank'}, and one controller board that they are wired to` : 'one board with everything on it, as wide as the LEDs reach';
  const told = mode === 'standard' ? d.notes.filter(n => n.plain || n.level === 'bad') : d.notes, rest = d.notes.length - told.length;
  const notes = told.length ? told : [{ level: 'good', text: 'Nothing stands out.' }];
  $('more').hidden = !rest; $('moremany').textContent = `${rest} more note${rest > 1 ? 's' : ''} for those who know LEDs.`;
  $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { className: n.level, textContent: n.text })));
  const head = document.createElement('tr'); for (const t of ['String', 'Channel', 'LEDs', 'Volts', d.tile ? 'Through boards' : d.panels ? 'Board' : 'mA']) head.append(Object.assign(document.createElement('th'), { textContent: t }));
  $('strings').replaceChildren(head, ...d.strings.map(s => { const tr = document.createElement('tr'); tr.append(cell(dot(d.set[s.channel]), s.id), cell(`${d.channels.indexOf(s.channel) + 1}`), cell(`${s.leds}`), cell(s.volts.toFixed(1)), cell(d.tile || d.panels ? s.clusters.join(' → ') : `${s.mA}`)); return tr; }));
  $('commands').textContent = E.commands(d).join('\n');
  const h = d.house, z = h && E.bounds(h.outer); $('housing').hidden = !p; document.querySelectorAll('.housed').forEach(e => { e.hidden = !h; });
  $('wholewhat').textContent = h ? `${h.frame.name.toLowerCase()} frame, ${h.lid.name.toLowerCase()} lid: ${((z.x1 - z.x0)).toFixed(0)} × ${(z.y1 - z.y0).toFixed(0)} × ${(h.high / 10).toFixed(1)} cm, about ${h.kg.toFixed(0)} kg` : 'bare boards';
}
function drawNow() {
  drawPlan(); drawTank();
  if (dayFrame) { dayFrame.now.setAttribute('x1', dayFrame.X(minute)); dayFrame.now.setAttribute('x2', dayFrame.X(minute)); }
  $('minuteout').textContent = $('hourout').textContent = E.clock(minute); $('hour').value = minute;
  whole?.light(levels());
}
// The finished lamp in 3D (scene.js): loaded after the rest, and built anew when the design has been still for a moment
let whole = null, later = 0;
function wholeSoon() { clearTimeout(later); if (whole) later = setTimeout(() => whole.show(d, levels()), 350); }
const noWhole = why => { $('whole').hidden = true; $('wholenote').textContent = why; };
import('./scene.js').then(m => { whole = m.start($('whole'), noWhole); window.ledcraft = { whole }; whole.closer($('closer').getAttribute('aria-pressed') === 'true'); whole.show(d, levels()); }).catch(e => { console.warn(e); whole = null; noWhole('This browser does not draw in 3D: the finished lamp cannot be shown here. Everything else works.'); });
function draw() { drawDay(); drawDeep(); drawSpec(); drawNow(); }

// ---- hands on it

form.addEventListener('submit', e => e.preventDefault());
let waiting = 0;
form.addEventListener('input', e => {
  const el = e.target;
  if (el.type === 'number' && el.value !== '' && !Number.isFinite(el.valueAsNumber)) return;
  if (el.dataset.at) {
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? null : el.valueAsNumber) : el.value;
    if (el.id === 'preset') { const keep = input.target?.depth; input.target = keep === undefined ? {} : { depth: keep }; delete input.counts; delete input.positions; if (input.lamp) delete input.lamp.beam; }
    if (/^(tank\.(width|depth|back)|lamp\.(clusters|margin))/.test(el.dataset.at)) delete input.positions;
    put(el.dataset.at, v);
    if (el.dataset.at === 'housing.frame') put('housing.finish', null); if (el.dataset.at === 'housing.lid') put('housing.lid_finish', null);
  } else if (el.id === 'shape') {
    delete input.positions;
    if (el.value === 'own') put('tank.outline', structuredClone(d.tank.outline)); else { put('tank.outline', null); put('tank.back', null); put('tank.shape', el.value); }
  } else if (el.id === 'bright') {
    if (el.value) put('target.par', +el.value === 1 ? null : Math.round(PRESETS[d.preset].par * el.value));
  } else if (el.id === 'reach') {
    if (el.value) put('target.depth', Math.round(d.tank.water * el.value));
  } else if (el.id === 'add') {
    if (!el.value) return;
    const all = Object.values(d.target.mix).reduce((a, b) => a + b, 0) || 1;
    put('target.mix', { ...d.target.mix, [el.value]: all * 0.1 }); if (input.counts) input.counts[el.value] = 4;
  } else if (el.dataset.led) {
    if (el.value === '') return;
    if (el.dataset.kind === 'counts') input.counts = { ...d.counts, [el.dataset.led]: el.valueAsNumber };
    else { put('target.mix', { ...Object.fromEntries([...$('mix').querySelectorAll('[data-kind=mix]')].map(i => [i.dataset.led, i.valueAsNumber || 0])) }); if (el.valueAsNumber === 0 && input.counts) delete input.counts[el.dataset.led]; }
  } else return;
  clearTimeout(waiting); waiting = setTimeout(() => update(el.dataset.at === 'target.depth' || el.id === 'reach'), 120);
});
// Shallower water than the target: seen to when the number is ready, not at each of its digits
form.addEventListener('change', e => {
  const v = e.target.valueAsNumber;
  if (mode === 'standard' && e.target.dataset.at === 'tank.water' && v >= 5 && reach) { put('target.depth', Math.round(v * reach)); clearTimeout(waiting); update(true); return; }      // halfway down stays halfway down
  if (e.target.dataset.at === 'tank.water' && v >= 5 && (input.target?.depth ?? E.DEFAULTS.target.depth) > v) { put('target.depth', Math.round(v / 2)); clearTimeout(waiting); update(true); }
});
$('mix').addEventListener('focusout', () => setTimeout(fill));
$('auto').onclick = () => { delete input.counts; delete input.positions; update(); };
$('depth').oninput = e => { showDepth = +e.target.value; drawPlan(); };
$('leds').onchange = drawPlan;
$('minute').oninput = $('hour').oninput = e => { minute = +e.target.value; drawNow(); };
$('apart').onclick = e => { const on = e.target.getAttribute('aria-pressed') !== 'true'; e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Put it together' : 'Take it apart'; whole?.apart(on); };
$('picture').onclick = async () => { if (whole) save(`${K.slug(d.name)}.png`, await whole.picture(), 'image/png'); };
document.querySelectorAll('[name=look]').forEach(r => r.onchange = drawTank);
$('play').onclick = () => { playing = playing ? 0 : performance.now(); $('play').textContent = playing ? '❚❚ Stop' : '▶ Play the day'; if (playing) { const from = minute, t0 = playing, run = t => { if (playing !== t0) return; minute = Math.floor(from + Math.max(0, t - t0) / 1000 * 72) % 1440; $('minute').value = minute; drawNow(); requestAnimationFrame(run); }; requestAnimationFrame(run); } };

let held = null;
const plan = $('plan'), spot = e => { const r = plan.getBoundingClientRect(); return [(e.clientX - r.left - map.x) / map.k, (map.y - e.clientY + r.top) / map.k]; };
const nearest = (list, x, y, px) => { let best = -1, least = px / map.k; list.forEach((q, i) => { const s = Math.hypot(q[0] - x, q[1] - y); if (s < least) { least = s; best = i; } }); return best; };
plan.onpointerdown = e => {
  const [x, y] = spot(e), corner = input.tank?.outline ? nearest(input.tank.outline, x, y, 14) : -1, c = d.panels ? -1 : nearest(d.clusters, x, y, 18);
  if (corner >= 0) held = { corner }; else if (c >= 0 && $('leds').checked) held = { cluster: c }; else return;
  plan.setPointerCapture(e.pointerId); tip.hidden = true;
};
const rnd = v => Math.round(v * 10) / 10;
plan.onpointermove = e => {
  const [x, y] = spot(e);
  if (held) {
    if (held.corner !== undefined) { input.tank.outline[held.corner] = [Math.round(x), Math.round(y)]; delete input.positions; }
    else if (E.inside(d.tank.outline, x, y)) { input.positions ??= d.clusters.map(q => q.map(rnd)); input.positions[held.cluster] = [rnd(x), rnd(y)]; input.counts ??= { ...d.counts }; }
    if (!held.busy) { held.busy = true; const h = held; requestAnimationFrame(() => { h.busy = false; update(); }); }
    return;
  }
  if (!E.inside(d.tank.outline, x, y)) { tip.hidden = true; return; }
  const u = unit(showDepth), l = levels(), par = light(showDepth, l);
  let i = 0, least = Infinity; u.grid.pts.forEach((q, k) => { const s = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (s < least) { least = s; i = k; } });
  show(e, `${par[i].toFixed(0)} µmol/m²/s\n` + d.channels.map((c, k) => `${d.set[c].name}  ${par[i] ? Math.round(100 * u.by[k][i] * l[c] / 100 / par[i]) : 0} %`).join('\n'));
};
plan.onpointerup = plan.onpointercancel = () => { held = null; };
plan.onpointerleave = () => { tip.hidden = true; };
plan.ondblclick = e => {
  if (d.panels) return;                                 // the LEDs are spread evenly there: nothing to move by hand
  const [x, y] = spot(e), c = nearest(d.clusters, x, y, 18);
  if (c < 0 && !E.inside(d.tank.outline, x, y)) return;
  const list = d.clusters.map(q => q.map(rnd));
  if (c >= 0) { if (list.length < 2) return; list.splice(c, 1); } else list.push([rnd(x), rnd(y)]);
  input.positions = list; update();
};
const tank = $('tank');
let grip = null;
tank.onpointerdown = e => { grip = [e.clientX, e.clientY, turn.yaw, turn.pitch]; tank.setPointerCapture(e.pointerId); };
tank.onpointermove = e => { if (!grip) return; turn.yaw = grip[2] + (e.clientX - grip[0]) * 0.008; turn.pitch = Math.max(-0.1, Math.min(1.45, grip[3] + (e.clientY - grip[1]) * 0.006)); requestAnimationFrame(drawTank); };
tank.onpointerup = tank.onpointercancel = () => { grip = null; };
tank.onkeydown = e => { const k = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key]; if (!k) return; e.preventDefault(); turn.yaw += k[0]; turn.pitch = Math.max(-0.1, Math.min(1.45, turn.pitch + k[1])); drawTank(); };

// ---- the circuit board: placed here, routed by PCBCraft's engine in a worker, drawn as it goes

let made = null, worker = null, at = 0;                // made: { files, list: [{ title, path, scene, metrics, what }], of: the design it is from }
const isFor = () => JSON.stringify({ ...input, name: d.name, order: 0, camera: 0, housing: [d.housing.frame, d.housing.fan] });      // what the boards do not depend on is left out
const ask = (req, tell) => new Promise((ok, no) => {
  worker ??= new Worker(new URL('router.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => e.data.progress ? tell?.(e.data.progress) : e.data.answer.ok ? ok(e.data.answer) : no(Error(e.data.answer.error));
  worker.onerror = e => no(Error(e.message || 'the router stopped'));
  worker.stop = () => { worker.terminate(); worker = null; no(Error('Stopped.')); };
  worker.postMessage(req);
});
// PCBCraft's own view, in a frame: loaded when the first board is there to be seen
let viewer = null;
const fromView = e => e.origin === location.origin && e.data?.from === 'board'; // not by its source: iOS 27 gives another object there
function look(m) {
  viewer ??= new Promise(ok => {
    addEventListener('message', function ready(e) { if (fromView(e) && e.data.type === 'ready') { removeEventListener('message', ready); ok($('pcb').contentWindow); } });
    addEventListener('message', e => { if (fromView(e) && e.data.type === 'trouble') $('boardnotes').append(Object.assign(document.createElement('li'), { className: 'look', textContent: e.data.text })); });
    $('pcb').hidden = false;                            // before it loads: a frame out of sight has no size
    $('pcb').src = new URL('viewer/board.html', import.meta.url);
  });
  return viewer.then(w => w.postMessage(m, '*'));
}
// The view's parts with the 3D models their footprints name, from the files beside the board
function dressed(scene, text, files, folder) {
  const models = {}, of = new Map();
  for (const t of text.split(/\(footprint\s/).slice(1)) { const ref = t.match(/\(property\s+"Reference"\s+"([^"]*)"/), m = t.match(/\(model\s+"\$\{KIPRJMOD\}\/([^"]+)"/), wrl = m && files[folder + m[1]]; if (ref && wrl) { of.set(ref[1], m[1]); models[m[1]] = wrl; } }
  for (const p of scene.parts) if (of.has(p.ref)) p.model = { path: of.get(p.ref), offset: [0, 0, 0], scale: [1, 1, 1], rotate: [0, 0, 0] };
  return { scene, models };
}
const fault = m => [[m.unconnected_links, 'connections missing'], [m.clearance, 'too close'], [m.edge, 'at the edge'], [m.courtyard, 'parts on each other'], [m.keepout, 'in a kept-out area']].filter(q => q[0]).map(q => q.join(' ')).join(', ');
function stale() {
  const busy = worker?.busy, wrong = made?.list.filter(b => fault(b.metrics)).map(b => `${b.title}: ${fault(b.metrics)}`).join('; ');
  document.querySelector('[data-get=board]').disabled = !made; $('noboards').hidden = made?.of === isFor(); $('noboardswhy').textContent = made ? 'The boards were made before you changed the design: make them again.' : 'No circuit boards are in it yet.';
  $('again').hidden = !wrong || busy; $('make').hidden = !!made && !busy && !wrong && made.of === isFor(); // boards that came out right need no button
  $('make').textContent = busy ? 'Stop' : made ? 'Make it new from the design' : d.tile || d.panels?.list.length > 1 ? 'Make the boards' : 'Make the board';
  if (made && !busy) $('boardnow').textContent = made.of !== isFor() ? '△ The design has changed since this was made.' : wrong ? `✕ Not ready: ${wrong}` : `✓ All connected${made.took ? `, routed in ${made.took}` : ''}. Not built or tested by anyone yet.`;
  $('which').replaceChildren(...(made?.list.length > 1 && !busy ? made.list : []).map((b, i) => { const l = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'radio', name: 'which', checked: i === at }); r.onchange = () => { at = i; showBoard(); }; l.append(r, ` ${b.title} `); return l; }));
}
const words2 = notes => $('boardnotes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { className: n.level, textContent: n.text })));
const size = s => `${Math.round(s.bbox[2] - s.bbox[0])} × ${Math.round(s.bbox[3] - s.bbox[1])} mm`;
function showBoard(after) {
  const b = made.list[at = Math.min(at, made.list.length - 1)], folder = b.path.slice(0, b.path.lastIndexOf('/') + 1);
  $('boardwhat').textContent = `${made.list.length > 1 ? `${b.title}: ` : ''}` + (b.what || `${size(b.scene)}, ${b.scene.parts.length} parts`);
  look({ type: 'board', ...dressed(b.scene, made.files[b.path], made.files, folder), say: `${b.title}: ${b.metrics.vias} vias`, after, fresh: !after });
}
// While one waits: a phone routes for a minute or more. What is being done, how far, and something about this lamp.
const pause = { timer: 0, lock: null };
function wait(on) {
  clearInterval(pause.timer); $('wait').hidden = !on;
  pause.lock?.then(l => l?.release()).catch(() => {}); pause.lock = null;
  if (!on) return;
  pause.lock = navigator.wakeLock?.request('screen').catch(() => null) ?? null; // the screen stays on
  Object.assign(pause, { start: performance.now(), what: 'Placing the parts', part: 0, from: 0, share: 1 });
  $('waitleds').replaceChildren(...[...Array(24)].map((_, k) => { const i = document.createElement('i'); i.style.setProperty('--c', d.set[d.channels[k % d.channels.length]].colour); return i; }));
  const f = d.target_field;
  pause.facts = [
    `This lamp: ${d.leds.length} LEDs in ${d.strings.length} strings, one driver each.`,
    'The router lays every net, then takes up those in each other\'s way and lays them anew.',
    `At the target depth: ${f.mean.toFixed(0)} µmol/m²/s on average, ${Math.round(100 * f.min / f.mean)} % of it at the darkest place.`,
    ...(d.panels?.list.length > 1 ? [`${d.panels.list.length} boards hang over the tank, and plug into each other.`] : []),
    'All of this happens on your own device: nothing is sent anywhere.',
  ];
  waitTick(); pause.timer = setInterval(waitTick, 500);
}
const lasted = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
function waitTick() {
  const ms = performance.now() - pause.start, done = pause.from + pause.share * pause.part;
  $('waitwhat').textContent = pause.what; $('waittime').textContent = lasted(ms);
  $('waitbar').value = done;
  [...$('waitleds').children].forEach((e, i, all) => e.classList.toggle('on', i < done * all.length));
  $('waitfact').textContent = ms > 15000 && ms % 24000 > 16000 ? 'A phone or a tablet can take some minutes. Keep this page in view: out of sight it stops.' : pause.facts[Math.floor(ms / 8000) % pause.facts.length];
}
// How far: every net laid once, then rounds that take crossings away, then rounds that shorten
function waitFor(p, laid, nets) {
  if (p.live) for (const n of p.live) laid.add(n[0]);
  if (p.stage === 'negotiate') laid.round = p.iter;
  if (p.stage === 'optimize') laid.short = p.iter;
  const at = laid.short ? 0.65 + 0.35 * Math.min(1, laid.short / 4) : laid.round ? 0.2 + 0.45 * (1 - 0.75 ** laid.round) : 0.2 * Math.min(1, laid.size / nets);
  pause.part = Math.max(pause.part, at);
  pause.what = `${pause.title}: ` + (laid.short ? `shortening the tracks, round ${laid.short + 1}` : laid.round ? `taking crossings away, round ${laid.round + 1}` : `laying the tracks, ${Math.min(laid.size, nets)} of ${nets} nets`);
}
// Routes one board's text and shows it as it goes
async function route(title, text, project) {
  const first = await ask({ op: 'view', board: text });
  look({ type: 'board', scene: first.scene, say: title, fresh: true }); look({ type: 'route_start' });
  worker.busy = true; stale();
  const laid = new Set(), nets = first.metrics?.nets || first.scene.nets?.length || 1; pause.title = title; pause.part = 0; waitFor({}, laid, nets);
  const a = await ask(routing(text, project, true), p => {
    if (p.live?.length) look({ type: 'live', live: p.live });
    waitFor(p, laid, nets);
  });
  return a;
}
$('make').onclick = async () => {
  if (worker?.busy) { worker.stop(); made = null; $('boardnow').textContent = 'Stopped.'; return; }
  const before = made; let next = null;
  try {
    let said = [];
    if (d.drive.driver !== 'pwm') { put('drive.driver', 'pwm'); update(); said = [{ level: 'look', text: 'The driver was changed to the PWM kind: the board carries those modules.' }]; }
    $('boardnow').textContent = ''; wait(true); await new Promise(r => setTimeout(r, 60));
    const design = d, from = structuredClone({ ...input, name: d.name }), of = pause.of = isFor(), list = B.boards(design), done = [];
    words2([...said, ...list.flatMap(b => b.notes)]); made = null;
    for (const [i, b] of list.entries()) { pause.from = i / list.length; pause.share = 1 / list.length; const n = K.boardName(design, b); done.push(await route(b.title, B.pcb(design, b, n, from), B.project(b, n))); }
    next = { of, took: lasted(performance.now() - pause.start), files: K.boardFiles(design, list, from, done.map(a => a.board)), list: list.map((b, i) => ({ title: b.pieces > 1 ? `${b.title}, ${b.pieces} alike` : b.title, path: (b.id ? b.id + '/' : '') + K.boardName(design, b) + '.kicad_pcb', scene: done[i].scene, metrics: done[i].metrics,
      what: `${b.w} × ${b.h} mm, ${b.copper === 1 ? 'one layer on aluminium' : b.metal ? 'two layers on aluminium' : 'two layers of FR-4'}, ${b.parts.length} parts${b.amps ? `, up to ${b.amps.toFixed(1)} A at ${design.drive.supply} V` : ''}` })) };
  } catch (e) { wait(false); made = before && e.message !== 'Stopped.' ? before : null; if (worker) worker.busy = false; stale(); $('boardnow').textContent = e.message; return; }
  wait(false); worker.busy = false; made = next; at = 0; stale(); showBoard(made.list.length === 1);
};
// "Make the boards" said on another step: they are begun at once, unless they are there, or on their way, for this very design
async function begin() {
  go(3); clearTimeout(waiting); update();
  if (made?.of === isFor() || $('error').textContent) return;
  if (!$('wait').hidden) { if (pause.of === isFor() || !worker?.busy) return; $('make').click(); await new Promise(r => setTimeout(r)); }
  $('make').click();
}
$('again').onclick = async () => {                      // the parts of the board shown stay where they are, moved by hand perhaps
  const was = made, b = was.list[at], pro = was.files[b.path.replace(/pcb$/, 'pro')];
  wait(true); pause.of = was.of; $('boardnow').textContent = '';
  try { const a = await route(b.title, was.files[b.path], pro); made = { ...was, took: lasted(performance.now() - pause.start), files: { ...was.files, [b.path]: a.board }, list: was.list.map(q => q === b ? { ...b, scene: a.scene, metrics: a.metrics } : q) }; worker.busy = false; stale(); showBoard(true); } catch (e) { made = was; if (worker) worker.busy = false; stale(); showBoard(); $('boardnow').textContent = e.message; } finally { wait(false); }
};
async function openBoards(files) {
  if (worker?.busy) worker.stop();
  words2([]);
  const list = [];
  for (const path of Object.keys(files).filter(f => f.endsWith('.kicad_pcb')).sort()) { const a = await ask({ op: 'view', board: files[path] }); list.push({ title: path.startsWith('leds/') ? 'LED board' : path.startsWith('control/') ? 'Controller' : /^board-/.test(path) ? `Board ${path[6].toUpperCase()}` : path.startsWith('board/') ? 'Board' : 'The lamp', path, scene: a.scene, metrics: a.metrics }); }
  made = { files, list, of: isFor() }; at = 0;
  stale(); showBoard();
}

// ---- files

function save(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
document.querySelectorAll('[data-get]').forEach(b => b.onclick = async () => {
  const kind = b.dataset.get, name = K.slug(d.name), whole = structuredClone({ ...input, name: d.name });
  const site = async p => { const r = await fetch(new URL('../' + p, import.meta.url)); if (!r.ok) throw Error(`${p} did not load`); return new Uint8Array(await r.arrayBuffer()); };
  if (kind === 'all' || kind === 'skills') try { b.disabled = true; save(kind === 'all' ? `${name}.zip` : `${name}-skills.zip`, await K.zip(await K.folder(whole, site, kind === 'all' ? made?.files : null)), 'application/zip'); $('took').textContent = kind === 'all' && !made ? 'Packed without a board: none has been made.' : ''; } catch (e) { $('took').textContent = e.message; } finally { b.disabled = false; }
  if (kind === 'board' && made) save(`${name}-board.zip`, await K.zip(Object.fromEntries(Object.entries(made.files).map(([k, v]) => [`${name}-board/${k}`, v]))), 'application/zip');
  if (kind === 'json') save(`${name}.json`, K.designFile(whole), 'application/json');
  if (kind === 'csv') save(`${name}-leds.csv`, E.csv(d), 'text/csv');
  if (kind === 'txt') save(`${name}-lamp.txt`, E.commands(d).join('\n') + '\n', 'text/plain');
  if (kind === 'link') { await navigator.clipboard.writeText(location.href); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 1500); }
});
// ---- two ways to use the page. Standard: a few plain choices, the rest worked out. Expert: every figure. The design is the same
// in both: what an expert has set stays as it is, and is told of

let mode = 'standard', reach = 0.5;
const BRIGHT = [[0.7, 'Gentle'], [1, 'As recommended'], [1.4, 'Strong']], REACH = [[0.25, 'Near the surface'], [0.5, 'Halfway down'], [1, 'On the bottom']];
const OWN = { 'target.mix': 'colours of the LEDs', counts: 'number of LEDs', positions: 'places of the LEDs', emitters: 'LED types', 'target.tint': 'yellowness of the water', 'lamp.beam': 'lens', 'lamp.clusters': 'clusters', 'lamp.margin': 'distance from the edge', 'lamp.pitch': 'distance between clusters', 'lamp.emitter_pitch': 'distance between LEDs',
  'lamp.cover': 'loss in the shield', 'lamp.optics': 'loss in the lens', 'drive.mA': 'current', 'drive.driver': 'driver', 'drive.reserve': 'reserve of light', 'cooling.ambient': 'air round the lamp', 'cooling.limit': 'warmest at the LEDs', 'cooling.sink': 'heatsink', 'board.build': 'way to build the boards', 'board.width': 'width of the boards', 'board.height': 'height of the boards', 'order.assembled': 'boards soldered' };
const own = () => { const plain = E.complete({ preset: d.preset }); return Object.keys(OWN).filter(p => { const v = get(input, p); return v !== undefined && v !== null && JSON.stringify(v) !== JSON.stringify(get(plain, p)); }); };
function plainly() {
  const choose = (id, list, now, other) => { const el = $(id), k = list.find(([f]) => Math.abs(f - now) < 0.02); el.replaceChildren(...(k ? [] : [new Option(other, '')]), ...list.map(([f, t]) => new Option(t, f))); el.value = k ? k[0] : ''; return k?.[0]; };
  choose('bright', BRIGHT, d.target.par / PRESETS[d.preset].par, 'As set in Expert');
  // whole centimetres: the nearest place, if it is within one
  const f = REACH.find(([q]) => Math.abs(q * d.tank.water - d.target.depth) <= 0.5), at = choose('reach', REACH, f ? f[0] : -1, `${d.target.depth} cm down`);
  if (document.activeElement?.dataset.at !== 'tank.water') reach = at;
  $('chosen').textContent = `Worked out for you: ${d.leds.length} LEDs in ${d.channels.length} colours, in the shares our starting values give this kind of tank, and about ${d.watts.day.toFixed(0)} W at midday.`;
  const mine = own(); $('own').hidden = !mine.length; $('ownwhat').textContent = `Set by hand in this design: ${mine.map(p => OWN[p]).join(', ')}.`;
}
function use(m, quiet) {
  mode = m === 'expert' ? 'expert' : 'standard'; document.body.dataset.mode = mode;
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  if (mode === 'standard' && !$('tank').hidden) document.querySelector('[name=look][value=eye]').checked = true;
  if (quiet) return;
  try { localStorage.setItem('ledcraft-mode', mode); } catch { /* not kept, then */ }
  if (d) { fill(); words(); draw(); money(); }
}
document.querySelectorAll('[data-mode]').forEach(b => { if (b !== document.body) b.onclick = () => use(b.dataset.mode); });
$('ownless').onclick = () => { for (const p of own()) put(p, null); update(); };

// ---- the five steps: the tank, the light, the boards, the price, the finished lamp. The page is one; a step shows its part

let stage = 0;
const NEXT = { 1: 'Next: light and LEDs →', 2: 'Next: make the boards →', 3: 'Next: what it costs →', 4: 'Next: the finished lamp →' };
function go(n, quiet) {
  if (n === stage) return; stage = n; document.body.dataset.step = n;
  document.querySelectorAll('[data-go]').forEach(b => { const k = +b.dataset.go; if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); b.classList.toggle('done', k < n); });
  $('back').style.visibility = n > 1 ? '' : 'hidden'; $('next').textContent = NEXT[n] || 'Ask for a quote';
  $('wholetitle').textContent = n === 5 ? 'The finished lamp' : 'On your tank'; if (n === 1 || n === 5) closer(n === 5); if (n === 5) askable();
  if (!quiet) scrollTo({ top: 0 });
  if (d) { draw(); money(); }
}
document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => go(+b.dataset.go); });
$('back').onclick = () => go(stage - 1); $('toboards').onclick = begin;
$('next').onclick = () => stage === 2 ? begin() : stage < 5 ? go(stage + 1) : ($('quoteview').scrollIntoView({ block: 'start' }), $('quote').email.focus({ preventScroll: true }));

// ---- the price (cost.js)

const row = (...cells) => { const tr = document.createElement('tr'); for (const [i, c] of cells.entries()) { const td = document.createElement('td'); if (c instanceof Node) td.append(c); else td.textContent = c; if (i && /^€|^–$/.test(td.textContent)) td.className = 'sum'; tr.append(td); } return tr; };
const heads = (...names) => { const tr = document.createElement('tr'); for (const n of names) { const th = document.createElement('th'); th.textContent = n; if (/^(Boards|Soldering|Shipping|Together|Price|Whole lamp)$/.test(n)) th.className = 'sum'; tr.append(th); } return tr; };
const rowsOf = (title, rows, total) => rows ? [heads(title, 'Price'), ...rows.map(r => { const tr = row(r.what + (r.count > 1 ? `, ${r.count}` : ''), C.range(r)); if (r.by === 'guess') { tr.className = 'guess'; tr.title = 'Our guess: no seller was asked'; tr.cells[1].textContent = '~ ' + tr.cells[1].textContent; } return tr; }), Object.assign(row('Together', C.range(total)), { className: 'best' })] : [];
function money() {
  const o = d.order, c = C.cost(d);
  document.querySelector('.soldered').hidden = o.solder === 'self';
  $('where').textContent = c?.total ? `about ${C.range(c.total)}` : '';
  if (stage === 5) finished();
  if (stage !== 4) return;
  $('costtotal').textContent = c?.total ? C.range(c.total) : c ? C.NO_TOTAL : 'Prices are worked out for boards over the tank only';
  $('costwhat').textContent = c?.total ? `${o.lamps > 1 ? `${o.lamps} lamps, ${C.range(c.each)} each; ` : ''}tax of ${o.tax} % included, boards from ${c.best.name}` : '';
  $('costnote').textContent = c ? `An estimate, not an offer. Board prices follow what the makers' own calculators gave on ${C.READ}; rows with ~ are our guess. Nobody has bought these parts yet: ask the makers with the files below before you decide. We sell nothing and get nothing from them.` : 'Choose "Boards over the tank" in step 3, in Expert.';
  for (const id of ['fabs', 'sizes', 'makes', 'houserows', 'camerarows', 'partrows']) $(id).replaceChildren();
  if (!c) return;
  const link = f => { const a = document.createElement('a'); a.href = f.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = f.name; const s = document.createElement('span'); s.append(a, `, ${f.from}`); return s; };
  $('fabs').replaceChildren(heads('Maker', 'Boards', 'Soldering', 'Shipping', 'Together', ''), ...c.fabs.map(f => { const g = w => { const r = f.rows?.find(q => q.what === w); return r ? r.high ? C.range(r) : '€0' : '–'; }, tr = row(link(f), g('Boards'), g('Soldering'), g('Shipping'), f.total ? C.range(f.total) : '–', f.why || f.notes.join('; ')); ['', 'Boards', 'Soldering', 'Shipping', 'Together'].forEach((n, i) => { tr.cells[i].dataset.name = n; }); if (f === c.best) tr.className = 'best'; return tr; }));
  const now = `${d.panels.list.length}/${d.strings.length}`;
  $('sizes').replaceChildren(heads('Size', 'Drivers', 'Maker', 'Whole lamp', ''), ...C.sizes(input, E.design).slice(0, 5).map(s => { const mine = `${s.boards}/${s.drivers}` === now, b = document.createElement('button'); b.type = 'button'; b.textContent = 'Take this'; b.onclick = () => { put('board.width', s.width); put('board.height', s.height); delete input.positions; update(); }; const tr = row(`${s.boards} of ${s.size} mm`, String(s.drivers), s.fab, C.range(s.total), mine ? 'this design' : b); if (mine) tr.className = 'best'; return tr; }));
  if (c.makes.length) $('makes').replaceChildren(heads('Housing, by who makes it', 'Price'), ...c.makes.map(m => { const tr = row(m.name, C.range(m.total)); if (m === c.house) tr.className = 'best'; return tr; }));
  $('houserows').replaceChildren(...rowsOf('What the housing takes', c.house?.rows, c.house?.total)); $('camerarows').replaceChildren(...rowsOf('Camera', c.camera?.rows, c.camera?.total)); $('partrows').replaceChildren(...rowsOf('Part', c.parts.rows, c.parts.total));
}

// ---- the finished lamp: how it looks, and what somebody asks for building it, about

const closer = on => { $('closer').setAttribute('aria-pressed', on); $('closer').textContent = on ? 'The whole tank' : 'Closer to the lamp'; whole?.closer(on); };
$('closer').onclick = () => closer($('closer').getAttribute('aria-pressed') !== 'true');
function finished() {
  const h = d.house, el = (tag, o, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
  const pick = (name, colour, price, on, change) => { const b = el('button', { type: 'button' }, el('i', {}), el('span', { textContent: name }), el('small', { textContent: price })); b.firstChild.style.setProperty('--c', colour); b.setAttribute('aria-pressed', on); b.onclick = () => { for (const [k, v] of Object.entries(change)) put('housing.' + k, v); update(); }; return b; };
  const focus = [...$('finishes').querySelectorAll('button')].indexOf(document.activeElement), b = h && C.built(d);
  if (!d.panels) $('finishes').replaceChildren(el('p', { className: 'hint', textContent: 'A housing goes round "Boards over the tank": choose them in step 3, in Expert.' }));
  else $('finishes').replaceChildren(
    ...Object.entries(FRAMES).filter(([k]) => FINISHES[k]).flatMap(([k, f]) => { const own = h?.frame.kind === k ? d : E.design({ ...input, housing: { ...input.housing, frame: k, finish: null } }); return [el('b', { textContent: `${f.name} frame` }), ...Object.entries(FINISHES[k]).map(([id, s]) => { const p = C.built(own, { ...s, id }); return pick(s.name, s.colour, p ? C.range(p.each) : '', h?.frame.kind === k && h.finish.id === id, { frame: k, finish: id }); })]; }),
    ...(h ? [el('b', { textContent: 'Lid' }), ...Object.entries(LID_FINISHES).flatMap(([k, all]) => Object.entries(all).map(([id, s]) => pick(s.name, s.colour, k === 'plywood' ? 'wood' : 'aluminium', h.lid.kind === k && h.lidFinish.id === id, { lid: k, lid_finish: id })))] : []));
  if (focus >= 0) $('finishes').querySelectorAll('button')[focus]?.focus();
  const n = d.order.lamps; $('quoteask').hidden = !b;
  $('where').textContent = b ? `built for you: about ${C.range(b.total)}` : '';
  $('quotewhat').textContent = b ? `${n > 1 ? `${n} lamps, ` : ''}${h.finish.name.toLowerCase()}, ${h.lid.kind === 'plywood' ? 'birch plywood' : h.lidFinish.name.toLowerCase()} lid` : '';
  $('quotetotal').textContent = b ? C.range(b.total) : h ? 'No estimate for boards of this size' : 'Choose a frame to see the finished lamp';
  $('quotenote').textContent = b ? `An estimate, not an offer${n > 1 ? `: ${C.range(b.each)} a lamp` : ''}. Tax of ${d.order.tax} % is counted in. The hours of work are our guess, for nobody has built this lamp yet; whoever builds it gives the price.` : '';
  $('quoterows').replaceChildren(...rowsOf('What it is made of', b?.rows.map(r => ({ ...r, by: '' })), b?.total));
  $('quotelink').href = `${HOME}?step=5#${pack(input)}`;
}
// The form is there only where the page's own server takes it: elsewhere, a copy of the page or a phone's file, a link leads to it
const HOME = 'https://ledcraft.hardcraft.ai/', FORM = '/api/forms/ledcraft-quote'; let asked = false;
async function askable() {
  if (asked) return; asked = true;
  try {
    if (!(await fetch(FORM + '/challenge')).ok) return;
    await import(new URL('/api/forms/altcha.js', location.href));
    const w = document.createElement('altcha-widget'); w.setAttribute('challenge', FORM + '/challenge'); w.setAttribute('name', 'altcha'); w.setAttribute('auto', 'onfocus');
    $('quotecheck').append(w); $('quote').hidden = false; $('quoteaway').hidden = true;
  } catch (e) { console.warn(e); }
}
$('quote').onsubmit = async e => {
  e.preventDefault(); const f = e.target, say = t => { $('quotesaid').textContent = t; }, b = d.house && C.built(d); if (!b) return;
  for (const [name, what] of [['email', 'an email address we can answer to'], ['country', 'the country the lamp goes to']]) if (!f[name].checkValidity()) { say(`We need ${what}.`); f[name].focus(); return; }
  const button = f.querySelector('[type=submit]'), check = f.querySelector('altcha-widget'); button.disabled = true; say('Sending…');
  if (!new FormData(f).get('altcha')) { say('Checking that you are not a robot…'); await Promise.race([Promise.resolve(check.verify?.()).catch(() => {}), new Promise(r => setTimeout(r, 30000))]); await new Promise(r => setTimeout(r, 100)); }      // not begun, or too old
  const data = new URLSearchParams(new FormData(f)); if (!data.get('altcha')) { say('The check against robots did not finish. Try again in a moment.'); button.disabled = false; return; }
  const z = E.bounds(d.house.outer);
  data.set('lamp', `${d.name}: ${$('quotewhat').textContent}, ${(z.x1 - z.x0).toFixed(0)} × ${(z.y1 - z.y0).toFixed(0)} cm, ${d.leds.length} LEDs, ${d.house.hang}${d.camera === 'none' ? '' : ', camera'}`); data.set('lamps', d.order.lamps); data.set('estimate', C.range(b.total)); data.set('link', `${HOME}?step=5#${pack(input)}`);
  say('Sending…');
  try {
    const a = await (await fetch(FORM, { method: 'POST', headers: { Accept: 'application/json' }, body: data })).json();
    if (a.ok) { say('Thank you. Your request is in the queue, waiting for a workshop to build the lamps. We write to you when one is found.'); f.message.value = ''; } else say(a.koodi === 'raja' ? 'Too many requests from here just now: try again in an hour.' : 'It was not accepted: check the address, wait a moment and press again.');
  } catch { say('It did not go through. Your design is safe on this page: try again in a moment.'); }
  check.reset?.(); button.disabled = false;               // each check is good for one request
};

$('open').onclick = () => $('file').click();
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) bring(f); };
async function bring(f) {                               // a ZIP, a design or a board, from the button or dropped on the page
  try {
    const got = await K.open(f.name, new Uint8Array(await f.arrayBuffer()));
    take(got.design);
    if (got.board) { go(3); await openBoards(got.board); }
    $('took').textContent = `Opened ${f.name}: ${got.board ? `the design and its board${made.list.length > 1 ? 's' : ''}` : 'the design'}.`;
  } catch (e) { $('took').textContent = e instanceof SyntaxError ? 'That file is broken.' : e.message; }
}
addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('over'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { document.body.classList.remove('over'); const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); bring(f); } });
function take(o) { const old = input; input = o && typeof o === 'object' && !Array.isArray(o) ? o : {}; showDepth = null; if (!update(true)) input = old; }

$('preset').append(...Object.entries(PRESETS).map(([k, p]) => new Option(p.name, k)));
$('driver').append(...Object.entries(DRIVERS).map(([k, p]) => new Option(p.name, k)));
const start = () => { try { if (location.hash.length > 1) take(unpack(location.hash.slice(1))); } catch { /* not ours */ } if (!d) { input = {}; update(true); } };
addEventListener('hashchange', start);
use(new URLSearchParams(location.search).get('mode') ?? (() => { try { return localStorage.getItem('ledcraft-mode'); } catch { return null; } })(), true);
go(+new URLSearchParams(location.search).get('step') === 5 ? 5 : 1, true);
new ResizeObserver(() => { if (d) draw(); }).observe($('views'));
start();
