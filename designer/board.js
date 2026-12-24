// SPDX-License-Identifier: Apache-2.0
// From a design to a circuit board: one board with the LEDs at their places, a driver module for each string and a socket
// for the Pico. Two copper layers on an aluminium base: everything is surface mounted on one side, nothing goes through.
// It places the parts and writes KiCad files; PCBCraft's engine (route.js) draws the tracks. Lengths in mm.
//
// The parts look down into the water, so the board is the plan's mirror image: what is on the plan's right is on its left.
import { toEdge, inside } from './engine.js';

export const MODULES = [300, 350, 500, 600, 700, 1000];       // mA: the makes of the driver module
export const JACK = { most: 24, least: 10, amps: 5 };          // a supply up to 24 V comes in by a round plug, either way round
export const FAB = [600, 500];                                // what makers of aluminium boards commonly take, mm
const HEAT_DRILL = 0.4, TAG = 'LedCraft design ';

// ---- footprints, each drawn here from the figures in the part's data sheet. x to the right, y down, middle at 0, 0.

const pad = (n, x, y, w, h, more) => ({ n: String(n), x, y, w, h, ...more });
const two = (at, w, h) => [pad(1, -at, 0, w, h), pad(2, at, 0, w, h)];
// The module's rows: 5 pads and 4 pads of 2.54 pitch each, 24.37 between the rows; pad 24 above pad 1
const LDD = [];
for (let i = 0; i < 12; i++) if (i < 5 || i > 7) {
  const x = -13.97 + 2.54 * i;
  LDD.push(pad(i < 5 ? 1 + i : 1 + i, x, 12.185, 1.5, 2.03), pad(24 - i, x, -12.185, 1.5, 2.03));
}
// The Pico on two surface-mounted socket strips of 16: its last four pins on each side, and the aerial, stand out over the edge
const PICO = [];
for (let i = 0; i < 16; i++) { const y = 2.54 * i, s = i % 2 ? 1.65 : -1.65; PICO.push(pad(1 + i, -8.89 + s, y, 1.9, 1), pad(40 - i, 8.89 + s, y, 1.9, 1)); }
// The converter's two rows of five, 11.7 apart; its pins count round
const TSR = [];
for (let i = 0; i < 5; i++) TSR.push(pad(1 + i, -5.85, 2.54 * i - 5.08, 2.1, 1.2), pad(10 - i, 5.85, 2.54 * i - 5.08, 2.1, 1.2));
export const PRINTS = {
  jack: { name: 'DC_jack_2.0_SMD', pads: [pad(1, 0.7, -5.8, 3.3, 4.4), pad(2, -6.45, 3.2, 3.9, 6.2), pad(3, 6.45, 3.2, 3.9, 6.2), pad('', 0, 7, 2, 2, { hole: true })], body: [-4.5, -4.5, 4.5, 10], room: [-9, -10.5, 9, 9.8], high: 11 },
  smc: { name: 'D_SMC', pads: two(3.4, 2.5, 3.3), body: [-3.55, -3.1, 3.55, 3.1], room: [-6.6, -3.4, 6.6, 3.4], high: 2.6 },
  tsr: { name: 'TSR_0.5_SM', pads: TSR, body: [-4.8, -7.65, 4.8, 7.65], room: [-8.4, -8, 8.4, 8], high: 9.3 },
  c12: { name: 'C_1206', pads: two(1.5, 1.2, 1.8), body: [-1.6, -0.8, 1.6, 0.8], room: [-3.6, -1.2, 3.6, 1.2], high: 1.8 },
  led: { name: 'LED_3535', pads: [pad(1, 1.4, 0, 0.5, 3.3), pad(2, -1.4, 0, 0.5, 3.3), pad(3, 0, 0, 1.3, 3.3, { solid: true })], body: [-1.75, -1.75, 1.75, 1.75], room: [-2.3, -3.6, 2.3, 3.6], high: 2 },
  ldd: { name: 'LDD-HS', pads: LDD, body: [-15.9, -10.15, 15.9, 10.15], room: [-16.4, -13.6, 16.4, 16.4], high: 11.4 },
  pico: { name: 'Pico_2_W_on_SMD_sockets', pads: PICO, body: [-10.5, -1.37, 10.5, 49.63], room: [-12, -2, 12, 39.4], high: 12.5 },
  r: { name: 'R_0805', pads: two(0.95, 1, 1.4), body: [-1, -0.63, 1, 0.63], room: [-1.8, -1.1, 1.8, 1.1], high: 0.6 },
  c: { name: 'C_0805', pads: two(0.95, 1, 1.4), body: [-1, -0.63, 1, 0.63], room: [-1.8, -1.1, 1.8, 1.1], high: 1.3 },
  d: { name: 'D_SMA', pads: two(2, 2.5, 1.8), body: [-2.3, -1.4, 2.3, 1.4], room: [-3.6, -1.8, 3.6, 1.8], high: 2.4 },
  wire: { name: 'Wire_pads_2', pads: two(4.5, 6, 7), body: [-7.6, -3.6, 7.6, 3.6], room: [-8.5, -6.4, 8.5, 4.5], high: 3 },
  hole: { name: 'M3_hole', pads: [pad('', 0, 0, 3.2, 3.2, { hole: true })], body: [-3, -3, 3, 3], room: [-3.6, -3.6, 3.6, 3.6], high: 3 },
};
const turn = (x, y, a) => { const c = [1, 0, -1, 0][a / 90 & 3], s = [0, 1, 0, -1][a / 90 & 3]; return [x * c + y * s, y * c - x * s]; };
const box = (b, x, y, a) => { const p = turn(b[0], b[1], a), q = turn(b[2], b[3], a); return [x + Math.min(p[0], q[0]), y + Math.min(p[1], q[1]), x + Math.max(p[0], q[0]), y + Math.max(p[1], q[1])]; };
export const padAt = (part, n) => { const p = PRINTS[part.kind].pads.find(q => q.n === String(n)), t = turn(p.x, p.y, part.a); return [part.x + t[0], part.y + t[1]]; };

function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const h = []; for (const q of list) { while (h.length > 1 && cross(h.at(-2), h.at(-1), q) <= 1e-9) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

// ---- placing

export const board = d => {
  const notes = [], say = (level, text) => notes.push({ level, text });
  const mA = MODULES.reduce((a, m) => Math.abs(m - d.drive.mA) < Math.abs(a - d.drive.mA) ? m : a);
  if (mA !== d.drive.mA) say('look', `The driver module is made for ${MODULES.join(', ')} mA. The board gets the ${mA} mA one, the design has ${d.drive.mA} mA: choose ${mA} there.`);
  if (d.drive.driver !== 'pwm') say('bad', 'This board carries ready-made modules with a PWM input: choose that driver, or the lamp settings do not fit it.');
  if (d.drive.supply > 56) say('bad', `The driver module takes 56 V at most, the supply gives ${d.drive.supply} V.`);
  if (d.channels.length > 8) say('bad', 'The controller has eight channels.');
  if (d.drive.supply < JACK.least) say('bad', `The driver module needs 9 V after the rectifier: ${JACK.least} V or more, the supply gives ${d.drive.supply} V.`);
  let why = '';
  for (let edge = 24; edge <= 160; edge = Math.ceil(edge * 1.2)) try { return finish(d, mA, attempt(d, mA, edge), notes, say); } catch (e) { if (!e.room) throw e; why = e.message; }
  throw Error(`The parts do not fit: ${why}. Fewer LEDs, or more current through each.`);
};

function attempt(d, mA, edge) {
  const spots = d.clusters.map(q => [-q[0] * 10, -q[1] * 10]);
  const reach = d.clusters.map((_, i) => Math.max(...d.leds.filter(l => l.cluster === i + 1).map(l => Math.hypot(l.x - d.clusters[i][0], l.y - d.clusters[i][1]) * 10), 0));
  let line = hull(spots.flatMap(([x, y], i) => Array.from({ length: 60 }, (_, k) => [x + (edge + reach[i]) * Math.cos(k * Math.PI / 30), y + (edge + reach[i]) * Math.sin(k * Math.PI / 30)])));
  const ox = 30 - Math.min(...line.map(p => p[0])), oy = 30 - Math.min(...line.map(p => p[1])), r2 = v => Math.round(v * 100) / 100;
  line = line.map(([x, y]) => [r2(x + ox), r2(y + oy)]);
  const lo = [0, 1].map(i => Math.min(...line.map(p => p[i]))), hi = [0, 1].map(i => Math.max(...line.map(p => p[i]))), parts = [], taken = [];
  const free = (b, gap) => taken.every(t => { const g = Math.max(gap, t[4]); return b[0] - g >= t[2] || b[2] + g <= t[0] || b[1] - g >= t[3] || b[3] + g <= t[1]; });
  const within = (b, m) => [[0, 1], [2, 1], [2, 3], [0, 3]].every(([i, j]) => inside(line, b[i], b[j]) && toEdge(line, b[i], b[j]) >= m);
  const put = (kind, ref, value, x, y, a, nets, more = {}) => { const p = { kind, ref, value, x: r2(x), y: r2(y), a, nets, ...more }; parts.push(p); taken.push([...box(PRINTS[kind].room, p.x, p.y, a), more.gap || 0]); return p; };
  // the cheapest free place for a part, at all four turns
  const find = (kind, ref, value, nets, cost, { step = 4, gap = 0.5, edge: m = 2, turns = [0, 90, 180, 270] } = {}) => {
    let best = null;
    for (let y = lo[1] + step; y < hi[1]; y += step) for (let x = lo[0] + step; x < hi[0]; x += step) for (const a of turns) {
      const c = cost(x, y, a);
      if (best && c >= best.c) continue;
      const b = box(PRINTS[kind].room, x, y, a);
      if (free(b, gap) && within(b, m)) best = { x, y, a, c };
    }
    if (!best) throw Object.assign(Error(`no room for ${ref}`), { room: true });
    return put(kind, ref, value, best.x, best.y, best.a, nets, { gap });
  };
  const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

  // LEDs: turned so that the current runs on towards the string's next one
  const chains = d.strings.map(s => d.leds.map((l, i) => ({ ...l, i, bx: ox - l.x * 10, by: oy - l.y * 10 })).filter(l => l.string === s.id).sort((a, b) => a.place - b.place));
  chains.forEach((c, k) => c.forEach((l, i) => {
    const from = c[i - 1] || l, to = c[i + 1] || l, dx = to.bx - from.bx, dy = to.by - from.by, id = d.strings[k].id;
    const a = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 180 : 0) : (dy < 0 ? 90 : 270);
    put('led', `D${l.i + 1}`, d.set[l.channel].name, l.bx, l.by, a, { 2: i ? `/${id}.${i}` : `${id}+`, 1: i < c.length - 1 ? `/${id}.${i + 1}` : `${id}-`, 3: 'GND' }, { string: id, place: i + 1, colour: d.set[l.channel].colour });
  }));

  // a part whose front (local y = `front`) stands at the board's edge: the back of the tank before the other sides
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const atEdge = (kind, half, front, gap, m, cost) => {
  let best = null;
  for (const [a, extra] of [[180, 0], [90, 60], [270, 60], [0, 120]]) {
    const out = turn(0, 1, a), side = turn(1, 0, a), span = out[0] ? hi[1] - lo[1] : hi[0] - lo[0];
    const edgeAt = t => { let e = -1e9; line.forEach((p, i) => { const q = line[(i + 1) % line.length], u = (p[0] - mid[0]) * side[0] + (p[1] - mid[1]) * side[1] - t, v = (q[0] - mid[0]) * side[0] + (q[1] - mid[1]) * side[1] - t; if (u * v > 0 || u === v) return; const f = u / (u - v); e = Math.max(e, (p[0] + (q[0] - p[0]) * f - mid[0]) * out[0] + (p[1] + (q[1] - p[1]) * f - mid[1]) * out[1]); }); return e; };
    for (let t = -span / 2 + half; t <= span / 2 - half; t += 3) {
      const e = Math.min(edgeAt(t - half), edgeAt(t + half)), bulge = edgeAt(t) - e;
      if (bulge > 1.2) continue;
      const s = e - front - 0.1, x = mid[0] + side[0] * t + out[0] * s, y = mid[1] + side[1] * t + out[1] * s, c = extra + Math.abs(t) * 0.3 + cost(x, y);
      if (best && c >= best.c) continue;
      if (free(box(PRINTS[kind].room, x, y, a), gap) && within(box(PRINTS[kind].room, x, y, a), m)) best = { x, y, a, c };
    }
  }
  if (!best) throw Object.assign(Error(`no room for the ${kind === 'pico' ? 'controller' : 'supply plug'} at an edge`), { room: true });
  return best;
  };
  let best = atEdge('pico', 12.4, 40.1, 4, 0.3, () => 0);        // its aerial outside the metal
  const nets = { 3: 'GND', 8: 'GND', 13: 'GND', 28: 'GND', 38: 'GND', 33: 'GND', 36: '+3V3', 39: 'VSYS', 31: 'NTC' }, gp = [4, 5, 6, 7, 9, 10, 11, 12];
  d.channels.forEach((_, i) => { nets[gp[i]] = `DIM${i + 1}`; });
  const pico = put('pico', 'A1', 'Raspberry Pi Pico 2 W', best.x, best.y, best.a, nets, { gap: 2 });

  const plug = d.drive.supply <= JACK.most;
  let jack = null;
  if (plug) {
    // two sizes of plug. The second one's sleeve goes through the first one's switch: a plug in the first cuts the second
    // off, so two supplies can never meet
    const volts = `${d.drive.supply < JACK.most ? `${d.drive.supply} to ` : ''}${JACK.most} V DC in`;
    best = atEdge('jack', 9.4, 9.9, 3, 0.02, (x, y) => 0.4 * far([x, y], padAt(pico, 39)));
    jack = put('jack', 'J1', volts, best.x, best.y, best.a, { 1: 'IN1', 2: 'IN2', 3: 'IN3' }, { gap: 2, size: '5.5x2.1' });
    best = atEdge('jack', 9.4, 9.9, 3, 0.02, (x, y) => 0.8 * far([x, y], [jack.x, jack.y]));
    put('jack', 'J2', volts, best.x, best.y, best.a, { 1: 'IN1', 2: 'IN3', 3: 'IN3' }, { gap: 2, size: '5.5x2.5' });
  }

  // four fixing holes as far out as they go; more between the parts afterwards
  const holes = [];
  const drill = (x, y) => { holes.push([x, y]); put('hole', `H${holes.length}`, 'M3', x, y, 0, {}); };
  const openings = []; for (let y = lo[1]; y <= hi[1]; y += 3) for (let x = lo[0]; x <= hi[0]; x += 3) if (inside(line, x, y) && toEdge(line, x, y) >= 5.5) openings.push([x, y]);
  const open = () => openings.filter(q => free(box(PRINTS.hole.room, q[0], q[1], 0), 0.8));
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const q = open().filter(p => holes.every(h => far(h, p) > 30)).reduce((a, p) => !a || p[0] * sx + p[1] * sy > a[0] * sx + a[1] * sy ? p : a, null);
    if (q) drill(...q);
  }

  // a driver for each string, by the ends of its LEDs
  const big = Math.max(hi[0] - lo[0], hi[1] - lo[1]), step = big > 500 ? 6 : 4;
  const small = { step: 2, gap: 1.2, edge: 2 }, D = n => `D${d.leds.length + n}`;
  let wires = null, five = null;
  if (plug) {                                                     // rectifier: four diodes; then 5 V for the controller
    const near = (x, y) => far([x, y], [jack.x, jack.y]);
    [['VIN', 'IN1'], ['VIN', 'IN2'], ['IN1', 'GND'], ['IN2', 'GND']].forEach(([k, a], i) => find('smc', D(i + 2), 'Schottky, 5 A or more, 40 V or more', { 1: k, 2: a }, near, { ...small, gap: 2 }));
    wires = jack;
    five = find('tsr', 'U100', 'TSR 0.5-2450SM', { 1: 'VIN', 2: 'VIN', 3: 'GND', 4: '+5V', 5: '+5V', 7: 'GND', 8: 'GND', 9: 'GND' }, (x, y) => near(x, y) + far([x, y], padAt(pico, 39)), { ...small, gap: 2 });
    find('c12', 'C2', '10u 50V', { 1: 'VIN', 2: 'GND' }, (x, y) => far([x, y], padAt(five, 1)), small);
  } else {
  wires = find('wire', 'J1', `${d.drive.supply} V in`, { 1: 'VIN', 2: 'GND' }, (x, y) => toEdge(line, x, y) * 3 + far([x, y], padAt(pico, 39)) * 0.2, { gap: 3, step, turns: [0, 90] });
  five = find('wire', 'J2', '5 V in', { 1: '+5V', 2: 'GND' }, (x, y) => toEdge(line, x, y) * 3 + far([x, y], padAt(pico, 39)), { gap: 3, step, turns: [0, 90] });
  }
  chains.forEach((c, k) => {
    const s = d.strings[k], ch = d.channels.indexOf(s.channel) + 1, first = [c[0].bx, c[0].by], last = [c.at(-1).bx, c.at(-1).by], n = { 1: 'GND', 2: 'GND', 23: 'VIN', 24: 'VIN', 21: `DIM${ch}`, 13: `${s.id}+`, 14: `${s.id}+`, 11: `${s.id}-`, 12: `${s.id}-` };
    find('ldd', `U${k + 1}`, `LDD-${mA}HS`, n, (x, y, a) => { const p = turn(13.97, -12.2, a), q = turn(13.97, 12.2, a), v = turn(-13.97, -12.2, a); return far([x + p[0], y + p[1]], first) + far([x + q[0], y + q[1]], last) + 0.15 * far([x + v[0], y + v[1]], [wires.x, wires.y]); }, { step, gap: 6, edge: 2.5 });
  });
  // small parts by the controller
  const by = (n, extra = 0) => (x, y) => far([x, y], padAt(pico, n)) + extra;
  find('d', D(1), 'Schottky, 1 A, 40 V', { 1: 'VSYS', 2: '+5V' }, (x, y) => far([x, y], padAt(pico, 39)) + 0.3 * far([x, y], [five.x, five.y]), small);
  d.channels.forEach((_, i) => find('r', `R${i + 1}`, '10k', { 1: `DIM${i + 1}`, 2: 'GND' }, by(gp[i]), small));
  find('r', `R${d.channels.length + 1}`, '10k 1%', { 1: '+3V3', 2: 'NTC' }, by(31), small);
  find('c', 'C1', '100n', { 1: 'NTC', 2: 'GND' }, by(31), small);
  // the thermometer among the LEDs of the cluster nearest to the middle
  const hot = spots.map(q => [q[0] + ox, q[1] + oy]).reduce((a, q) => far(q, mid) < far(a, mid) ? q : a);
  find('r', 'TH1', 'NTC 10k B3950', { 1: 'NTC', 2: 'GND' }, (x, y) => far([x, y], hot), { step: 2, gap: 0.8 });
  for (let n = 0; n < 40; n++) {                                  // no place of the board further than 9 cm from a screw
    const q = open().reduce((a, p) => { const l = Math.min(...holes.map(h => far(h, p))); return !a || l > a.l ? { p, l } : a; }, null);
    if (!q || q.l < 90) break;
    drill(...q.p);
  }
  // the maker's words, where there is room
  const texts = [], word = (t, size, cost) => {
    const w = t.length * size * 0.85, b = [-w / 2 - 1, -size * 0.8, w / 2 + 1, size * 0.8]; let best = null;
    for (let y = lo[1] + 3; y < hi[1]; y += 3) for (let x = lo[0] + 3; x < hi[0]; x += 3) { const c = cost(x, y), q = [x + b[0], y + b[1], x + b[2], y + b[3]]; if ((!best || c < best.c) && free(q, 1) && within(q, 1.5)) best = { x, y, c, q }; }
    if (best) { texts.push({ t, size, x: best.x, y: best.y }); taken.push([...best.q, 1]); }
  };
  word(`${d.name}  LedCraft  rev A, untested`.replace(/[^ -~]/g, '?').slice(0, 60), 2.2, (x, y) => hi[1] - y + Math.abs(x - mid[0]) * 0.1);
  word('BACK OF THE TANK', 1.8, (x, y) => y - lo[1] + Math.abs(x - mid[0]) * 0.1);
  return { line, lo, hi, parts, texts, holes, chains, plug };
}

function finish(d, mA, b, notes, say) {
  const w = Math.round(b.hi[0] - b.lo[0]), h = Math.round(b.hi[1] - b.lo[1]), amps = d.watts.full / 0.9 / (d.drive.supply - (b.plug ? 1.2 : 0));
  if (b.plug && amps > JACK.amps) say('bad', `All LEDs full take ${amps.toFixed(1)} A at ${d.drive.supply} V, the round plug carries ${JACK.amps} A. A higher supply voltage, or 48 V with wires.`);
  if (Math.max(w, h) > FAB[0] || Math.min(w, h) > FAB[1]) say('bad', `${w} × ${h} mm is more than makers of aluminium boards commonly take (about ${FAB.join(' × ')} mm). Bring the clusters nearer to each other: "From the edge" up, or fewer clusters.`);
  if (Math.max(...d.strings.map(s => s.volts)) > d.drive.supply - 3) say('bad', 'A string leaves the driver module less than the 3 V it needs.');
  return { ...b, w, h, mA, notes, amps, wide: { VIN: amps > 6 ? 5 : amps > 3 ? 3 : 2, LED: 1.2, logic: 0.3 } };
}

// ---- KiCad's files

const f = v => String(+v.toFixed(4)), q = t => JSON.stringify(String(t));
export function uuid(text) {                // the same each time: a design gives the same files
  let h = [0x811c9dc5, 0x1000193, 0x9e3779b9, 0x7f4a7c15];
  for (let n = 0; n < 2; n++) for (const c of text) h = h.map((v, i) => Math.imul(v ^ c.charCodeAt(0) ^ (h[(i + 1) & 3] >>> 13), 0x01000193 + 2 * i) >>> 0);
  const s = h.map(v => v.toString(16).padStart(8, '0')).join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}
const b64 = t => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
// The design a board was made from travels in the board file's title block
export function designIn(text) { const m = text.match(new RegExp(`"${TAG}([\\w-]+)"`)); return m ? JSON.parse(un64(m[1])) : null; }

const NC = { ldd: 'NC', pico: null };
const PICO_NAMES = { 1: 'GP0', 2: 'GP1', 4: 'GP2', 5: 'GP3', 6: 'GP4', 7: 'GP5', 9: 'GP6', 10: 'GP7', 11: 'GP8', 12: 'GP9', 14: 'GP10', 15: 'GP11', 16: 'GP12', 25: 'GP19', 26: 'GP20', 27: 'GP21', 29: 'GP22', 30: 'RUN', 31: 'GP26', 32: 'GP27', 34: 'GP28', 35: 'ADC_VREF', 36: '3V3', 37: '3V3_EN', 39: 'VSYS', 40: 'VBUS', 33: 'AGND' };
const LDD_NAMES = { 1: '-Vin', 2: '-Vin', 23: '+Vin', 24: '+Vin', 21: 'DIM', 13: '+Vout', 14: '+Vout', 11: '-Vout', 12: '-Vout' };
const nameOf = (kind, n) => kind === 'pico' ? PICO_NAMES[n] || 'GND' : kind === 'ldd' ? LDD_NAMES[n] || NC.ldd : { led: { 1: 'K', 2: 'A', 3: 'T' }, smc: { 1: 'K', 2: 'A' }, jack: { 1: 'PIN', 2: 'SLEEVE', 3: 'SWITCH' }, tsr: { 1: '+Vin', 2: '+Vin', 3: 'GND', 4: '+Vout', 5: '+Vout', 6: 'TRIM', 7: 'GND', 8: 'GND', 9: 'GND', 10: 'ON' }, d: { 1: 'K', 2: 'A' }, wire: { 1: '+', 2: '-' } }[kind]?.[n] || String(n);
const netOf = (p, n) => p.nets[n] || `unconnected-(${p.ref}-${nameOf(p.kind, n)}-Pad${n})`;

export function pcb(d, b, name, input) {
  const o = [], nets = [''], net = t => { let i = nets.indexOf(t); if (i < 0) i = nets.push(t) - 1; return i; };
  const text = (t, x, y, size, layer, a = 0, id = t) => `(gr_text ${q(t)} (at ${f(x)} ${f(y)} ${a}) (layer ${q(layer)}) (uuid ${q(uuid(name + 'text' + id))}) (effects (font (size ${size} ${size}) (thickness ${f(size * 0.15)}))))`;
  const seg = (x0, y0, x1, y1, w, n) => o.push(`(segment (start ${f(x0)} ${f(y0)}) (end ${f(x1)} ${f(y1)}) (width ${w}) (locked yes) (layer "F.Cu") (net ${net(n)}) (uuid ${q(uuid(name + 'seg' + o.length))}))`);
  const via = (x, y, size, drill, n) => o.push(`(via (at ${f(x)} ${f(y)}) (size ${size}) (drill ${drill}) (layers "F.Cu" "B.Cu") (locked yes) (net ${net(n)}) (uuid ${q(uuid(name + 'via' + o.length))}))`);
  for (const p of b.parts) {
    const k = PRINTS[p.kind], hole = p.kind === 'hole', s = [], id = uuid(name + p.ref), local = t => q(uuid(name + p.ref + t));
    const attr = hole ? 'exclude_from_pos_files exclude_from_bom' : p.kind === 'wire' ? 'smd exclude_from_pos_files exclude_from_bom' : 'smd';
    // words stand upright whichever way the part is turned
    const at = (dx, dy) => { const [x, y] = turn(dx, dy, (360 - p.a) % 360); return `(at ${f(x)} ${f(y)} 0)`; };
    const r = box(k.body, 0, 0, p.a), under = r[3] + (p.kind === 'led' ? 2.4 : 1.3), shown = !['led', 'hole', 'wire'].includes(p.kind);
    const prop = (key, v, layer, hide, where, size = 1) => s.push(`(property ${q(key)} ${q(v)} ${where} (layer ${q(layer)}) ${hide ? '(hide yes) ' : ''}(uuid ${local(key)}) (effects (font (size ${size} ${size}) (thickness ${f(size * 0.15)}))))`);
    const ref = p.kind === 'ldd' ? at(0, -4) : p.kind === 'pico' ? at(...turn(0, 12, p.a)) : at(0, r[1] - 1.1);
    prop('Reference', p.ref, shown ? 'F.SilkS' : 'F.Fab', false, p.kind === 'ldd' || p.kind === 'pico' || shown ? ref : at(0, 0), p.kind === 'ldd' ? 2 : 0.9);
    prop('Value', p.value, 'F.Fab', false, at(0, p.kind === 'ldd' ? 4 : 1.2), p.kind === 'ldd' ? 1.5 : 0.6);
    const put = (t, x, y, size) => s.push(`(fp_text user ${q(t)} ${at(x, y)} (layer "F.SilkS") (uuid ${local('t' + t + x)}) (effects (font (size ${size} ${size}) (thickness ${f(size * 0.15)}))))`);
    if (p.kind === 'led') { put(`${p.string}.${p.place}`, 0, p.a % 180 ? r[3] + 1.2 : under + 0.5, 0.9); const [px, py] = turn(-2.7, -1.9, p.a); put('+', px, py, 1.1); }
    if (p.kind === 'ldd') { const c = b.chains.find(q => q[0].string === p.nets[13].slice(0, -1)); put(c[0].string, 0, 0.5, 2.5); }
    if (p.kind === 'pico') { put('PICO 2 W, USB THIS END', ...turn(0, 1.2, p.a), 0.9); }
    if (p.kind === 'jack') { put(`${d.drive.supply < JACK.most ? d.drive.supply + '-' : ''}${JACK.most}V DC EITHER WAY`, ...turn(0, -9.3, p.a), 1); put(p.size, 0, 0, 1.4); }
    if (p.kind === 'wire') { put(p.ref === 'J1' ? `+${d.drive.supply}V` : '+5V', ...turn(-4.5, -5.2, p.a), 1.3); put('GND', ...turn(4.5, -5.2, p.a), 1.3); }
    const draw = (z, layer, w, tag) => s.push(`(fp_rect (start ${f(z[0])} ${f(z[1])}) (end ${f(z[2])} ${f(z[3])}) (stroke (width ${w}) (type solid)) (fill no) (layer ${q(layer)}) (uuid ${local(tag)}))`);
    if (!hole) draw(k.body, 'F.Fab', 0.1, 'fab');
    draw(p.kind === 'pico' ? [k.room[0], k.room[1], k.room[2], k.body[3] + 0.4] : k.room, 'F.CrtYd', 0.05, 'yard');
    const stroke = (x0, y0, x1, y1, i) => s.push(`(fp_line (start ${f(x0)} ${f(y0)}) (end ${f(x1)} ${f(y1)}) (stroke (width 0.15) (type solid)) (layer "F.SilkS") (uuid ${local('silk' + i)}))`);
    if (p.kind === 'ldd') { const [x0, y0, x1, y1] = k.body; stroke(x0, y0, x1, y0, 0); stroke(x1, y0, x1, y1, 1); stroke(x1, y1, x0, y1, 2); stroke(x0, y1, x0, y0, 3); }
    if (p.kind === 'ldd' || p.kind === 'tsr') { const g = k.pads.find(q => q.n === '1'), cx = p.kind === 'ldd' ? g.x - 1.6 : g.x, cy = p.kind === 'ldd' ? g.y : g.y - 1.4; s.push(`(fp_circle (center ${f(cx)} ${f(cy)}) (end ${f(cx + 0.3)} ${f(cy)}) (stroke (width 0.2) (type solid)) (fill yes) (layer "F.SilkS") (uuid ${local('one')}))`); }
    if (p.kind === 'pico') { stroke(-6, -1.4, 6, -1.4, 0); stroke(-6, -1.4, -6, 38, 1); stroke(6, -1.4, 6, 38, 2); }
    if (p.kind === 'smc') stroke(-5.2, -2, -5.2, 2, 0);
    if (p.kind === 'd') stroke(-3.5, -1.3, -3.5, 1.3, 0);
    for (const g of k.pads) {
      if (g.hole) { s.push(`(pad "" np_thru_hole circle (at ${g.x} ${g.y}) (size ${g.w} ${g.h}) (drill ${g.w}) (layers "*.Cu" "*.Mask") (uuid ${local('hole' + g.x)}))`); continue; }
      const n = netOf(p, g.n);
      s.push(`(pad ${q(g.n)} smd ${p.kind === 'pico' ? 'rect' : 'roundrect'} (at ${f(g.x)} ${f(g.y)} ${p.a}) (size ${g.w} ${g.h}) (layers "F.Cu" "F.Mask" "F.Paste")${p.kind === 'pico' ? '' : ' (roundrect_rratio 0.1)'} (net ${net(n)} ${q(n)}) (pinfunction ${q(nameOf(p.kind, g.n))}) (pintype "passive")${g.solid || p.kind === 'ldd' && n === 'GND' ? ' (zone_connect 2)' : ''} (uuid ${local('pad' + g.n)}))`);
      // heat and return current straight down to the lower layer
      const go = (dx, dy, w, h, dr) => { const [ax, ay] = turn(g.x, g.y, p.a), [bx, by] = turn(g.x + dx, g.y + dy, p.a); seg(p.x + ax, p.y + ay, p.x + bx, p.y + by, w, n); if (h) via(p.x + bx, p.y + by, h, dr, n); };
      if (p.kind === 'led' && g.n === '3') for (const y of [-2.75, 2.75]) { go(0, y, 1.3); for (const x of [-0.5, 0.5]) go(x, y, 0.6, 0.8, HEAT_DRILL); }
      else if (n === 'GND') {
        if (p.kind === 'ldd') go(0, 2.4, 1.5, 1.2, 0.6);
        else if (p.kind === 'pico') go(g.x < -8.89 || g.x > 8.89 && g.x > 9 ? Math.sign(g.x) * 1.9 : -Math.sign(g.x) * 1.9, 0, 0.6, 0.8, 0.4);
        else if (p.kind === 'wire') for (const y of [-2.2, 0, 2.2]) go(4.1, y, 2, 1.2, 0.6);
        else if (p.kind === 'smc') for (const y of [-1, 1]) go(2.3, y, 1.6, 1.2, 0.6);
        else if (p.kind === 'tsr') go(Math.sign(g.x) * 1.9, 0, 0.8, 0.8, 0.4);
        else go(p.kind === 'c12' ? 1.6 : 1.5, 0, 0.8, 0.8, 0.4);
      }
    }
    s.push(`(path ${q('/' + uuid(name + 'sym' + p.ref))})`, '(sheetname "/")', `(sheetfile ${q(name + '.kicad_sch')})`);
    if (p.kind === 'hole') o.push(area(`screw ${p.ref}`, Array.from({ length: 16 }, (_, i) => [p.x + 3.5 * Math.cos(i * Math.PI / 8), p.y + 3.5 * Math.sin(i * Math.PI / 8)]), { bar: true }));
    o.push(`(footprint ${q('ledcraft:' + k.name)} (locked yes) (layer "F.Cu") (uuid ${q(id)}) (at ${f(p.x)} ${f(p.y)} ${p.a}) ${s.join('\n  ')} (attr ${attr}))`);
  }
  function area(id, pts, { n, layer, bar }) {
    return `(zone (net ${n ? net(n) : 0}) (net_name ${q(n || '')}) (layers ${bar ? '"F.Cu" "B.Cu"' : q(layer)}) (uuid ${q(uuid(name + id))}) (name ${q(id)}) (hatch edge 0.5) (connect_pads (clearance 0.4)) (min_thickness 0.3)${bar ? ' (keepout (tracks not_allowed) (vias not_allowed) (pads allowed) (copperpour not_allowed) (footprints allowed))' : ''} (fill ${bar ? '' : 'yes '}(thermal_gap 0.4) (thermal_bridge_width 0.6)${bar ? '' : ' (island_removal_mode 0)'}) (polygon (pts ${pts.map(p => `(xy ${f(p[0])} ${f(p[1])})`).join(' ')})))`;
  }
  b.line.forEach((p, i) => { const e = b.line[(i + 1) % b.line.length]; o.push(`(gr_line (start ${f(p[0])} ${f(p[1])}) (end ${f(e[0])} ${f(e[1])}) (stroke (width 0.1) (type solid)) (layer "Edge.Cuts") (uuid ${q(uuid(name + 'edge' + i))}))`); });
  for (const t of b.texts) o.push(text(t.t, t.x, t.y, t.size, 'F.SilkS'));
  o.push(text('Two copper layers above an aluminium base. Vias join the two layers and end above the base. No parts or solder mask below.', b.lo[0] + 90, b.hi[1] + 14, 2, 'Cmts.User'));
  const all = i => b.line.map(p => { const c = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2], l = Math.hypot(p[0] - c[0], p[1] - c[1]); return [p[0] - (p[0] - c[0]) / l * i, p[1] - (p[1] - c[1]) / l * i]; });
  for (const layer of ['F.Cu', 'B.Cu']) o.push(area(`GND ${layer}`, all(1.5), { n: 'GND', layer }));
  const layers = [[0, 'F.Cu', 'signal'], [2, 'B.Cu', 'signal'], [9, 'F.Adhes', 'user', 'F.Adhesive'], [11, 'B.Adhes', 'user', 'B.Adhesive'], [13, 'F.Paste', 'user'], [15, 'B.Paste', 'user'], [5, 'F.SilkS', 'user', 'F.Silkscreen'], [7, 'B.SilkS', 'user', 'B.Silkscreen'], [1, 'F.Mask', 'user'], [3, 'B.Mask', 'user'], [17, 'Dwgs.User', 'user', 'User.Drawings'], [19, 'Cmts.User', 'user', 'User.Comments'], [25, 'Edge.Cuts', 'user'], [27, 'Margin', 'user'], [31, 'F.CrtYd', 'user', 'F.Courtyard'], [29, 'B.CrtYd', 'user', 'B.Courtyard'], [35, 'F.Fab', 'user'], [33, 'B.Fab', 'user']];
  return `(kicad_pcb (version 20241229) (generator "ledcraft") (generator_version "9.0")
(general (thickness 1.6) (legacy_teardrops no))
(paper "User" ${Math.ceil(b.hi[0] + 60)} ${Math.ceil(b.hi[1] + 60)})
(title_block (title ${q(d.name)}) (rev "A") (company "LedCraft") (comment 1 "Made from a LedCraft design; not built or tested") (comment 9 ${q(TAG + b64(JSON.stringify(input)))}))
(layers ${layers.map(l => `(${l[0]} ${q(l[1])} ${l[2]}${l[3] ? ' ' + q(l[3]) : ''})`).join(' ')})
(setup (stackup (layer "F.SilkS" (type "Top Silk Screen")) (layer "F.Paste" (type "Top Solder Paste")) (layer "F.Mask" (type "Top Solder Mask") (color "White") (thickness 0.02)) (layer "F.Cu" (type "copper") (thickness 0.035)) (layer "dielectric 1" (type "core") (thickness 0.1) (material "Thermal prepreg") (epsilon_r 4.5) (loss_tangent 0.02)) (layer "B.Cu" (type "copper") (thickness 0.035)) (copper_finish "None") (dielectric_constraints no)) (pad_to_mask_clearance 0.05) (allow_soldermask_bridges_in_footprints no) (tenting front back))
${nets.map((n, i) => `(net ${i} ${q(n)})`).join('\n')}
${o.join('\n')}
)
`;
}

export function project(b, name) {
  const cls = (nm, priority, clearance, track, via, drill) => ({ name: nm, priority, clearance, track_width: track, via_diameter: via, via_drill: drill, bus_width: 12, wire_width: 6, line_style: 0, diff_pair_gap: 0.25, diff_pair_via_gap: 0.25, diff_pair_width: 0.2, microvia_diameter: 0.3, microvia_drill: 0.1, pcb_color: 'rgba(0, 0, 0, 0.000)', schematic_color: 'rgba(0, 0, 0, 0.000)' });
  const strings = b.chains.map(c => c[0].string);
  return JSON.stringify({
    board: { design_settings: { rules: { min_clearance: 0.2, min_connection: 0, min_copper_edge_clearance: 0.8, min_hole_clearance: 0.25, min_hole_to_hole: 0.25, min_track_width: 0.2, min_via_annular_width: 0.15, min_via_diameter: 0.6, min_through_hole_diameter: 0.3, min_text_height: 0.8, min_text_thickness: 0.1, min_silk_clearance: 0, min_resolved_spokes: 1 }, rule_severities: { lib_footprint_issues: 'ignore', lib_footprint_mismatch: 'ignore', silk_overlap: 'ignore', silk_over_copper: 'ignore', silk_edge_clearance: 'ignore', text_height: 'ignore' }, defaults: {}, zones_allow_external_fillets: false } },
    erc: { rule_severities: { lib_symbol_issues: 'ignore', footprint_link_issues: 'ignore', endpoint_off_grid: 'ignore', single_global_label: 'ignore' } },
    meta: { filename: `${name}.kicad_pro`, version: 3 },
    net_settings: { meta: { version: 4 }, classes: [cls('Default', 2147483647, 0.25, b.wide.logic, 0.8, 0.4), cls('Supply', 1, 0.4, b.wide.VIN, 1.2, 0.6), cls('LED', 2, 0.4, b.wide.LED, 1.2, 0.6), cls('Ground', 3, 0.25, 0.8, 0.8, 0.4)],
      netclass_assignments: null, netclass_patterns: [{ netclass: 'Ground', pattern: 'GND' }, ...['VIN', 'IN1', 'IN2', 'IN3'].map(pattern => ({ netclass: 'Supply', pattern })), ...strings.flatMap(s => [`${s}+`, `${s}-`, `/${s}.*`]).map(pattern => ({ netclass: 'LED', pattern }))] },
    sheets: [[uuid(name + 'sheet'), 'Root']], text_variables: {},
  }, null, 2) + '\n';
}

// The schematic: every part a box with its pins, joined by net names; each string of LEDs drawn as the chain it is
export function schematic(d, b, name, symbols) {
  const G = 2.54, root = uuid(name + 'sheet'), out = [], libs = new Map(), eff = (more = '') => `(effects (font (size 1.27 1.27))${more})`;
  const lib = (kind, value) => {
    const id = PRINTS[kind].name; if (libs.has(id)) return libs.get(id);
    const nums = PRINTS[kind].pads.filter(p => p.n).map(p => +p.n).sort((a, b) => a - b); let l = [], r = [], down = [];
    if (kind === 'led') { l = [2]; r = [1]; down = [3]; }
    else if (kind === 'ldd') { r = [13, 14, 11, 12]; l = [24, 23, 1, 2, 21, ...nums.filter(n => !LDD_NAMES[n])]; }
    else if (kind === 'pico') { l = nums.filter(n => n < 21); r = nums.filter(n => n > 20).reverse(); }
    else if (kind === 'jack') { r = [1, 2, 3]; }
    else if (kind === 'tsr') { l = [1, 2, 3, 7, 8, 9]; r = [4, 5, 6, 10]; }
    else if (kind !== 'hole') { l = [1]; r = [2]; }
    const rows = Math.max(l.length, r.length, 1), w = kind === 'led' || rows === 1 ? G : 4 * G, top = (rows - 1) * G / 2, y0 = Math.round(top / G) * G, pins = {};
    l.forEach((n, i) => { pins[n] = [-w - G, y0 - i * G, 0]; }); r.forEach((n, i) => { pins[n] = [w + G, y0 - i * G, 180]; }); down.forEach(n => { pins[n] = [0, -2 * G, 90]; });
    const bottom = y0 - (rows - 1) * G - G / 2, s = `(symbol ${q('ledcraft:' + id)} (pin_names (offset 0.5)${rows === 1 ? ' (hide yes)' : ''}) (exclude_from_sim no) (in_bom ${kind === 'hole' || kind === 'wire' ? 'no' : 'yes'}) (on_board yes) (property "Reference" "U" (at 0 ${f(y0 + 2.5 * G)} 0) ${eff()}) (property "Value" ${q(value)} (at 0 ${f(y0 + 1.5 * G)} 0) ${eff()}) (property "Footprint" "" (at 0 0 0) ${eff(' (hide yes)')}) (property "Datasheet" "" (at 0 0 0) ${eff(' (hide yes)')}) (property "Description" "" (at 0 0 0) ${eff(' (hide yes)')})
 (symbol ${q(id + '_0_1')} (rectangle (start ${f(-w)} ${f(y0 + G / 2)}) (end ${f(w)} ${f(bottom)}) (stroke (width 0.254) (type default)) (fill (type background)))${['led', 'd', 'smc'].includes(kind) ? ` (polyline (pts ${kind === 'led' ? '(xy -1 1) (xy -1 -1) (xy 1 0) (xy -1 1) (xy 1 0) (xy 1 1) (xy 1 -1)' : '(xy 1 1) (xy 1 -1) (xy -1 0) (xy 1 1) (xy -1 0) (xy -1 1) (xy -1 -1)'}) (stroke (width 0.2) (type default)) (fill (type none)))` : ''})
 (symbol ${q(id + '_1_1')} ${Object.entries(pins).map(([n, [x, y, a]]) => `(pin passive line (at ${f(x)} ${f(y)} ${a}) (length ${a === 90 ? f(2 * G + bottom) : G}) (name ${q(nameOf(kind, n))} ${eff()}) (number ${q(n)} ${eff()}))`).join(' ')}) (embedded_fonts no))`;
    const v = { s, pins, y0 }; libs.set(id, v); return v;
  };
  const put = (p, x, y) => {
    const l = lib(p.kind, p.value), no = p.kind === 'hole' || p.kind === 'wire', up = p.kind === 'led' ? 1.2 : 1.5;
    const prop = (k, v, dy, hide) => `(property ${q(k)} ${q(v)} (at ${f(x)} ${f(y - l.y0 - dy * G)} 0) ${eff(hide ? ' (hide yes)' : '')})`;
    out.push(`(symbol (lib_id ${q('ledcraft:' + PRINTS[p.kind].name)}) (at ${f(x)} ${f(y)} 0) (unit 1) (exclude_from_sim no) (in_bom ${no ? 'no' : 'yes'}) (on_board yes) (dnp no) (uuid ${q(uuid(name + 'sym' + p.ref))}) ${prop('Reference', p.ref, up)} ${prop('Value', p.value, up + 0.8, p.kind === 'led')} ${prop('Footprint', 'ledcraft:' + PRINTS[p.kind].name, 0, true)} ${prop('Datasheet', '', 0, true)} ${prop('Description', '', 0, true)} ${Object.keys(l.pins).map(n => `(pin ${q(n)} (uuid ${q(uuid(name + p.ref + 'pin' + n))}))`).join(' ')} (instances (project ${q(name)} (path ${q('/' + root)} (reference ${q(p.ref)}) (unit 1)))))`);
    for (const [n, [px, py, a]] of Object.entries(l.pins)) {
      const nx = x + px, ny = y - py, t = p.nets[n];
      if (!t) out.push(`(no_connect (at ${f(nx)} ${f(ny)}) (uuid ${q(uuid(name + p.ref + 'nc' + n))}))`);
      else if (t[0] === '/') { if (p.kind === 'led' && n === '1') { const next = nx + 2 * G; out.push(`(wire (pts (xy ${f(nx)} ${f(ny)}) (xy ${f(next)} ${f(ny)})) (stroke (width 0) (type default)) (uuid ${q(uuid(name + p.ref + 'w'))}))`, `(label ${q(t.slice(1))} (at ${f(nx)} ${f(ny)} 0) (effects (font (size 1 1)) (justify left bottom)) (uuid ${q(uuid(name + p.ref + 'l'))}))`); } }
      else { const g = a === 0 ? 180 : a === 180 ? 0 : 270; out.push(`(global_label ${q(t)} (shape passive) (at ${f(nx)} ${f(ny)} ${g}) (fields_autoplaced yes) (effects (font (size 1 1)) (justify ${g === 180 || g === 270 ? 'right' : 'left'})) (uuid ${q(uuid(name + p.ref + 'g' + n))}))`); }
    }
  };
  const col = 30 * G, rowH = 18 * G, U = b.parts.filter(p => p.kind === 'ldd'); let y = 14 * G;
  put(b.parts.find(p => p.kind === 'pico'), col - 4 * G, 20 * G);
  b.parts.filter(p => !['ldd', 'led', 'pico'].includes(p.kind)).forEach((p, i) => put(p, (i % 2 ? 40 : 18) * G, (44 + 8 * Math.floor(i / 2)) * G));
  U.forEach(u => { put(u, 70 * G, y); const id = u.nets[13].slice(0, -1); b.parts.filter(p => p.string === id).sort((a, c) => a.place - c.place).forEach((l, i) => put(l, (92 + 6 * i) * G, y)); y += rowH; });
  if (symbols) return [...libs.values()].map(l => l.s);
  const w = (92 + 6 * (Math.max(...b.chains.map(c => c.length)) + 2)) * G, h = Math.max(y + 10 * G, (60 + 4 * (b.parts.filter(p => !['ldd', 'led', 'pico'].includes(p.kind)).length + 2)) * G);
  return `(kicad_sch (version 20250114) (generator "ledcraft") (generator_version "9.0") (uuid ${q(root)}) (paper "User" ${Math.ceil(w)} ${Math.ceil(h)}) (title_block (title ${q(d.name)}) (rev "A") (company "LedCraft"))
(lib_symbols ${[...libs.values()].map(l => l.s).join('\n')})
${out.join('\n')}
(sheet_instances (path "/" (page "1"))) (embedded_fonts no))
`;
}

// The parts' footprints and symbols as KiCad libraries, so that the project stands on its own: { file: text }
export function libraries(d, b, name) {
  const out = {}, kinds = [...new Set(b.parts.map(p => p.kind))];
  for (const kind of kinds) {
    const k = PRINTS[kind], id = t => q(uuid('lib' + k.name + t)), rect = (z, layer, w) => `(fp_rect (start ${f(z[0])} ${f(z[1])}) (end ${f(z[2])} ${f(z[3])}) (stroke (width ${w}) (type solid)) (fill no) (layer ${q(layer)}) (uuid ${id(layer)}))`;
    out[`ledcraft.pretty/${k.name}.kicad_mod`] = `(footprint ${q(k.name)} (version 20241229) (generator "ledcraft") (layer "F.Cu")
 (property "Reference" "REF**" (at 0 ${f(k.room[1] - 1)} 0) (layer "F.SilkS") (uuid ${id('ref')}) (effects (font (size 1 1) (thickness 0.15))))
 (property "Value" ${q(k.name)} (at 0 ${f(k.room[3] + 1)} 0) (layer "F.Fab") (uuid ${id('val')}) (effects (font (size 1 1) (thickness 0.15))))
 (attr ${kind === 'hole' ? 'exclude_from_pos_files exclude_from_bom' : 'smd'})
 ${kind === 'hole' ? '' : rect(k.body, 'F.Fab', 0.1)} ${rect(k.room, 'F.CrtYd', 0.05)}
 ${k.pads.map((g, i) => g.hole ? `(pad "" np_thru_hole circle (at ${g.x} ${g.y}) (size ${g.w} ${g.h}) (drill ${g.w}) (layers "*.Cu" "*.Mask") (uuid ${id(i)}))` : `(pad ${q(g.n)} smd rect (at ${f(g.x)} ${f(g.y)}) (size ${g.w} ${g.h}) (layers "F.Cu" "F.Mask" "F.Paste")${g.solid ? ' (zone_connect 2)' : ''} (uuid ${id(i)}))`).join('\n ')}
)
`;
  }
  out['ledcraft.kicad_sym'] = `(kicad_symbol_lib (version 20241209) (generator "ledcraft") (generator_version "9.0")\n${schematic(d, b, name, true).map(s => s.replaceAll('"ledcraft:', '"')).join('\n')})\n`;
  out['fp-lib-table'] = '(fp_lib_table (version 7) (lib (name "ledcraft")(type "KiCad")(uri "${KIPRJMOD}/ledcraft.pretty")(options "")(descr "This lamp\'s footprints")))\n';
  out['sym-lib-table'] = '(sym_lib_table (version 7) (lib (name "ledcraft")(type "KiCad")(uri "${KIPRJMOD}/ledcraft.kicad_sym")(options "")(descr "This lamp\'s symbols")))\n';
  return out;
}

export function bom(d, b) {
  const rows = new Map();
  for (const p of b.parts) {
    if (p.kind === 'hole' || p.kind === 'wire') continue;
    const what = p.kind === 'led' ? `${p.value}, 3535 size with a heat pad, ${b.mA} mA or more` : p.kind === 'ldd' ? `Mean Well ${p.value} LED driver module` : p.kind === 'jack' ? `DC jack for a ${p.size.replace('x', ' x ')} mm plug, surface mounted, 24 V 5 A: ${p.ref === 'J1' ? 'PJ-036AH-SMT-TR' : 'PJ-036BH-SMT-TR'}` : p.kind === 'tsr' ? `Traco Power ${p.value}, 5 V 0.5 A converter` : p.value, key = PRINTS[p.kind].name + what;
    if (!rows.has(key)) rows.set(key, { what, print: PRINTS[p.kind].name, refs: [] });
    rows.get(key).refs.push(p.ref);
  }
  const all = [...rows.values()].map(r => [r.refs.length, r.what, r.print, r.refs.join(' ')]);
  all.push([2, 'Socket strip, 16 contacts, 2.54 mm, surface mounted, first contact on the left', '(under the Pico)', 'A1']);
  return ['quantity,part,footprint,designators', ...all.map(r => r.map(v => /[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(','))].join('\n') + '\n';
}
