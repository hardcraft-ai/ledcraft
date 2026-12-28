// SPDX-License-Identifier: Apache-2.0
// The lamp's engine: from a tank and what lives in it to LEDs, their places, strings, light in the water and the
// firmware's settings. No drawing and no files here: the design page and tools/ledcraft.mjs both run this.
// Lengths in cm, x to the right and y towards the viewer's back; depth is measured down from the water's surface.
import { areaOf, colour, inset, join, lattice, split } from './panels.js';
import { DRIVERS, EMITTERS, HEAT, PRESETS, WATER, MODULE } from './data.js';
import * as H from './housing.js';
import { CAMERAS } from './camera.js';
import { MAKES, SOLDER } from './cost.js';

export const NM = Array.from({ length: 31 }, (_, i) => 400 + 10 * i);
const N_WATER = 1.34, KEEP = 0.85;          // KEEP: the share of the supply's voltage a string may take, 4 V at least left for driver and rectifier

// ---- shapes

export const SHAPES = ['rect', 'trapezoid', 'corner', 'bow', 'round', 'ell'];
export function shape(kind, a, b, back) {
  const rnd = v => Math.round(v * 10) / 10;
  if (kind === 'corner') return [[0, b], [0, 0], [a, b]];                                  // the front is at y = 0: the right angle stands in the room's corner
  if (kind === 'bow') return [[a, b], [0, b], [0, rnd(b * 0.25)], ...[1, 2, 3, 4, 5].map(i => [rnd(a * i / 6), rnd(b * 0.25 * (1 - Math.sin(Math.PI * i / 6)))]), [a, rnd(b * 0.25)]];
  if (kind === 'round') return Array.from({ length: 24 }, (_, i) => [rnd(a / 2 + a / 2 * Math.cos(i * Math.PI / 12)), rnd(b / 2 + b / 2 * Math.sin(i * Math.PI / 12))]);
  if (kind === 'trapezoid') { const c = back ?? 0.6 * a, m = Math.max(a, c) / 2; return [[rnd(m - a / 2), 0], [rnd(m + a / 2), 0], [rnd(m + c / 2), b], [rnd(m - c / 2), b]]; }      // `back`: the width at the back
  if (kind === 'ell') return [[0, 0], [a, 0], [a, b / 2], [a / 2, b / 2], [a / 2, b], [0, b]];
  return [[0, 0], [a, 0], [a, b], [0, b]];
}
export const bounds = p => ({ x0: Math.min(...p.map(q => q[0])), x1: Math.max(...p.map(q => q[0])), y0: Math.min(...p.map(q => q[1])), y1: Math.max(...p.map(q => q[1])) });
export function area(p) { let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }); return Math.abs(s) / 2; }
export function inside(p, x, y) {
  let odd = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}
export function toEdge(p, x, y) {
  let least = Infinity;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
    least = Math.min(least, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  });
  return least;
}
// Points of a square grid, `margin` from the edge at least: where light is wanted, or lamps may be
export function grid(p, step, margin = 0) {
  const b = bounds(p), nx = Math.max(1, Math.round((b.x1 - b.x0) / step)), ny = Math.max(1, Math.round((b.y1 - b.y0) / step));
  const sx = (b.x1 - b.x0) / nx, sy = (b.y1 - b.y0) / ny, pts = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = b.x0 + (i + 0.5) * sx, y = b.y0 + (j + 0.5) * sy;
    if (inside(p, x, y) && toEdge(p, x, y) >= margin) pts.push([x, y, i, j]);
  }
  return { pts, nx, ny, sx, sy, ...b };
}

// ---- light

export function spectrum(e) {               // photons of one watt of light by wavelength, µmol/s; sums to its µmol/J
  const w = NM.map(nm => e.lines.reduce((s, [peak, width, share]) => s + share / width * Math.exp(-4 * Math.LN2 * ((nm - peak) / width) ** 2), 0));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((v, i) => v / sum * NM[i] / 119.627);
}
export const absorption = tint => NM.map((nm, i) => WATER[i] + tint * Math.exp(-0.015 * (nm - 440)));
export function emitterAt(e, mA) {          // a little less efficient the harder it is driven: an approximation
  const vf = e.vf + (mA - 700) * 0.0003, wpe = e.wpe * (1 - 0.12 * (mA - 700) / 700), watts = vf * mA / 1000;
  const s = spectrum(e), light = watts * wpe;
  return { vf, watts, light, heat: watts - light, photons: light * s.reduce((a, b) => a + b, 0), spectrum: s.map(v => v * light) };
}
// The light one µmol/s of an emitter gives on a level surface at `depth`, by distance from the point under it, µmol/m²/s:
// a lens of the given beam angle (to half intensity), the surface's reflection and refraction, absorption on the way.
export function profile(s, beam, height, depth, k, cover = 1) {
  const half = Math.min(beam, 120) / 2 * Math.PI / 180, m = -Math.LN2 / Math.log(Math.cos(half));
  const total = s.reduce((a, b) => a + b, 0), r = [], e = [], n = 240, max = 88 * Math.PI / 180;
  const reach = t => height * Math.tan(t) + depth * Math.tan(Math.asin(Math.sin(t) / N_WATER));
  for (let i = 0; i <= n; i++) {
    const t = max * i / n, w = Math.asin(Math.sin(t) / N_WATER), dt = 1e-4;
    const slope = (reach(t + dt) - reach(Math.max(0, t - dt))) / (t > dt ? 2 * dt : t + dt);
    const spread = t < 1e-6 ? 1 / slope ** 2 : Math.sin(t) / (reach(t) * slope);      // solid angle by area, 1/cm²
    const ct = Math.cos(t), cw = Math.cos(w);
    const rs = ((ct - N_WATER * cw) / (ct + N_WATER * cw)) ** 2, rp = ((cw - N_WATER * ct) / (cw + N_WATER * ct)) ** 2;
    const through = s.reduce((a, v, q) => a + v * Math.exp(-k[q] * depth / 100 / cw), 0) / total;
    r.push(reach(t));
    e.push((m + 1) / (2 * Math.PI) * ct ** m * spread * 1e4 * (depth > 0 ? 1 - (rs + rp) / 2 : 1) * through * cover);
  }
  // to even steps of a centimetre, for quick look-up
  const far = Math.ceil(Math.min(400, r[n])), table = new Float64Array(far + 2);
  for (let d = 0, i = 0; d <= far; d++) {
    while (i < n - 1 && r[i + 1] < d) i++;
    const f = Math.max(0, Math.min(1, (d - r[i]) / (r[i + 1] - r[i])));
    table[d] = e[i] + (e[i + 1] - e[i]) * f;
  }
  return table;
}
const look = (t, d) => { const i = d | 0; return i + 1 >= t.length ? 0 : t[i] + (t[i + 1] - t[i]) * (d - i); };

// ---- the design file

export const BUILDS = ['panels', 'tiles', 'one'];
export const DEFAULTS = {
  name: 'my-lamp', preset: 'reef-lps',
  tank: { shape: 'rect', width: 100, depth_front_back: 50, back: null, water: 50, outline: null },      // back: a trapezoid's width there; outline: own corners
  target: { depth: 25, par: null, mix: null, tint: null, hours: null },                      // null: the preset's
  lamp: { height: 20, margin: 6, beam: null, clusters: null, pitch: 14, emitter_pitch: 0.9, cover: 0.92, optics: 0.88 },
  drive: { mA: 500, supply: 48, driver: 'pwm', reserve: 1.25 },
  // panels: ordinary boards of width x height mm at most cover the tank and plug into each other, the LEDs spread evenly (panels.js);
  // tiles: one small LED board a cluster, all alike, and a controller board; one: all on one board
  board: { build: 'panels', width: 570, height: 470 },
  cooling: { ambient: 28, limit: 55, sink: null },                                           // °C round the lamp, °C the LED boards may have at midday, the heatsink's K/W
  // round boards over the tank (housing.js): frame oak, aluminium or none; lid aluminium or plywood; legs or wires; rim: cm of glass above the water;
  // finish and lid_finish: FINISHES and LID_FINISHES there, null for the plain one
  housing: { frame: 'oak', finish: null, lid: 'aluminium', lid_finish: null, hang: 'legs', fan: true, rim: 3 },
  day: { noon: '15:00' },
  camera: 'none',                                                                            // side: a small night camera at the end glass (camera.js)
  order: { lamps: 1, assembled: 1, solder: 'leds', housing: 'cut', tax: 25 },                              // what the price is worked out for (cost.js); tax in %
  counts: null, positions: null, emitters: {},
};
export function complete(d) {
  const o = structuredClone(DEFAULTS);
  for (const [k, v] of Object.entries(d || {})) {
    if (!(k in o)) throw Error(`"${k}" is not a part of a design: ${Object.keys(o).join(', ')}`);
    if (v && typeof v === 'object' && !Array.isArray(v) && o[k] && !['emitters'].includes(k)) {
      for (const f of Object.keys(v)) if (!(f in o[k])) throw Error(`"${k}.${f}" is not known: ${Object.keys(o[k]).join(', ')}`);
      Object.assign(o[k], v);
    } else if (v !== undefined) o[k] = v;
  }
  const p = PRESETS[o.preset];
  if (!p) throw Error(`no preset "${o.preset}": ${Object.keys(PRESETS).join(', ')}`);
  for (const f of ['par', 'mix', 'tint', 'hours']) o.target[f] ??= structuredClone(p[f]);
  o.lamp.beam ??= p.beam;
  const range = (what, v, lo, hi) => { if (!(typeof v === 'number' && v >= lo && v <= hi)) throw Error(`${what} is ${v}: ${lo} to ${hi} expected`); };
  range('tank.width', o.tank.width, 5, 1000); range('tank.depth_front_back', o.tank.depth_front_back, 5, 1000); range('tank.water', o.tank.water, 5, 300);
  range('target.depth', o.target.depth, 0, o.tank.water); range('target.par', o.target.par, 1, 2000); range('target.tint', o.target.tint, 0, 10); range('target.hours', o.target.hours, 1, 16);
  range('lamp.height', o.lamp.height, 2, 200); range('lamp.margin', o.lamp.margin, 0, 200); range('lamp.beam', o.lamp.beam, 20, 120); range('lamp.pitch', o.lamp.pitch, 3, 100);
  range('drive.mA', o.drive.mA, 50, 3000); range('drive.supply', o.drive.supply, 5, 60); range('drive.reserve', o.drive.reserve, 1, 4);
  range('lamp.cover', o.lamp.cover, 0.1, 1); range('lamp.optics', o.lamp.optics, 0.1, 1); range('lamp.emitter_pitch', o.lamp.emitter_pitch, 0.35, 10);
  range('cooling.ambient', o.cooling.ambient, 0, 60); range('cooling.limit', o.cooling.limit, o.cooling.ambient + 5, 90);
  if (o.cooling.sink != null) range('cooling.sink', o.cooling.sink, 0.01, 50);
  range('board.width', o.board.width, 100, 1500); range('board.height', o.board.height, 100, 1500);
  if (!BUILDS.includes(o.board.build)) throw Error(`no build "${o.board.build}": ${BUILDS.join(', ')}`);
  H.check(o.housing); if (o.board.build !== 'panels') o.housing.frame = 'none';
  if (o.lamp.clusters != null) range('lamp.clusters', o.lamp.clusters, 1, 200);
  if (!DRIVERS[o.drive.driver]) throw Error(`no driver "${o.drive.driver}": ${Object.keys(DRIVERS).join(', ')}`);
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(o.day.noon)) throw Error('day.noon is HH:MM');
  if (!SHAPES.includes(o.tank.shape)) throw Error(`no shape "${o.tank.shape}": ${SHAPES.join(', ')}, or give the corners in tank.outline`);
  if (o.tank.shape === 'trapezoid') { o.tank.back ??= Math.round(0.6 * o.tank.width); range('tank.back', o.tank.back, 5, 1000); }
  o.tank.outline ??= shape(o.tank.shape, o.tank.width, o.tank.depth_front_back, o.tank.back);
  if (!(o.tank.outline.length >= 3 && o.tank.outline.length <= 100 && o.tank.outline.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)))) throw Error('tank.outline is three corners or more, [x, y] each');
  if (!(o.camera in CAMERAS)) throw Error(`camera is "${o.camera}": ${Object.keys(CAMERAS).join(', ')}`);
  if (!(o.order.solder in SOLDER)) throw Error(`order.solder is "${o.order.solder}": ${Object.keys(SOLDER).join(', ')}`);
  if (!(o.order.housing in MAKES)) throw Error(`order.housing is "${o.order.housing}": ${Object.keys(MAKES).join(', ')}`);
  if (!(Number.isInteger(o.order.lamps) && o.order.lamps >= 1 && o.order.lamps <= 100)) throw Error('order.lamps is a whole number from 1 to 100');
  if (!(Number.isInteger(o.order.assembled) && o.order.assembled >= 1 && o.order.assembled <= 100)) throw Error('order.assembled is a whole number from 1 to 100');
  if (!(o.order.tax >= 0 && o.order.tax <= 50)) throw Error('order.tax is 0 to 50 %');
  const set = { ...EMITTERS };
  for (const [k, v] of Object.entries(o.emitters)) set[k] = { ...(EMITTERS[k] || { mark: '?', colour: '#888888', max: 1000 }), ...v };
  o.channels = Object.keys(o.counts || o.target.mix).filter(k => (o.counts || o.target.mix)[k] > 0);
  if (!o.channels.length) throw Error('no LEDs in the mix');
  for (const k of o.channels) {
    if (!set[k]) throw Error(`no emitter "${k}": ${Object.keys(set).join(', ')}, or describe it under "emitters"`);
    if (!Array.isArray(set[k].lines) || !(set[k].wpe > 0 && set[k].wpe < 1) || !(set[k].vf > 0)) throw Error(`emitter "${k}" needs lines, wpe and vf`);
  }
  o.set = set;
  return o;
}

// ---- places of the clusters

function spots(o) {
  const p = o.tank.outline, b = bounds(p), w = b.x1 - b.x0, h = b.y1 - b.y0;
  const m = Math.min(o.lamp.margin, 0.4 * Math.min(w, h));
  const rect = p.length === 4 && p.every(([x, y]) => (x === b.x0 || x === b.x1) && (y === b.y0 || y === b.y1));
  let n = o.lamp.clusters || Math.max(1, Math.round(area(p) / o.lamp.pitch ** 2));
  if (rect) {                                                // rows and columns, as near to square as n lets
    let best = null;
    for (let rows = 1; rows <= n; rows++) {
      const cols = Math.max(1, Math.round(n / rows)), off = Math.abs(rows * cols - n) / n + Math.abs(Math.log((w / cols) / (h / rows)));
      if ((!best || off < best.off)) best = { rows, cols, off };
    }
    const at = (i, k, lo, size) => lo + Math.min(size - m, Math.max(m, (i + 0.5) * size / k));
    return Array.from({ length: best.rows * best.cols }, (_, i) => [at(i % best.cols, best.cols, b.x0, w), at(Math.floor(i / best.cols), best.rows, b.y0, h)]);
  }
  // any other shape: each cluster moves to the middle of the area nearest to it, until they stand evenly
  let lit = grid(p, Math.max(w, h) / 60).pts, may = lit.filter(q => toEdge(p, q[0], q[1]) >= m);
  if (!may.length) may = [lit.reduce((a, q) => toEdge(p, q[0], q[1]) > toEdge(p, a[0], a[1]) ? q : a)];
  n = Math.min(n, may.length);
  const c = Array.from({ length: n }, (_, i) => may[Math.floor((i + 0.5) * may.length / n)].slice(0, 2));
  for (let round = 0; round < 60; round++) {
    const sum = c.map(() => [0, 0, 0]);
    for (const [x, y] of lit) {
      let near = 0, d = Infinity;
      c.forEach((q, i) => { const e = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (e < d) { d = e; near = i; } });
      sum[near][0] += x; sum[near][1] += y; sum[near][2]++;
    }
    c.forEach((q, i) => {
      if (!sum[i][2]) return;
      const x = sum[i][0] / sum[i][2], y = sum[i][1] / sum[i][2];
      if (inside(p, x, y) && toEdge(p, x, y) >= m) { q[0] = x; q[1] = y; return; }
      const best = may.reduce((a, t) => (t[0] - x) ** 2 + (t[1] - y) ** 2 < (a[0] - x) ** 2 + (a[1] - y) ** 2 ? t : a);
      q[0] = best[0]; q[1] = best[1];
    });
  }
  return c;
}
// Places within a cluster: rings of a honeycomb
function ring(n, pitch) {
  const all = [];
  for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) all.push([pitch * (q + r / 2), pitch * r * Math.sqrt(3) / 2]);
  return all.sort((a, b) => Math.round((Math.hypot(...a) - Math.hypot(...b)) * 1e6) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])).slice(0, n);
}
// Every colour spread over the clusters as evenly as it goes, the fullest channel first
function share(o, counts, clusters) {
  const holds = clusters.map(() => []);
  for (const k of [...o.channels].sort((a, b) => counts[b] - counts[a])) {
    const mine = clusters.map(() => 0);
    for (let i = 0; i < counts[k]; i++) {
      let best = 0, score = -Infinity;
      const least = Math.min(...mine);
      clusters.forEach((c, j) => {
        if (mine[j] > least) return;
        let near = 1e3;
        clusters.forEach((e, q) => { if (mine[q] > least) near = Math.min(near, Math.hypot(c[0] - e[0], c[1] - e[1])); });
        const s = near - 3 * holds[j].length;
        if (s > score + 1e-9) { score = s; best = j; }
      });
      mine[best]++;
      holds[best].push(k);
    }
  }
  return holds;
}
const leaves = o => Math.min(o.drive.supply * KEEP, o.drive.supply - MODULE.drop - (o.drive.supply <= 24 ? 1.2 : 0));      // V for a string; a round plug has the rectifier's diodes too
const most = (o, vf) => Math.max(1, Math.floor(leaves(o) / vf + 1e-9));    // LEDs in a string
// The fewest: the module gives no less than 6 V. A little more is asked for, as a warm LED takes less, where the supply allows it
const modules = o => o.drive.driver === 'pwm' && o.board.build !== 'one';
const fewest = (o, vf) => { if (!modules(o)) return 1; const full = most(o, vf), n = Math.ceil(1.05 * MODULE.least / vf); return n <= full ? n : Math.min(full, Math.ceil(MODULE.least / vf)); };
const enough = (o, vf, n) => { const low = fewest(o, vf); while (n > 0 && Math.floor(n / Math.ceil(n / most(o, vf))) < low) n++; return n; };      // n LEDs or a few more, in strings none too short
const enoughOn = (o, vf, n, boards) => {     // the same for n LEDs on each of so many small boards, whose chains are joined
  const low = fewest(o, vf), full = most(o, vf), short = n => { const k = Math.ceil(n / full); return [Math.floor(n / k), Math.ceil(n / k)].some(z => Math.floor(boards / Math.ceil(boards / Math.max(1, Math.floor(full / z)))) * z < low); };
  while (short(n) && n < 60) n++; return n;
};
// One LED board, the same for every cluster: a row for each chain of a colour, the longest in the middle, wires at both
// ends, so that one copper layer does without crossings. Lengths in mm from the middle of the LEDs, x to the right and
// y down on the board's LED side. A chain too long for a row turns round at its end.
export const TILE = { side: 8, strip: 7.5, least: 16 };         // beside the rows, above and below them, half the least width
export function tile(o, per, on) {
  const pitch = Math.max(8, o.lamp.emitter_pitch * 10), chains = [];
  for (const k of o.channels) for (let left = per[k], n = Math.ceil(left / most(o, on[k].vf)), i = 0; n > 0; n--, i++) { const size = Math.ceil(left / n); left -= size; chains.push({ channel: k, id: o.set[k].mark + 'abcdefghijklmnopqrstuvwxyz'[i], size }); }
  const rowsAt = w => chains.reduce((s, c) => s + Math.ceil(c.size / w), 0), half = w => Math.max(TILE.least, w * pitch / 2 + TILE.side), tall = n => (n * pitch) / 2 + TILE.strip;
  let wide = 1; for (let w = 2; w <= 40; w++) { const f = v => Math.max(half(v), tall(rowsAt(v))) + 0.01 * half(v); if (f(w) < f(wide) - 1e-9) wide = w; }
  const sorted = [...chains].sort((a, b) => a.size - b.size), rank = c => (sorted.indexOf(c) % 2 ? 1 : -1) * (sorted.length - sorted.indexOf(c));
  const rows = rowsAt(wide); let row = 0;
  for (const c of chains.sort((a, b) => rank(a) - rank(b))) {
    const n = Math.ceil(c.size / wide); c.leds = [];
    for (let j = 0, left = c.size; j < n; j++, row++, left -= wide) {
      const here = Math.min(wide, left), way = j % 2 ? -1 : 1, from = n === 1 ? -(here - 1) / 2 : -(wide - 1) / 2;
      for (let i = 0; i < here; i++) c.leds.push({ x: way * (from + i) * pitch, y: (row - (rows - 1) / 2) * pitch, way });
    }
  }
  return { chains, pitch, wide, rows, half: half(wide), tall: tall(rows) };
}
function strings(o, leds, on, one) {
  const out = [];
  if (one) {                                 // whole chains, joined through the neighbouring boards
    for (const k of o.channels) {
      let s = 0;
      for (const c of one.chains.filter(q => q.channel === k)) {
        const left = leds.filter(l => l.chain === c.id && !l.link), n = Math.ceil(left.length / Math.max(1, Math.floor(most(o, on[k].vf) / c.size)));
        let at = left.reduce((a, l) => (!a || l.x + l.y < a.x + a.y ? l : a), null);
        for (let i = 0; i < n; i++) {
          const size = Math.ceil(left.length / (n - i)), id = `${o.set[k].mark}${++s}`, over = []; let place = 0;
          while (over.length < size) {
            const next = left.reduce((a, l) => (!a || Math.hypot(l.x - at.x, l.y - at.y) < Math.hypot(a.x - at.x, a.y - at.y) ? l : a), null);
            left.splice(left.indexOf(next), 1); over.push(next.cluster); at = next;
            for (const l of leds) if (l.cluster === next.cluster && l.chain === c.id) { l.string = id; l.place = ++place; }
          }
          out.push({ id, channel: k, leds: place, volts: place * on[k].vf, mA: o.drive.mA, chain: c.id, clusters: over });
        }
      }
    }
    return out;
  }
  for (const k of o.channels) {
    const full = most(o, on[k].vf), left = leds.filter(l => l.channel === k);
    const n = Math.ceil(left.length / full);
    let at = left.reduce((a, l) => (!a || l.x + l.y < a.x + a.y ? l : a), null);
    for (let s = 0; s < n; s++) {
      const size = Math.ceil(left.length / (n - s)), mine = [];
      while (mine.length < size) {
        const next = left.reduce((a, l) => (!a || Math.hypot(l.x - at.x, l.y - at.y) < Math.hypot(a.x - at.x, a.y - at.y) ? l : a), null);
        left.splice(left.indexOf(next), 1); mine.push(next); at = next;
      }
      const id = `${o.set[k].mark}${s + 1}`;
      mine.forEach((l, i) => { l.string = id; l.place = i + 1; });
      out.push({ id, channel: k, leds: mine.length, volts: mine.length * on[k].vf, mA: o.drive.mA });
    }
  }
  return out;
}

// ---- all of it

export function design(input) {
  // Left to itself, a cluster has enough LEDs to mix its colours: fewer clusters if they would be nearly empty
  const build = input?.board?.build ?? DEFAULTS.board.build, own = input?.lamp?.clusters || input?.positions, alike = build === 'tiles';
  if (own || build === 'panels') return lay(input);
  const first = lay(alike ? { ...input, board: { build: 'one' } } : input), few = Math.min(9, first.channels.length + 3), n = first.clusters.length;
  const enough = first.leds.length >= few * n, most = enough ? n : Math.max(1, Math.round(first.leds.length / few));
  if (!alike) return enough ? first : lay({ ...input, lamp: { ...input?.lamp, clusters: most } });
  // boards that are all alike take whole numbers of each colour: the number of boards that wastes the fewest LEDs
  let best = null;
  for (let t = most; t >= Math.max(1, Math.ceil(0.7 * most)); t--) { const c = first.channels.reduce((s, k) => s + t * alikeOn(first.counts[k], t), 0) + 1.5 * t; if (!best || c < best.c) best = { t, c }; }
  return lay({ ...input, lamp: { ...input?.lamp, clusters: best.t } });
}
const alikeOn = (count, boards) => { const near = Math.max(1, Math.round(count / boards)); return near * boards >= 0.88 * count ? near : near + 1; };      // the reserve may give a little
function lay(input) {
  const o = complete(input), p = o.tank.outline, k = absorption(o.target.tint), pass = o.lamp.cover * o.lamp.optics;
  const fill = inset(p, Math.max(1, o.lamp.margin - 4, H.wall(o.housing))), house = o.board.build === 'panels' ? H.build(o, fill, inside, toEdge) : null;      // the frame no wider than the tank
  const on = {}, sheets = o.board.build === 'panels' ? split(fill, [o.board.width / 10, o.board.height / 10], inside) : null;
  const clusters = sheets ? sheets.map(s => { const b = bounds(s.line); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }) : o.positions || spots(o), notes = [], say = (level, text, plain) => notes.push(plain ? { level, text, plain } : { level, text });      // plain: also for one who does not know LEDs
  const tiles = o.board.build === 'tiles', per = {};
  for (const c of o.channels) on[c] = emitterAt(o.set[c], o.drive.mA);
  const lit = grid(p, Math.max(2, Math.sqrt(area(p) / 500)));
  // what a µmol/s of each colour gives on average at the target depth, the clusters alike; LEDs spread over boards: evenly
  const even = sheets ? sheets.flatMap(s => grid(s.line, 4).pts) : clusters;
  const gain = {};
  for (const c of o.channels) {
    const t = profile(on[c].spectrum, o.lamp.beam, o.lamp.height, o.target.depth, k, pass);
    gain[c] = lit.pts.reduce((s, [x, y]) => s + even.reduce((a, q) => a + look(t, Math.hypot(x - q[0], y - q[1])), 0) / even.length, 0) / lit.pts.length;
  }
  const mix = o.target.mix, all = o.channels.reduce((s, c) => s + (mix[c] || 0), 0), counts = {}, peak = {};
  for (const c of o.channels) {
    const flux = o.target.par * (all ? (mix[c] || 0) / all : 1 / o.channels.length) / gain[c];
    counts[c] = o.counts ? Math.round(o.counts[c]) : Math.max(1, Math.ceil(flux * o.drive.reserve / on[c].photons));
    if (counts[c] > 500) throw Error(`${counts[c]} LEDs of ${c}: too little of the light gets there`);
    if (tiles) {                             // the same number on every board; a little of the reserve may go, never all of it
      const n = clusters.length;
      per[c] = enoughOn(o, on[c].vf, o.counts ? Math.max(1, Math.ceil(counts[c] / n)) : alikeOn(counts[c], n), n);
      if (o.counts && per[c] * n !== counts[c]) say('look', `${o.set[c].name}: ${per[c] * n} LEDs instead of ${counts[c]}, so that all ${n} LED boards are alike and no string is too short for its driver.`);
      counts[c] = per[c] * n;
    }
    if (sheets) {                            // by each board's area, so that boards alike get alike LEDs
      const areas = sheets.map(s => areaOf(s.line)), whole = areas.reduce((a, b) => a + b), part = f => areas.map(a => f(counts[c] * a / whole - 1e-6)), sum = l => l.reduce((a, b) => a + b);
      let each = part(Math.round); if (sum(each) < 0.88 * counts[c]) each = part(Math.ceil);
      each = each.map(n => enough(o, on[c].vf, n));
      if (o.counts && sum(each) !== counts[c]) say('look', `${o.set[c].name}: ${sum(each)} LEDs instead of ${counts[c]}, so that boards of the same shape are alike and no string is too short for its driver.`);
      sheets.forEach((s, i) => { (s.per ??= {})[c] = each[i]; }); counts[c] = sum(each);
    }
    peak[c] = 100 * flux / (counts[c] * on[c].photons);
  }
  const one = tiles ? tile(o, per, on) : null, leds = [];
  const panels = sheets ? cover(o, sheets, on, leds) : null;
  const holds = panels ? clusters.map((_, i) => leds.filter(l => l.cluster === i + 1).map(l => l.channel)) : one ? clusters.map(() => one.chains.flatMap(c => c.leds.map(() => c.channel))) : share(o, counts, clusters);
  if (panels) ;
  else if (one) clusters.forEach((q, i) => one.chains.forEach(c => c.leds.forEach((l, j) => leds.push({ channel: c.channel, cluster: i + 1, x: q[0] - l.x / 10, y: q[1] - l.y / 10, chain: c.id, link: j }))));
  else
  holds.forEach((h, i) => { const at = ring(h.length, o.lamp.emitter_pitch); h.forEach((channel, j) => leds.push({ channel, cluster: i + 1, x: clusters[i][0] + at[j][0], y: clusters[i][1] + at[j][1] })); });
  const runs = panels ? panels.strings : strings(o, leds, on, one);

  const tables = new Map();
  // Light by channel at a depth, at given levels (% of full current; default the day's peak). Light falls a little less
  // than the current: left out.
  function field(depth, level = peak, step) {
    const g = step ? grid(p, step) : lit;
    for (const c of o.channels) if (!tables.has(c + depth)) tables.set(c + depth, profile(on[c].spectrum, o.lamp.beam, o.lamp.height, depth, k, pass));
    if (tables.size > 400) for (const key of [...tables.keys()].slice(0, 200)) if (!o.channels.some(c => key === c + depth)) tables.delete(key);
    const by = o.channels.map(c => {
      const t = tables.get(c + depth), mine = leds.filter(l => l.channel === c), each = on[c].photons * (level[c] || 0) / 100;
      return g.pts.map(([x, y]) => mine.reduce((s, l) => s + look(t, Math.hypot(x - l.x, y - l.y)), 0) * each);
    });
    const par = g.pts.map((_, i) => by.reduce((s, b) => s + b[i], 0));
    return { grid: g, by, par, mean: par.reduce((a, b) => a + b, 0) / par.length, min: Math.min(...par), max: Math.max(...par) };
  }
  const target = field(o.target.depth), floor = field(o.tank.water), top = field(Math.min(5, o.tank.water));
  // how much the colour changes from place to place: the greatest difference of a colour's share from its mean, in points
  const tone = Math.max(...target.by.map(b => { const m = b.reduce((x, y) => x + y, 0) / target.par.reduce((x, y) => x + y, 0); return Math.max(...b.map((v, i) => target.par[i] > target.mean * 0.2 ? Math.abs(v / target.par[i] - m) : 0)); })) * 100;
  const full = o.channels.reduce((s, c) => s + counts[c] * on[c].watts, 0), day = o.channels.reduce((s, c) => s + counts[c] * on[c].watts * Math.min(100, peak[c]) / 100, 0);
  const heat = o.channels.reduce((s, c) => s + counts[c] * on[c].heat, 0);

  for (const c of o.channels) {
    if (peak[c] > 100) say('bad', `${o.set[c].name}: ${counts[c]} LEDs are too few, the target takes ${Math.round(peak[c])} % of their light.`);
    if (o.drive.mA > o.set[c].max) say('bad', `${o.set[c].name}: ${o.drive.mA} mA is above the ${o.set[c].max} mA it is taken to stand.`);
    if (o.set[c].vf > leaves(o)) say('bad', `${o.set[c].name}: one LED needs more voltage than a ${o.drive.supply} V supply leaves.`);
    if (peak[c] < DRIVERS[o.drive.driver].floor * 1.5) say('look', `${o.set[c].name} runs at ${peak[c].toFixed(0)} % at midday, close to the driver's lowest level (${DRIVERS[o.drive.driver].floor} %). Fewer LEDs or less current dims better.`);
  }
  if (DRIVERS[o.drive.driver].floor >= 1) say('look', `This driver goes from ${DRIVERS[o.drive.driver].floor} % straight to off: no moonlight, and the dawn starts with a step. A deep-dimming driver has both.`);
  if (o.drive.driver === 'pwm') say('look', 'At 1 kHz a camera may see stripes. The other drivers keep the LED current steady or switch it faster.');
  if (o.channels.length > 8) say('bad', 'The firmware has eight channels.');
  if (target.min / target.mean < 0.4) say('look', `Uneven: the darkest place at the target depth has ${Math.round(100 * target.min / target.mean)} % of the mean. ${panels ? 'A' : 'More clusters, a'} wider lens or a higher lamp evens it.`);
  if (top.max > 3 * o.target.par) say('look', `Just under the surface it is ${Math.round(top.max / o.target.par)} times as bright as at the target depth: mind what grows high up.`, true);
  if (tone > 12) say('look', `Colours do not mix everywhere: a colour's share is up to ${tone.toFixed(0)} points off its mean. ${panels ? 'More LEDs at less current' : 'Closer clusters'} or a higher lamp helps.`);
  if (clusters.some(q => !inside(p, q[0], q[1]))) say('look', 'A cluster stands outside the tank.');
  const crowd = Math.max(...holds.map(h => h.length));
  if (!one && !panels && crowd > 12) say('look', `${crowd} LEDs in one cluster: more clusters spread the heat and the light.`);
  if (o.drive.supply > 60) say('bad', 'Keep the supply at 60 V or less.');

  if (modules(o) && runs.some(r => r.volts < MODULE.least - 1e-6)) say('bad', `The driver modules need strings of ${MODULE.least} V or more. ${o.drive.supply} V leaves room for too few LEDs in a string: a higher supply voltage.`);

  const warm = panels ? spread(o, on, peak, panels, house) : cooling(o, on, counts, peak, clusters, leds, one);
  if (panels) {
    if (o.positions || o.lamp.clusters) say('look', 'Clusters placed by hand are for the other two ways to build: here the LEDs are spread evenly over the boards.');
    if (warm.board > o.cooling.limit) say('look', `The boards get ${warm.board.toFixed(0)} °C under the LEDs at midday, ${o.cooling.limit} °C was allowed. More LEDs at less current, a smaller "From the edge" so that the boards are larger, or ${house && !house.fans.length ? 'a fan' : 'cooler air round it'}.`);
    if (modules(o) && warm.air > MODULE.air) say('look', `The air round the driver modules gets ${warm.air.toFixed(0)} °C at midday; they are meant for ${MODULE.air} °C at most. ${house && !house.fans.length ? 'A fan, or c' : 'C'}ooler air round the lamp.`);
    if (warm.full > 75) say('look', `With every LED full the boards would get ${warm.full.toFixed(0)} °C: the firmware dims from 60 °C on.`);
    if (house) {
      if (house.hang === 'legs' && house.rest < 5) say('look', `The frame's lower edge would be ${(house.below / 10).toFixed(1)} cm under the LEDs, ${house.rest < 0 ? 'below' : 'on'} the edge of the glass: hang the lamp higher, ${Math.ceil(house.below / 10 + o.housing.rim + 0.5)} cm above the water or more.`, true);
      if (house.frame.kind === 'aluminium' && house.lid.kind === 'aluminium') say('look', 'Frame and lid of metal leave the radio only the way down, through the shield: Wi-Fi and Bluetooth reach less far. Oak or a plywood lid lets them through.', true);
      if (house.fans.length && warm.still > 60) say('look', `With the fan stopped the boards would get ${warm.still.toFixed(0)} °C at midday: the firmware notices and dims.`, true);
    }
    const long = runs.reduce((s, r) => s + r.leds / most(o, on[r.channel].vf), 0) / runs.length;
    if (runs.length > 8 && long < 0.4) say('look', `${runs.length} driver modules with few LEDs each: every board drives its own. They cost more than the LEDs do. Fewer colours, or larger boards, take fewer.`);
    if (panels.list.length > 8) say('look', `The controller's outputs reach ${panels.list.length} boards: not tried with that many.`);
  }
  if (!panels && o.cooling.sink != null && warm.board > o.cooling.limit) say('look', `The LED boards get ${warm.board.toFixed(0)} °C at midday, ${o.cooling.limit} °C was allowed: a heatsink of ${warm.need.toFixed(2)} K/W or less.`);
  if (!panels && o.cooling.sink != null && warm.full > 60) say('look', `With every LED full the LED boards would get ${warm.full.toFixed(0)} °C: the firmware dims from 60 °C on.`);
  if (!panels && warm.need <= 0.02) say('bad', 'No heatsink keeps the LED boards that cool: allow more in cooling.limit, or more clusters.');
  if (warm.chip > HEAT.chip) say('bad', `The hottest LEDs get about ${warm.chip.toFixed(0)} °C inside. Less current, more LEDs.`);
  if (one && Math.max(one.half, one.tall) > 50) say('look', `The LED boards are ${Math.round(2 * one.half)} × ${Math.round(2 * one.tall)} mm. Up to 100 × 100 mm they are cheap: more clusters make them smaller.`);

  return { ...o, on, per, tile: one, panels, house, clusters, holds, leds, counts, peak, strings: runs, field, target_field: target, floor, top, tone, absorb: k, notes,
    watts: { full, day, heat, supply: Math.ceil(full / 0.9 / 0.8 / 10) * 10, sink: warm }, points: curve(o, peak),
    dli: 0, ...daily(o, peak, target.mean) };
}

// The boards that cover the tank, with their LEDs and strings: those of one outline are one type
function cover(o, sheets, on, leds) {
  const types = [], list = sheets.map((s, i) => {
    const b = bounds(s.line), at = [b.x0, b.y0], line = s.line.map(q => [q[0] - at[0], q[1] - at[1]]), w = b.x1 - b.x0, h = b.y1 - b.y0, key = line.map(q => q.map(v => Math.round(v * 20)).join()).join(' ');
    let t = types.find(q => q.key === key);
    if (!t) {
      const n = o.channels.reduce((a, c) => a + s.per[c], 0), box = line.length === 4 && Math.abs(areaOf(line) - w * h) < 0.01;
      if (!n) throw Error('A board without LEDs: allow larger boards, or more LEDs.');
      const places = box ? lattice(w, h, n) : spots({ tank: { outline: line }, lamp: { margin: Math.min(1.5, 0.2 * Math.min(w, h)), clusters: n } });
      if (places.length < n) throw Error('The LEDs do not fit on the boards.');
      const is = colour(places, Object.fromEntries(o.channels.filter(c => s.per[c]).map(c => [c, s.per[c]])), box && sheets.length > 1 ? [w, h] : null);
      const mine = places.map((q, k) => ({ channel: is[k], x: q[0], y: q[1] }));
      types.push(t = { key, line, w, h, area: areaOf(line), leds: mine, strings: strings(o, mine, on, null), boards: [] });
    }
    t.boards.push(i);
    return { at, line: s.line, row: s.row, col: s.col, type: types.indexOf(t) };
  });
  const name = (i, id) => list.length > 1 ? `${i + 1}.${id}` : id, runs = [], amps = list.map(p => types[p.type].leds.reduce((s, l) => s + on[l.channel].watts, 0) / 0.9 / o.drive.supply);
  list.forEach((p, i) => {
    const t = types[p.type];
    for (const l of t.leds) leds.push({ ...l, cluster: i + 1, x: p.at[0] + l.x, y: p.at[1] + l.y, string: name(i, l.string) });
    for (const s of t.strings) runs.push({ ...s, id: name(i, s.id), clusters: [i + 1] });
  });
  return { list, types, strings: runs, amps, ...join(list, types, amps, o.drive.supply <= 24, inside) };
}
// Boards of ordinary FR-4 cool themselves: each LED's heat spreads in the copper of its own patch, and goes to the air from
// both faces. test/thermal.mjs solves the same patch step by step.
export function patch(cm2) {                 // K/W from under the LED to the air, for a patch of that area
  const a = cm2 / 1e4, b = Math.sqrt(a / Math.PI);
  return 1 / (HEAT.sheet.dark * a) + Math.max(0, Math.log(b / HEAT.fr4.spot) - 0.75) / (2 * Math.PI * HEAT.fr4.copper);
}
function spread(o, on, peak, panels, house) {
  const all = panels.list.reduce((s, p) => s + panels.types[p.type].area, 0), blow = { now: 1 }, over1 = (t, lost) => house ? H.rise(house, lost / (t.area / 1e4), blow.now, all) : lost / (HEAT.sheet.dark * t.area / 1e4);
  const drivers = (t, share) => { const [idle, work, amp] = HEAT.fr4.driver; return t.strings.reduce((s, r) => s + o.drive.supply * (idle + (work + amp * o.drive.mA / 1000) * share(r.channel)), 0); };
  const air = share => o.cooling.ambient + (house ? Math.max(...panels.types.map(t => H.rise(house, (drivers(t, share) + t.leds.reduce((s, l) => s + on[l.channel].heat * share(l.channel), 0)) / (t.area / 1e4), blow.now, all, true))) : 0);
  const c = o.cooling, day = k => Math.min(100, peak[k]) / 100, at = share => Math.max(...panels.types.map(t => {
    const each = t.area / t.leds.length, lost = drivers(t, share);
    return over1(t, lost + t.leds.reduce((s, l) => s + on[l.channel].heat * share(l.channel), 0)) + Math.max(...t.leds.map(l => on[l.channel].heat * share(l.channel))) * (patch(each) - 1 / (HEAT.sheet.dark * each / 1e4));
  }));
  const over = Math.max(...o.channels.map(k => on[k].heat * day(k) * (HEAT.pad.panels + (o.set[k].rth ?? HEAT.led)))), still = (blow.now = 0, c.ambient + at(day));
  const run = share => { let v = 1; for (let i = 0; i < 40; i++) { blow.now = v; v += 0.5 * (H.speed(c.ambient + at(share)) - v); } blow.now = v; return [c.ambient + at(share), v]; };      // the firmware's fan follows the thermometer
  const [board, fan] = house?.fans.length ? run(day) : [still, 0], round = air(day), [full] = house?.fans.length ? run(() => 1) : [c.ambient + at(() => 1)];
  return { fan, air: round, still, day: panels.list.reduce((s, p) => s + panels.types[p.type].leds.reduce((a, l) => a + on[l.channel].heat * day(l.channel), 0), 0), need: null, board, full, chip: board + over, over };
}

// Temperatures, °C, with the heat going from chip to pad to aluminium to heatsink to air. need: the heatsink that keeps the
// LED boards at the limit at midday, K/W; dark and bare: a level aluminium sheet that does the same, cm²
function cooling(o, on, counts, peak, clusters, leds, one) {
  const c = o.cooling, at = share => o.channels.reduce((s, k) => s + counts[k] * on[k].heat * share(k), 0), day = k => Math.min(100, peak[k]) / 100;
  const each = clusters.map((q, i) => { const mine = leds.filter(l => l.cluster === i + 1); return { heat: mine.reduce((s, l) => s + on[l.channel].heat * day(l.channel), 0), full: mine.reduce((s, l) => s + on[l.channel].heat, 0), cm2: one ? 4 * one.half * one.tall / 100 : Math.PI * (1 + Math.max(0, ...mine.map(l => Math.hypot(l.x - q[0], l.y - q[1])))) ** 2 }; });
  const joint = Math.max(...each.map(e => e.heat / e.cm2)) * HEAT.joint, jointFull = Math.max(...each.map(e => e.full / e.cm2)) * HEAT.joint;
  const need = (c.limit - c.ambient - joint) / at(day), sink = c.sink ?? need, board = c.ambient + at(day) * sink + joint, full = c.ambient + at(() => 1) * sink + jointFull;
  const over = Math.max(...o.channels.map(k => on[k].heat * day(k) * (HEAT.pad[o.board.build] + (o.set[k].rth ?? HEAT.led))));
  return { day: at(day), need, board, full, chip: board + over, over, dark: 1e4 / Math.max(need, 1e-3) / HEAT.sheet.dark, bare: 1e4 / Math.max(need, 1e-3) / HEAT.sheet.bare };
}

export function warmth(d) {                 // the same in words
  if (d.house) { const w = d.watts.sink, c = d.cooling, f = d.house.fans.length; return [`${w.day.toFixed(0)} W of heat leaves the boards through the housing${f ? `, ${f > 1 ? 'two fans' : 'a fan'} at ${Math.round(100 * w.fan)} % of full speed` : ', without a fan'}: under the LEDs ${w.board.toFixed(0)} °C at midday in ${c.ambient} °C air${f ? ` (${w.still.toFixed(0)} °C if ${f > 1 ? 'both' : 'it'} stopped)` : ''}, ${w.full.toFixed(0)} °C if every LED were full and nothing dimmed; the hottest chip ${w.chip.toFixed(0)} °C`]; }
  if (d.panels) return [`No heatsink: ${d.watts.sink.day.toFixed(0)} W of heat leaves the boards themselves, if the air can move on both sides. Under the LEDs ${d.watts.sink.board.toFixed(0)} °C at midday in ${d.cooling.ambient} °C air, ${d.watts.sink.full.toFixed(0)} °C if every LED were full and nothing dimmed; the hottest chip ${d.watts.sink.chip.toFixed(0)} °C`];
  const c = d.cooling, w = d.watts.sink, side = v => { const cm = Math.ceil(Math.sqrt(v)); return `${cm} × ${cm} cm`; };
  return [`Heatsink: ${w.need.toFixed(2)} K/W or less keeps the LED boards at ${c.limit} °C at midday in ${c.ambient} °C air (${w.day.toFixed(0)} W of heat). A level aluminium sheet of 3 mm does it with about ${side(w.dark)} painted dark, ${side(w.bare)} bare, air on both sides`,
    `LED boards ${w.board.toFixed(0)} °C at midday${c.sink == null ? ' with that' : ` with ${c.sink} K/W`}, ${w.full.toFixed(0)} °C if every LED were full and nothing dimmed; the hottest chip ${w.chip.toFixed(0)} °C`];
}

// ---- the day

export const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
const BLUE = new Set(['violet', 'royal', 'blue']);
// Blues come first and leave last, each ramp an hour and a half; `hours` is counted from half light to half light
export function curve(o, peak) {
  const [h, m] = o.day.noon.split(':').map(Number), noon = h * 60 + m, half = o.target.hours * 30, blues = o.channels.some(c => BLUE.has(c)) && o.channels.some(c => !BLUE.has(c));
  const row = (t, blue, white) => ({ minute: ((t % 1440) + 1440) % 1440, level: Object.fromEntries(o.channels.map(c => [c, Math.min(100, peak[c]) * (BLUE.has(c) ? blue : white)])) });
  const pts = blues ? [row(noon - half - 75, 0, 0), row(noon - half - 15, 0.5, 0), row(noon - half + 45, 1, 1), row(noon + half - 45, 1, 1), row(noon + half + 15, 0.5, 0), row(noon + half + 75, 0, 0)]
    : [row(noon - half - 45, 0, 0), row(noon - half + 45, 1, 1), row(noon + half - 45, 1, 1), row(noon + half + 45, 0, 0)];
  return pts.sort((a, b) => a.minute - b.minute);
}
export function levelsAt(d, minute) {       // the same straight lines as the firmware's
  const p = d.points, i = p.findIndex(q => q.minute > minute), b = p[i < 0 ? 0 : i], a = p[(i < 0 ? p.length : i || p.length) - 1];
  const span = (b.minute - a.minute + 1440) % 1440 || 1440, f = ((minute - a.minute + 1440) % 1440) / span;
  return Object.fromEntries(d.channels.map(c => [c, a.level[c] + (b.level[c] - a.level[c]) * f]));
}
function daily(o, peak, mean) {
  const d = { points: curve(o, peak), channels: o.channels }, all = o.channels.reduce((s, c) => s + (o.target.mix[c] || 0), 0) || 1;
  let sum = 0;
  for (let m = 0; m < 1440; m += 5) { const l = levelsAt(d, m); sum += o.channels.reduce((s, c) => s + (o.target.mix[c] || 0) / all * (peak[c] ? l[c] / peak[c] : 0), 0) * 300; }
  return { dli: sum * mean / 1e6 };         // mol/m² a day at the target depth
}
export const sensors = d => d.tile ? Math.min(8, d.clusters.length) : 1;       // thermometers the controller reads
export function commands(d) {               // what the firmware is told, over USB or Bluetooth
  const dr = DRIVERS[d.drive.driver], pr = PRESETS[d.preset], out = ['++defaults'];
  d.channels.forEach((c, i) => out.push(`++ch ${i + 1} ${dr.hz} ${dr.off} ${dr.lo} ${dr.hi}`));
  // the driver's own floor is taken off, so that a level is a share of the light: level 0 is off, the least is the floor
  const level = v => v <= 0 ? 0 : Math.max(0.01, (v - dr.floor) / (100 - dr.floor) * 100);
  for (const q of d.points) out.push(`++at ${clock(q.minute)} ${d.channels.map(c => +level(q.level[c]).toFixed(2)).join(' ')}`);
  const moon = d.channels.indexOf(pr.moon);
  if (moon >= 0 && dr.floor < 1) out.push(`++moon ${moon + 1} 0.2`);
  if (d.tile) out.push(`++temps ${sensors(d)}`);
  if (d.house) out.push(`++fan ${d.house.fans.length}${d.house.fans.length ? ` ${H.FANS.from} ${H.FANS.full}` : ''}`);
  out.push(`++ramp ${pr.ramp[0]} ${pr.ramp[1]}`, '++save');
  return out;
}

// ---- how it looks: a spectrum's colour on a screen, 0 to 1 each, brightest channel 1 (approximate)

const bell = (x, m, a, b) => Math.exp(-0.5 * ((x - m) / (x < m ? a : b)) ** 2);
const XYZ = NM.map(l => [1.056 * bell(l, 599.8, 37.9, 31) + 0.362 * bell(l, 442, 16, 26.7) - 0.065 * bell(l, 501.1, 20.4, 26.2),
  0.821 * bell(l, 568.8, 46.9, 40.5) + 0.286 * bell(l, 530.9, 16.3, 31.1), 1.217 * bell(l, 437, 11.8, 36) + 0.681 * bell(l, 459, 26, 13.8)]);
export function rgb(photons) {
  const c = [0, 0, 0];
  photons.forEach((v, i) => { for (let j = 0; j < 3; j++) c[j] += v / NM[i] * XYZ[i][j]; });
  const [x, y, z] = c, lin = [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
  const top = Math.max(...lin, 1e-12), low = Math.min(...lin, 0);
  return lin.map(v => (v - low) / (top - low));
}
export function spectrumAt(d, depth, level = d.peak) {      // straight down, photons by wavelength
  return NM.map((_, i) => d.channels.reduce((s, c) => s + d.counts[c] * (level[c] || 0) / 100 * d.on[c].spectrum[i], 0) * Math.exp(-d.absorb[i] * depth / 100));
}

// ---- files

export const csv = d => ['led,emitter,channel,string,place,cluster,chain,x_mm,y_mm', ...d.leds.map((l, i) => `D${i + 1},${l.channel},${d.channels.indexOf(l.channel) + 1},${l.string},${l.place},${l.cluster},${l.chain || ''},${(l.x * 10).toFixed(2)},${(l.y * 10).toFixed(2)}`)].join('\n') + '\n';
