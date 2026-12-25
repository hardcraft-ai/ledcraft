// SPDX-License-Identifier: Apache-2.0
// What stands between an LED's heat pad and the aluminium under it: heat spreading in the copper and going down through
// the insulation, solved on a grid. The figures in data.js (PAD_RTH) are checked against it: node test/thermal.mjs
import assert from 'node:assert/strict';
import { HEAT } from '../designer/data.js';
import { PRINTS } from '../designer/board.js';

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
if (HEAT) { assert.ok(tiles <= HEAT.pad.tiles && tiles > 0.7 * HEAT.pad.tiles); assert.ok(one <= HEAT.pad.one && one > 0.7 * HEAT.pad.one); }
