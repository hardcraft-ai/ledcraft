// SPDX-License-Identifier: Apache-2.0
// The design page: the form, the pictures and the files. What it shows is worked out in engine.js.
import { DRIVERS, EMITTERS, PRESETS } from './data.js';
import * as B from './board.js';
import * as E from './engine.js';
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
  fill(); draw(); words(); stale();
  return true;
}
function fill() {
  for (const el of form.querySelectorAll('[data-at]')) if (el !== document.activeElement || el.tagName === 'SELECT') {
    const own = get(input, el.dataset.at);
    el.value = el.dataset.at === 'lamp.clusters' ? (input.positions ? input.positions.length : own ?? '') : get(d, el.dataset.at) ?? '';
  }
  if (input.tank?.outline) { const b = E.bounds(d.tank.outline); form.querySelector('[data-at="tank.width"]').value = Math.round(b.x1 - b.x0); form.querySelector('[data-at="tank.depth_front_back"]').value = Math.round(b.y1 - b.y0); }
  $('shape').value = input.tank?.outline ? 'own' : d.tank.shape;
  for (const p of ['width', 'depth_front_back']) form.querySelector(`[data-at="tank.${p}"]`).disabled = !!input.tank?.outline;
  $('backwidth').hidden = !!input.tank?.outline || d.tank.shape !== 'trapezoid';
  $('auto').hidden = !input.counts && !input.positions;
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
    d.clusters.forEach(([x, y]) => { g.beginPath(); g.arc(X(x), Y(y), Math.max(9, k * d.lamp.emitter_pitch * 2.4), 0, 7); g.fillStyle = '#f4eddc55'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#f4eddc'; g.stroke(); });
    const r = Math.max(2.2, k * Math.min(0.42, d.lamp.emitter_pitch * 0.45));
    for (const q of d.leds) {
      const e = d.set[q.channel];
      g.beginPath(); g.arc(X(q.x), Y(q.y), r, 0, 7); g.fillStyle = e.colour; g.fill(); g.lineWidth = 1; g.strokeStyle = '#fff'; g.stroke();
      if (r > 5.5) { g.fillStyle = /white/i.test(e.name) ? '#222' : '#fff'; g.font = `700 ${r * 1.2}px system-ui`; g.textBaseline = 'middle'; g.fillText(e.mark, X(q.x), Y(q.y) + 0.5); g.textBaseline = 'alphabetic'; }
    }
  }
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
  for (const [x, y] of d.clusters) {
    const s = P(x, y, L), r = L * Math.tan(d.lamp.beam / 2 * Math.PI / 180) * 0.5, on = d.channels.some(c => l[c] > 0);
    if (!on) continue;
    const e1 = P(x - r * ca, y + r * sa, 0), e2 = P(x + r * ca, y - r * sa, 0), c = E.rgb(E.spectrumAt(d, 0, l)).map(v => Math.round(v ** 0.27 * 255)), gr = g.createLinearGradient(s[0], s[1], s[0], e1[1]);
    gr.addColorStop(0, `rgba(${c},.38)`); gr.addColorStop(1, `rgba(${c},.02)`); poly([s, e1, e2], gr);
  }
  poly(board.map(p => P(...p, L)), '#d9d3c4cc', '#6a6050', 1.5);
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
  $('daywhat').textContent = `${d.target.hours} h from half light to half light, ${d.dli.toFixed(1)} mol/m² a day at ${d.target.depth} cm`;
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
  const facts = [['LEDs in clusters', `${d.leds.length} in ${d.clusters.length}`], ['Drivers', d.strings.length], ['Mean light at the target', `${d.target_field.mean.toFixed(0)} µmol/m²/s`], ['Darkest place there', `${Math.round(100 * d.target_field.min / d.target_field.mean)} % of the mean`],
    ['Mean at the bottom', `${d.floor.mean.toFixed(0)} µmol/m²/s`], ['Power at midday', `${d.watts.day.toFixed(0)} W`], ['Power with all LEDs full', `${d.watts.full.toFixed(0)} W`], ['Heat to carry away, all full', `${d.watts.heat.toFixed(0)} W`], ['Supply', `${d.drive.supply} V, ${d.watts.supply} W or more`]];
  $('facts').replaceChildren(...facts.flatMap(([a, b]) => [Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b })]));
  const notes = d.notes.length ? d.notes : [{ level: 'good', text: 'Nothing stands out.' }];
  $('notes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { className: n.level, textContent: n.text })));
  const head = document.createElement('tr'); for (const t of ['String', 'Channel', 'LEDs', 'Volts', 'mA']) head.append(Object.assign(document.createElement('th'), { textContent: t }));
  $('strings').replaceChildren(head, ...d.strings.map(s => { const tr = document.createElement('tr'); tr.append(cell(dot(d.set[s.channel]), s.id), cell(`${d.channels.indexOf(s.channel) + 1}`), cell(`${s.leds}`), cell(s.volts.toFixed(1)), cell(`${s.mA}`)); return tr; }));
  $('commands').textContent = E.commands(d).join('\n');
}
function drawNow() {
  drawPlan(); drawTank();
  if (dayFrame) { dayFrame.now.setAttribute('x1', dayFrame.X(minute)); dayFrame.now.setAttribute('x2', dayFrame.X(minute)); }
  $('minuteout').textContent = E.clock(minute);
}
function draw() { drawDay(); drawDeep(); drawSpec(); drawNow(); }

// ---- hands on it

form.addEventListener('submit', e => e.preventDefault());
let waiting = 0;
form.addEventListener('input', e => {
  const el = e.target;
  if (el.type === 'number' && el.value !== '' && !Number.isFinite(el.valueAsNumber)) return;
  if (el.dataset.at) {
    const v = el.type === 'number' ? (el.value === '' ? null : el.valueAsNumber) : el.value;
    if (el.id === 'preset') { const keep = input.target?.depth; input.target = keep === undefined ? {} : { depth: keep }; delete input.counts; delete input.positions; if (input.lamp) delete input.lamp.beam; }
    if (/^(tank\.(width|depth|back)|lamp\.(clusters|margin))/.test(el.dataset.at)) delete input.positions;
    put(el.dataset.at, v);
  } else if (el.id === 'shape') {
    delete input.positions;
    if (el.value === 'own') put('tank.outline', structuredClone(d.tank.outline)); else { put('tank.outline', null); put('tank.back', null); put('tank.shape', el.value); }
  } else if (el.id === 'add') {
    if (!el.value) return;
    const all = Object.values(d.target.mix).reduce((a, b) => a + b, 0) || 1;
    put('target.mix', { ...d.target.mix, [el.value]: all * 0.1 }); if (input.counts) input.counts[el.value] = 4;
  } else if (el.dataset.led) {
    if (el.value === '') return;
    if (el.dataset.kind === 'counts') input.counts = { ...d.counts, [el.dataset.led]: el.valueAsNumber };
    else { put('target.mix', { ...Object.fromEntries([...$('mix').querySelectorAll('[data-kind=mix]')].map(i => [i.dataset.led, i.valueAsNumber || 0])) }); if (el.valueAsNumber === 0 && input.counts) delete input.counts[el.dataset.led]; }
  } else return;
  clearTimeout(waiting); waiting = setTimeout(() => update(el.dataset.at === 'target.depth'), 120);
});
// Shallower water than the target: seen to when the number is ready, not at each of its digits
form.addEventListener('change', e => {
  const v = e.target.valueAsNumber;
  if (e.target.dataset.at === 'tank.water' && v >= 5 && (input.target?.depth ?? E.DEFAULTS.target.depth) > v) { put('target.depth', Math.round(v / 2)); clearTimeout(waiting); update(true); }
});
$('mix').addEventListener('focusout', () => setTimeout(fill));
$('auto').onclick = () => { delete input.counts; delete input.positions; update(); };
$('depth').oninput = e => { showDepth = +e.target.value; drawPlan(); };
$('leds').onchange = drawPlan;
$('minute').oninput = e => { minute = +e.target.value; drawNow(); };
document.querySelectorAll('[name=look]').forEach(r => r.onchange = drawTank);
$('play').onclick = () => { playing = playing ? 0 : performance.now(); $('play').textContent = playing ? '❚❚ Stop' : '▶ Play the day'; if (playing) { const from = minute, t0 = playing, run = t => { if (playing !== t0) return; minute = Math.floor(from + Math.max(0, t - t0) / 1000 * 72) % 1440; $('minute').value = minute; drawNow(); requestAnimationFrame(run); }; requestAnimationFrame(run); } };

let held = null;
const plan = $('plan'), spot = e => { const r = plan.getBoundingClientRect(); return [(e.clientX - r.left - map.x) / map.k, (map.y - e.clientY + r.top) / map.k]; };
const nearest = (list, x, y, px) => { let best = -1, least = px / map.k; list.forEach((q, i) => { const s = Math.hypot(q[0] - x, q[1] - y); if (s < least) { least = s; best = i; } }); return best; };
plan.onpointerdown = e => {
  const [x, y] = spot(e), corner = input.tank?.outline ? nearest(input.tank.outline, x, y, 14) : -1, c = nearest(d.clusters, x, y, 18);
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

let made = null, worker = null, look = null;           // made: { files, scene, of: the design it is from, own: came from a file }
const isFor = () => JSON.stringify({ ...input, name: d.name });
const ask = (req, tell) => new Promise((ok, no) => {
  worker ??= new Worker(new URL('router.js', import.meta.url), { type: 'module' });
  worker.onmessage = e => e.data.progress ? tell?.(e.data.progress) : e.data.answer.ok ? ok(e.data.answer) : no(Error(e.data.answer.error));
  worker.onerror = e => no(Error(e.message || 'the router stopped'));
  worker.stop = () => { worker.terminate(); worker = null; no(Error('Stopped.')); };
  worker.postMessage(req);
});
const fault = m => [[m.unconnected_links, 'connections missing'], [m.clearance, 'too close'], [m.edge, 'at the edge'], [m.courtyard, 'parts on each other'], [m.keepout, 'in a kept-out area']].filter(q => q[0]).map(q => q.join(' ')).join(', ');
function stale() {
  document.querySelector('[data-get=board]').disabled = !made;
  $('again').hidden = !made || !!worker?.busy; $('make').textContent = worker?.busy ? 'Stop' : made ? 'Make it new from the design' : 'Make the board';
  if (made && !worker?.busy) $('boardnow').textContent = made.of !== isFor() ? '△ The design has changed since this board was made.' : fault(made.metrics) ? `✕ Not ready: ${fault(made.metrics)}` : `✓ All connected, ${made.metrics.vias} vias. Not built or tested by anyone yet.`;
}
async function route(name, text, project, done) {
  $('pcb').hidden = false;
  const start = performance.now(), first = await ask({ op: 'view', board: text }), nets = new Map(), s = first.scene, keep = look; let drawn = 0;
  worker.busy = true; made = null; stale(); look = keep && keep.size === s.bbox.join() ? keep : null;
  for (const t of s.tracks) { if (!nets.has(t[6])) nets.set(t[6], [[], []]); nets.get(t[6])[0].push(t); }
  for (const v of s.vias) { if (!nets.has(v[4])) nets.set(v[4], [[], []]); nets.get(v[4])[1].push(v); }
  const show = () => { drawn = 0; if (worker?.busy) drawBoard({ ...s, tracks: [...nets.values()].flatMap(n => n[0]), vias: [...nets.values()].flatMap(n => n[1]) }); };
  show();
  try {
    const a = await ask(routing(text, project, true), p => {
      for (const [n, t, v] of p.live || []) nets.set(n, [t, v]);
      if (p.missing !== undefined) $('boardnow').textContent = `Routing: ${p.missing} left, ${((performance.now() - start) / 1000).toFixed(0)} s`;
      drawn ||= requestAnimationFrame(show);
    });
    made = { ...done(a.board), scene: a.scene, metrics: a.metrics };
  } finally { if (worker) worker.busy = false; stale(); }
  drawBoard(made.scene); stale();
}
const words2 = notes => $('boardnotes').replaceChildren(...notes.map(n => Object.assign(document.createElement('li'), { className: n.level, textContent: n.text })));
const size = s => `${Math.round(s.bbox[2] - s.bbox[0])} × ${Math.round(s.bbox[3] - s.bbox[1])} mm`;
$('make').onclick = async () => {
  if (worker?.busy) { worker.stop(); made = null; $('boardnow').textContent = 'Stopped.'; return; }
  const before = made;
  try {
    let said = [];
    if (d.drive.driver !== 'pwm') { put('drive.driver', 'pwm'); update(); said = [{ level: 'look', text: 'The driver was changed to the PWM kind: this board carries those modules.' }]; }
    $('boardnow').textContent = 'Placing the parts…'; await new Promise(r => setTimeout(r, 30));
    const b = B.board(d), n = K.slug(d.name), of = isFor(), from = structuredClone({ ...input, name: d.name }), design = d;
    words2([...said, ...b.notes]);
    await route(n, B.pcb(design, b, n, from), B.project(b, n), text => ({ files: K.boardFiles(design, b, from, text), of }));
    $('boardwhat').textContent = `${size(made.scene)}, ${b.parts.length} parts, up to ${b.amps.toFixed(1)} A at ${design.drive.supply} V`;
  } catch (e) { made ??= before && e.message !== 'Stopped.' ? before : null; stale(); if (!made) $('boardnow').textContent = e.message; }
};
$('again').onclick = async () => {                      // the parts stay where they are, moved by hand perhaps
  const was = made, pcb = Object.keys(was.files).find(f => f.endsWith('.kicad_pcb')), pro = Object.keys(was.files).find(f => f.endsWith('.kicad_pro'));
  try { await route(pcb, was.files[pcb], pro && was.files[pro], text => ({ files: { ...was.files, [pcb]: text }, of: was.of })); } catch (e) { made = was; drawBoard(made.scene); stale(); $('boardnow').textContent = e.message; }
};
async function showBoard(files) {
  const pcb = Object.keys(files).find(f => f.endsWith('.kicad_pcb'));
  if (worker?.busy) worker.stop();
  $('pcb').hidden = false; words2([]);
  const a = await ask({ op: 'view', board: files[pcb] });
  made = { files, scene: a.scene, metrics: a.metrics, of: isFor() }; look = null;
  $('boardwhat').textContent = `${size(a.scene)}, ${a.scene.parts.length} parts, from your file`;
  drawBoard(a.scene); stale();
}
let shown = null;
function drawBoard(s = shown) {
  if (!s || $('pcb').hidden) return;
  shown = s;
  const [g, w, h] = canvas($('pcb')), [x0, y0, x1, y1] = s.bbox, fit = 0.93 * Math.min(w / (x1 - x0), h / (y1 - y0));
  look ??= { size: s.bbox.join(), k: fit, x: (w - fit * (x0 + x1)) / 2, y: (h - fit * (y0 + y1)) / 2 }; look.least = fit * 0.7;
  const { k, x, y } = look, px = v => Math.max(v, 0.6 / k), top = $('upper').checked, low = $('lower').checked;
  g.save(); g.translate(x, y); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
  // the outline's pieces, end to end
  const left = s.edges.map(e => e.slice()), at = left.shift(); g.beginPath();
  if (at) { g.moveTo(at[0], at[1]); g.lineTo(at[2], at[3]); let p = [at[2], at[3]]; while (left.length) { const i = left.findIndex(e => Math.hypot(e[0] - p[0], e[1] - p[1]) < 0.05 || Math.hypot(e[2] - p[0], e[3] - p[1]) < 0.05); if (i < 0) break; const e = left.splice(i, 1)[0]; p = Math.hypot(e[0] - p[0], e[1] - p[1]) < 0.05 ? [e[2], e[3]] : [e[0], e[1]]; g.lineTo(...p); } }
  g.closePath(); g.fillStyle = '#fbf7ec'; g.fill(); g.lineWidth = px(0.4); g.strokeStyle = '#2a241b'; g.stroke();
  for (const [layer, colour, on] of [[1, '#2a78aa99', low], [0, '#b5532acc', top]]) if (on) { g.strokeStyle = colour; for (const t of s.tracks) if (t[5] === layer) { g.lineWidth = px(t[4]); g.beginPath(); g.moveTo(t[0], t[1]); g.lineTo(t[2], t[3]); g.stroke(); } }
  for (const v of s.vias) { g.beginPath(); g.arc(v[0], v[1], v[2] / 2, 0, 7); g.fillStyle = '#6a6050'; g.fill(); }
  if (top) for (const p of s.parts) {
    g.save(); g.translate(p.x, p.y); g.rotate(-p.rot * Math.PI / 180);
    const led = p.footprint.endsWith('LED_3535') && Object.values(d.set).find(e => e.name === p.value);
    for (const q of p.pads) { if (q[7] === 2) { g.beginPath(); g.arc(q[0], q[1], q[2], 0, 7); g.fillStyle = '#eae1cd'; g.fill(); g.lineWidth = px(0.2); g.strokeStyle = '#2a241b'; g.stroke(); } else { g.save(); g.translate(q[0], q[1]); g.rotate(-q[5] * Math.PI / 180); g.fillStyle = '#8d6b2c'; g.fillRect(-q[2], -q[3], 2 * q[2], 2 * q[3]); g.restore(); } }
    if (led) { g.fillStyle = led.colour; g.beginPath(); g.arc(0, 0, 1.75, 0, 7); g.fill(); }
    else if (!/hole/i.test(p.footprint)) { const pico = /Pico/.test(p.footprint), b = pico ? [-10.5, -1.4, 10.5, 49.6] : p.body, inset = pico ? 0 : 0.6; g.fillStyle = pico ? '#176f4155' : '#2a241b22'; g.strokeStyle = '#2a241b'; g.lineWidth = px(0.2); g.beginPath(); g.rect(b[0] + inset, b[1] + inset, b[2] - b[0] - 2 * inset, b[3] - b[1] - 2 * inset); g.fill(); g.stroke(); }
    g.restore();
  }
  g.restore();
  if (top) { g.fillStyle = '#2a241b'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const p of s.parts) { const b = p.body, across = Math.min(b[2] - b[0], b[3] - b[1]) * k; if (across < 13 || /hole/i.test(p.footprint)) continue; const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], a = p.rot * Math.PI / 180, X = x + k * (p.x + c[0] * Math.cos(a) + c[1] * Math.sin(a)), Y = y + k * (p.y + c[1] * Math.cos(a) - c[0] * Math.sin(a)); g.font = `600 ${Math.min(14, across / 2.2)}px system-ui`; g.fillText(p.ref, X, Y); } g.textAlign = 'start'; g.textBaseline = 'alphabetic'; }
}
$('upper').onchange = $('lower').onchange = () => drawBoard();
{
  const el = $('pcb'), fingers = new Map(); let gap = 0;
  const zoom = (f, x, y) => { if (!look) return; f = Math.max(look.least / look.k, Math.min(60 / look.k, f)); look.x = x - (x - look.x) * f; look.y = y - (y - look.y) * f; look.k *= f; requestAnimationFrame(() => drawBoard()); };
  const near = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // the wheel turns the page until the board has been taken hold of, so that it does not catch a passing scroll
  el.tabIndex = 0;
  el.addEventListener('wheel', e => { if (document.activeElement !== el && !e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015), ...near(e)); }, { passive: false });
  el.onpointerdown = e => { fingers.set(e.pointerId, near(e)); el.setPointerCapture(e.pointerId); gap = 0; };
  el.onpointermove = e => {
    const was = fingers.get(e.pointerId), now = near(e);
    if (!was || !look) return;
    fingers.set(e.pointerId, now);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoom(l / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = l; return; }
    look.x += now[0] - was[0]; look.y += now[1] - was[1]; requestAnimationFrame(() => drawBoard());
  };
  el.onpointerup = el.onpointercancel = e => { fingers.delete(e.pointerId); gap = 0; };
  el.ondblclick = () => { look = null; drawBoard(); };
  el.onkeydown = e => { const f = { '+': 1.25, '=': 1.25, '-': 0.8 }[e.key]; if (f) zoom(f, el.clientWidth / 2, el.clientHeight / 2); if (e.key === '0') { look = null; drawBoard(); } };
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
$('open').onclick = () => $('file').click();
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) bring(f); };
async function bring(f) {                               // a ZIP, a design or a board, from the button or dropped on the page
  try {
    const got = await K.open(f.name, new Uint8Array(await f.arrayBuffer()));
    take(got.design);
    if (got.board) await showBoard(got.board);
    $('took').textContent = `Opened ${f.name}: ${got.board ? 'the design and its board' : 'the design'}.`;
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
new ResizeObserver(() => { if (d) draw(); look = null; drawBoard(); }).observe($('views'));
start();
