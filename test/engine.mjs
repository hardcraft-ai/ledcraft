// SPDX-License-Identifier: Apache-2.0
// node test/engine.mjs
import assert from 'node:assert/strict';
import { PRESETS } from '../designer/data.js';
import { EMITTERS } from '../designer/data.js';
import * as E from '../designer/engine.js';
import * as P from '../designer/panels.js';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, expected ${b}`);
const clear = E.NM.map(() => 0), royal = E.spectrum(EMITTERS.royal);
near(royal.reduce((a, b) => a + b), 450 / 119.627, 0.02, 'µmol/J is wavelength / 119.6');

// In air a lambertian point source has a closed form: E = flux/pi · h² / (h² + r²)²
for (const r of [0, 10, 30, 60]) {
  const t = E.profile(royal, 120, 30, 0, clear);
  near(t[r], 1 / Math.PI * 0.3 ** 2 / (0.3 ** 2 + (r / 100) ** 2) ** 2, 0.02, `lambertian in air at ${r} cm`);
}
// Nothing is lost: over the whole plane the light adds up to the flux, less what the surface reflects
for (const [beam, depth] of [[60, 0], [90, 0], [60, 50], [90, 50]]) {
  const t = E.profile(royal, beam, 20, depth, clear);
  let sum = 0; for (let r = 0; r < t.length - 1; r++) sum += t[r] * 2 * Math.PI * (r / 100) * 0.01;
  near(sum, depth ? 0.97 : 1, 0.02, `flux through the plane, beam ${beam}, depth ${depth}`);
}
// A ray traced by chance through the surface agrees with the table: an independent way to the same figure
{
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const m = -Math.LN2 / Math.log(Math.cos(Math.PI / 4)), n = 400000, k = E.absorption(0.1).map(() => 0.5);
  let hit = 0;
  for (let i = 0; i < n; i++) {
    const c = (1 - rnd()) ** (1 / (m + 1)), a = Math.acos(c), w = Math.asin(Math.sin(a) / 1.34);
    const rs = ((c - 1.34 * Math.cos(w)) / (c + 1.34 * Math.cos(w))) ** 2, rp = ((Math.cos(w) - 1.34 * c) / (Math.cos(w) + 1.34 * c)) ** 2;
    if (20 * Math.tan(a) + 40 * Math.tan(w) < 20) hit += (1 - (rs + rp) / 2) * Math.exp(-0.5 * 0.4 / Math.cos(w));
  }
  const t = E.profile(royal, 90, 20, 40, k);
  let sum = 0; for (let r = 0; r < 20; r += 0.1) { const q = r + 0.05, i = q | 0; sum += (t[i] + (t[i + 1] - t[i]) * (q - i)) * 2 * Math.PI * q / 100 * 0.001; }
  near(sum, hit / n, 0.01, 'light within 20 cm, against rays');
}

for (const preset of Object.keys(PRESETS)) for (const shape of E.SHAPES) for (const water of [30, 70]) {
  const d = E.design({ preset, tank: { shape, width: 90, depth_front_back: 60, water }, target: { depth: water / 2 } }), what = `${preset} ${shape} ${water}`;
  near(d.target_field.mean, d.target.par, d.target.par * 0.08, `${what}: mean PAR`);
  assert.equal(d.leds.length, Object.values(d.counts).reduce((a, b) => a + b), what);
  assert.equal(d.strings.reduce((s, r) => s + r.leds, 0), d.leds.length, `${what}: every LED in a string`);
  assert.ok(d.leds.every(l => l.string), what);
  assert.ok(d.strings.every(s => s.volts <= 48 * 0.85 + 0.01), `${what}: string voltage`);
  assert.ok(d.leds.every(q => E.inside(d.tank.outline, q.x, q.y)), `${what}: LEDs inside`);
  assert.ok(!d.notes.some(n => n.level === 'bad'), `${what}: ${JSON.stringify(d.notes)}`);
  assert.ok(d.points.length <= 12 && d.points.every((q, i) => !i || q.minute > d.points[i - 1].minute), `${what}: curve`);
  const keys = new Set(d.leds.map(l => `${l.x.toFixed(3)},${l.y.toFixed(3)}`)); assert.equal(keys.size, d.leds.length, `${what}: one LED a place`);
}
// whole numbers of each colour on every LED board, however many there are; heat adds up
{
  const d = E.design({ counts: { royal: 10, coolwhite: 7 }, lamp: { clusters: 4 }, board: { build: 'tiles' } });
  assert.deepEqual([d.counts.royal % d.clusters.length, d.counts.coolwhite % d.clusters.length], [0, 0]); assert.ok(d.notes.some(n => /alike/.test(n.text)));
  const small = { board: { build: 'tiles' } }, a = E.design({ ...small, cooling: { sink: 0.5 } }), w = a.watts.sink;
  near(w.board, 28 + w.day * 0.5, 2, 'air, heat times resistance, and the joint'); assert.ok(w.full > w.board && w.chip > w.board);
  const need = E.design({ ...small, cooling: { sink: w.need } }).watts.sink; near(need.board, 55, 0.01, 'the heatsink it asks for keeps the limit');
  near(E.design({ ...small, cooling: { ambient: 20 } }).watts.sink.need, w.need * 35 / 27, w.need * 0.05, 'cooler air, smaller heatsink');
  assert.ok(E.design({ ...small, cooling: { sink: 3 } }).notes.some(n => /°C/.test(n.text)), 'a small heatsink is said');
  assert.throws(() => E.design({ board: { build: 'three' } }), /no build/);
}
// boards over the tank: none larger than asked, none on another, all of the lamp covered, the cables within their limit
for (const shape of E.SHAPES) for (const [width, depth] of [[40, 30], [90, 50], [150, 60], [400, 150]]) {
  const d = E.design({ tank: { shape, width, depth_front_back: depth } }), p = d.panels, what = `${shape} ${width} × ${depth}`;
  const whole = P.areaOf(P.inset(d.tank.outline, 2)), sum = p.list.reduce((s, q) => s + P.areaOf(q.line), 0);
  assert.ok(sum <= whole + 0.01 && sum > 0.98 * whole, `${what}: ${sum} of ${whole} cm² covered`);
  for (const t of p.types) assert.ok(Math.max(t.w, t.h) <= 57.01 && Math.min(t.w, t.h) <= 47.01, `${what}: ${t.w} × ${t.h}`);
  assert.deepEqual([...p.order].sort((a, b) => a - b), p.list.map((_, i) => i), `${what}: every board on the cable`);
  assert.deepEqual(p.groups.flatMap(g => g.boards), p.order); assert.ok(p.groups.every(g => g.boards.includes(g.feed) && g.worst <= P.CABLE.amps), `${what}: cable`);
  assert.equal(p.cables.filter(c => c.cut).length, p.groups.length - 1); assert.equal(p.list[p.master].row, Math.min(...p.list.map(q => q.row)), 'the controller at the back');
  for (const l of d.leds) { const s = p.list[l.cluster - 1].line; assert.ok(E.inside(s, l.x, l.y) && E.toEdge(s, l.x, l.y) > 0.8, `${what}: an LED on its board`); }
}
{
  const d = E.design({ tank: { width: 150 } }), t = d.panels.types; assert.equal(t.length, 1, 'a straight tank takes one kind of board'); assert.equal(d.leds.length, t[0].leds.length * d.panels.list.length);
  assert.ok(d.notes.every(n => n.level !== 'bad') && d.watts.sink.board < 60, 'cool enough without a heatsink');
  assert.ok(E.design({ tank: { width: 150 }, cooling: { ambient: 38 } }).watts.sink.board > d.watts.sink.board + 9.9);
  assert.ok(E.patch(20) > E.patch(40) && E.patch(40) > E.patch(80), 'more room, cooler');
  assert.ok(E.design({ positions: [[20, 25]] }).notes.some(n => /by hand/.test(n.text)));
}
const base = { board: { build: 'tiles' }, preset: 'reef-lps', tank: { width: 100, water: 70 } }, at = depth => E.design({ ...base, target: { depth } });
assert.ok(at(60).leds.length > at(20).leds.length, 'deeper takes more LEDs');
assert.ok(E.absorption(0.4)[26] > 0.4 && E.absorption(0)[5] < 0.02, 'red goes first in clear water');
assert.throws(() => E.design({ tank: { water: -3 } }), /water/);
assert.throws(() => E.design({ tnk: {} }), /not a part/);
assert.throws(() => E.design({ target: { mix: { ruby: 1 } } }), /no emitter/);
const moved = E.design({ ...base, positions: [[20, 25], [80, 25]] });
assert.equal(moved.clusters.length, 2);
const c = E.commands(E.design(base));
assert.equal(c[0], '++defaults'); assert.equal(c.at(-1), '++save');
assert.ok(E.rgb(E.spectrum(EMITTERS.royal))[2] === 1 && E.rgb(E.spectrum(EMITTERS.red))[0] === 1, 'colours');
console.log('ok');
