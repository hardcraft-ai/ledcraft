// SPDX-License-Identifier: Apache-2.0
// What a lamp of boards costs, about: boards and soldering at three makers, the parts, the housing by who makes it, a camera.
// Euros. Every figure says where it is from: "read" on a maker's or seller's own page on the day below, "guess": ours.
// Prices move and each maker decides its own: this tells what is dear and what is not, a maker's quote tells the price.
import { areaOf } from './panels.js';

export const READ = '25 December 2026', USD = 1 / 1.07;      // ECB's rate that week
export const SOLDER = { self: 'I solder everything', leds: 'The maker solders the LED side', both: 'The maker solders both sides' };
export const MAKES = { self: 'I saw, drill and build it', cut: 'Lid and shield cut to order, I build it', made: 'A workshop builds it' };
const between = (table, x) => { if (x <= table[0][0]) return table[0][1]; for (let i = 1; i < table.length; i++) { const [a, p] = table[i - 1], [b, q] = table[i]; if (x <= b || i === table.length - 1) return p + (q - p) * (x - a) / (b - a); } };
// a: m² of one board; n: boards ordered. Fitted to what the makers' own calculators gave for 2 layers of 1.6 mm FR-4, green
export const FABS = {
  jlcpcb: { name: 'JLCPCB', from: 'China', link: 'https://cart.jlcpcb.com/quote', set: 5, most: [670, 600], solders: [500, 460], least: 2,
    boards: (a, n) => 3.73 + 89.9 * a * n + between([[0.0625, 0], [0.0782, 9.8], [0.09, 18.95], [0.1009, 27.82], [0.12, 44.25], [0.135, 57.97], [0.16, 82.24], [0.2018, 127.14], [0.2168, 144.6], [0.266, 206.77]], a) * (1 + 0.27 * (n - 5) / 5),
    // its fees for smaller boards of ours: setting up, stencil, a fee for each kind of part, a fixture for the second side
    solder: (kinds, both) => both ? 90 + 2.75 * kinds : 36 + 2.75 * kinds, solderBy: 'guess', ship: kg => 24 + 8.4 * kg },
  pcbway: { name: 'PCBWay', from: 'China', link: 'https://www.pcbway.com/orderonline.aspx', set: 5, most: null, solders: [500, 460], least: 1,
    boards: (a, n) => USD * between([[0.06, 110], [0.0625, 112.73], [0.09, 150.68], [0.16, 242.85], [0.2018, 283.54]], a) * (1 + 0.38 * (n - 5) / 5),
    solder: (kinds, both) => USD * 88 * (both ? 1.5 : 1), solderBy: 'read', ship: kg => USD * Math.max(40, 24 + 11 * kg) },
  aisler: { name: 'AISLER', from: 'Europe', link: 'https://aisler.net/products/boards', set: 3, most: null, solders: null,
    boards: (a, n) => 12 + 670 * a * n, solder: null, ship: () => 0 },
};
// one piece, before tax, at a large parts seller
const PART = { royal: [1.43, 'read'], violet: [3.99, 'read'], blue: [1.65, 'read'], green: [1.87, 'read'], red: [2.17, 'read'], coolwhite: [1.82, 'read'], led: [2.2, 'guess'], driver: [5.27, 'read'], pico: [7.74, 'read'] };
export const NO_TOTAL = 'These boards are too large for the makers here to solder: take a smaller size below, or solder them yourself';
const row = (what, count, low, high = low, by = 'guess') => ({ what, count, low, high, by });
const sum = rows => ({ low: rows.reduce((s, r) => s + r.low, 0), high: rows.reduce((s, r) => s + r.high, 0) });

function boardsAt(d, id, order) {
  const f = FABS[id], lamps = order.lamps, notes = []; let boards = 0, solder = 0, kg = 0, spare = 0, why = null, assembled = 0, rest = 0;
  for (const t of d.panels.types) {
    const w = Math.max(t.w, t.h) * 10, h = Math.min(t.w, t.h) * 10, a = w * h / 1e6, need = t.boards.length * lamps, n = Math.ceil(need / f.set) * f.set;
    if (f.most && (w > f.most[0] || h > f.most[1])) return { id, ...f, total: null, why: `takes ${f.most[0]} × ${f.most[1]} mm at most` };
    boards += f.boards(a, n); kg += 3.6 * a * n; spare += n - need;
    if (order.solder !== 'self') {
      if (!f.solder) { why = 'without soldering: ask them for a quote'; continue; }
      if (w > f.solders[0] || h > f.solders[1]) { why = `solders boards of ${f.solders[0]} × ${f.solders[1]} mm at most: make them smaller`; continue; }
      // so many of each kind are soldered by the maker, no fewer than it takes on; one that is not needed has its LEDs all the same
      const made = Math.min(n, Math.max(f.least, Math.min(need, order.assembled))), each = t.leds.reduce((s, l) => s + (PART[l.channel] || PART.led)[0], 0);
      solder += f.solder(d.channels.length + (order.solder === 'both' ? 16 : 0), order.solder === 'both') + Math.max(0, made - need) * each; assembled += made; if (need > made) rest += need - made;
    }
  }
  if (solder && !why) notes.push(`${assembled} soldered${rest ? `, ${rest} more left for you to solder` : ''}`);
  if (spare) notes.push(`${spare} board${spare > 1 ? 's' : ''} left over: they come in sets of ${f.set}`);
  if (!f.most) notes.push('ask whether boards of this size are taken');
  const ship = f.ship(kg), rows = [row('Boards', null, boards * 0.95, boards * 1.15, 'read'), ...(solder && !why ? [row('Soldering', null, solder, solder * (f.solderBy === 'read' ? 1.3 : 1.6), order.solder === 'both' ? 'guess' : f.solderBy)] : []), row('Shipping', null, ship, ship * 1.2, 'read')];
  return { id, ...f, rows, notes, why, total: why ? null : sum(rows) };
}
function parts(d, order) {
  const p = d.panels, n = order.lamps, feeds = p.groups.length, many = p.list.length > 1, plug = d.drive.supply <= 24, W = d.watts.supply, out = [];
  for (const c of d.channels) { const [v, by] = PART[c] || PART.led; out.push(row(`LEDs, ${d.set[c].name}`, d.counts[c] * n, d.counts[c] * n * v * 0.75, d.counts[c] * n * v * 1.2, by)); }
  const k = d.strings.length * n; out.push(row('LED driver modules', k, k * PART.driver[0] * 0.85, k * PART.driver[0] * 1.5, PART.driver[1]));
  out.push(row('Raspberry Pi Pico 2 W and its sockets', n, n * 9, n * 13, 'read'), row('5 V converter', n, n * (plug ? 7.5 : 16.2), n * (plug ? 9 : 18), 'read'));
  out.push(row(plug ? 'Jacks, fuse, protection' : 'Terminals, fuse, protection', feeds * n, feeds * n * 6, feeds * n * 11, 'read'), row('Resistors, capacitors, headers, thermometer', null, (4 + 1.5 * p.list.length) * n, (8 + 3 * p.list.length) * n));
  if (many) out.push(row('Pin and socket strips between the boards, pairs', p.links.length * n, p.links.length * n * 1.5, p.links.length * n * 4));
  out.push(W <= 120 ? row(`Power supply, ${d.drive.supply} V, 120 W`, n, 43 * n, 50 * n, 'read') : row(`Power supply, ${d.drive.supply} V, ${W} W or more`, n, 0.3 * W * n, 0.5 * W * n));
  return out;
}
function housing(d, how, n) {
  const h = d.house; if (!h) return null;
  const m = h.sides.reduce((s, q) => s + q.long, 0) / 1000 * 1.15, lid = areaOf(h.outer) / 1e4, clear = areaOf(h.shield) / 1e4, oak = h.frame.kind === 'oak', ply = h.lid.kind === 'plywood', f = h.fans.length, cut = how !== 'self';
  const out = [row(oak ? `Oak, ${h.frame.thick} × ${h.frame.high} mm, ${m.toFixed(1)} m` : `Aluminium bar, ${h.frame.thick} × ${h.frame.high} mm, ${m.toFixed(1)} m`, null, m * (oak ? 14 : 12), m * (oak ? 27 : 24)),
    row(`Lid, ${ply ? 'plywood' : 'painted or anodised aluminium'}`, null, lid * (ply ? 30 : 100), lid * (ply ? 60 : 190)), row('Shield, 3 mm clear acrylic', null, clear * 44, Math.max(44 * Math.ceil(clear), clear * 80), 'read')];
  if (f) out.push(row('Fan, 5 V, with guard and filter', f, f * 20, f * 32));
  out.push(row(h.legs ? 'Legs and feet' : 'Wires and ceiling fixings', null, 10, 28), row('Spacers, screws, glue, oil or paint', null, 25, 45));
  const [low, high] = h.finish[how === 'made' ? 'paid' : 'home']; if (high) out.push(row(`Surface: ${h.finish.how}`, null, low, high));
  if (cut) out.push(row('Cutting and drilling lid and shield, with delivery', null, 40, 110));
  if (how === 'made') out.push(row('Workshop, 5 to 9 hours', null, 5 * 45, 9 * 80));
  return out.map(r => ({ ...r, low: r.low * n, high: r.high * n, count: r.count && r.count * n }));
}
const camera = (d, n) => d.camera === 'none' ? null : [['Camera, night version, wide', 33, 38, 'read'], ['Small computer with Wi-Fi, memory card, cable', 25, 45], ['Infrared LEDs, box, hook over the glass', 15, 35], ['Its 5 V supply', 8, 15]].map(([w, a, b, by]) => row(w, n, a * n, b * n, by));

const taxed = (r, t) => r && ({ low: r.low * t, high: r.high * t });
// The whole of it for d.order: { lamps, solder, housing, tax }. null when the boards are of a kind nobody was asked about
export function cost(d) {
  if (!d.panels) return null;
  const o = d.order, t = 1 + o.tax / 100, fabs = Object.keys(FABS).map(id => boardsAt(d, id, o)).map(f => f.rows ? { ...f, total: f.total && taxed(f.total, t), rows: f.rows.map(r => ({ ...r, ...taxed(r, t) })) } : f);
  const best = fabs.filter(f => f.total).reduce((a, b) => !a || b.total.low + b.total.high < a.total.low + a.total.high ? b : a, null);
  const p = parts(d, o).map(r => ({ ...r, ...taxed(r, t) })), makes = Object.keys(MAKES).map(id => { const rows = housing(d, id, o.lamps); return rows && { id, name: MAKES[id], rows, total: sum(rows) }; }).filter(Boolean), house = makes.find(m => m.id === o.housing) || null, cam = camera(d, o.lamps);      // shops' prices have the tax in them
  const all = [best?.total, sum(p), house?.total, cam && sum(cam)].filter(Boolean), total = best && sum(all);
  return { fabs, best, parts: { rows: p, total: sum(p) }, makes, house, camera: cam && { rows: cam, total: sum(cam) }, total, each: total && { low: total.low / o.lamps, high: total.high / o.lamps } };
}
// The lamp finished, put together and tried by somebody else: what one would pay for the parts and the work, about. The design
// costs nothing. finish: another surface of the same frame than the design has
const HOUR = [45, 80], work = (what, a, b, n) => row(`${what}, ${a} to ${b} hours`, null, a * HOUR[0] * n, b * HOUR[1] * n);
export function built(d, finish = d.house?.finish) {
  if (!d.panels || !d.house) return null;
  const n = d.order.lamps, q = { ...d, house: { ...d.house, finish } }, order = { ...d.order, assembled: 100, housing: 'made' };
  let c = cost({ ...q, order: { ...order, solder: 'both' } }), hands = [];
  if (!c.best) { const h = (1.5 * d.leds.length + 6 * d.strings.length + 40 * d.panels.list.length) / 60; c = cost({ ...q, order: { ...order, solder: 'self' } }); hands = [work('Soldering the boards by hand', Math.ceil(h), Math.ceil(h * 1.8), n)]; }
  if (!c.best) return null;
  const rows = [row(hands.length ? 'Circuit boards' : 'Circuit boards, soldered', null, c.best.total.low, c.best.total.high), ...hands, row('LEDs, drivers, electronics and power supply', null, c.parts.total.low, c.parts.total.high),
    row(`Housing by a workshop: ${finish.name.toLowerCase()}`, null, c.house.total.low, c.house.total.high), ...(c.camera ? [row('Camera', null, c.camera.total.low, c.camera.total.high)] : []),
    work('Putting together, programming, a day of trying', 4, 7, n), row('Packing and delivery', null, 50 * n, 150 * n)], s = sum(rows);
  rows.push(row('The builder\'s own costs and guarantee, 10 to 25 %', null, s.low * 0.1, s.high * 0.25)); const total = sum(rows);
  return { rows, total, each: { low: total.low / n, high: total.high / n } };
}
const mid = r => (r.low + r.high) / 2;
// The same lamp on boards of other sizes: larger boards cost more each and leave more over, smaller ones take more drivers
export function sizes(input, design) {
  const out = [], seen = new Set();
  for (const [w, h] of [[570, 470], [500, 460], [470, 300], [400, 400], [300, 470], [300, 300], [250, 250]]) {
    let d; try { d = design({ ...input, board: { ...input.board, width: w, height: h }, positions: null }); } catch { continue; }
    const c = cost(d); if (!c?.total) continue;
    const key = d.panels.types.map(t => `${t.boards.length}:${t.w.toFixed(1)}:${t.h.toFixed(1)}`).join(); if (seen.has(key)) continue; seen.add(key);
    out.push({ width: w, height: h, boards: d.panels.list.length, size: d.panels.types.map(t => `${Math.round(t.w * 10)} × ${Math.round(t.h * 10)}`).join(', '), drivers: d.strings.length, fab: c.best.name, total: c.total, mid: mid(c.total) });
  }
  return out.sort((a, b) => a.mid - b.mid);
}
export const euro = v => { const r = v < 100 ? Math.round(v) : v < 1000 ? Math.round(v / 5) * 5 : Math.round(v / 10) * 10; return `€${r}`; };
export const range = r => euro(r.low) === euro(r.high) ? euro(r.low) : `${euro(r.low)} to ${euro(r.high).slice(1)}`;
// As text, for the package and the command line
export function report(d) {
  const c = cost(d); if (!c) return 'Prices are worked out for boards over the tank only ("board": { "build": "panels" }).\n';
  const o = d.order, b = built(d), table = rows => rows.map(r => `| ${r.what}${r.count ? `, ${r.count}` : ''} | ${range(r)} | ${r.by === 'read' ? `from prices read ${READ}` : 'our guess'} |`).join('\n');
  return `# What ${o.lamps > 1 ? `${o.lamps} lamps cost` : 'the lamp costs'}, about

**${c.total ? `${range(c.total)}${o.lamps > 1 ? `, ${range(c.each)} a lamp` : ''}` : NO_TOTAL}**, tax of ${o.tax} % included. An estimate, not an offer: nobody has bought these parts yet. Ask the makers with the files before you decide.

## Boards: ${SOLDER[o.solder].replace(/^The/, 'the')}

| Maker | Boards | Soldering | Shipping | Together | |
|---|---|---|---|---|---|
${c.fabs.map(f => { const g = w => { const r = f.rows?.find(q => q.what === w); return r ? range(r) : '–'; }; return `| [${f.name}](${f.link}), ${f.from} | ${g('Boards')} | ${g('Soldering')} | ${g('Shipping')} | ${f.total ? range(f.total) : '–'} | ${f.why || f.notes.join('; ')} |`; }).join('\n')}

## Parts

| What | Price | |
|---|---|---|
${table(c.parts.rows)}
| **Together** | **${range(c.parts.total)}** | |
${c.house ? `
## Housing

${c.makes.map(m => `- ${m.name}: ${range(m.total)}${m === c.house ? ' (counted above)' : ''}`).join('\n')}

| What | Price | |
|---|---|---|
${table(c.house.rows)}
` : ''}${c.camera ? `
## Camera

| What | Price | |
|---|---|---|
${table(c.camera.rows)}
| **Together** | **${range(c.camera.total)}** | |
` : ''}${b ? `
## Built by somebody else, in ${d.house.finish.name.toLowerCase()}

About **${range(b.total)}**: parts, work, packing and the builder's own costs. The hours are our guess. One pays for the work, not for the design.

| What | Price |
|---|---|
${b.rows.map(r => `| ${r.what} | ${range(r)} |`).join('\n')}
` : ''}`;
}
