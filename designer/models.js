// SPDX-License-Identifier: Apache-2.0
// 3D models of the parts, drawn here from a few plain shapes and the measures in the parts' data sheets: VRML files that
// KiCad and PCBCraft read. Lengths in mm, x to the right and y down as in the footprint, z up from the board.

const C = { black: '#1c1c1e', grey: '#5b5e63', metal: '#c9ccd1', gold: '#d8b45a', green: '#1f7a45', dark: '#26282c', white: '#f3f1ea', brown: '#8a6a45', blue: '#2560a8', clear: '#eef3f5', red: '#b03a2e' };
const box = (x0, y0, z0, x1, y1, z1, c) => ({ box: [x0, y0, z0, x1, y1, z1], c });
const post = (x, y, z0, z1, r, c, r2 = r) => ({ post: [x, y, z0, z1, r, r2], c });
const lay = (x, z, y0, y1, r, c) => ({ lay: [x, z, y0, y1, r], c });          // a cylinder lying along y
const legs = (xs, ys, w, h, c = C.metal) => xs.flatMap(x => ys.map(y => box(x - w / 2, y - h / 2, 0, x + w / 2, y + h / 2, 0.3, c)));
const row = (n, from, by) => Array.from({ length: n }, (_, i) => from + i * by);
const chip = (l, w, h, body, end) => [box(-l / 2 + 0.35, -w / 2, 0, l / 2 - 0.35, w / 2, h, body), box(-l / 2, -w / 2, 0, -l / 2 + 0.35, w / 2, h, end || C.metal), box(l / 2 - 0.35, -w / 2, 0, l / 2, w / 2, h, end || C.metal)];
const led = c => [box(-1.75, -1.75, 0, 1.75, 1.75, 0.7, C.white), box(-0.9, -0.9, 0.7, 0.9, 0.9, 0.78, c), ...[[0.7, 1.55], [1.05, 1.4], [1.4, 1.1], [1.7, 0.7]].map(([z, r], i, a) => ({ ...post(0, 0, z, a[i + 1]?.[0] ?? 1.9, r, c, a[i + 1]?.[1] ?? 0.2), glass: 0.35 }))];
const diode = (l, w, h, out) => [box(-l / 2, -w / 2, 0.15, l / 2, w / 2, h, C.black), box(-l / 2 + 0.3, -w / 2, h, -l / 2 + 0.9, w / 2, h + 0.02, C.metal), box(-out, -w / 4, 0, -l / 2, w / 4, h / 2, C.metal), box(l / 2, -w / 4, 0, out, w / 4, h / 2, C.metal)];
const SHAPES = {
  smc: diode(6.9, 5.9, 2.4, 4), d: diode(4.3, 2.6, 2.3, 2.6), r: chip(2, 1.25, 0.55, C.black), c: chip(2, 1.25, 1.25, C.brown), c12: chip(3.2, 1.6, 1.7, C.brown),
  jack: [box(-4.5, -4.5, 0, 4.5, 10, 11, C.black), { ...lay(0, 6.5, 9.5, 10.05, 3.2, C.dark) }, lay(0, 6.5, 6, 10.1, 1, C.metal), box(-1, -7.8, 0, 2.4, -4.5, 0.4, C.metal), box(-8, 0.5, 0, -4.5, 5.9, 0.4, C.metal), box(4.5, 0.5, 0, 8, 5.9, 0.4, C.metal)],
  tsr: [box(-4.8, -7.65, 0.6, 4.8, 7.65, 9.3, C.black), ...legs([-5.4, 5.4], row(5, -5.08, 2.54), 1.8, 0.6)],
  ldd: [box(-15.9, -10.15, 1, 15.9, 10.15, 11.4, C.black), ...[...row(5, -13.97, 2.54), ...row(4, 6.35, 2.54)].flatMap(x => [-1, 1].map(s => box(x - 0.3, s > 0 ? 9 : -12.9, 0, x + 0.3, s > 0 ? 12.9 : -9, 0.6, C.metal)))],
  nldd: [box(-16.05, -10.25, 0, 16.05, 10.25, 12.5, C.black), ...[[-13.97, 0], [-11.43, 0], [11.43, 0], [13.97, 0], [-8.89, 1]].flatMap(([x, one]) => (one ? [-7.62] : [-7.62, 7.62]).map(y => post(x, y, -3.8, 0, 0.3, C.metal)))],
  pico: [...[-8.89, 8.89].map(x => box(x - 1.27, -1.27, 0.2, x + 1.27, 39.37, 8.5, C.black)), box(-10.5, -1.37, 11, 10.5, 49.63, 12, C.green), box(-4, -2.67, 12, 4, 3, 14.6, C.metal), box(-3.5, 18, 12, 3.5, 25, 12.9, C.black), box(-5, 33.6, 12, 5, 43, 14, C.metal), box(-5.5, 5, 12, -2, 9, 13.5, C.white),
    ...[-8.89, 8.89].flatMap(x => row(20, 0, 2.54).map(y => post(x, y, 11.9, 12.05, 0.8, C.gold)))],
  fuse: [box(-4.865, -2.515, 0, 4.865, 2.515, 2.2, C.dark), box(-3.05, -1.35, 2.2, 3.05, 1.35, 3.8, C.white), box(-4.6, -1.6, 1, -2.6, 1.6, 3.3, C.metal), box(2.6, -1.6, 1, 4.6, 1.6, 3.3, C.metal)],
  can: [box(-4.15, -4.15, 0, 4.15, 4.15, 1.2, C.black), post(0, 0, 1.2, 10.5, 4, C.metal), box(2.2, -2.6, 10.5, 3, 2.6, 10.52, C.black), box(-5.4, -0.45, 0, -4.15, 0.45, 0.3, C.metal), box(4.15, -0.45, 0, 5.4, 0.45, 0.3, C.metal)],
  ic: [box(-1.95, -4.95, 0.15, 1.95, 4.95, 1.75, C.black), post(-1.3, -4.3, 1.75, 1.77, 0.3, C.grey), ...legs([-2.5, 2.5], row(8, -4.445, 1.27), 1.1, 0.4)],
  strip: [box(-10.16, 2.77, 0, 10.16, 5.31, 5.08, C.black), ...row(8, -8.89, 2.54).flatMap(x => [[1.27, 1.27], [-1.27, 3.81]].flatMap(([y, z]) => [box(x - 0.32, y - 0.32, -3, x + 0.32, y + 0.32, z + 0.32, C.gold), box(x - 0.32, y, z - 0.32, x + 0.32, 11.3, z + 0.32, C.gold)]))],
  sock: [box(-10.16, 2.79, 0, 10.16, 11.3, 5.08, C.black), ...row(8, -8.89, 2.54).flatMap(x => [[1.27, 1.27], [-1.27, 3.81]].flatMap(([y, z]) => [box(x - 0.3, y - 0.15, -3, x + 0.3, y + 0.15, z + 0.15, C.metal), box(x - 0.3, y, z - 0.15, x + 0.3, 2.8, z + 0.15, C.metal), box(x - 0.45, 11.3, z - 0.45, x + 0.45, 11.32, z + 0.45, C.dark)]))],
  screw: [box(-5.08, -5.2, 0, 5.08, 4.6, 7.5, C.green), box(-5.08, -4.2, 7.5, 5.08, 2.6, 10, C.green), ...[-2.54, 2.54].flatMap(x => [post(x, -0.8, 10, 10.05, 1.9, C.metal), box(x - 1.6, -0.15 - 0.8, 10.05, x + 1.6, 0.15 - 0.8, 10.07, C.dark), box(x - 1.5, 4.55, 1.5, x + 1.5, 4.63, 5, C.dark), post(x, 0, -3.2, 0, 0.5, C.metal)])],
  sip: [box(-5.75, -2, 0.5, 5.75, 6.5, 17.5, C.black), post(-3.6, 6.45, 3, 3.02, 0.6, C.white), ...[-2.54, 0, 2.54].map(x => box(x - 0.35, -0.13, -3.2, x + 0.35, 0.13, 1, C.metal))],
  fan: [box(-5.08, -3.2, 0, 5.08, 3.2, 3.2, C.white), box(-3.5, 2.2, 3.2, 1.5, 3.2, 11, C.white), ...[-3.81, -1.27, 1.27, 3.81].map(x => box(x - 0.32, -0.32, -3, x + 0.32, 0.32, 11.5, C.gold))],
  ui: [box(-10.4, -4.5, 0, 10.4, 4.5, 2.5, C.black), box(-10.4, -4.5, 2.5, 10.4, -3.5, 9.2, C.black), box(-10.4, 3.5, 2.5, -2.2, 4.5, 9.2, C.black), box(2.2, 3.5, 2.5, 10.4, 4.5, 9.2, C.black), box(-10.4, -3.5, 2.5, -9.4, 3.5, 9.2, C.black), box(9.4, -3.5, 2.5, 10.4, 3.5, 9.2, C.black), ...row(5, -5.08, 2.54).flatMap(x => [-1.27, 1.27].map(y => box(x - 0.32, y - 0.32, -3, x + 0.32, y + 0.32, 8.5, C.gold)))],
  fet: [box(-0.65, -1.5, 0.1, 0.65, 1.5, 1.1, C.black), box(-1.25, -1.17, 0, -0.65, -0.73, 0.5, C.metal), box(-1.25, 0.73, 0, -0.65, 1.17, 0.5, C.metal), box(0.65, -0.22, 0, 1.25, 0.22, 0.5, C.metal)],
  pin2: [box(-2.54, -1.27, 0, 2.54, 1.27, 2.54, C.black), ...[-1.27, 1.27].map(x => box(x - 0.32, -0.32, -3, x + 0.32, 0.32, 8.5, C.gold))],
};
const NAMES = { sip: 'R-78HB5.0-0.5', fan: 'Fan_header_4', ui: 'Box_header_2x5', fet: 'SOT-23', strip: 'Pin_strip_2x8_to_the_side', sock: 'Socket_strip_2x8_to_the_side', smc: 'D_SMC', d: 'D_SMA', r: 'R_0805', c: 'C_0805', c12: 'C_1206', jack: 'DC_jack', tsr: 'TSR_0.5_SM', ldd: 'LDD-HS', nldd: 'NLDD-H', pico: 'Pico_2_W_on_sockets', fuse: 'Fuseholder_NANO2', can: 'CP_8x10.5', ic: 'SO-16', screw: 'Screw_terminal_2', pin2: 'Pin_header_2' };
const lit = p => p.kind === 'led' || p.kind === 'ledt';
export const modelOf = p => lit(p) ? `LED_3535_${p.mark}` : NAMES[p.kind] || null;

const n = v => String(+(v / 2.54).toFixed(4));                                 // KiCad's models are in tenths of an inch
function solid(s) {
  let pts, faces;
  if (s.box) {
    const [x0, y0, z0, x1, y1, z1] = s.box; pts = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    faces = [[0, 1, 2, 3], [7, 6, 5, 4], [4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]];
  } else {
    const k = 24, up = !!s.post, [a, b, c, d, r, r2 = r] = up ? s.post : s.lay, ring = (at, rr) => Array.from({ length: k }, (_, i) => { const t = 2 * Math.PI * i / k, u = rr * Math.cos(t), v = rr * Math.sin(t); return up ? [a + u, b + v, at] : [a + v, at, b + u]; });
    pts = [...ring(c, r), ...ring(d, r2)]; const all = Array.from({ length: k }, (_, i) => i);
    faces = [all, all.map(i => 2 * k - 1 - i), ...all.map(i => [i + k, (i + 1) % k + k, (i + 1) % k, i])];
  }
  // the footprint's y grows downwards, the model's upwards: seen from there the faces turn the right way round
  const rgb = [1, 3, 5].map(i => (parseInt(s.c.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
  return `Shape { appearance Appearance { material Material { diffuseColor ${rgb} specularColor 0.2 0.2 0.2 ambientIntensity 0.3 shininess 0.3 transparency ${s.glass || 0} } } geometry IndexedFaceSet { creaseAngle ${s.box ? 0 : 0.6} coord Coordinate { point [ ${pts.map(p => `${n(p[0])} ${n(-p[1])} ${n(p[2])}`).join(', ')} ] } coordIndex [ ${faces.map(q => q.join(' ') + ' -1').join(' ')} ] } }`;
}
export const model = (kind, colour = C.gold) => `#VRML V2.0 utf8\n# LedCraft (hardcraft.ai), drawn from plain shapes. SPDX-License-Identifier: Apache-2.0\n${(kind === 'led' ? led(colour) : SHAPES[kind]).map(solid).join('\n')}\n`;
export const highest = kind => Math.max(...(kind === 'led' || kind === 'ledt' ? led(C.gold) : SHAPES[kind]).map(s => s.box ? s.box[5] : s.post ? s.post[3] : 0));
export function models(parts) {              // { file: text } for these parts, an LED in its own colour
  const out = {};
  for (const p of parts) { const name = modelOf(p); if (name) out[name + '.wrl'] ??= lit(p) ? model('led', p.colour) : model(p.kind); if (lit(p)) out['LED_3535_any.wrl'] ??= model('led'); }
  return out;
}
