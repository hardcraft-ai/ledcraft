// SPDX-License-Identifier: Apache-2.0
// A lamp as one folder to take along, and back in again: the design, its board, its settings, the AI skills and the tools
// they use. Read from a ZIP, a KiCad board of ours, or a design file.
import * as B from './board.js';
import * as E from './engine.js';
import * as H from './housing.js';
import { guide } from './camera.js';
import { report } from './cost.js';
import { LINK } from './panels.js';

// ---- ZIP, as much of it as this needs

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = ~0; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
const through = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
const MOST = 200e6;                         // bytes unpacked: more than any lamp

export async function zip(files) {          // { path: text or bytes }
  const parts = [], list = []; let at = 0;
  for (const [path, what] of Object.entries(files)) {
    const name = new TextEncoder().encode(path), raw = typeof what === 'string' ? new TextEncoder().encode(what) : what, small = await through(raw, new CompressionStream('deflate-raw'));
    const head = sig => { const v = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)), o = sig === 0x04034b50 ? 0 : 2; v.setUint32(0, sig, true); if (o) v.setUint16(4, 20, true); v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(8 + o, 8, true); v.setUint16(12 + o, 0x21, true); v.setUint32(14 + o, crc(raw), true); v.setUint32(18 + o, small.length, true); v.setUint32(22 + o, raw.length, true); v.setUint16(26 + o, name.length, true); if (o) v.setUint32(42, at, true); return new Uint8Array(v.buffer); };
    parts.push(head(0x04034b50), name, small); list.push(head(0x02014b50), name); at += 30 + name.length + small.length;
  }
  const end = new DataView(new ArrayBuffer(22)), n = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, list.reduce((s, b) => s + b.length, 0), true); end.setUint32(16, at, true);
  return new Uint8Array(await new Blob([...parts, ...list, new Uint8Array(end.buffer)]).arrayBuffer());
}
export async function unzip(b, wanted = () => true) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = {}; let e = b.length - 22, total = 0;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('That ZIP file is broken.');
  for (let at = v.getUint32(e + 16, true), n = v.getUint16(e + 10, true); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw Error('That ZIP file is broken.');
    const how = v.getUint16(at + 10, true), small = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true), len = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), path = new TextDecoder().decode(b.subarray(at + 46, at + 46 + len));
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (path.endsWith('/') || !wanted(path)) continue;
    if ((total += size) > MOST) throw Error('That ZIP file is too large for a lamp.');
    const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), data = b.subarray(start, start + small);
    if (how !== 0 && how !== 8) throw Error(`"${path}" is packed in a way this page does not know.`);
    out[path] = how ? await through(data, new DecompressionStream('deflate-raw')) : data.slice();
  }
  return out;
}

// ---- out

export const slug = t => String(t || 'my-lamp').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'my-lamp';
export const designFile = input => JSON.stringify({ name: 'my-lamp', ...input }, null, 2) + '\n';
export const stringsCsv = d => ['string,channel,emitter,leds,volts,mA', ...d.strings.map(s => `${s.id},${d.channels.indexOf(s.channel) + 1},${s.channel},${s.leds},${s.volts.toFixed(1)},${s.mA}`)].join('\n') + '\n';
// One board's KiCad project: { file: text }. `whole` is the lamp's name, `n` the board's.
export const boardName = (d, b) => slug(d.name) + (b.id ? '-' + b.id : '');
function project(d, b, input, routed) {
  const n = boardName(d, b), size = `${b.w} × ${b.h} mm`, leds = !d.tile || b.id === 'leds', sheet = !!b.panel, many = d.panels?.list.length > 1, drivers = b.id !== 'leds';
  const steps = [`Open \`${n}.kicad_pro\` in KiCad 9 or newer.${b.copper === 2 ? ` In the board editor press **B**: it fills the ground areas, which carry ${b.metal ? 'heat and ' : ''}return current.` : ''} Run the design rule check.`];
  if (leds) steps.push(`The LEDs' pads are for the common 3535 size: + on one side, − on the other, a heat pad between that has no contact to either.\n   **Hold your LED's data sheet against them**, polarity too.`);
  steps.push(b.copper === 1 ? `Order it as **aluminium, 1 layer, 1.6 mm, white solder mask**: ${b.pieces} of them for this lamp. Nothing but the F.Cu layer has copper.` : b.metal ? 'Order it as "aluminium, 2 layers", with the metal base **on the bottom side**, not in the middle. Many makers offer only one layer on aluminium: ask first. The vias join the two copper layers and end above the base.' : `Order it as an ordinary board: **FR-4, 2 layers, 1.6 mm**${sheet ? ', white solder mask if it costs no more: it throws light back' : ''}. ${b.pieces > 1 ? b.pieces + ' are' : 'One is'} needed.`);
  if (sheet) steps.push('Only the LEDs are on the lower side, all else on the upper. If the maker solders, have the LED side done (many take boards up to 500 × 460 mm for that) and solder the few large parts of the upper side by hand.');
  if (sheet && b.parts.some(p => p.only)) steps.push(`The same board serves in more than one place, so not every part goes on every one: \`parts.csv\` says which are for the board with the controller (board ${d.panels.master + 1}) or for those with supply wires (${d.panels.groups.map(g => g.feed + 1).join(', ')}) only${b.parts.some(p => p.only === 'join') ? ', and which strips go on which' : ''}.`);
  if (sheet && many) steps.push('The strips along the edges join it to its neighbours: pins on one, sockets on the other. Solder them with the boards plugged together and lying flat, so that they fit.');
  if (leds) steps.push(`${sheet ? 'The LEDs look' : 'The parts look'} down into the water: ${b.copper === 1 ? 'each board' : 'the board'} is the mirror image of the plan from above. "BACK OF THE TANK" is printed on the edge that goes there.`);
  if (drivers && (!sheet || b.panel.master)) steps.push('The aerial of the Pico stands out over the edge. Leave metal away from it, the heatsink too.');
  if (sheet && d.house) steps.push(`No heatsink. ${many ? 'Every board hangs' : 'The board hangs'} by its M3 holes from the lid of the housing: \`housing/\` in the package has the drawings and the steps.${many ? ' Join the boards as `wiring.md` beside this folder says.' : ''} J63 is for a control panel later: leave it out if you like.`);
  else if (sheet) steps.push(`No heatsink: the boards cool in the air on both sides. Hang ${many ? 'each' : 'it'} by its M3 holes, from two rails for example${many ? ': the strips carry no weight' : ''}. Leave room above and below, and keep splashes off with a clear cover on the water's side.${many ? ' Join them as `wiring.md` beside this folder says.' : ''}`);
  if (b.copper === 1) steps.push('Screw them to the heatsink with heat paste, M3. Wire them as `wiring.md` beside this folder says.');
  const supply = b.plug ? `Supply: ${d.drive.supply} to ${B.JACK.most} V DC, either way round, in one of two plugs (5.5 × 2.1 or 5.5 × 2.5 mm); a plug in J1 cuts J2 off. ${b.amps.toFixed(1)} A with all LEDs full at ${d.drive.supply} V: the supply must give that. An old laptop's supply will do if it does.` : `Supply: ${d.drive.supply} V to J1, ${b.amps.toFixed(1)} A with all LEDs full. ${b.parts.some(p => p.ref === 'J2') ? '5 V, 0.5 A to J2 for the controller. ' : 'U100 makes the controller\'s 5 V from it: no second supply. '}Mind + and −.${b.blows ? ` Fan${b.blows > 1 ? 's' : ''} to ${b.blows > 1 ? 'J61 and J62' : 'J61'}: 5 V, 4 pins, ${H.FAN.amps} A at most each.` : ''}`;
  const guard = sheet && !b.panel.feed ? 'This board gets its supply through the strips from its neighbour.' : `F1 is a ${b.rating} A fuse for a short on the board or in the wiring. D6 takes short spikes and C3 the ringing when a live plug goes in${b.plug ? '' : `; with + and − swapped at J1 D6 conducts and blows F1`}. Neither is a cure for a supply of too high a voltage.`;
  return { [`${n}.kicad_pcb`]: routed, [`${n}.kicad_pro`]: B.project(b, n), [`${n}.kicad_sch`]: B.schematic(d, b, n), ...B.libraries(d, b, n), 'pcbcraft-notes.md': notes(n, b, d), 'parts.csv': B.bom(d, b), 'README.md': `# ${b.id === 'leds' ? `The LED board of ${d.name}, ${b.pieces} alike` : sheet && b.id ? `${b.title} of ${d.name}${b.pieces > 1 ? `, ${b.pieces} alike` : ''}` : b.id ? `The controller board of ${d.name}` : `The board of ${n}`}

${size}, ${b.copper === 1 ? 'one copper layer on aluminium' : sheet ? `two copper layers on FR-4, LEDs below and the rest above${many ? `; board ${b.places.join(', ')} of the lamp` : ''}` : b.metal ? 'two copper layers on an aluminium base, parts on one side' : 'two copper layers on FR-4'}. **Nobody has built or tested it.** Placed by LedCraft, routed by ${b.copper === 1 ? 'LedCraft too' : 'PCBCraft'}.

${steps.map((t, i) => `${i + 1}. ${t}`).join('\n')}

${drivers ? `${sheet && !b.panel.feed ? '' : supply + '\n'}${guard}\n` : ''}\`parts.csv\` is the parts list${b.pieces > 1 ? ' of one board' : ''}; \`ledcraft.3dshapes\` has simple 3D models of the parts.
The design is inside the board file: open it on the LedCraft page to go on from it.
` };
}
// Every board of the lamp; `routed` holds their texts in the same order
export function boardFiles(d, list, input, routed) {
  const out = {};
  list.forEach((b, i) => { for (const [k, v] of Object.entries(project(d, b, input, routed[i]))) out[(b.id ? b.id + '/' : '') + k] = v; });
  if (d.tile) out['wiring.md'] = wiring(d);
  if (d.panels?.list.length > 1) out['wiring.md'] = joining(d, list);
  return out;
}
// Which board's which pad goes where
function wiring(d) {
  const n = E.sensors(d), mid = E.bounds(d.tank.outline), far = d.clusters.map((q, i) => [Math.hypot(q[0] - (mid.x0 + mid.x1) / 2, q[1] - (mid.y0 + mid.y1) / 2), i + 1]).sort((a, b) => a[0] - b[0]).slice(0, n).map(q => q[1]).sort((a, b) => a - b);
  return `# Wiring of ${d.name}

${d.clusters.length} LED boards, all alike, and one controller board. The numbers of the LED boards are the clusters' in \`leds.csv\`; places are from the
front left corner of the tank, seen from above. The pads' names are printed on the boards.

| LED board | cm from the left | cm from the front |
|---|---|---|
${d.clusters.map((q, i) => `| ${i + 1} | ${(q[0] - mid.x0).toFixed(1)} | ${(q[1] - mid.y0).toFixed(1)} |`).join('\n')}

## Strings, ${(d.drive.mA / 1000).toFixed(2)} A each

From the controller's + terminal to the first board's + pad, from its − pad to the next board's + pad, and from the last − pad back to
the controller's − terminal. Wire of 0.5 mm² or more. **Never two strings side by side on one terminal.**

| Controller | Pads | Through LED boards | LEDs | Volts |
|---|---|---|---|---|
${d.strings.map(s => `| ${s.id} | ${s.chain}+ → ${s.chain}− | ${s.clusters.join(' → ')} | ${s.leds} | ${s.volts.toFixed(1)} |`).join('\n')}

## Thermometers

The two T pads of LED board${far.length > 1 ? 's' : ''} ${far.join(', ')} to the controller's pins ${far.map((_, i) => `T${i + 1}`).join(', ')}, in that order and either way round, with thin wires twisted together.
Without ${n > 1 ? 'all of them' : 'it'} the lamp stays at 20 %.
`;
}
// How the boards that cover the tank are joined
function joining(d, list) {
  const p = d.panels, mid = E.bounds(d.tank.outline), title = i => list.find(b => b.places.includes(i + 1)).title, rows = new Set(p.list.map(q => q.row)).size;
  return `# Joining the boards of ${d.name}

${p.list.length} boards. Places are from the front left corner of the tank, seen from above; each has "BACK OF THE TANK" printed on the side that goes there.

| Board | Which | Its left edge, cm | Its front edge, cm |
|---|---|---|---|
${p.list.map((q, i) => `| ${i + 1}${i === p.master ? ', the controller' : ''} | ${title(i)} | ${(q.at[0] - mid.x0).toFixed(1)} | ${(q.at[1] - mid.y0).toFixed(1)} |`).join('\n')}

## Joints

Boards side by side plug into each other, edge to edge: a pin strip bent to the side on one, a socket strip on the other, both on the upper
side with the electronics. Pins of one board only ever meet sockets of the next at the same place, so nothing can be turned round.

${p.links.map(l => `- board ${l.from + 1}, ${l.side === 'right' ? 'right edge (J42)' : 'front edge (J43)'}, into board ${l.to + 1}, ${l.side === 'right' ? 'left edge (J41)' : 'back edge (J44)'}${l.cut ? ': **pull the four + pins out of this pin strip before you solder it.** They are marked VIN in KiCad. Here one fed part of the lamp meets the next' : ''}`).join('\n')}

Right and left are the tank's, seen from above. Fit strips at these places only${rows > 1 ? ': a row is joined to the next at one place. Push each row together first, then the rows' : ''}. Lay the boards on a flat table,
plug them together, solder the strips, then hang them. There is about 1 mm between the edges. **The strips carry current, no weight**: every board hangs by its own screws.

Four contacts carry +, four or more the return, the rest the dimming of the channels. The most a joint carries here is ${Math.max(...p.groups.map(g => g.worst)).toFixed(1)} A; ${LINK.amps} A is the limit, 1.5 A a contact.

## Supply

${p.groups.map(g => `- Board ${g.feed + 1}: ${d.drive.supply} V, ${g.amps.toFixed(1)} A with all LEDs full${p.groups.length > 1 ? `, for boards ${g.boards.map(b => b + 1).join(', ')}` : ''}`).join('\n')}

${p.groups.length > 1 ? 'All from the same supply, or from supplies whose − are joined.' : 'The other boards get it through the strips.'} The controller and the thermometer are on board ${p.master + 1} only: the others are taken to be as warm.
**Pull no boards apart while the lamp is on.** A board that gets supply but no dimming signal is held dark by its own resistors.
`;
}
// Notes in the form PCBCraft reads and shows on the board
const notes = (n, b, d) => `# Notes on ${n}

Decisions, measurements, open questions and warnings about this board, each tied to the parts, nets or
places it is about. Kept with \`pcbcraft notes\`; edit by hand too, one list item a note.

${[...(b.copper === 1 ? [['decision', '', 'One copper layer on aluminium: no vias, no crossings, everything drawn by LedCraft. Keep it so: a second layer costs ten times as much.'], ['decision', '', `The same board ${b.pieces} times. Move or add LEDs in the design, not here.`]]
  : b.metal ? [['decision', '', 'Two copper layers on an aluminium base, parts on one side only: no pin may go through, and nothing goes on the lower side.'], ['decision', '', 'The LEDs stand where the lamp design puts them, as a mirror image of the plan from above. Move them in the design, not here.']] : b.panel ? [['decision', '', 'Ordinary FR-4, LEDs alone on the lower side, all else on the upper. The copper areas of both layers cool the LEDs: keep them whole.'], ['decision', '', 'The LEDs stand where the lamp design puts them, as a mirror image of the plan from above. Move them in the design, not here.']] : [['decision', '', 'Two layers of ordinary FR-4: the LEDs and their heat are on boards of their own.']]),
  ...(b.id === 'leds' || b.panel && !b.panel.feed ? [] : [...(b.panel && !b.panel.master ? [] : [['warning', '`A1`', 'The aerial of the Pico stands out over the edge: no metal under it or near it.']]),
    b.plug ? ['decision', '`J1` `J2`', 'Two sizes of plug, either way round. The sleeve of J2 goes through the switch of J1, so that two supplies can never meet.'] : ['warning', '`J1`', 'With + and − swapped D6 conducts and F1 blows.'],
    ['decision', '`F1` `D6` `C3`', `A ${b.rating} A fuse, a transient suppressor that leaves ${b.clamp} V alone, and an electrolytic capacitor against the ringing of a live plug.`]]),
  ['warning', '', `Rev A has not been built or tested.${b.id === 'control' ? '' : ' The LED pads are the common 3535 size: check polarity and size against the chosen LED.'}`]]
  .map(([kind, at, t], i) => `- **N${i + 1}** \`${kind}\`${at ? ' ' + at : ''} ledcraft: ${t}`).join('\n')}
`;
const csvOf = rows => rows.map(r => r.map(v => /[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
// The screw holes of boards that were made, moved by hand perhaps, in place of the planned ones
function asMade(d, list, files) {
  return list.map(b => {
    const text = files?.[(b.id ? b.id + '/' : '') + boardName(d, b) + '.kicad_pcb']; if (!text) return b;
    const at = [...text.matchAll(/\(footprint\s+"ledcraft:M3_hole"[\s\S]*?\n?\s*\(at\s+(-?[\d.]+)\s+(-?[\d.]+)/g)].map((m, i) => ({ kind: 'hole', ref: `H${i + 1}`, x: +m[1], y: +m[2] }));
    return at.length ? { ...b, parts: [...b.parts.filter(p => p.kind !== 'hole'), ...at] } : b;
  });
}
// What it takes to build the lamp round its boards
export function housingFiles(d, made) {
  const drilled = H.drill(d, asMade(d, B.boards(d), made)), draw = H.drawings(d, drilled), h = d.house, cuts = H.cutting(d), buy = H.shopping(d, drilled.holes.length), oak = h.frame.kind === 'oak', many = d.panels.list.length > 1, f = h.fans.length, plug = d.drive.supply <= B.JACK.most;
  const steps = [
    `**Saw the frame** (tables above) and dry fit it: the outer size is ${Math.round((E.bounds(h.outer).x1 - E.bounds(h.outer).x0) * 10)} × ${Math.round((E.bounds(h.outer).y1 - E.bounds(h.outer).y0) * 10)} mm. Side 1 starts at the corner named first in the table of sides, and the sides follow round.`,
    ...drilled.inlets.map(q => `**Supply lead:** a ${plug ? '16 mm hole for the plug' : 'hole of 8 mm with a gland'} for ${q.ref} through side ${q.side}, ${Math.round(q.along)} mm from that side's first end and ${q.down} mm below the lid.${plug && q.ref === 'J2' ? ' Bore only the one your plug fits.' : ''}`),
    oak ? '**Glue the corners** with waterproof glue, clamp them square. Then oil or varnish every face, the sawn ends twice: the air over a tank is wet, over a marine tank salty.' : '**Join the corners** with angle pieces and epoxy. Then paint or anodise.',
    `**Have the lid and the shield cut** from \`lid.dxf\` and \`shield.dxf\` (any laser cutter), or print the SVG files at 100 %, tape them on and drill. Both show the lamp from above.${h.lid.kind === 'aluminium' ? ' Anodise or paint the lid on both sides, dark inside: it takes heat from the boards by radiation.' : ' Varnish both sides and the edges.'}`,
    ...(f ? [`**Fan${f > 1 ? 's' : ''}** under the lid, blowing **down**, the guard and the dust filter on top. Dry room air comes in and the damp air stays out.`] : []),
    `**Boards:** ${many ? 'each' : 'the board'} on 40 mm spacers under the lid, parts up, LEDs down, "BACK OF THE TANK" to the back. ${many ? 'Plug them together first. ' : ''}${f ? `Fan lead${f > 1 ? 's to J61 and J62' : ' to J61'}. ` : ''}Bring the supply lead to ${plug ? 'J1 or J2' : 'J1, + and − as printed'}.`,
    '**Try it now**, before it closes: `lamp.txt` to the controller, then `++lamp`. The temperature must read right' + (f ? ' and the fan turn (`rpm`) when you warm the thermometer.' : '.'),
    'Screw the 15 mm spacers through the boards, the **shield** under them, and the lid to the frame.',
    h.legs ? `**Legs** on the outside at the marks of the table: 60 mm on the frame. The feet rest on the glass${h.rest < 5 ? '. **The lamp hangs too low for legs: see the note on the page**' : `, ${Math.round(h.rest)} mm below the frame`}.` : `**Wires** from the four eyes to the ceiling. The LEDs hang ${d.lamp.height} cm above the water. The lamp weighs about ${h.kg.toFixed(0)} kg: fix it to a beam.`,
    'Measure the temperature under the LEDs after two hours at midday light, and tell us: these figures are calculated.',
  ];
  const mid = E.bounds(h.outer), row = r => `| ${r.join(' | ')} |`;
  return {
    'README.md': `# The housing of ${d.name}

**Calculated, not built by anyone yet.** About ${h.kg.toFixed(1)} kg with the boards. ${E.warmth(d)[0]}.

From the top: lid ${h.lid.thick} mm, ${H.STACK.air} mm of room for the parts${f ? ' and the fan' : ''}, the boards, ${H.STACK.light} mm of room for the LEDs, shield ${H.STACK.shield} mm. The frame is ${h.frame.high} mm high.${f ? ' The fan blows room air in through the lid; it leaves round the shield\'s edge.' : ' Warm air leaves round the shield\'s edge.'}

## Saw and cut

| What | Pieces | Size | |
|---|---|---|---|
${cuts.map(c => row([c.what, c.count, c.size, c.note])).join('\n')}

Angles are from a square cut; a minus means the cut leans the other way, for a corner that points inwards.

| Side | From, cm from the left and the front | To | ${h.legs ? 'Leg' : 'Wire'}, mm from its first end |
|---|---|---|---|
${h.sides.map((s, i) => row([i + 1, ...[s.from, s.to].map(q => `${(q[0] - mid.x0).toFixed(1)}, ${(q[1] - mid.y0).toFixed(1)}`), h.held.filter(q => q.side === i).map(q => Math.round(q.along * 10)).join(', ') || '–'])).join('\n')}

## Buy

| Pieces | What | For |
|---|---|---|
${buy.map(row).join('\n')}

The parts on the boards are in the \`parts.csv\` of each board.

## Build

${steps.map((t, i) => `${i + 1}. ${t}`).join('\n')}
`,
    'cutlist.csv': csvOf([['what', 'pieces', 'size', 'note'], ...cuts.map(c => [c.what, c.count, c.size, c.note])]), 'shopping.csv': csvOf([['pieces', 'what', 'for'], ...buy.map(r => [r[0], r[1].replaceAll('**', ''), r[2]])]),
    ...Object.fromEntries(Object.entries(draw).flatMap(([k, g]) => [[`${k}.dxf`, H.dxf(g)], [`${k}.svg`, H.svg(g, `${d.name}, ${k}`)]])),
  };
}
const SITE = 'https://github.com/hardcraft-ai/ledcraft/blob/main/', PAGE = 'https://ledcraft.hardcraft.ai/';
export const CARRY = ['skill/ledcraft/SKILL.md', 'skill/ledcraft-build/SKILL.md', 'docs/basis.md', 'docs/wiring.md', 'hw/README.md', 'tools/ledcraft.mjs', 'package.json', 'LICENSE', 'NOTICE',
  ...['data.js', 'engine.js', 'panels.js', 'board.js', 'housing.js', 'camera.js', 'cost.js', 'models.js', 'pack.js', 'router.js', 'pcbcraft.wasm'].map(f => 'designer/' + f)];
// `get` gives a file of this repository as bytes. Skills go where Claude Code finds them; what is not carried is linked.
export async function folder(input, get, board) {
  const d = E.design(input), n = slug(d.name), out = {};
  const got = await Promise.all(CARRY.map(async p => get(p)));       // all at once: one by one each would wait for a slow device's next picture
  for (const [i, path] of CARRY.entries()) {
    let what = got[i];
    if (path.startsWith('skill/')) what = new TextDecoder().decode(what).replace(/\]\(\.\.\/\.\.\/(?!\.\.)([^)#]+)/g, (m, to) => CARRY.includes(to) ? `](../../../${to}` : `](${SITE}${to}`);
    out[path.startsWith('skill/') ? '.claude/skills/' + path.slice(6) : path] = what;
  }
  Object.assign(out, { 'lamp.json': designFile(input), 'lamp.txt': E.commands(d).join('\n') + '\n', 'leds.csv': E.csv(d), 'strings.csv': stringsCsv(d) });
  for (const [k, v] of Object.entries(board || {})) out['kicad/' + k] = v;
  if (d.house) for (const [k, v] of Object.entries(housingFiles(d, board))) out['housing/' + k] = v;
  if (d.panels) out['cost.md'] = report(d);
  if (d.camera !== 'none') out['camera.md'] = guide(d);
  out['.gitignore'] = '*.kicad_prl\n*-backups/\nfp-info-cache\n~*.lck\n_autosave-*\n';
  out['README.md'] = `# ${n}

An aquarium lamp designed with [LedCraft](${PAGE}). Calculated, not built or measured.

| | |
|---|---|
| \`lamp.json\` | the design: everything else is made from it |
| \`kicad/\` | ${!board ? 'not made yet: "Make the board" on the page, or the command below' : d.panels?.list.length > 1 ? 'the circuit boards, a KiCad project for each kind; how they are joined: `wiring.md`' : d.tile ? 'the circuit boards, a KiCad project each: `leds/`, `control/`; how they are wired: `wiring.md`' : 'the circuit board: a KiCad project'} |
${d.house ? '| `housing/` | how to build the lamp round the boards: steps, what to saw, what to buy, the lid and the shield as drawings for a laser cutter |\n' : ''}${d.panels ? '| `cost.md` | what it costs, about, at which maker |\n' : ''}${d.camera !== 'none' ? '| `camera.md` | the camera beside the tank: what to buy, where it hangs, what is still to be done |\n' : ''}| \`lamp.txt\` | the settings for the controller |
| \`leds.csv\`, \`strings.csv\` | every LED's place, seen from above, and the strings |
| \`.claude/skills/\` | skills for an AI assistant: \`ledcraft\` designs, \`ledcraft-build\` builds |

**Go on by hand:** open this ZIP, \`lamp.json\` or the board file on [the page](${PAGE}) with "Open".
**Go on with an AI:** start Claude Code in this folder and say what you want changed. Other assistants can read the two SKILL.md files.
**In PCBCraft:** put this folder into your PCBCraft workspace as it is (\`~/PCBCraft/${n}\`), then \`pcbcraft check ${n}\`, \`pcbcraft app ${n}\`.${d.tile ? ` That is the controller board; the LED board is \`~/PCBCraft/${n}/kicad/leds/${n}-leds.kicad_pcb\`.` : ''}
**Command line** (Node 20 or newer):

    node tools/ledcraft.mjs show lamp.json
    node tools/ledcraft.mjs board lamp.json kicad
    node tools/ledcraft.mjs pack lamp.json ${n}.zip
`;
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [`${n}/${k}`, v]));
}

// ---- in: { design, board } from any of the files above; `board` is { file name: text } or null

export async function open(name, bytes) {
  const text = b => new TextDecoder().decode(b);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const all = await unzip(bytes, p => !/(^|\/)(\.claude|designer|tools|docs|node_modules|__MACOSX)\//.test(p) && /[.-](json|kicad_\w+|csv|md|wrl|lib-table)$/.test(p)), paths = Object.keys(all);
    const pcbs = paths.filter(p => p.endsWith('.kicad_pcb')).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)), pcb = pcbs[0], json = paths.find(p => /(^|\/)lamp\.json$/.test(p)) || paths.find(p => p.endsWith('.json') && !p.endsWith('package.json'));
    if (!pcb && !json) throw Error('There is no design and no board in that ZIP file.');
    // the folder that holds every board: one's own, or the one above leds/, control/ or board-a/
    const own = p => p.slice(0, p.lastIndexOf('/') + 1), dir = !pcb ? '' : pcbs.length > 1 || /(^|\/)(leds|control|board(-\w+)?)\/$/.test(own(pcb)) ? own(pcb).replace(/[^/]+\/$/, '') : own(pcb);
    const kept = /^((leds|control|board(-\w+)?)\/)?((ledcraft\.pretty|ledcraft\.3dshapes)\/)?[^/]+$/, board = pcb ? Object.fromEntries(paths.filter(p => p.startsWith(dir) && !/\.json$/.test(p) && kept.test(p.slice(dir.length))).map(p => [p.slice(dir.length), text(all[p])])) : null;
    return { design: json ? checked(JSON.parse(text(all[json]))) : inBoard(text(all[pcb])), board };
  }
  const t = text(bytes);
  if (/^\s*\(kicad_pcb/.test(t)) return { design: inBoard(t), board: { [name.replace(/^.*[\\/]/, '')]: t } };
  let o; try { o = JSON.parse(t); } catch { throw Error('That file is not a LedCraft design, package or board.'); }
  return { design: checked(o), board: null };
}
const checked = o => { if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error('That file is not a design.'); E.design(o); return o; };
function inBoard(t) { const o = B.designIn(t); if (!o) throw Error('That board was not made by LedCraft: it has no design in it.'); return checked(o); }
