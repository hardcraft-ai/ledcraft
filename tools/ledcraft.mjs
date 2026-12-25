#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The design page's engine on the command line, for an AI assistant and for scripts. Needs Node 20 and nothing else.
//
//   node tools/ledcraft.mjs show DESIGN.json            what the design gives, as text; --json: as data
//   node tools/ledcraft.mjs files DESIGN.json DIR       leds.csv, strings.csv, lamp.txt, summary.json into DIR
//   node tools/ledcraft.mjs board DESIGN.json DIR       the circuit board as KiCad files, placed and routed
//   node tools/ledcraft.mjs housing DESIGN.json DIR     the frame, lid and shield: steps, cutting list, shopping list, drawings
//   node tools/ledcraft.mjs cost DESIGN.json            what it costs, about, at three board makers; and on boards of other sizes
//   node tools/ledcraft.mjs pack DESIGN.json FILE.zip   everything in one file: design, board, settings, skills, tools
//   node tools/ledcraft.mjs link DESIGN.json            the design page with this design in it
//   DESIGN.json may also be a ZIP or a KiCad board the page or this tool made: the design is taken out of it.
//   node tools/ledcraft.mjs presets                     what can be asked for: animals, LEDs, drivers, all defaults
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DRIVERS, EMITTERS, PRESETS } from '../designer/data.js';
import { boards, pcb, project } from '../designer/board.js';
import * as C from '../designer/cost.js';
import * as E from '../designer/engine.js';
import { boardFiles, boardName, folder, housingFiles, open, slug, stringsCsv, zip } from '../designer/pack.js';
import { engine, routing } from '../designer/router.js';

const PAGE = 'https://ledcraft.hardcraft.ai/';
const [what, file, dir] = process.argv.slice(2);
// a file of the repository, or of a folder this packed, where the skills stand elsewhere
const here = p => { const at = q => new URL('../' + q, import.meta.url); return p.startsWith('skill/') && !existsSync(at(p)) ? at('.claude/skills/' + p.slice(6)) : at(p); };
const r = (v, n = 0) => +v.toFixed(n);

function summary(d) {
  return {
    name: d.name, preset: d.preset, tank: d.tank, target: d.target, lamp: { ...d.lamp, clusters: d.clusters.length }, drive: d.drive, board: d.board,
    leds: d.leds.length, channels: d.channels.map((c, i) => ({ channel: i + 1, led: c, name: d.set[c].name, count: d.counts[c], midday_percent: r(d.peak[c], 1) })),
    clusters: d.clusters.map((q, i) => ({ cluster: i + 1, x_cm: r(q[0], 1), y_cm: r(q[1], 1), leds: d.holds[i] })),
    strings: d.strings.map(s => ({ ...s, volts: r(s.volts, 1) })),
    par: { target: { depth: d.target.depth, mean: r(d.target_field.mean), min: r(d.target_field.min), max: r(d.target_field.max) }, bottom: { depth: d.tank.water, mean: r(d.floor.mean), min: r(d.floor.min), max: r(d.floor.max) }, near_surface_max: r(d.top.max) },
    housing: d.house ? { ...d.housing, sides_mm: d.house.sides.map(s => s.long), fans: d.house.fans.length, fan_percent: r(100 * d.watts.sink.fan), kg: r(d.house.kg, 1) } : null,
    dli: r(d.dli, 1), watts: { midday: r(d.watts.day), all_full: r(d.watts.full), heat: r(d.watts.heat), supply_at_least: d.watts.supply },
    cooling: { ...d.cooling, sink_at_most_K_per_W: d.panels ? null : r(d.watts.sink.need, 2), board_midday_C: r(d.watts.sink.board), board_all_full_C: r(d.watts.sink.full), hottest_chip_C: r(d.watts.sink.chip), ...(d.panels ? {} : { sheet_dark_cm2: r(d.watts.sink.dark), sheet_bare_cm2: r(d.watts.sink.bare) }) }, notes: d.notes,
  };
}
function text(d) {
  const s = summary(d), out = [`${s.name}: ${PRESETS[d.preset].name}`,
    `${s.leds} LEDs ${d.panels ? `on ${d.panels.list.length} board${d.panels.list.length > 1 ? 's' : ''} (${d.panels.types.map(t => `${t.boards.length} of ${r(t.w * 10)} × ${r(t.h * 10)} mm`).join(', ')})` : `in ${s.lamp.clusters} clusters`}, ${s.strings.length} drivers at ${d.drive.mA} mA from ${d.drive.supply} V; ${s.watts.midday} W at midday, ${s.watts.all_full} W all full, ${s.watts.heat} W of it heat`,
    `PAR at ${d.target.depth} cm: mean ${s.par.target.mean} (wanted ${d.target.par}), ${s.par.target.min} to ${s.par.target.max}; bottom ${s.par.bottom.mean}; near the surface up to ${s.par.near_surface_max}; ${s.dli} mol/m² a day`,
    ...E.warmth(d), ''];
  for (const c of s.channels) out.push(`  channel ${c.channel}  ${c.name.padEnd(20)} ${String(c.count).padStart(3)} LEDs, ${c.midday_percent} % at midday`);
  out.push('', ...s.notes.map(n => `  ${n.level === 'bad' ? 'WRONG' : 'look'}: ${n.text}`));
  return out.join('\n').trimEnd();
}

try {
  if (what === 'presets') {
    console.log(JSON.stringify({ presets: PRESETS, emitters: EMITTERS, drivers: DRIVERS, shapes: E.SHAPES, defaults: E.DEFAULTS }, null, 2));
  } else if (['show', 'files', 'board', 'housing', 'cost', 'pack', 'link'].includes(what) && file && (!['files', 'board', 'housing', 'pack'].includes(what) || dir)) {
    const had = await open(basename(file), readFileSync(file)), input = had.design, d = E.design(input);
    if (what === 'link') console.log(`${PAGE}#${Buffer.from(JSON.stringify(input)).toString('base64url')}`);
    else if (what === 'show') console.log(dir === '--json' ? JSON.stringify(summary(d), null, 2) : text(d));
    else if (what === 'cost') console.log(C.report(d) + (d.panels ? `\n## On boards of other sizes\n\n${C.sizes(input, E.design).map(s => `- at most ${s.width} × ${s.height} mm: ${s.boards} of ${s.size} mm, ${s.drivers} drivers, ${C.range(s.total)} (${s.fab})`).join('\n')}\n` : ''));
    else if (what === 'housing') {
      if (!d.house) throw Error('This design has no housing: "housing": { "frame": "oak" }, and boards over the tank.');
      mkdirSync(dir, { recursive: true }); const files = housingFiles(d, had.board); for (const [n, t] of Object.entries(files)) writeFileSync(join(dir, n), t); console.log(`${dir}: ${Object.keys(files).join(', ')}`);
    } else if (what === 'board' || what === 'pack') {
      let files = what === 'pack' ? had.board : null;             // a board that came with the design goes along as it is
      if (!files) {
        const list = boards(d), route = await engine(readFileSync(here('designer/pcbcraft.wasm'))), texts = [];
        for (const b of list) {
          const name = boardName(d, b), a = route(routing(pcb(d, b, name, input), project(b, name)));
          if (!a.ok) throw Error(a.error);
          texts.push(a.board);
          console.log(`${b.title}${b.pieces > 1 ? `, ${b.pieces} alike` : ''}: ${b.w} × ${b.h} mm, ${b.copper === 1 ? 'aluminium, 1 layer' : b.metal ? 'aluminium, 2 layers' : 'FR-4, 2 layers'}, ${b.parts.length} parts, ${a.metrics.vias} vias, ${a.metrics.unconnected_links ? `NOT READY: ${a.metrics.unconnected_links} connections missing` : 'all connected'}`);
          for (const n of b.notes) console.log(`  ${n.level === 'bad' ? 'WRONG' : 'look'}: ${n.text}`);
          if (a.metrics.unconnected_links || b.notes.some(n => n.level === 'bad')) process.exitCode = 2;
        }
        files = boardFiles(d, list, input, texts);
      }
      if (what === 'board') { mkdirSync(dir, { recursive: true }); for (const [n, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, n)), { recursive: true }); writeFileSync(join(dir, n), t); } console.log(`${dir}: ${Object.keys(files).filter(f => !f.includes('ledcraft.')).join(', ')}`); }
      else { writeFileSync(dir, await zip(await folder(input, p => readFileSync(here(p)), files))); console.log(dir); }
    } else {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'leds.csv'), E.csv(d));
      writeFileSync(join(dir, 'strings.csv'), stringsCsv(d));
      writeFileSync(join(dir, 'lamp.txt'), E.commands(d).join('\n') + '\n');
      writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary(d), null, 2) + '\n');
      console.log(text(d) + `\n\n${dir}: leds.csv, strings.csv, lamp.txt, summary.json`);
    }
    if (d.notes.some(n => n.level === 'bad')) process.exitCode = 2;
  } else {
    console.error('ledcraft.mjs show DESIGN.json [--json] | files DESIGN.json DIR | board DESIGN.json DIR | housing DESIGN.json DIR | cost DESIGN.json | pack DESIGN.json FILE.zip | link DESIGN.json | presets');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
