// SPDX-License-Identifier: Apache-2.0
// node test/engine.mjs
import assert from 'node:assert/strict';
import { PRESETS } from '../designer/data.js';
import { EMITTERS } from '../designer/data.js';
import { place as camera } from '../designer/camera.js';
import * as C from '../designer/cost.js';
import * as E from '../designer/engine.js';
import * as P from '../designer/panels.js';
import * as H from '../designer/housing.js';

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
// boards over the tank: none larger than asked, none on another, all of the lamp covered, the joints within their limit
for (const shape of E.SHAPES) for (const [width, depth] of [[40, 30], [90, 50], [150, 60], [400, 150]]) {
  const d = E.design({ tank: { shape, width, depth_front_back: depth } }), p = d.panels, what = `${shape} ${width} × ${depth}`;
  const whole = P.areaOf(P.inset(d.tank.outline, H.wall(d.housing))), sum = p.list.reduce((s, q) => s + P.areaOf(q.line), 0);
  assert.ok(sum <= whole + 0.01 && sum > 0.98 * whole, `${what}: ${sum} of ${whole} cm² covered`);
  for (const t of p.types) assert.ok(Math.max(t.w, t.h) <= 57.01 && Math.min(t.w, t.h) <= 47.01, `${what}: ${t.w} × ${t.h}`);
  assert.deepEqual(p.groups.flatMap(g => g.boards).sort((a, b) => a - b), p.list.map((_, i) => i), `${what}: every board fed`); assert.equal(p.links.length, p.list.length - 1);
  const met = new Set([p.master]); for (let k = 0; k < p.list.length; k++) for (const l of p.links) if (met.has(l.from) || met.has(l.to)) { met.add(l.from); met.add(l.to); } assert.equal(met.size, p.list.length, `${what}: every board joined`);
  assert.ok(p.groups.every(g => g.boards.includes(g.feed) && g.worst <= P.LINK.amps + 1e-9), `${what}: a joint's current`);
  assert.equal(p.links.filter(c => c.cut).length, p.groups.length - 1); assert.equal(p.list[p.master].row, Math.min(...p.list.map(q => q.row)), 'the controller at the back');
  for (const l of p.links) {                  // plug and socket face each other
    const j = (i, side) => { const q = p.list[i], t = p.types[q.type].joints.find(x => x.side === side); assert.ok(t.on.includes(i)); return q.at[side === 'right' || side === 'left' ? 1 : 0] + t.off; };
    near(j(l.from, l.side), j(l.to, { right: 'left', front: 'back' }[l.side]), 0.006, `${what}: a joint`);
  }
  for (const s of d.strings) assert.ok(s.volts >= 6, `${what}: ${s.id} has ${s.volts} V`);
  for (const l of d.leds) { const s = p.list[l.cluster - 1].line; assert.ok(E.inside(s, l.x, l.y) && E.toEdge(s, l.x, l.y) > 0.8, `${what}: an LED on its board`); }
}
{
  const d = E.design({ tank: { width: 150 } }), t = d.panels.types; assert.equal(t.length, 1, 'a straight tank takes one kind of board'); assert.equal(d.leds.length, t[0].leds.length * d.panels.list.length);
  assert.ok(d.notes.every(n => n.level !== 'bad') && d.watts.sink.board < 60, 'cool enough without a heatsink');
  const room = (ambient, housing) => E.design({ tank: { width: 150 }, cooling: { ambient }, housing }).watts.sink.board;
  assert.ok(room(38, { frame: 'none' }) > room(28, { frame: 'none' }) + 9.9); assert.ok(room(38) > room(28) + 3 && room(38) < room(28) + 9.9, 'the fan takes part of a hot day');
  assert.ok(E.patch(20) > E.patch(40) && E.patch(40) > E.patch(80), 'more room, cooler');
  assert.ok(E.design({ positions: [[20, 25]] }).notes.some(n => /by hand/.test(n.text)));
}
// the housing: closed round the boards, flush with the tank; its saw cuts turn once round; fans over the boards; weights add up
for (const shape of E.SHAPES) for (const [width, depth] of [[40, 30], [90, 50], [200, 60]]) for (const housing of [{}, { frame: 'aluminium', lid: 'plywood', hang: 'wires' }]) {
  const d = E.design({ tank: { shape, width, depth_front_back: depth }, housing }), h = d.house, what = `housing ${shape} ${width} × ${depth} ${h.frame.kind}`;
  for (const q of d.panels.list) for (const c of q.line) assert.ok(E.inside(h.inner, ...c) && E.toEdge(h.inner, ...c) > H.GAP - 0.05, `${what}: the boards inside, room for the aerial`);
  near(h.sides.reduce((s, q) => s + q.cuts[0] + q.cuts[1], 0), 360, 0.1 * 2 * h.sides.length, `${what}: the corners close`);
  h.sides.forEach((q, i) => { const n = h.sides[(i + 1) % h.sides.length]; assert.deepEqual(q.to, n.from, what); near(q.cuts[1], n.cuts[0], 0.11, `${what}: both sides of a corner alike`); assert.ok(q.long >= 100, `${what}: a side of ${q.long} mm`); });
  if (['rect', 'trapezoid', 'corner'].includes(shape)) assert.ok(P.areaOf(h.outer) <= P.areaOf(d.tank.outline) * 1.001 && P.areaOf(h.outer) > P.areaOf(d.tank.outline) * 0.95, `${what}: flush with the tank, or a little within`);
  assert.equal(h.fans.length, h.area > H.FAN.area ? 2 : 1); for (const f of h.fans) assert.ok(E.toEdge(h.inner, ...f) >= H.FAN.size / 20, `${what}: the fan within the frame`);
  assert.ok(h.held.length >= 3 && (h.legs === null) === (housing.hang === 'wires'), what); assert.ok(h.kg > 0.5 && h.kg < 30, `${what}: ${h.kg} kg`);
  for (const f of ['lid', 'shield']) { const g = H.drawings(d, { holes: [], inlets: [] })[f], t = H.dxf(g); assert.equal(t.match(/\r\nLINE\r\n/g).length, g.outline.length); assert.ok(!/NaN|undefined/.test(t + H.svg(g, 'x')), what); }
}
{
  const big = { tank: { width: 120 } }, on = E.design(big), off = E.design({ ...big, housing: { fan: false } }), bare = E.design({ ...big, housing: { frame: 'none' } }), t = d => d.watts.sink.board;
  assert.ok(t(bare) < t(on) && t(on) < t(off), `cooler in the open, warmer without a fan: ${t(bare)} ${t(on)} ${t(off)}`);
  near(on.watts.sink.fan, H.speed(t(on)), 0.03, 'the fan runs as fast as the heat it leaves asks for');
  assert.equal(bare.house, null); assert.equal(E.design({ board: { build: 'tiles' } }).house, null);
  assert.ok(E.commands(on).some(c => /^\+\+fan 1/.test(c)) && !E.commands(on).includes('++fan 0') && !E.commands(bare).some(c => /^\+\+fan [1-9]/.test(c)), 'the lamp is told of its fans');
  assert.throws(() => E.design({ housing: { frame: 'gold' } }), /housing.frame/); assert.throws(() => E.design({ housing: { fan: 'yes' } }), /housing.fan/);
}
// the price: every part of it there, more lamps cheaper each, what is asked for and cannot be had said and not priced
{
  const D = o => C.cost(E.design({ tank: { width: 100 }, ...o })), c = D(), v = q => q.low + q.high, by = (x, id) => x.fabs.find(f => f.id === id);
  near(c.total.low, c.best.total.low + c.parts.total.low + c.house.total.low, 0.01, 'the total is the sum'); assert.equal(c.camera, null);
  for (const f of c.fabs) if (f.total) { assert.ok(v(c.best.total) <= v(f.total) && f.total.low > 0 && f.total.low <= f.total.high, f.id); near(f.total.high, f.rows.reduce((s, r) => s + r.high, 0), 0.01, f.id); }
  assert.equal(by(c, 'aisler').total, null); assert.match(by(c, 'aisler').why, /quote/); assert.ok(by(D({ order: { solder: 'self' } }), 'aisler').total, 'bare boards have a price');
  assert.ok(v(D({ order: { lamps: 10 } }).each) < 0.9 * v(c.total)); assert.ok(v(D({ order: { tax: 0 } }).best.total) < v(c.best.total));
  assert.ok(v(D({ camera: 'side' }).total) > v(c.total)); assert.ok(v(D({ order: { housing: 'made' } }).total) > v(D({ order: { housing: 'self' } }).total));
  assert.equal(D({ board: { build: 'tiles' } }), null); assert.equal(D({ housing: { frame: 'none' } }).house, null);
  const all = C.sizes({ tank: { width: 100 } }, E.design); assert.ok(all.length > 1 && all.every(s => s.total.low > 0)); assert.ok(!/NaN|undefined/.test(C.report(E.design({ tank: { width: 100 }, camera: 'side' }))));
  assert.match(C.report(E.design({ tank: { width: 120 } })), /\*\*These boards are too large/);
  for (const [bad, what] of [[{ order: { lamps: 0 } }, /order.lamps/], [{ order: { assembled: 0 } }, /order.assembled/], [{ order: { solder: 'magic' } }, /order.solder/], [{ order: { housing: 'x' } }, /order.housing/], [{ order: { tax: -1 } }, /order.tax/], [{ camera: 'top' }, /camera/]]) assert.throws(() => E.design(bad), what);
}
// the finished lamp: every surface has a name and a price, no other is taken; it costs more built than bought in parts
for (const [frame, all] of Object.entries(H.FINISHES)) for (const finish of Object.keys(all)) {
  const d = E.design({ tank: { width: 100 }, housing: { frame, finish } }), b = C.built(d); assert.equal(d.house.finish.name, all[finish].name); assert.ok(H.shopping(d, 8).some(r => r[1].includes(all[finish].how)), finish);
  near(b.total.low, b.rows.reduce((s, r) => s + r.low, 0), 0.01, finish); assert.ok(b.total.low > C.cost(d).total.low && b.total.low < b.total.high, finish); assert.ok(b.rows.every(r => r.low > 0 && r.low <= r.high), finish);
}
assert.throws(() => E.design({ housing: { frame: 'oak', finish: 'bronze' } }), /housing.finish/); assert.throws(() => E.design({ housing: { lid: 'plywood', lid_finish: 'black' } }), /housing.lid_finish/);
assert.ok(C.built(E.design({ tank: { width: 120 } })).rows.some(r => /by hand/.test(r.what)), 'boards too large for the maker are soldered by hand'); assert.equal(C.built(E.design({ housing: { frame: 'none' } })), null);
// the camera hangs on an end of the tank, whatever its shape, and looks inwards
for (const s of ['rect', 'bow', 'corner', 'round', 'hex', 'trapezoid', 'l']) { let o; try { o = E.design({ tank: { shape: s, width: 90, depth_front_back: 60 } }).tank.outline; } catch { continue; } const c = camera(o); assert.ok(E.inside(o, c.at[0] - 2 * c.out[0], c.at[1] - 2 * c.out[1]) && !E.inside(o, c.at[0] + 2 * c.out[0], c.at[1] + 2 * c.out[1]), s); assert.ok(Math.abs(c.out[0]) > 0.6, s); }
// seen from the front, y = 0: a bow bends towards one, a corner tank's right angle is at the back
{ const y = E.shape('bow', 90, 60).filter(q => q[0] === 45)[0][1]; assert.equal(y, 0); assert.ok(E.shape('corner', 90, 60).some(q => q[0] === 0 && q[1] === 60) && !E.shape('corner', 90, 60).some(q => q[0] === 90 && q[1] === 0)); }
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
