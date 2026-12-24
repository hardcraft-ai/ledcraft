#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The design page's engine on the command line, for an AI assistant and for scripts. Needs Node 20 and nothing else.
//
//   node tools/ledcraft.mjs show DESIGN.json            what the design gives, as text; --json: as data
//   node tools/ledcraft.mjs files DESIGN.json DIR       leds.csv, strings.csv, lamp.txt, summary.json into DIR
//   node tools/ledcraft.mjs link DESIGN.json            the design page with this design in it
//   node tools/ledcraft.mjs presets                     what can be asked for: animals, LEDs, drivers, all defaults
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DRIVERS, EMITTERS, PRESETS } from '../designer/data.js';
import * as E from '../designer/engine.js';

const PAGE = 'https://hardcraft-ai.github.io/ledcraft/designer/';
const [what, file, dir] = process.argv.slice(2);
const r = (v, n = 0) => +v.toFixed(n);

function summary(d) {
  return {
    name: d.name, preset: d.preset, tank: d.tank, target: d.target, lamp: { ...d.lamp, clusters: d.clusters.length }, drive: d.drive,
    leds: d.leds.length, channels: d.channels.map((c, i) => ({ channel: i + 1, led: c, name: d.set[c].name, count: d.counts[c], midday_percent: r(d.peak[c], 1) })),
    clusters: d.clusters.map((q, i) => ({ cluster: i + 1, x_cm: r(q[0], 1), y_cm: r(q[1], 1), leds: d.holds[i] })),
    strings: d.strings.map(s => ({ ...s, volts: r(s.volts, 1) })),
    par: { target: { depth: d.target.depth, mean: r(d.target_field.mean), min: r(d.target_field.min), max: r(d.target_field.max) }, bottom: { depth: d.tank.water, mean: r(d.floor.mean), min: r(d.floor.min), max: r(d.floor.max) }, near_surface_max: r(d.top.max) },
    dli: r(d.dli, 1), watts: { midday: r(d.watts.day), all_full: r(d.watts.full), heat: r(d.watts.heat), supply_at_least: d.watts.supply }, notes: d.notes,
  };
}
function text(d) {
  const s = summary(d), out = [`${s.name}: ${PRESETS[d.preset].name}`,
    `${s.leds} LEDs in ${s.lamp.clusters} clusters, ${s.strings.length} drivers at ${d.drive.mA} mA from ${d.drive.supply} V; ${s.watts.midday} W at midday, ${s.watts.all_full} W all full, ${s.watts.heat} W of it heat`,
    `PAR at ${d.target.depth} cm: mean ${s.par.target.mean} (wanted ${d.target.par}), ${s.par.target.min} to ${s.par.target.max}; bottom ${s.par.bottom.mean}; near the surface up to ${s.par.near_surface_max}; ${s.dli} mol/m² a day`, ''];
  for (const c of s.channels) out.push(`  channel ${c.channel}  ${c.name.padEnd(20)} ${String(c.count).padStart(3)} LEDs, ${c.midday_percent} % at midday`);
  out.push('', ...s.notes.map(n => `  ${n.level === 'bad' ? 'WRONG' : 'look'}: ${n.text}`));
  return out.join('\n').trimEnd();
}

try {
  if (what === 'presets') {
    console.log(JSON.stringify({ presets: PRESETS, emitters: EMITTERS, drivers: DRIVERS, shapes: ['rect', 'corner', 'bow', 'round', 'ell'], defaults: E.DEFAULTS }, null, 2));
  } else if (['show', 'files', 'link'].includes(what) && file && (what !== 'files' || dir)) {
    const input = JSON.parse(readFileSync(file, 'utf8')), d = E.design(input);
    if (what === 'link') console.log(`${PAGE}#${Buffer.from(JSON.stringify(input)).toString('base64url')}`);
    else if (what === 'show') console.log(dir === '--json' ? JSON.stringify(summary(d), null, 2) : text(d));
    else {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'leds.csv'), E.csv(d));
      writeFileSync(join(dir, 'strings.csv'), 'string,channel,led,leds,volts,mA\n' + d.strings.map(s => `${s.id},${d.channels.indexOf(s.channel) + 1},${s.channel},${s.leds},${s.volts.toFixed(1)},${s.mA}`).join('\n') + '\n');
      writeFileSync(join(dir, 'lamp.txt'), E.commands(d).join('\n') + '\n');
      writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary(d), null, 2) + '\n');
      console.log(text(d) + `\n\n${dir}: leds.csv, strings.csv, lamp.txt, summary.json`);
    }
    if (d.notes.some(n => n.level === 'bad')) process.exitCode = 2;
  } else {
    console.error('ledcraft.mjs show DESIGN.json [--json] | files DESIGN.json DIR | link DESIGN.json | presets');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
