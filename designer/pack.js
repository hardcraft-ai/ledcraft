// SPDX-License-Identifier: Apache-2.0
// A lamp as one folder to take along, and back in again: the design, its board, its settings, the AI skills and the tools
// they use. Read from a ZIP, a KiCad board of ours, or a design file.
import * as B from './board.js';
import * as E from './engine.js';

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
export function boardFiles(d, b, input, routed) {
  const n = slug(d.name);
  return { [`${n}.kicad_pcb`]: routed, [`${n}.kicad_pro`]: B.project(b, n), [`${n}.kicad_sch`]: B.schematic(d, b, n), ...B.libraries(d, b, n), 'pcbcraft-notes.md': notes(n, b), 'parts.csv': B.bom(d, b), 'README.md': `# The board of ${n}

${b.w} × ${b.h} mm, two copper layers on an aluminium base, parts on one side. **Nobody has built or tested it.** Placed by LedCraft, routed by PCBCraft.

1. Open \`${n}.kicad_pro\` in KiCad 9 or newer. In the board editor press **B**: it fills the ground areas, which carry heat and return current. Then run the design rule check.
2. The LEDs' pads are for the common 3535 size: + on one side, − on the other, a heat pad between that has no contact to either.
   **Hold your LED's data sheet against them**, polarity too.
3. Order it as "aluminium, 2 layers". Many makers offer only one layer on aluminium: ask first. The vias join the two copper layers and end above the base.
4. The parts look down into the water: the board is the mirror image of the plan from above. "BACK OF THE TANK" is printed on it.
5. The aerial of the Pico stands out over the edge. Leave metal away from it, the heatsink too.

${b.plug ? `Supply: ${d.drive.supply} to ${B.JACK.most} V DC, either way round, in one of two plugs (5.5 × 2.1 or 5.5 × 2.5 mm); a plug in J1 cuts J2 off. ${b.amps.toFixed(1)} A with all LEDs full at ${d.drive.supply} V: the supply must give that. An old laptop's supply will do if it does.` : `Supply: ${d.drive.supply} V to J1, ${b.amps.toFixed(1)} A with all LEDs full; 5 V, 0.5 A to J2 for the controller. Mind + and −: nothing on the board protects against a wrong way round.`}
The design is inside the board file: open it on the LedCraft page to go on from it.
` };
}
// Notes in the form PCBCraft reads and shows on the board
const notes = (n, b) => `# Notes on ${n}

Decisions, measurements, open questions and warnings about this board, each tied to the parts, nets or
places it is about. Kept with \`pcbcraft notes\`; edit by hand too, one list item a note.

${[['decision', '', 'Two copper layers on an aluminium base, parts on one side only: no pin may go through, and nothing goes on the lower side.'],
  ['decision', '', 'The LEDs stand where the lamp design puts them, as a mirror image of the plan from above. Move them in the design, not here.'],
  ['warning', '`A1`', 'The aerial of the Pico stands out over the edge: no metal under it or near it.'],
  ['warning', '', 'Rev A has not been built or tested. The LED pads are the common 3535 size: check polarity and size against the chosen LED.'],
  ...(b.plug ? [['decision', '`J1` `J2`', 'Two sizes of plug, either way round. The sleeve of J2 goes through the switch of J1, so that two supplies can never meet.']] : [['warning', '`J1` `J2`', 'No protection against a supply connected the wrong way round.']])]
  .map(([kind, at, t], i) => `- **N${i + 1}** \`${kind}\`${at ? ' ' + at : ''} ledcraft: ${t}`).join('\n')}
`;
const SITE = 'https://github.com/hardcraft-ai/ledcraft/blob/main/', PAGE = 'https://hardcraft-ai.github.io/ledcraft/designer/';
export const CARRY = ['skill/ledcraft/SKILL.md', 'skill/ledcraft-build/SKILL.md', 'docs/basis.md', 'docs/wiring.md', 'hw/README.md', 'tools/ledcraft.mjs', 'package.json', 'LICENSE', 'NOTICE',
  ...['data.js', 'engine.js', 'board.js', 'pack.js', 'router.js', 'pcbcraft.wasm'].map(f => 'designer/' + f)];
// `get` gives a file of this repository as bytes. Skills go where Claude Code finds them; what is not carried is linked.
export async function folder(input, get, board) {
  const d = E.design(input), n = slug(d.name), out = {};
  for (const path of CARRY) {
    let what = await get(path);
    if (path.startsWith('skill/')) what = new TextDecoder().decode(what).replace(/\]\(\.\.\/\.\.\/(?!\.\.)([^)#]+)/g, (m, to) => CARRY.includes(to) ? `](../../../${to}` : `](${SITE}${to}`);
    out[path.startsWith('skill/') ? '.claude/skills/' + path.slice(6) : path] = what;
  }
  Object.assign(out, { 'lamp.json': designFile(input), 'lamp.txt': E.commands(d).join('\n') + '\n', 'leds.csv': E.csv(d), 'strings.csv': stringsCsv(d) });
  for (const [k, v] of Object.entries(board || {})) out['kicad/' + k] = v;
  out['.gitignore'] = '*.kicad_prl\n*-backups/\nfp-info-cache\n~*.lck\n_autosave-*\n';
  out['README.md'] = `# ${n}

An aquarium lamp designed with [LedCraft](${PAGE}). Calculated, not built or measured.

| | |
|---|---|
| \`lamp.json\` | the design: everything else is made from it |
| \`kicad/\` | ${board ? 'the circuit board: a KiCad project, laid out as PCBCraft has its projects' : 'not made yet: "Make the board" on the page, or the command below'} |
| \`lamp.txt\` | the settings for the controller |
| \`leds.csv\`, \`strings.csv\` | every LED's place, seen from above, and the strings |
| \`.claude/skills/\` | skills for an AI assistant: \`ledcraft\` designs, \`ledcraft-build\` builds |

**Go on by hand:** open this ZIP, \`lamp.json\` or the board file on [the page](${PAGE}) with "Open".
**Go on with an AI:** start Claude Code in this folder and say what you want changed. Other assistants can read the two SKILL.md files.
**In PCBCraft:** put this folder into your PCBCraft workspace as it is (\`~/PCBCraft/${n}\`), then \`pcbcraft check ${n}\`, \`pcbcraft app ${n}\`.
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
    const all = await unzip(bytes, p => !/(^|\/)(\.claude|designer|tools|docs|node_modules|__MACOSX)\//.test(p) && /[.-](json|kicad_\w+|csv|md|lib-table)$/.test(p)), paths = Object.keys(all);
    const pcb = paths.filter(p => p.endsWith('.kicad_pcb')).sort((a, b) => a.length - b.length)[0], json = paths.find(p => /(^|\/)lamp\.json$/.test(p)) || paths.find(p => p.endsWith('.json') && !p.endsWith('package.json'));
    if (!pcb && !json) throw Error('There is no design and no board in that ZIP file.');
    const dir = pcb?.slice(0, pcb.lastIndexOf('/') + 1), board = pcb ? Object.fromEntries(paths.filter(p => p.startsWith(dir) && !/\.json$/.test(p) && (!p.slice(dir.length).includes('/') || p.slice(dir.length).startsWith('ledcraft.pretty/'))).map(p => [p.slice(dir.length), text(all[p])])) : null;
    return { design: json ? checked(JSON.parse(text(all[json]))) : inBoard(text(all[pcb])), board };
  }
  const t = text(bytes);
  if (/^\s*\(kicad_pcb/.test(t)) return { design: inBoard(t), board: { [name.replace(/^.*[\\/]/, '')]: t } };
  let o; try { o = JSON.parse(t); } catch { throw Error('That file is not a LedCraft design, package or board.'); }
  return { design: checked(o), board: null };
}
const checked = o => { if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error('That file is not a design.'); E.design(o); return o; };
function inBoard(t) { const o = B.designIn(t); if (!o) throw Error('That board was not made by LedCraft: it has no design in it.'); return checked(o); }
