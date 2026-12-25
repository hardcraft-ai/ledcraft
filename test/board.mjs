// SPDX-License-Identifier: Apache-2.0
// The board maker, without a browser: node test/board.mjs [DIR [LAMP,LAMP]]   the boards are left in DIR, for KiCad to check
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import * as B from '../designer/board.js';
import * as E from '../designer/engine.js';
import * as M from '../designer/models.js';
import * as K from '../designer/pack.js';
import { engine, routing } from '../designer/router.js';

const get = p => readFileSync(new URL('../' + p, import.meta.url)), route = await engine(get('designer/pcbcraft.wasm')), out = process.argv[2];
const small = { preset: 'planted-low', tank: { width: 40, depth_front_back: 30, water: 30 }, drive: { supply: 19, driver: 'pwm' } }, one = { board: { build: 'one' } };
const lamps = {
  plug: small,
  'plug-one': { ...small, ...one },
  single: { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, lamp: { clusters: 1 }, drive: { driver: 'pwm', mA: 700 } },
  'wired-one': { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, lamp: { clusters: 1 }, drive: { driver: 'pwm', mA: 700 }, ...one },
  reef: { preset: 'reef-lps', tank: { shape: 'trapezoid', width: 60, back: 35, depth_front_back: 40, water: 45 } },
  'trapezoid-one': { preset: 'reef-lps', tank: { shape: 'trapezoid', width: 60, back: 35, depth_front_back: 40, water: 45 }, ...one },
  rows: { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, counts: { daywhite: 23, red: 2, royal: 1 }, lamp: { clusters: 1 } },       // chains that turn round at a row's end
};
const sound = (a, what) => { assert.ok(a.ok, a.error); for (const k of ['unconnected_links', 'clearance', 'edge', 'courtyard', 'keepout', 'hole_to_hole', 'dangling']) assert.equal(a.metrics[k], 0, `${what}: ${k}`); };
const only = process.argv[3]?.split(',');
for (const [name, input] of Object.entries(lamps)) {
  if (only && !only.includes(name)) continue;
  const d = { ...E.design(input), name }, list = B.boards(d), texts = [], tiles = !!d.tile;
  assert.deepEqual(list.map(b => b.id), tiles ? ['control', 'leds'] : ['']);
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
  const main = list[0], at = (kind, l = main) => l.parts.filter(p => p.kind === kind);
  assert.equal(at('ldd').length, d.strings.length);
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
  } else {
    const led = i => main.parts.find(p => p.ref === `D${i + 1}`), dx = led(0).x + d.leds[0].x * 10, dy = led(0).y + d.leds[0].y * 10;
    d.leds.forEach((l, i) => assert.ok(Math.abs(led(i).x + l.x * 10 - dx) < 0.02 && Math.abs(led(i).y + l.y * 10 - dy) < 0.02, `${name}: D${i + 1} at its place, mirrored`));
  }
  const files = K.boardFiles(d, list, input, texts);
  if (out) for (const [n, t] of Object.entries(files)) { mkdirSync(dirname(`${out}/${name}/${n}`), { recursive: true }); writeFileSync(`${out}/${name}/${n}`, t); }
  if (name === 'plug' || name === 'plug-one') {
    const all = await K.zip(await K.folder({ name, ...input }, get, files)), back = await K.open('x.zip', all);
    assert.deepEqual(back.design, { name, ...input }); assert.deepEqual(back.board, files);
    assert.deepEqual((await K.open('b.zip', await K.zip(Object.fromEntries(Object.entries(files).map(([k, v]) => ['b/' + k, v]))))).board, files, 'the boards alone');
    assert.deepEqual((await K.open('a.kicad_pcb', new TextEncoder().encode(texts[0]))).design, input);
  }
  console.log(`${name}: ${list.map(b => `${b.w} × ${b.h} mm, ${b.parts.length} parts`).join('; ')}, ok`);
}
await assert.rejects(K.open('x.json', new TextEncoder().encode('{"tnk":1}')), /not a part/);
await assert.rejects(K.open('x.kicad_pcb', new TextEncoder().encode('(kicad_pcb (version 1))')), /not made by LedCraft/);
assert.throws(() => E.design({ tank: { shape: 'star' } }), /no shape/);
assert.ok(B.boards(E.design({ ...lamps.plug, drive: { supply: 5, driver: 'pwm' } }))[0].notes.some(n => /9 V/.test(n.text)), 'five volts are too few');
