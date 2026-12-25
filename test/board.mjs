// SPDX-License-Identifier: Apache-2.0
// The board maker, without a browser: node test/board.mjs [DIR [LAMP,LAMP]]   the boards are left in DIR, for KiCad to check
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import * as B from '../designer/board.js';
import * as E from '../designer/engine.js';
import * as M from '../designer/models.js';
import * as H from '../designer/housing.js';
import * as K from '../designer/pack.js';
import { engine, routing } from '../designer/router.js';

const get = p => readFileSync(new URL('../' + p, import.meta.url)), route = await engine(get('designer/pcbcraft.wasm')), out = process.argv[2];
const small = { preset: 'planted-low', tank: { width: 40, depth_front_back: 30, water: 30 }, drive: { supply: 19, driver: 'pwm' } }, one = { board: { build: 'one' } }, tiles = { board: { build: 'tiles' } };
const lamps = {
  sheet: small,                                              // one board, a round plug
  'plug-sheets': { preset: 'planted-low', tank: { width: 80, depth_front_back: 40, water: 40 }, drive: { supply: 19 } },
  sheets: { camera: 'side', preset: 'reef-lps', tank: { shape: 'trapezoid', width: 70, back: 40, depth_front_back: 50, water: 50 } },       // two kinds
  long: { preset: 'planted-low', tank: { width: 120, depth_front_back: 45, water: 50 } },                                   // three alike
  groups: { preset: 'reef-lps', tank: { width: 200, depth_front_back: 100, water: 60 }, drive: { supply: 30 } },            // supply to more than one board
  plug: { ...small, ...tiles },
  'plug-one': { ...small, ...one },
  single: { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, lamp: { clusters: 1 }, drive: { driver: 'pwm', mA: 700 }, ...tiles },
  'wired-one': { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, lamp: { clusters: 1 }, drive: { driver: 'pwm', mA: 700 }, ...one },
  reef: { preset: 'reef-lps', tank: { shape: 'trapezoid', width: 60, back: 35, depth_front_back: 40, water: 45 }, ...tiles },
  'trapezoid-one': { preset: 'reef-lps', tank: { shape: 'trapezoid', width: 60, back: 35, depth_front_back: 40, water: 45 }, ...one },
  rows: { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, counts: { daywhite: 23, red: 2, royal: 1 }, lamp: { clusters: 1 }, ...tiles },       // chains that turn round at a row's end
};
const sound = (a, what) => { assert.ok(a.ok, a.error); for (const k of ['unconnected_links', 'clearance', 'edge', 'courtyard', 'keepout', 'hole_to_hole', 'dangling']) assert.equal(a.metrics[k], 0, `${what}: ${k}`); };
// Boards over the tank: every LED at its place on one of them, the electronics on the other side, and what goes from board to board
function joined(d, list, name) {
  const p = d.panels, seen = new Set();
  assert.deepEqual(list.flatMap(b => b.places).sort((a, b) => a - b), p.list.map((_, i) => i + 1), `${name}: every board made`);
  for (const b of list) {
    const leds = b.parts.filter(q => q.kind === 'led'), many = p.list.length > 1, joints = b.parts.filter(q => q.joins);
    assert.ok(b.parts.every(q => ['led', 'hole'].includes(q.kind) ? !q.back : q.back), 'LEDs below, the rest above');
    for (const k of b.places) {                              // mirrored: the plan's right is the board's left
      const mine = d.leds.map((l, i) => ({ ...l, i })).filter(l => l.cluster === k), x = b.line.map(q => q[0]), y = b.line.map(q => q[1]), o = p.list[k - 1].line, right = Math.max(...o.map(q => q[0])), back = Math.max(...o.map(q => q[1]));
      assert.equal(mine.length, leds.length);
      for (const l of mine) { assert.ok(leds.some(q => q.value === d.set[l.channel].name && Math.abs(q.x - Math.min(...x) - (right - l.x) * 10) < 0.05 && Math.abs(q.y - Math.min(...y) - (back - l.y) * 10) < 0.05), `${name}: an LED of board ${k}`); seen.add(l.i); }
    }
    for (const s of b.strings) { let net = `${s}+`, n = 0; for (;;) { const q = leds.find(l => l.nets[2] === net); if (!q) break; net = q.nets[1]; n++; } assert.equal(net, `${s}-`); assert.ok(n > 0); }
    assert.equal(b.parts.filter(q => q.kind === 'nldd').length, b.strings.length);
    assert.equal(joints.length > 0, many);
    d.channels.forEach((_, i) => assert.ok(b.parts.some(q => q.kind === 'r' && q.nets[1] === `DIM${i + 1}` && q.nets[2] === 'GND' && !q.only), 'dark without a signal'));
    assert.equal(b.parts.some(q => q.kind === 'pico'), b.places.includes(p.master + 1));
    for (const g of p.groups) if (b.places.includes(g.feed + 1) && !b.plug) assert.ok(b.parts.some(q => q.kind === 'screw' && q.nets[1] === 'IN1'), 'terminals where the supply comes');
    if (b.pieces > 1) assert.equal(b.parts.find(q => q.kind === 'pico')?.only, b.panel.master ? 'master' : undefined);
  }
  // plugged together, every pin of a joint meets the same net, and the edges are a millimetre apart
  const spot = (k, q, n) => { const b = list.find(l => l.places.includes(k + 1)), t = p.types[p.list[k].type], [x, y] = B.padAt(q, n); return [(p.list[k].at[0] + t.w) * 10 - (x - Math.min(...b.line.map(v => v[0]))), (p.list[k].at[1] + t.h) * 10 - (y - Math.min(...b.line.map(v => v[1])))]; };
  for (const l of p.links) {
    const part = (k, side) => list.find(b => b.places.includes(k + 1)).parts.find(q => q.joins === side), across = l.side === 'right' ? 1 : 0, a = part(l.from, l.side), b = part(l.to, { right: 'left', front: 'back' }[l.side]); let met = 0;
    assert.equal(a.kind + b.kind, 'stripsock');
    for (let n = 1; n <= 16; n++) for (let m = 1; m <= 16; m++) if ((n - m) % 2 === 0) { const u = spot(l.from, a, n), v = spot(l.to, b, m); if (Math.abs(u[across] - v[across]) < 0.1) { met++; assert.equal(a.nets[n], b.nets[m], `${name}: pin ${n} into ${m}`); assert.ok(Math.abs(Math.abs(u[1 - across] - v[1 - across]) - (n % 2 ? 2 : 0) * 2.54 - (4.9 + 10.9 + 1 - 2.54)) < 0.1, `${name}: how far apart ${Math.abs(u[1 - across] - v[1 - across])}`); } }
    assert.equal(met, 16); const has = Object.values(a.nets); assert.equal(has.filter(q => q === 'VIN').length, 4); d.channels.forEach((_, i) => assert.ok(has.includes(`DIM${i + 1}`)));
  }
  assert.equal(seen.size, d.leds.length);
}
const only = process.argv[3]?.split(',');
for (const [name, input] of Object.entries(lamps)) {
  if (only && !only.includes(name)) continue;
  const d = { ...E.design(input), name }, list = B.boards(d), texts = [], tiles = !!d.tile, sheets = d.panels;
  if (!sheets) assert.deepEqual(list.map(b => b.id), tiles ? ['control', 'leds'] : ['']);
  for (const b of list) {
    const n = K.boardName(d, b), text = B.pcb(d, b, n, input), a = route(routing(text, B.project(b, n)));
    sound(a, `${name} ${b.id}`);
    assert.deepEqual(B.designIn(a.board), input, 'the design is in the board');
    assert.equal(text, B.pcb(d, B.boards(d)[list.indexOf(b)], n, input), 'the same each time');
    const kinds = new Set(b.parts.map(p => p.kind)), made = M.models(b.parts);
    for (const p of b.parts) if (M.modelOf(p)) assert.ok(made[M.modelOf(p) + '.wrl'].startsWith('#VRML V2.0'), `a model for ${p.kind}`);
    for (const k of kinds) if (M.modelOf({ kind: k, mark: 'x' })) assert.ok(M.highest(k) <= B.PRINTS[k].high + 0.1, `${k}: no higher than its footprint says`);
    texts.push(a.board);
  }
  if (sheets) joined(d, list, name);
  const main = list.find(b => !b.panel || b.panel.master), at = (kind, l = main) => l.parts.filter(p => p.kind === kind);
  if (!sheets) assert.equal(at(tiles ? 'nldd' : 'ldd').length, d.strings.length);
  assert.equal(at('fuse').length, 1);
  const spike = at('smc').find(p => p.value.startsWith('SMCJ')); assert.deepEqual(spike.nets, { 1: 'VIN', 2: 'GND' }, 'the suppressor lets nothing through the right way round');
  assert.ok(parseFloat(spike.value.slice(4)) >= (main.plug ? 24 : d.drive.supply));
  if (main.plug) {                                                // through the fuse, then the rectifier, both ways round: current only from + to −
    assert.deepEqual(at('fuse')[0].nets, { 1: 'IN0', 2: 'IN1' });
    assert.deepEqual(at('jack').map(p => p.nets[1]), ['IN0', 'IN0'], 'nothing past the fuse');
    assert.deepEqual(at('smc').filter(p => p !== spike).map(p => [p.nets[2], p.nets[1]].join('>')).sort(), ['GND>IN1', 'GND>IN2', 'IN1>VIN', 'IN2>VIN']);
  } else assert.deepEqual(at('fuse')[0].nets, { 1: 'IN1', 2: 'VIN' });
  if (tiles) {
    const b = list[1], leds = at('ledt', b), mid = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2];
    // each cluster's LEDs are the board's mirror image, colour by colour
    d.clusters.forEach((q, c) => {
      const mine = d.leds.filter(l => l.cluster === c + 1); assert.equal(mine.length, leds.length);
      for (const l of mine) assert.ok(leds.some(p => p.value === d.set[l.channel].name && Math.abs(p.x - mid[0] + (l.x - q[0]) * 10) < 0.01 && Math.abs(p.y - mid[1] + (l.y - q[1]) * 10) < 0.01), `${name}: an LED of board ${c + 1}`);
    });
    // current runs from each + pad through every LED of the chain to its − pad
    for (const c of d.tile.chains) { let net = `${c.id}+`, n = 0; for (;;) { const p = leds.find(q => q.nets[2] === net); if (!p) break; net = p.nets[1]; n++; } assert.equal(n, c.size); assert.equal(net, `${c.id}-`); assert.ok(b.parts.some(p => p.kind === 'spot' && p.nets[1] === net)); }
    // every chain of every board in one string, and none joined to another colour
    const used = d.strings.flatMap(s => s.clusters.map(k => `${s.chain}${k}`)); assert.equal(new Set(used).size, used.length); assert.equal(used.length, d.tile.chains.length * d.clusters.length);
    assert.ok(!texts[1].includes('(via '), 'one copper layer');
    assert.equal(at('pin2').length, E.sensors(d)); assert.equal(at('ic').length, E.sensors(d) > 1 ? 1 : 0);
    if (E.sensors(d) > 1) { const legs = [13, 14, 15, 12, 1, 5, 2, 4]; at('pin2').forEach((p, i) => assert.equal(at('ic')[0].nets[legs[i]], p.nets[1], 'thermometer i on the switch\'s input i')); }
    assert.ok(E.commands(d).includes(`++temps ${E.sensors(d)}`));
  } else if (!sheets) {
    const led = i => main.parts.find(p => p.ref === `D${i + 1}`), dx = led(0).x + d.leds[0].x * 10, dy = led(0).y + d.leds[0].y * 10;
    d.leds.forEach((l, i) => assert.ok(Math.abs(led(i).x + l.x * 10 - dx) < 0.02 && Math.abs(led(i).y + l.y * 10 - dy) < 0.02, `${name}: D${i + 1} at its place, mirrored`));
  }
  // the housing: the screws and plugs drawn are where the boards have them, and none is under a fan
  if (d.house) {
    const cut = H.drill(d, list), draw = H.drawings(d, cut), n = d.panels.list.reduce((s, _, i) => s + list.find(b => b.places.includes(i + 1)).parts.filter(p => p.kind === 'hole').length, 0);
    assert.equal(cut.holes.length, n, `${name}: every screw drawn`); assert.equal(draw.shield.circles.length, n);
    for (const q of cut.holes) { assert.ok(E.inside(d.house.shield, ...q), `${name}: a screw through the shield`); for (const f of d.house.fans) assert.ok(Math.hypot(q[0] - f[0], q[1] - f[1]) > H.FAN.size / 20 + 0.2 || Math.max(Math.abs(q[0] - f[0]), Math.abs(q[1] - f[1])) > H.FAN.size / 20 + 0.2, `${name}: a spacer clear of the fan`); }
    for (const l of d.leds) for (const q of cut.holes) assert.ok(Math.hypot(l.x - q[0], l.y - q[1]) > 0.4, `${name}: no LED on a screw`);
    assert.ok(cut.inlets.length >= 1 && cut.inlets.every(q => q.side >= 1 && q.along > 0 && q.along < d.house.sides[q.side - 1].long), `${name}: the lead comes through the frame`);
    const main = list.find(b => b.parts.some(p => p.kind === 'fan')); assert.ok(main, `${name}: a fan's header`);
    for (const f of main.parts.filter(p => p.kind === 'fan')) assert.ok([1, 2, 3, 4].every(k => f.nets[k]), `${name}: the header's four pins joined`);
    assert.ok(main.parts.some(p => p.kind === 'ui' && Object.values(p.nets).filter(Boolean).length >= 9), `${name}: the panel's header`);
  }
  const files = K.boardFiles(d, list, input, texts);
  if (out) for (const [n, t] of Object.entries(files)) { mkdirSync(dirname(`${out}/${name}/${n}`), { recursive: true }); writeFileSync(`${out}/${name}/${n}`, t); }
  if (['plug', 'plug-one', 'sheet', 'sheets', 'long'].includes(name)) {
    const kept = await K.folder({ name, ...input }, get, files); assert.ok(['cost.md', ...(d.camera === 'side' ? ['camera.md'] : [])].every(f => !d.panels || Object.keys(kept).some(n => n.endsWith('/' + f))), 'the price in the folder'); if (d.house) for (const f of ['README.md', 'cutlist.csv', 'shopping.csv', 'lid.dxf', 'lid.svg', 'shield.dxf', 'shield.svg']) { const k = Object.keys(kept).find(n => n.endsWith('housing/' + f)); assert.ok(k, `${name}: housing/${f}`); assert.ok(!/NaN|undefined|\[object/.test(typeof kept[k] === 'string' ? kept[k] : new TextDecoder().decode(kept[k])), `${name}: ${f}`); }
    const all = await K.zip(kept), back = await K.open('x.zip', all);
    assert.deepEqual(back.design, { name, ...input }); assert.deepEqual(back.board, files);
    assert.deepEqual((await K.open('b.zip', await K.zip(Object.fromEntries(Object.entries(files).map(([k, v]) => ['b/' + k, v]))))).board, files, 'the boards alone');
    assert.deepEqual((await K.open('a.kicad_pcb', new TextEncoder().encode(texts[0]))).design, input);
  }
  console.log(`${name}: ${list.map(b => `${b.w} × ${b.h} mm, ${b.parts.length} parts`).join('; ')}, ok`);
}
await assert.rejects(K.open('x.json', new TextEncoder().encode('{"tnk":1}')), /not a part/);
await assert.rejects(K.open('x.kicad_pcb', new TextEncoder().encode('(kicad_pcb (version 1))')), /not made by LedCraft/);
assert.throws(() => E.design({ tank: { shape: 'star' } }), /no shape/);
assert.ok(B.boards(E.design({ ...lamps.sheet, drive: { supply: 5, driver: 'pwm' } }))[0].notes.some(n => /10 V/.test(n.text)), 'five volts are too few');
