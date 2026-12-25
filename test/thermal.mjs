// SPDX-License-Identifier: Apache-2.0
// What stands between an LED's heat pad and the aluminium under it: heat spreading in the copper and going down through
// the insulation, solved on a grid. The figures in data.js (PAD_RTH) are checked against it: node test/thermal.mjs
import assert from 'node:assert/strict';
import { HEAT } from '../designer/data.js';
import { PRINTS } from '../designer/board.js';
import { patch as pat } from '../designer/engine.js';

const H = 0.1, COPPER = 390, FOIL = 35e-6, GAP = 1e-4;                   // mm; W/mK; m; m of insulation
// layers: which squares carry copper, top first; via: conductance between them at a square, W/K
function solve(half, layers, via, source, k) {
  const n = Math.round(2 * half / H), at = (x, y) => x + y * n, mm = i => -half + (i + 0.5) * H, sheet = COPPER * FOIL, down = k / GAP * (H * 1e-3) ** 2;
  const cu = layers.map(f => Array.from({ length: n * n }, (_, i) => f(mm(i % n), mm(Math.floor(i / n))))), t = cu.map(() => new Float64Array(n * n)), hot = [];
  for (let i = 0; i < n * n; i++) if (source(mm(i % n), mm(Math.floor(i / n)))) hot.push(i);
  const heat = new Float64Array(n * n); for (const i of hot) heat[i] = 1 / hot.length;
  for (let round = 0; round < 6000; round++) {
    let move = 0;
    t.forEach((v, l) => {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = at(x, y); if (!cu[l][i]) continue;
        let g = 0, s = l ? 0 : heat[i];
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < n && Y < n && cu[l][at(X, Y)]) { g += sheet; s += sheet * v[at(X, Y)]; } }
        const other = t[1 - l], lower = l + 1 < layers.length;
        if (lower) { const c = (cu[l + 1][i] ? down : 0) + via(mm(x), mm(y)); g += c; s += c * other[i]; } else { g += down; if (l) { const c = (cu[0][i] ? down : 0) + via(mm(x), mm(y)); g += c; s += c * other[i]; } }
        const to = v[i] + 1.8 * (s / g - v[i]); move = Math.max(move, Math.abs(to - v[i])); v[i] = to;
      }
    });
    if (move < 1e-5) break;
  }
  return hot.reduce((s, i) => s + t[0][i], 0) / hot.length;
}
const box = (g, x, y) => Math.abs(x - g.x) <= g.w / 2 && Math.abs(y - g.y) <= g.h / 2, own = PRINTS.ledt.pads.filter(p => p.n === '3'), die = own.find(p => !p.bare);
const tiles = solve(4.5, [(x, y) => own.some(g => box(g, x, y))], () => 0, (x, y) => box(die, x, y), 1);
// two layers: the strip with its four vias, a full lower layer
const vias = [[-0.5, -2.75], [0.5, -2.75], [-0.5, 2.75], [0.5, 2.75]], G = COPPER * Math.PI * 0.4e-3 * 25e-6 / GAP;
const one = solve(4.5, [(x, y) => Math.abs(x) <= 0.65 && Math.abs(y) <= 3.2, () => true], (x, y) => vias.some(v => Math.abs(v[0] - x) <= 0.2 && Math.abs(v[1] - y) <= 0.2) ? G / 16 : 0, (x, y) => box(die, x, y), 1);
console.log(`pad to metal: tiles ${tiles.toFixed(1)} K/W, one board ${one.toFixed(1)} K/W`);
// An ordinary board: a round patch of two copper layers with the board between them, the LED's strip in the middle, air on
// both faces. From the middle outwards, a ring at a time.
function patch(cm2) {
  const n = 400, R = Math.sqrt(cm2 / 1e4 / Math.PI), dr = R / n, h = HEAT.sheet.dark / 2, kt = COPPER * FOIL * 0.8, t = [new Float64Array(n), new Float64Array(n)], heatR = 1.5e-3, inner = Math.ceil(heatR / dr);
  const area = i => Math.PI * dr * dr * (2 * i + 1), hot = Array.from({ length: inner }, (_, i) => area(i)).reduce((a, b) => a + b), via = 4 * COPPER * Math.PI * 0.4e-3 * 25e-6 / 1.5e-3, at = Math.round(2.8e-3 / dr);
  t[0].fill(20); t[1].fill(20);
  for (let round = 0; round < 60000; round++) {
    let move = 0;
    for (let i = 0; i < n; i++) {                              // both layers of a ring at once
      const a = i ? 2 * Math.PI * i * kt : 0, b = i < n - 1 ? 2 * Math.PI * (i + 1) * kt : 0, c = area(i) * 0.3 / 1.5e-3 + (i === at ? via : 0), g = a + b + c + h * area(i);
      const s = [0, 1].map(l => (i ? a * t[l][i - 1] : 0) + (i < n - 1 ? b * t[l][i + 1] : 0) + (l ? 0 : i < inner ? area(i) / hot : 0)), det = g * g - c * c;
      const now = [(g * s[0] + c * s[1]) / det, (g * s[1] + c * s[0]) / det];
      for (const l of [0, 1]) { const to = t[l][i] + 1.95 * (now[l] - t[l][i]); move = Math.max(move, Math.abs(to - t[l][i])); t[l][i] = to; }
    }
    if (move < 1e-7) break;
  }
  return t[0].slice(0, inner).reduce((s, v, i) => s + v * area(i), 0) / hot;
}
for (const cm2 of [15, 35, 80, 170]) {
  const real = patch(cm2), ours = pat(cm2) + HEAT.pad.panels;
  console.log(`LED to air on ${cm2} cm² of board: ${real.toFixed(1)} K/W, the page says ${ours.toFixed(1)}`);
  assert.ok(ours >= real && ours < 1.35 * real, 'on the careful side, not far');
}
if (HEAT) { assert.ok(tiles <= HEAT.pad.tiles && tiles > 0.7 * HEAT.pad.tiles); assert.ok(one <= HEAT.pad.one && one > 0.7 * HEAT.pad.one); }
