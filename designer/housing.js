// SPDX-License-Identifier: Apache-2.0
// The housing of a lamp of boards: a frame of oak or aluminium, a lid that carries everything, a clear shield under the LEDs,
// a fan that blows room air in, and legs or wires. Sizes, weight, what to saw and what to drill. Outlines in cm seen from
// above, as in engine.js; thicknesses and drawings in mm. Nobody has built one yet.
import { inset, areaOf } from './panels.js';
import { HEAT } from './data.js';

export const FRAMES = { oak: { name: 'Oak', thick: 18, high: 70, dense: 700 }, aluminium: { name: 'Aluminium', thick: 3, high: 80, dense: 2700 }, none: { name: 'None: bare boards' } };
export const LIDS = { aluminium: { name: 'Aluminium', thick: 2, dense: 2700 }, plywood: { name: 'Plywood', thick: 9, dense: 650 } };
export const HANGS = { legs: 'On legs, on the edges of the tank', wires: 'From the ceiling, on wires' };
// How the surface is finished: colour as seen, how it is done, and what it adds in euros when done at home and by a workshop (our guess)
export const FINISHES = {
  oak: {
    oiled: { name: 'Oiled oak', colour: '#c79a62', how: 'hard wax oil, two coats', home: [0, 0], paid: [0, 0] },
    white: { name: 'White-oiled oak', colour: '#dccbb0', how: 'white hard wax oil, two coats', home: [5, 15], paid: [20, 60] },
    dark: { name: 'Dark brown oak', colour: '#68472f', how: 'dark brown water stain, then hard wax oil', home: [8, 20], paid: [30, 90] },
    black: { name: 'Black oak', colour: '#2c2825', how: 'black water stain, then matt boat varnish', home: [8, 20], paid: [30, 90] },
  },
  aluminium: {
    silver: { name: 'Silver aluminium', colour: '#c6c9cd', how: 'brushed and clear anodised', home: [5, 15], paid: [40, 110] },
    black: { name: 'Black aluminium', colour: '#2a2b2e', how: 'black anodised', home: [10, 25], paid: [50, 130] },
    bronze: { name: 'Bronze aluminium', colour: '#80624a', how: 'bronze anodised', home: [10, 25], paid: [60, 150] },
    white: { name: 'White aluminium', colour: '#f0ede4', how: 'white powder coat', home: [10, 25], paid: [40, 110] },
  },
};
export const LID_FINISHES = { aluminium: { silver: { name: 'Silver', colour: '#b9bdc1' }, black: { name: 'Black', colour: '#2a2b2e' }, white: { name: 'White', colour: '#f0ede4' } }, plywood: { birch: { name: 'Birch plywood', colour: '#e0c79c' } } };
// from the lid down: a space for the parts and the fan, the board, a space for the LEDs, the shield
export const STACK = { air: 40, board: 1.6, led: 2, light: 15, shield: 3 };
export const GAP = 1.5;                       // cm between boards and frame: the controller's aerial reaches 1 cm into it
export const FAN = { size: 80, thick: 25, hole: 76, pitch: 71.5, amps: 0.15, flow: 25, area: 6000 };   // mm; m³/h in the housing, of 55 in free air; cm² of lamp each
const SLOT = 8, LEAST = 14, EVERY = 180;      // mm between shield and frame, where the air leaves; cm: no side of the frame shorter, where the shape allows; mm between screws

export const DEPTH = STACK.air + STACK.board + STACK.led;                                     // mm from the lid to the LEDs' front
export const wall = h => h.frame === 'none' ? 0 : GAP + FRAMES[h.frame].thick / 10;           // cm from the boards to the frame's outer face
export function check(h) {
  const one = (k, all) => { if (!(h[k] in all)) throw Error(`housing.${k} is "${h[k]}": ${Object.keys(all).join(', ')}`); };
  one('frame', FRAMES); one('lid', LIDS); one('hang', HANGS);
  // no finish named: the first of its kind
  if (h.frame !== 'none') h.finish ??= Object.keys(FINISHES[h.frame])[0]; h.lid_finish ??= Object.keys(LID_FINISHES[h.lid])[0];
  if (h.frame !== 'none') one('finish', FINISHES[h.frame]); one('lid_finish', LID_FINISHES[h.lid]);
  if (typeof h.fan !== 'boolean') throw Error('housing.fan is true or false');
  if (!(typeof h.rim === 'number' && h.rim >= 0 && h.rim <= 50)) throw Error(`housing.rim is ${h.rim}: 0 to 50 expected`);
}

const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), size = p => ({ x0: Math.min(...p.map(q => q[0])), x1: Math.max(...p.map(q => q[0])), y0: Math.min(...p.map(q => q[1])), y1: Math.max(...p.map(q => q[1])) });
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;
// The same outline with fewer corners, nowhere inside the old one: a short side goes where its neighbours meet
export function fewer(line, least = Math.max(LEAST, line.reduce((s, a, i) => s + len(a, line[(i + 1) % line.length]), 0) / 11)) {
  let p = line.filter((a, i) => len(a, line[(i + 1) % line.length]) > 1e-6);
  while (p.length > 4) {
    let best = null;
    p.forEach((b, i) => {
      const n = p.length, c = p[(i + 1) % n], l = len(b, c); if (l >= least) return;
      const a = p[(i + n - 1) % n], e = p[(i + 2) % n], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - e[0], c[1] - e[1]], det = u[0] * v[1] - u[1] * v[0]; if (Math.abs(det) < 1e-9) return;
      const w = [c[0] - b[0], c[1] - b[1]], t = (w[0] * v[1] - w[1] * v[0]) / det, s = (w[0] * u[1] - w[1] * u[0]) / det; if (!(t > 0 && s > 0) || t * Math.hypot(...u) > 2 * least) return;
      const m = [b[0] + u[0] * t, b[1] + u[1] * t], cost = areaOf([b, m, c]);
      if (!best || cost < best.cost) best = { i, m, cost };
    });
    if (!best) break;
    const j = (best.i + 1) % p.length; p[best.i] = best.m; p.splice(j, 1);
  }
  return p;
}
const cells = (p, inside, step) => { const b = size(p), out = []; for (let y = b.y0 + step / 2; y < b.y1; y += step) for (let x = b.x0 + step / 2; x < b.x1; x += step) if (inside(p, x, y)) out.push([x, y]); return out; };
// n fans, each in the middle of its share of the lamp
function blowers(p, n, inside, toEdge) {
  const b = size(p), along = b.x1 - b.x0 >= b.y1 - b.y0 ? 0 : 1, all = cells(p, inside, 1).sort((q, r) => q[along] - r[along] || q[1 - along] - r[1 - along]), free = all.filter(q => toEdge(p, q[0], q[1]) >= FAN.size / 20 + 1.5);
  return Array.from({ length: n }, (_, i) => {
    const mine = all.slice(Math.floor(i * all.length / n), Math.floor((i + 1) * all.length / n)), m = [0, 1].map(k => mine.reduce((s, q) => s + q[k], 0) / mine.length);
    const at = inside(p, ...m) && toEdge(p, ...m) >= FAN.size / 20 + 1.5 ? m : free.reduce((a, q) => !a || len(q, m) < len(a, m) ? q : a, null);
    return at && at.map(v => round(v));
  }).filter(Boolean);
}
// Where legs or wires go: near four corners, on the short sides of a rectangle
function corners(p) {
  const b = size(p), mid = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], turn = Math.sign(p.reduce((s, a, i) => { const c = p[(i + 1) % p.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0)), spots = [];
  p.forEach((a, i) => { const c = p[(i + 1) % p.length], l = len(a, c), u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l], out = [turn * u[1], -turn * u[0]]; for (const t of l < 24 ? [l / 2] : [Math.min(8, l * 0.25), l - Math.min(8, l * 0.25)]) spots.push({ side: i, along: t, at: [a[0] + u[0] * t, a[1] + u[1] * t], out }); });
  const picked = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const q = spots.filter(s => picked.every(o => len(o.at, s.at) > 6)).map(s => ({ s, v: sx * (s.at[0] - mid[0]) / (b.x1 - b.x0) + sy * (s.at[1] - mid[1]) / (b.y1 - b.y0) + 0.35 * Math.max(0, sx * s.out[0]) })).reduce((a, c) => !a || c.v > a.v + 1e-9 ? c : a, null);
    if (q) picked.push(q.s);
  }
  return picked;
}

// line: the outline that the boards fill. Returns null for bare boards.
export function build(o, line, inside, toEdge) {
  const h = o.housing; if (h.frame === 'none') return null;
  const f = FRAMES[h.frame], lid = LIDS[h.lid], inner = fewer(inset(line, -GAP)), outer = inset(inner, -f.thick / 10), shield = inset(inner, SLOT / 10), n = outer.length, turn = p => { let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }); return Math.sign(s); }, way = turn(outer);
  // each side's saw angles: half of what the corner turns, 0 is a square cut
  const bend = i => { const a = outer[(i + n - 1) % n], b = outer[i], c = outer[(i + 1) % n], t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); return way * Math.atan2(Math.sin(t), Math.cos(t)) * 180 / Math.PI; };
  const sides = outer.map((a, i) => ({ from: a, to: outer[(i + 1) % n], long: round(len(a, outer[(i + 1) % n]) * 10), short: round(len(inner[i], inner[(i + 1) % n]) * 10), cuts: [round(bend(i) / 2), round(bend((i + 1) % n) / 2)] }));
  const area = areaOf(inner), fans = h.fan ? blowers(inner, area > FAN.area ? 2 : 1, inside, toEdge) : [], held = corners(outer);
  const below = f.high - DEPTH, rest = round(o.lamp.height * 10 - below - h.rim * 10);        // mm: from the LEDs down to the frame's lower edge, and from there to the glass
  const legs = h.hang === 'legs' ? { each: Math.max(0, rest) + 60 + 40, wide: 30, thick: 3 } : null;
  // screws from the lid into the frame, or into angle pieces inside it
  const ring = inset(outer, h.frame === 'oak' ? f.thick / 20 : 1.3), screws = ring.flatMap((a, i) => { const b = ring[(i + 1) % n], l = len(a, b) * 10, k = Math.max(1, Math.round(l / EVERY)), pad = 0.5 / k; return Array.from({ length: k }, (_, j) => { const t = pad + j / k; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }); });
  const kg = { frame: sides.reduce((s, q) => s + (q.long + q.short) / 2, 0) * f.thick * f.high * f.dense / 1e9, lid: areaOf(outer) * lid.thick * lid.dense / 1e7, shield: areaOf(shield) * STACK.shield * 1190 / 1e7, boards: areaOf(line) * 0.42 / 1000, small: 0.3 + 0.1 * fans.length + (legs ? held.length * legs.each * legs.wide * legs.thick * 2700 / 1e9 : 0) };
  return { frame: { ...f, kind: h.frame }, lid: { ...lid, kind: h.lid }, finish: { ...FINISHES[h.frame][h.finish], id: h.finish }, lidFinish: { ...LID_FINISHES[h.lid][h.lid_finish], id: h.lid_finish }, hang: h.hang, inner, outer, shield, sides, fans, held, legs, rest, below, screws, area, kg: Object.values(kg).reduce((a, b) => a + b, 0), high: f.high + lid.thick };
}

// Heat from the boards in the housing: to the air stream and the lid above, through still air and the shield below.
// K for flux W/m² of board, mean over the board; the fan at a share of its full speed. basis.md has the figures' reasons.
export function rise(h, flux, share, boards, air = false) {      // boards: cm² of them in all; air: that of the air above the boards
  const k = HEAT.house, blown = Math.min(10, k.blown / Math.sqrt(boards / 1e4 / Math.max(1, h.fans.length))), blows = h.fans.length > 0 && share > 0, inside = blows ? Math.max(k.still, blown * Math.sqrt(share)) : k.still, stream = blows ? 2 * h.fans.length * FAN.flow * share / 3600 * k.air / (boards / 1e4) : 0;
  const lid = 1 / (1 / k.outside + h.lid.thick / 1000 / k[h.lid.kind]), down = 1 / (1 / (k.radiant + k.pocket) + 1 / k.under), lit = h.lid.kind === 'plywood' ? k.radiant : k.metal;
  // what leaves the board for 1 K above the room: solved for the air between and the lid
  let mid = 0.5, top = 0.4; const blowsAir = on => on ? mid : (1 + top) / 2;
  for (let i = 0; i < 200; i++) {
    if (blows) { mid = inside * (1 + top) / (stream + 2 * inside); top = (lit + inside * mid) / (lit + inside + lid); } else top = (lit + inside) / (lit + inside + lid);
  }
  return (air ? blowsAir(blows) : 1) * flux / (down + lit * (1 - top) + (blows ? inside * (1 - mid) : inside * (1 - top)));
}
export const FANS = { from: 38, full: 52, least: 0.25 };                       // °C under the LEDs: the fan starts, runs full
export const speed = t => t < FANS.from ? 0 : Math.min(1, FANS.least + (1 - FANS.least) * (t - FANS.from) / (FANS.full - FANS.from));

// What the housing is made of: { what, how many, size, note } rows
export function cutting(d) {
  const h = d.house, out = [], f = h.frame, mm = v => `${Math.round(v)}`, plates = p => { const b = size(p); return `${mm((b.x1 - b.x0) * 10)} × ${mm((b.y1 - b.y0) * 10)} mm`; };
  const same = new Map(); h.sides.forEach((s, i) => { const k = [s.long, ...s.cuts].join(); if (!same.has(k)) same.set(k, { s, on: [] }); same.get(k).on.push(i + 1); });
  for (const { s, on } of same.values()) out.push({ what: `Frame, side${on.length > 1 ? 's' : ''} ${on.join(', ')}`, count: on.length, size: `${s.long} × ${f.high} × ${f.thick} mm ${f.name.toLowerCase()}`, note: `outer length; ends sawn at ${s.cuts[0]}° and ${s.cuts[1]}°, inner length ${s.short} mm` });
  out.push({ what: 'Lid', count: 1, size: `${plates(h.outer)}, ${h.lid.thick} mm ${h.lid.name.toLowerCase()}`, note: `lid.dxf${h.lid.kind === 'aluminium' ? '; anodised or painted: bare aluminium keeps the heat in, and salt eats it' : '; sealed on both sides against damp'}` });
  out.push({ what: 'Shield', count: 1, size: `${plates(h.shield)}, ${STACK.shield} mm clear acrylic`, note: `shield.dxf; ${SLOT} mm smaller than the frame all round, where the air leaves` });
  if (h.legs) out.push({ what: 'Leg', count: h.held.length, size: `${mm(h.legs.each)} × ${h.legs.wide} × ${h.legs.thick} mm aluminium flat bar`, note: `60 mm of it on the frame, ${mm(Math.max(0, h.rest))} mm to the glass, 40 mm down the outside of the glass` }, { what: 'Foot', count: h.held.length, size: `30 mm of aluminium angle 20 × 20 × 2 mm`, note: 'screwed to the leg, rests on the edge of the glass, a rubber pad between' });
  return out;
}
export function shopping(d, holes) {
  const h = d.house, out = [], oak = h.frame.kind === 'oak', n = h.screws.length;
  out.push([holes, 'Spacer M3 × 40 mm, female both ends', 'from the lid to the boards'], [holes, 'Spacer M3 × 15 mm, male and female, nylon', 'through the board into the one above, down to the shield'], [2 * holes, 'Screw M3 × 8 mm, stainless', 'through the lid, and through the shield']);
  out.push(oak ? [n, 'Wood screw 3 × 25 mm, stainless, flat head', 'lid to frame'] : [n, 'Aluminium angle 20 × 20 × 2 mm, 25 mm long', 'joins lid and frame inside'], ...(oak ? [[1, `Waterproof wood glue, and for the surface: ${h.finish.how}`, h.finish.name]] : [[4 * n, 'Screw M3 × 6 mm with nut, stainless', 'for the angle pieces'], [1, 'Epoxy glue', 'the corners'], [1, `Surface of the frame: ${h.finish.how}, or paint for aluminium in that colour`, h.finish.name]]));
  if (h.fans.length) out.push([h.fans.length, `Fan ${FAN.size} × ${FAN.size} × ${FAN.thick} mm, **5 V**, 4 pins with speed signal, ${FAN.amps} A at most, quiet`, 'under the lid, blowing down: room air in. A 12 V fan does not work here'], [h.fans.length, `Guard and dust filter for an ${FAN.size} mm fan`, 'on the lid'], [4 * h.fans.length, 'Screw M4 × 35 mm with nut, stainless', 'fan to lid']);
  out.push(h.legs ? [4 * h.held.length, `Screw ${oak ? '4 × 16 mm for wood' : 'M4 × 10 mm with nut'}, stainless`, 'legs to frame, feet to legs'] : [h.held.length, `Lamp wire 1.5 mm with a ceiling fixing and a gripper, for ${Math.ceil(h.kg * 2)} kg or more each`, 'an M4 eye through the lid']);
  const plug = d.drive.supply <= 24, volts = d.drive.supply;
  out.push([1, `Power supply, ${volts} V DC, ${d.watts.supply} W or more, closed, safety marked for your country`, plug ? 'a round plug of 5.5 × 2.1 or 5.5 × 2.5 mm, either way round' : 'its two wires to J1, through the frame; the lamp makes its own 5 V'], [1, `Cable gland or grommet, ${plug ? '16' : '8'} mm hole`, 'where the supply\'s lead goes through the frame']);
  return out;
}

// Where the boards' screws are, seen from above, cm; and where the supply comes in. list: board.js's boards(d)
export function drill(d, list) {
  const holes = [], inlets = [];
  d.panels.list.forEach((p, i) => {
    const b = list.find(q => q.places.includes(i + 1)), box = size(p.line), at = q => [box.x0 + (b.hi[0] - q.x) / 10, box.y0 + (b.hi[1] - q.y) / 10];      // the boards look down: mirrored
    for (const q of b.parts) { if (q.kind === 'hole') holes.push(at(q)); if (['J1', 'J2'].includes(q.ref) && ['jack', 'screw'].includes(q.kind) && (q.only === undefined || q.only === 'feed' && d.panels.groups.some(g => g.feed === i) || q.only === 'master' && i === d.panels.master)) inlets.push({ ref: q.ref, at: at(q), board: i + 1 }); }
  });
  // the place on the frame straight out from it: which side, how far along its outer edge
  const h = d.house;
  for (const q of inlets) { let best = null; h.sides.forEach((s, i) => { const l = len(s.from, s.to), u = [(s.to[0] - s.from[0]) / l, (s.to[1] - s.from[1]) / l], t = (q.at[0] - s.from[0]) * u[0] + (q.at[1] - s.from[1]) * u[1], off = Math.abs((q.at[0] - s.from[0]) * u[1] - (q.at[1] - s.from[1]) * u[0]); if (t > 0 && t < l && (!best || off < best.off)) best = { off, side: i + 1, along: round(t * 10) }; }); Object.assign(q, best, { down: STACK.air - 6.5 }); }
  return { holes, inlets };
}
// Drawings, 1:1 in mm, seen from above with the back of the tank up: { lid, shield } of { outline, circles: [x, y, diameter, what] }
export function drawings(d, drilled) {
  const h = d.house, b = size(h.outer), at = q => [round((q[0] - b.x0) * 10, 2), round((q[1] - b.y0) * 10, 2)], boards = drilled.holes.map(q => [...at(q), 3.4, 'spacer']);
  return {
    lid: { outline: h.outer.map(at), thick: h.lid.thick, what: `${h.lid.thick} mm ${h.lid.name.toLowerCase()}`, circles: [...boards, ...h.screws.map(q => [...at(q), h.frame.kind === 'oak' ? 3.2 : 3.4, 'frame']), ...h.fans.flatMap(q => { const [x, y] = at(q), k = FAN.pitch / 2; return [[x, y, FAN.hole, 'fan'], ...[[-k, -k], [k, -k], [k, k], [-k, k]].map(([a, c]) => [x + a, y + c, 4.5, 'fan screw'])]; }), ...(h.legs ? [] : h.held.map(q => [...at([q.at[0] - q.out[0] * (h.frame.thick / 10 + 0.8), q.at[1] - q.out[1] * (h.frame.thick / 10 + 0.8)]), 4.5, 'wire']))] },
    shield: { outline: h.shield.map(at), thick: STACK.shield, what: `${STACK.shield} mm clear acrylic`, circles: boards },
  };
}
export function dxf(g) {                        // the oldest dialect, which every laser cutter reads; lengths in mm
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  g.outline.forEach((a, i) => { const c = g.outline[(i + 1) % g.outline.length]; o.push('0', 'LINE', '8', 'CUT', '10', a[0], '20', a[1], '30', 0, '11', c[0], '21', c[1], '31', 0); });
  for (const [x, y, w] of g.circles) o.push('0', 'CIRCLE', '8', 'CUT', '10', round(x, 3), '20', round(y, 3), '30', 0, '40', w / 2);
  return [...o, '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n');
}
export function svg(g, title) {
  const w = Math.max(...g.outline.map(q => q[0])), h = Math.max(...g.outline.map(q => q[1])), m = 25, X = x => round(x + m, 2), Y = y => round(h - y + m, 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(w + 2 * m)}mm" height="${round(h + 2 * m)}mm" viewBox="0 0 ${round(w + 2 * m)} ${round(h + 2 * m)}">
<title>${title.replace(/[<&]/g, '')}</title>
<g fill="none" stroke="#000" stroke-width=".3"><path d="${g.outline.map((q, i) => `${i ? 'L' : 'M'}${X(q[0])} ${Y(q[1])}`).join('')}Z"/>
${g.circles.map(([x, y, r]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${r / 2}"/>`).join('')}</g>
<g font-family="sans-serif" font-size="7" text-anchor="middle"><text x="${X(w / 2)}" y="9">BACK OF THE TANK, seen from above, 1:1</text><text x="${X(w / 2)}" y="${round(h + 2 * m - 7)}">${title.replace(/[<&]/g, '')}: ${g.what}, ${Math.round(w)} × ${Math.round(h)} mm</text></g>
</svg>
`;
}
