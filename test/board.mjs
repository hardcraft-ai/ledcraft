// SPDX-License-Identifier: Apache-2.0
// The board maker, without a browser: node test/board.mjs [DIR]   the boards are left in DIR, for KiCad to check
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import * as B from '../designer/board.js';
import * as E from '../designer/engine.js';
import * as K from '../designer/pack.js';
import { engine, routing } from '../designer/router.js';

const get = p => readFileSync(new URL('../' + p, import.meta.url)), route = await engine(get('designer/pcbcraft.wasm')), out = process.argv[2];
const lamps = {
  plug: { preset: 'planted-low', tank: { width: 40, depth_front_back: 30, water: 30 }, drive: { supply: 19, driver: 'pwm' } },
  one: { preset: 'planted-low', tank: { width: 60, depth_front_back: 60, water: 45 }, lamp: { clusters: 1 }, drive: { driver: 'pwm', mA: 700 } },
  trapezoid: { preset: 'reef-lps', tank: { shape: 'trapezoid', width: 60, back: 35, depth_front_back: 40, water: 45 }, drive: { driver: 'pwm' } },
  round: { preset: 'reef-soft', tank: { shape: 'round', width: 50, depth_front_back: 50, water: 40 }, drive: { driver: 'pwm' } },
};
for (const [name, input] of Object.entries(lamps)) {
  const d = E.design(input), b = B.board(d), text = B.pcb(d, b, name, input);
  // the LEDs are the plan's mirror image, and nothing stands on anything
  const led = i => b.parts.find(p => p.ref === `D${i + 1}`), dx = led(0).x + d.leds[0].x * 10, dy = led(0).y + d.leds[0].y * 10;
  d.leds.forEach((l, i) => assert.ok(Math.abs(led(i).x + l.x * 10 - dx) < 0.02 && Math.abs(led(i).y + l.y * 10 - dy) < 0.02, `${name}: D${i + 1} at its place, mirrored`));
  assert.equal(b.parts.filter(p => p.kind === 'ldd').length, d.strings.length);
  assert.deepEqual(B.designIn(text), input, 'the design is in the board');
  assert.equal(text, B.pcb(d, B.board(d), name, input), 'the same each time');
  if (name === 'plug') {                                          // the rectifier, both ways round: current only from + to −
    const diodes = b.parts.filter(p => p.kind === 'smc').map(p => [p.nets[2], p.nets[1]].join('>')).sort();
    assert.deepEqual(diodes, ['GND>IN1', 'GND>IN2', 'IN1>VIN', 'IN2>VIN']);
    assert.equal(b.parts.filter(p => p.kind === 'jack').length, 2);
  }
  const a = route(routing(text, B.project(b, name)));
  assert.ok(a.ok, a.error);
  for (const k of ['unconnected_links', 'clearance', 'edge', 'courtyard', 'keepout', 'hole_to_hole', 'dangling']) assert.equal(a.metrics[k], 0, `${name}: ${k}`);
  const files = K.boardFiles({ ...d, name }, b, input, a.board);
  if (out) for (const [n, t] of Object.entries(files)) { mkdirSync(dirname(`${out}/${name}/${n}`), { recursive: true }); writeFileSync(`${out}/${name}/${n}`, t); }
  if (name === 'plug') {
    const all = await K.zip(await K.folder({ name, ...input }, get, files)), back = await K.open('x.zip', all);
    assert.deepEqual(back.design, { name, ...input }); assert.deepEqual(back.board, files);
    assert.deepEqual((await K.open('a.kicad_pcb', new TextEncoder().encode(a.board))).design, input);
  }
  console.log(`${name}: ${b.w} × ${b.h} mm, ${b.parts.length} parts, ok`);
}
await assert.rejects(K.open('x.json', new TextEncoder().encode('{"tnk":1}')), /not a part/);
await assert.rejects(K.open('x.kicad_pcb', new TextEncoder().encode('(kicad_pcb (version 1))')), /not made by LedCraft/);
assert.throws(() => E.design({ tank: { shape: 'star' } }), /no shape/);
assert.ok(B.board(E.design({ ...lamps.plug, drive: { supply: 5, driver: 'pwm' } })).notes.some(n => /9 V/.test(n.text)), 'five volts are too few');
