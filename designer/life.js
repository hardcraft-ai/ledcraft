// SPDX-License-Identifier: Apache-2.0
// What lives in the tank of the picture (scene.js): stones, corals, plants and fish, all grown here from a few shapes and
// a seed. Examples of their kind, not a stocking list. Lengths in cm; y up, 0 at the water's surface.
import * as THREE from 'three';

// ---- light in water: what every wet surface shares

export const wet = { t: { value: 0 }, low: { value: new THREE.Color(1, 1, 1) }, air: { value: new THREE.Color(0, 0, 0) }, deep: { value: 50 }, blue: { value: 0 }, net: { value: 0 } };
export const CAUSTIC = `
float net(vec2 p, float t) {
  p *= .21; for (int i = 0; i < 3; i++) p += .62 * sin(p.yx * 1.55 + vec2(t * .8, -t * .66) + float(i) * 1.9);
  float a = 1. - abs(sin(p.x * 1.25) + sin(p.y * 1.25)) * .5; return a * a * a * a;
}`;
// low: the colour left at the bottom of what comes in; air: light scattered about in the water; net: how strongly the
// ripples draw on what is below; sway: tips move with the current; swim: a fish's body does; glow: fluorescence in blue light
export function soak(m, { sway = false, swim = false, glow = 0 } = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uT: wet.t, uLow: wet.low, uAir: wet.air, uDeep: wet.deep, uBlue: wet.blue, uNet: wet.net });
    const at = '#ifdef USE_INSTANCING\n mat4 wetM = modelMatrix * instanceMatrix;\n#else\n mat4 wetM = modelMatrix;\n#endif\n';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uT; varying vec3 vWet; ${sway ? 'attribute float sway;' : ''} ${swim ? 'attribute vec2 beat;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${at}
        ${sway ? 'vec3 w0 = (wetM * vec4(position, 1.)).xyz; transformed += sway * vec3(sin(uT * 1.1 + w0.x * .11 + w0.z * .06) + .4 * sin(uT * 2.3 + w0.z * .3), 0., .7 * cos(uT * .9 + w0.z * .1 + w0.x * .05));' : ''}
        ${swim ? 'float tail = .5 - position.x; transformed.z += sin(position.x * 5.5 + uT * beat.y + beat.x) * .085 * tail * tail;' : ''}
        vWet = (wetM * vec4(transformed, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uT, uDeep, uBlue, uNet; uniform vec3 uLow, uAir; varying vec3 vWet; ${CAUSTIC}`)
      .replace('#include <opaque_fragment>', `{ float dd = clamp(-vWet.y / uDeep, 0., 1.); vec3 up = normalize((vec4(normal, 0.) * viewMatrix).xyz), t = pow(uLow, vec3(dd));
        outgoingLight *= t * (1. + uNet * clamp(up.y * 1.5, 0., 1.) * (net(vWet.xz, uT) * 2.6 - .55) * (1. - .35 * dd));
        outgoingLight += diffuseColor.rgb * uAir * t * (.6 + .4 * up.y) + diffuseColor.rgb * ${glow.toFixed(2)} * uBlue * (1. - .4 * dd); }\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `wet${sway}${swim}${glow}`;
  return m;
}
const stuff = (o, how) => soak(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, ...o }), how);

// ---- chance, the same each time, and noise

export function dice(seed) { let s = seed >>> 0 || 1; const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; r.of = (a, b) => a + (b - a) * r(); r.pick = l => l[Math.floor(r() * l.length)]; return r; }
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 / 3 | 0); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = v => v * v * (3 - 2 * v), u = f(x - i), v = f(y - j), w = f(z - k), m = (a, b, t) => a + (b - a) * t, c = (a, b, d) => hash(i + a, j + b, k + d);
  return m(m(m(c(0, 0, 0), c(1, 0, 0), u), m(c(0, 1, 0), c(1, 1, 0), u), v), m(m(c(0, 0, 1), c(1, 0, 1), u), m(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const rough = (x, y, z) => noise(x, y, z) * 0.55 + noise(2.1 * x + 7, 2.1 * y, 2.1 * z) * 0.28 + noise(4.3 * x, 4.3 * y + 3, 4.3 * z) * 0.17;

// ---- many small shapes in one body

const C = c => new THREE.Color(c), V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export class Body {
  constructor() { this.p = []; this.c = []; this.s = []; this.i = []; }
  point(v, c, sway = 0) { this.p.push(v.x, v.y, v.z); this.c.push(c.r, c.g, c.b); this.s.push(sway); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  // a tube through points with a radius each; tip: closed with a dome
  tube(pts, radii, colours, sways, k = 6, tip = true) {
    const rings = []; let side = V(1, 0, 0);
    pts.forEach((p, n) => {
      const d = (pts[n + 1] || p).clone().sub(pts[n - 1] || p).normalize(); side.addScaledVector(d, -side.dot(d)); if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(d, -d.z); side.normalize();
      const up = d.clone().cross(side);
      rings.push(Array.from({ length: k }, (_, j) => { const a = 2 * Math.PI * j / k; return this.point(p.clone().addScaledVector(side, Math.cos(a) * radii[n]).addScaledVector(up, Math.sin(a) * radii[n]), colours[n], sways[n]); }));
    });
    for (let n = 1; n < rings.length; n++) for (let j = 0; j < k; j++) { const a = rings[n - 1][j], b = rings[n - 1][(j + 1) % k], c = rings[n][j], e = rings[n][(j + 1) % k]; this.tri(a, b, c); this.tri(b, e, c); }
    if (tip) { const n = pts.length - 1, d = pts[n].clone().sub(pts[n - 1]).normalize(), top = this.point(pts[n].clone().addScaledVector(d, radii[n] * 0.8), colours[n], sways[n]); for (let j = 0; j < k; j++) this.tri(rings[n][j], rings[n][(j + 1) % k], top); }
  }
  // a leaf or a blade: a strip along points, `wide` across, a fold in the middle
  strip(pts, across, widths, colours, sways, fold = 0.25) {
    const rows = pts.map((p, n) => { const d = (pts[n + 1] || p).clone().sub(pts[n - 1] || p).normalize(), lift = d.clone().cross(across).normalize().multiplyScalar(widths[n] * fold); return [this.point(p.clone().addScaledVector(across, -widths[n]).add(lift), colours[n], sways[n]), this.point(p, colours[n].clone().multiplyScalar(0.8), sways[n]), this.point(p.clone().addScaledVector(across, widths[n]).add(lift), colours[n], sways[n])]; });
    for (let n = 1; n < rows.length; n++) for (const j of [0, 1]) { const a = rows[n - 1][j], b = rows[n - 1][j + 1], c = rows[n][j], e = rows[n][j + 1]; this.tri(a, b, c); this.tri(b, e, c); }
  }
  ball(at, r, colour, sway = 0, flat = 1, k = 8) {
    const g = new THREE.SphereGeometry(r, k, Math.max(4, k * 0.6 | 0)), from = this.p.length / 3, q = g.attributes.position;
    for (let n = 0; n < q.count; n++) this.point(V(at.x + q.getX(n), at.y + q.getY(n) * flat, at.z + q.getZ(n)), colour, sway);
    for (const v of g.index.array) this.i.push(from + v); g.dispose();
  }
  // round a middle: f(share of the radius, angle) gives height and colour
  dish(at, r, f, rings = 8, k = 28, sway = 0) {
    const all = []; for (let n = 0; n <= rings; n++) all.push(Array.from({ length: k }, (_, j) => { const a = 2 * Math.PI * j / k, [h, c, e = 1] = f(n / rings, a); return this.point(V(at.x + Math.cos(a) * r * n / rings * e, at.y + h, at.z + Math.sin(a) * r * n / rings * e), c, sway * n / rings); }));
    for (let n = 1; n <= rings; n++) for (let j = 0; j < k; j++) { const a = all[n - 1][j], b = all[n - 1][(j + 1) % k], c = all[n][j], e = all[n][(j + 1) % k]; this.tri(a, c, b); this.tri(b, c, e); }
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setIndex(this.i); g.computeVertexNormals(); return g;
  }
}

// ---- stones and wood

export function stone(r, seed, reef, tall = 0.8) {
  const g = new THREE.SphereGeometry(1, 44, 30), q = g.attributes.position, col = [], v = V(), a = C(reef ? '#8d7c70' : '#6d685f'), b = C(reef ? '#8a4d7c' : '#474540'), c = C(reef ? '#c9b7a0' : '#9a9384'), m = C('#fff');
  for (let n = 0; n < q.count; n++) {
    v.fromBufferAttribute(q, n); const o = seed * 13.7, big = rough(v.x * 1.5 + o, v.y * 1.5, v.z * 1.5), fine = rough(v.x * 5 + o, v.y * 5, v.z * 5), pit = reef ? Math.max(0, noise(v.x * 7 + o, v.y * 7, v.z * 7) - 0.62) : 0, ridge = Math.abs(noise(v.x * 2.4, v.y * 4 + o, v.z * 2.4) - 0.5);
    const k = 0.62 + big * 0.75 + (fine - 0.5) * (reef ? 0.3 : 0.16) - pit * 0.45 + (reef ? 0 : ridge * 0.35);
    q.setXYZ(n, v.x * k * r, v.y * k * r * tall, v.z * k * r);
    m.copy(a).lerp(c, Math.max(0, Math.min(1, fine * 1.7 - 0.45))).lerp(b, Math.max(0, Math.min(0.85, (big - 0.42) * 3))).multiplyScalar(1 - pit * 1.8); col.push(m.r, m.g, m.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, stuff({ roughness: 0.95 }));
}
function wood(b, r, from, way, len, thick, depth = 0) {
  const n = 9, pts = [], rad = [], col = [], p = from.clone(), d = way.clone().normalize();
  for (let i = 0; i < n; i++) { pts.push(p.clone()); rad.push(thick * (1 - 0.72 * i / (n - 1)) * r.of(0.85, 1.15)); col.push(C('#5a3d27').lerp(C('#8a6443'), r() * 0.7)); d.add(V(r.of(-0.3, 0.3), r.of(-0.16, 0.26), r.of(-0.3, 0.3))).normalize(); p.addScaledVector(d, len / (n - 1)); }
  b.tube(pts, rad, col, pts.map(() => 0), 9);
  if (depth < 2) for (const i of depth ? [5] : [3, 5, 6]) wood(b, r, pts[i], d.clone().add(V(r.of(-1, 1), r.of(0.1, 0.8), r.of(-1, 1))), len * r.of(0.4, 0.6), rad[i] * 0.75, depth + 1);
  return pts;
}

// ---- corals: each grows from 0 upwards into a Body

const grow = {
  staghorn(b, r, h, c) {
    const base = C(c), tip = base.clone().lerp(C('#fff'), 0.55), arm = (from, way, len, rad, left) => {
      const mid = from.clone().addScaledVector(way, len * 0.55).add(V(0, len * 0.05, 0)), end = from.clone().addScaledVector(way, len).add(V(0, len * 0.16, 0));
      b.tube([from, mid, end], [rad, rad * 0.85, rad * 0.6], [base, base, left ? base : tip], [0, 0, 0], 6);
      if (left) for (let i = 0, n = left > 1 ? 4 : 3; i < n; i++) arm(i ? end : mid, way.clone().add(V(r.of(-0.85, 0.85), r.of(0, 0.55), r.of(-0.85, 0.85))).normalize(), len * r.of(0.6, 0.85), rad * 0.72, left - 1);
    };
    for (let i = 0; i < 4; i++) arm(V(0, -0.4, 0), V(r.of(-0.8, 0.8), 1, r.of(-0.8, 0.8)).normalize(), h * 0.4, h * 0.055, 2);
  },
  plate(b, r, h, c) {
    const base = C(c), rim = base.clone().lerp(C('#fff'), 0.6);
    for (let i = 0; i < 3; i++) { const o = r.of(0, 6), s = h * (1.05 - i * 0.24); b.dish(V(r.of(-1, 1) * h * 0.12, h * 0.16 * i + 0.4, r.of(-1, 1) * h * 0.12), s, (t, a) => [t * t * h * 0.26 + Math.sin(a * 5 + o) * t * t * h * 0.06, t > 0.93 ? rim : base.clone().multiplyScalar(0.75 + 0.35 * noise(t * 9, a * 4, i)), 1 + 0.13 * Math.sin(a * 3 + o)], 8, 36); }
  },
  torch(b, r, h, c, tips = '#d8ffb0', n = 70, long = 0.55) {
    const base = C(c), tip = C(tips);
    b.tube([V(0, -h * 0.1, 0), V(0, h * 0.2, 0), V(0, h * 0.36, 0)], [h * 0.16, h * 0.2, h * 0.4], [C('#b9a88f'), C('#b9a88f'), base], [0, 0, 0], 12, true);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, t = Math.sqrt((i + 0.5) / n), at = V(Math.cos(a) * t * h * 0.4, h * 0.42 - t * t * h * 0.1, Math.sin(a) * t * h * 0.4), out = V(Math.cos(a) * t, 1.05 - 0.45 * t, Math.sin(a) * t).normalize(), l = h * long * r.of(0.8, 1.15), w = h * 0.02;
      const pts = [0, 0.35, 0.7, 1].map(k => at.clone().addScaledVector(out, l * k).add(V(0, -k * k * l * 0.18 * t, 0)));
      b.tube(pts, [w * 1.3, w * 1.2, w, w * 0.9], [base, base, base, base.clone().lerp(tip, 0.5)], [0, 0.15, 0.6, 1.1].map(v => v * h * 0.09), 5, false); b.ball(pts[3], w * 1.9, tip, h * 0.099, 1, 6);
    }
  },
  brain(b, r, h, c, valley = '#5fe08a') {
    const ridge = C(c), low = C(valley), o = r.of(0, 50);
    b.dish(V(0, h * 0.5, 0), h * 0.95, (t, a) => { const x = Math.cos(a) * t * 3.2, y = Math.sin(a) * t * 3.2, f = Math.sin(x * 2.6 + 2.4 * noise(x + o, y, 1) * 2) * Math.sin(y * 2.6 + 2.4 * noise(x, y + o, 4) * 2), k = Math.min(1, Math.abs(f) * 2.6); return [-h * 0.62 * t ** 2.6 + k * h * 0.07, low.clone().lerp(ridge, k)]; }, 26, 64);
  },
  leather(b, r, h, c) {
    const base = C(c), o = r.of(0, 6);
    b.tube([V(0, -h * 0.05, 0), V(h * 0.04, h * 0.3, 0), V(0, h * 0.6, 0)], [h * 0.2, h * 0.15, h * 0.26], [base, base, base].map(q => q.clone().multiplyScalar(0.8)), [0, h * 0.01, h * 0.02], 14, false);
    const top = (t, a) => h * (0.62 + 0.1 * t * (1 - t) * 4 - 0.16 * t * t + 0.09 * t * t * Math.sin(a * 5 + o));
    b.dish(V(0, 0, 0), h * 0.62, (t, a) => [top(t, a), base], 8, 34, h * 0.03);
    for (let i = 0; i < 150; i++) { const t = Math.sqrt((i + 0.5) / 150) * 0.97, a = i * 2.39996, at = V(Math.cos(a) * t * h * 0.62, top(t, a), Math.sin(a) * t * h * 0.62), l = h * 0.09; b.tube([at, at.clone().add(V(Math.cos(a) * t * l * 0.5, l, Math.sin(a) * t * l * 0.5))], [h * 0.008, h * 0.011], [base, base.clone().lerp(C('#fff'), 0.45)], [h * 0.03, h * 0.055], 4); }
  },
  buttons(b, r, h, c, heart = '#ff9a3c') {
    const rim = C(c), mid = C(heart);
    for (let i = 0; i < 24; i++) { const a = i * 2.39996, t = Math.sqrt((i + 0.4) / 24), at = V(Math.cos(a) * t * h, h * 0.28 * (1 - t * t) + 0.3, Math.sin(a) * t * h), s = h * r.of(0.15, 0.2); b.tube([at.clone().setY(at.y - s), at], [s * 0.4, s * 0.5], [rim, rim].map(q => q.clone().multiplyScalar(0.5)), [0, 0], 6, false); b.dish(at, s, (k, w) => [s * (0.25 * k * k + (k > 0.9 ? 0.12 * Math.sin(w * 9) : 0)), k < 0.35 ? mid : k < 0.6 ? rim.clone().multiplyScalar(0.45) : rim], 5, 18, 0.05); }
  },
  fan(b, r, h, c) {
    const base = C(c), arm = (from, a, len, rad, left) => { const end = from.clone().add(V(Math.sin(a) * len, Math.cos(a) * len, r.of(-0.05, 0.05) * len)), s = v => Math.max(0, v.y / h) ** 2 * h * 0.07; b.tube([from, end], [rad, rad * 0.8], [base, left ? base : base.clone().lerp(C('#fff'), 0.4)], [s(from), s(end)], 5); if (left) for (const k of left > 3 ? [-0.5, 0.45, 0] : [-0.36, 0.38]) arm(end, a * 0.85 + k + r.of(-0.12, 0.12), len * r.of(0.72, 0.9), rad * 0.8, left - 1); };
    arm(V(0, -0.4, 0), r.of(-0.1, 0.1), h * 0.24, h * 0.022, 5);
  },
};
grow.anemone = (b, r, h) => grow.torch(b, r, h, '#a9784c', '#d26bd6', 130, 0.8);

// ---- plants

const blade = (b, at, a, h, w, lean, c0, c1, k = 6) => { const across = V(Math.cos(a), 0, Math.sin(a)), way = V(-Math.sin(a), 0, Math.cos(a)), t = Array.from({ length: k }, (_, i) => i / (k - 1)); b.strip(t.map(s => at.clone().add(V(0, h * s * (1 - 0.18 * lean * s), 0)).addScaledVector(way, h * lean * s * s)), across, t.map(s => w * (0.55 + 1.2 * s - 1.7 * s ** 3)), t.map(s => c0.clone().lerp(c1, s)), t.map(s => s * s * h * 0.055)); };
const leaf = (b, at, way, l, w, c, sway) => { const across = way.clone().cross(UP); if (across.lengthSq() < 1e-4) across.set(1, 0, 0); across.normalize(); b.strip([0, 0.35, 0.72, 1].map(t => at.clone().addScaledVector(way, l * t).add(V(0, -l * 0.22 * t * t, 0))), across, [0.12, 1, 0.8, 0.05].map(v => v * w), [0.75, 1, 1.05, 1.1].map(k => c.clone().multiplyScalar(k)), [sway, sway, sway * 1.1, sway * 1.25]); };
const plants = {
  ribbon(b, r, h) { for (let i = 0; i < 26; i++) blade(b, V(r.of(-1, 1) * h * 0.16, -0.5, r.of(-1, 1) * h * 0.1), r.of(0, 6.3), h * r.of(0.6, 1), 0.55, r.of(0.05, 0.35), C('#2f6b2a'), C('#8ccf52'), 9); },
  stems(b, r, h, c = '#7dbb45', top = c) {
    for (let i = 0; i < 13; i++) {
      const x = r.of(-1, 1) * h * 0.22, z = r.of(-1, 1) * h * 0.15, l = h * r.of(0.72, 1), n = Math.max(5, Math.round(l / 1.35)), lean = V(r.of(-0.1, 0.1), 1, r.of(-0.1, 0.1)), sway = t => t * t * h * 0.045;
      b.tube([0, 0.5, 1].map(t => V(x, 0, z).addScaledVector(lean, l * t)), [0.13, 0.12, 0.08], [0, 0, 0].map(() => C('#7d8a4a')), [0, sway(0.5), sway(1)], 4);
      for (let j = 1; j <= n; j++) { const t = j / n, at = V(x, 0, z).addScaledVector(lean, l * t), col = C(c).lerp(C(top), t ** 1.5).multiplyScalar(0.55 + 0.6 * t); for (let k = 0; k < 4; k++) { const a = j * 0.8 + k * Math.PI / 2; leaf(b, at, V(Math.cos(a), 0.35 + 0.5 * (t > 0.93), Math.sin(a)).normalize(), 2.5 * (1.05 - 0.35 * t), 0.62, col, sway(t)); } }
    }
  },
  crypt(b, r, h, c = '#4f7a34') { for (let i = 0; i < 20; i++) { const a = i * 2.39996, t = Math.sqrt(i / 20), way = V(Math.cos(a) * (0.25 + t), 1.15 - 0.55 * t, Math.sin(a) * (0.25 + t)).normalize(), l = h * r.of(0.45, 0.6), at = way.clone().multiplyScalar(l * 0.75), col = C(c).lerp(C('#8a5a34'), r() * 0.5); b.tube([V(0, 0, 0), at], [0.12, 0.09], [col, col], [0, h * 0.03], 4, false); leaf(b, at, way.clone().add(V(0, -0.35, 0)).normalize(), l, h * 0.075, col, h * 0.03); } },
  anubias(b, r, h) { for (let i = 0; i < 13; i++) { const a = i * 2.39996, t = 0.3 + 0.7 * Math.sqrt(i / 13), way = V(Math.cos(a) * t, 0.85, Math.sin(a) * t).normalize(), at = way.clone().multiplyScalar(h * r.of(0.35, 0.55)), col = C('#2e6b33').lerp(C('#5da24a'), r() * 0.6); b.tube([V(0, 0, 0), at], [0.14, 0.1], [col, col], [0, 0.1], 4, false); leaf(b, at, V(Math.cos(a), 0.25, Math.sin(a)).normalize(), h * 0.6, h * 0.19, col, 0.12); } },
  moss(b, r, h) { for (let i = 0; i < 90; i++) { const v = V(r.of(-1, 1), r.of(-0.2, 0.8), r.of(-1, 1)).normalize(); leaf(b, v.clone().multiplyScalar(h * 0.15), v, h * r.of(0.4, 0.75), h * 0.05, C('#3c7a2c').lerp(C('#79b84a'), r()), 0.1); } },
};
function tuft() { const b = new Body(), r = dice(5); for (let i = 0; i < 6; i++) blade(b, V(r.of(-0.5, 0.5), -0.2, r.of(-0.5, 0.5)), i * 1.1, r.of(1.4, 2.4), 0.16, r.of(0.1, 0.5), C('#3f8a2c'), C('#a4dc5c'), 4); return b.geometry(); }

// ---- fish: a body of rings, fins of strips, colours painted on; one long, its nose at +x

const mix = (a, b, t) => C(a).lerp(C(b), Math.max(0, Math.min(1, t)));
// high, wide: of the length; paint(t from the nose 0 to the tail's root 1, v from belly -1 to back 1); fin: colour of the fins
const KINDS = {
  clown: { cm: 7, high: 0.42, wide: 0.19, fin: '#f27a1a', edge: '#111', tail: 0.2, fork: 0, paint: (t, v) => { const w = (a, k) => Math.abs(t - a - 0.02 * v) < k, k = (a, q) => Math.abs(t - a - 0.02 * v) < q + 0.022; return w(0.27, 0.05) || w(0.58, 0.055) || w(0.93, 0.03) ? C('#fdfaf2') : k(0.27, 0.05) || k(0.58, 0.055) || k(0.93, 0.03) ? C('#15110f') : mix('#f58a1f', '#e2570c', v); } },
  chromis: { cm: 6, high: 0.4, wide: 0.15, fin: '#9fe0c8', edge: '#d8fff0', tail: 0.27, fork: 0.6, paint: (t, v) => mix('#d7f5e6', '#3fb89a', v * 0.5 + 0.6) },
  anthias: { cm: 8, high: 0.36, wide: 0.15, fin: '#ff8fb0', edge: '#ffb84d', tail: 0.33, fork: 0.8, paint: (t, v) => mix('#ffd3a1', '#ff6f5e', v * 0.6 + 0.5) },
  yellowtang: { cm: 14, high: 0.62, wide: 0.13, fin: '#ffd21a', edge: '#ffe768', tail: 0.18, fork: 0.15, sail: 1.7, paint: (t, v) => t > 0.95 ? C('#fff6cf') : mix('#ffdf2a', '#f5bd06', v) },
  bluetang: { cm: 16, high: 0.5, wide: 0.13, fin: '#1746d1', edge: '#0b1240', tail: 0.2, fork: 0.1, tailfin: '#ffd21a', paint: (t, v) => { const s = Math.abs(v - 0.45 + 1.1 * Math.max(0, t - 0.55) - 0.6 * Math.max(0, 0.35 - t)); return t > 0.94 ? C('#ffd21a') : t > 0.2 && s < 0.2 && !(t > 0.4 && t < 0.62 && s < 0.02) ? C('#0a1034') : mix('#2f6bf0', '#1740cf', v); } },
  neon: { cm: 3.6, high: 0.27, wide: 0.12, fin: '#c9d8d0', edge: '#dfe', tail: 0.22, fork: 0.5, paint: (t, v) => Math.abs(v - 0.28) < 0.26 ? C('#19c8ff') : v < 0 && t > 0.45 ? C('#e3231b') : v > 0.5 ? C('#4d5f3a') : C('#dfe3d6') },
  angel: { cm: 11, high: 0.6, wide: 0.12, fin: '#cfccbd', edge: '#77746a', tail: 0.26, fork: 0.35, sail: 4.6, swept: true, paint: (t, v) => [0.17, 0.48, 0.8].some(a => Math.abs(t - a + 0.03 * v) < 0.045) ? C('#17171a') : mix('#f4f1e4', '#b9b7a4', v) },
  rainbow: { cm: 8, high: 0.42, wide: 0.15, fin: '#ff9b3d', edge: '#ffd08a', tail: 0.22, fork: 0.4, paint: (t, v) => mix('#3c8fd0', '#ff8a2b', (t - 0.42) * 3.2).lerp(C('#fff'), Math.max(0, -v) * 0.25) },
  cory: { cm: 5, high: 0.36, wide: 0.22, fin: '#cbb890', edge: '#8a7a5a', tail: 0.2, fork: 0.5, low: true, paint: (t, v) => v < -0.35 ? C('#e6d8b8') : noise(t * 16, v * 6, 2) > 0.56 ? C('#4b4335') : C('#a8977a') },
  goby: { cm: 6, high: 0.2, wide: 0.15, fin: '#f0e6c8', edge: '#d86a2a', tail: 0.2, fork: 0, low: true, paint: (t, v) => Math.abs((t * 6) % 1 - 0.5) < 0.18 ? C('#d8652a') : C('#f4ead0') },
};
function fish(k) {
  const b = new Body(), n = 44, m = 18, L = 1 - k.tail, nose = 0.5, x = t => nose - t * L, H = t => k.high * 0.5 * Math.max(0.16 * t, Math.sin(Math.PI * Math.min(1, t ** 0.72)) ** 0.85) + 0.004, W = t => k.wide * 0.5 * Math.sin(Math.PI * Math.min(1, 0.02 + t ** 0.6 * 0.97)) ** 0.8 + 0.003, rings = [];
  for (let i = 0; i <= n; i++) { const t = i / n; rings.push(Array.from({ length: m }, (_, j) => { const a = 2 * Math.PI * j / m, v = Math.sin(a); return b.point(V(x(t), v * H(t) - 0.012, Math.cos(a) * W(t)), k.paint(t, v)); })); }
  for (let i = 1; i <= n; i++) for (let j = 0; j < m; j++) { const a = rings[i - 1][j], c = rings[i - 1][(j + 1) % m], e = rings[i][j], f = rings[i][(j + 1) % m]; b.tri(a, c, e); b.tri(c, f, e); }
  const fin = C(k.fin), edge = C(k.edge), sail = k.sail || 1, sheet = (from, to, colours = [fin, edge]) => { const q = from.map((p, i) => [b.point(p, colours[0]), b.point(p.clone().lerp(to[i], 0.82), colours[0]), b.point(to[i], colours[1])]); for (let i = 1; i < q.length; i++) for (const j of [0, 1]) { b.tri(q[i - 1][j], q[i][j], q[i - 1][j + 1]); b.tri(q[i][j], q[i][j + 1], q[i - 1][j + 1]); } };
  const along = (a, c, s, tall) => { const t = Array.from({ length: 9 }, (_, i) => a + (c - a) * i / 8); sheet(t.map(q => V(x(q), s * H(q) * 0.93 - 0.012, 0)), t.map((q, i) => k.swept ? V(x(q) - tall * 0.5 * (i / 8) ** 1.6, s * (H(q) + tall * (i / 8) ** 1.25) - 0.012, 0) : V(x(q) - tall * 0.55 * (i / 8), s * (H(q) + tall * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * (i / 8)) ** 0.8) * (0.55 + 0.45 * i / 8)) - 0.012, 0))); };
  along(k.swept ? 0.36 : 0.24, k.swept ? 0.8 : 0.93, 1, 0.1 * sail); along(k.swept ? 0.5 : 0.55, k.swept ? 0.82 : 0.93, -1, 0.09 * sail);
  if (k.swept) for (const s of [-1, 1]) sheet([0, 1, 2, 3, 4].map(i => V(0.12 - 0.05 * i, -0.24 - 0.09 * i, s * 0.012 * i)), [0, 1, 2, 3, 4].map(i => V(0.105 - 0.05 * i, -0.24 - 0.09 * i, s * 0.012 * i)));
  { const u = Array.from({ length: 9 }, (_, i) => i / 4 - 1), tail = C(k.tailfin || k.fin); sheet(u.map(q => V(x(0.985), q * H(1) - 0.012, 0)), u.map(q => V(x(1) - k.tail * (1 - k.fork * (1 - Math.abs(q)) * 0.75) + k.tail * 0.12 * (1 - k.fork) * q * q, q * k.high * (0.3 + 0.18 * k.fork) - 0.012, 0)), [tail, k.tailfin ? tail : edge]); }
  for (const s of [-1, 1]) { const at = V(x(0.3), -0.05 * k.high, s * W(0.3) * 0.95); sheet([0, 1, 2, 3].map(i => at.clone().add(V(0, (i - 1.5) * 0.012, 0))), [0, 1, 2, 3].map(i => at.clone().add(V(-0.12, (i - 1.8) * 0.032, s * 0.07)))); const e = V(x(0.115), H(0.115) * 0.28, s * W(0.115) * 0.82), r = 0.022 + 0.012 * (1 - k.high); b.ball(e, r, C('#f3efe0'), 0, 1, 10); b.ball(e.clone().add(V(0.003, 0, s * r * 0.42)), r * 0.72, C('#050506'), 0, 1, 10); }
  const g = b.geometry(); g.deleteAttribute('sway'); return g;
}

// ---- a whole tank of them. space: { inside(x, z), edge(x, z), box: { x0, x1, z0, z1 }, floor (y of the ground), area cm² }

export function populate(preset, space) {
  const reef = preset.startsWith('reef'), group = new THREE.Group(), r = dice(reef ? 11 : 23), { box, floor } = space, w = box.x1 - box.x0, dep = box.z1 - box.z0, water = -floor, hills = [], rocks = [], u = Math.min(1.25, Math.max(0.42, Math.min(water / 45, dep / 42, w / 60)));
  const put = (body, how, o = {}) => { const m = new THREE.Mesh(body.geometry(), stuff({ side: THREE.DoubleSide, ...o }, how)); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  const height = (x, z) => hills.reduce((h, q) => { const d2 = (x - q.x) ** 2 + (z - q.z) ** 2; return d2 < q.r * q.r ? Math.max(h, q.y + Math.sqrt(q.r * q.r - d2) * q.tall) : h; }, floor);
  // the wanted place, or the nearest one that has room
  const fit = (x, z, m) => { for (let s = 0; s <= 1; s += 0.08) { const X = x + (space.mid[0] - x) * s, Z = z + (space.mid[1] - z) * s; if (space.inside(X, Z) && space.edge(X, Z) >= m) return [X, Z]; } return null; };
  const pile = (x, z, R, n, top) => { for (let i = 0; i < n; i++) { const low = i < n * 0.6, a = i * 2.4 + r(), rad = R * r.of(0.34, 0.52) * (low ? 1 : 0.8), q = fit(x + Math.cos(a) * R * (low ? 0.62 : 0.25), z + Math.sin(a) * R * (low ? 0.4 : 0.18), rad * 0.95); if (!q) continue; const y = low ? floor + rad * 0.32 : Math.min(top - rad * 0.8, height(...q) + rad * 0.32), tall = r.of(0.72, 0.95), s = stone(rad, i + x, reef, tall); s.position.set(q[0], y, q[1]); s.rotation.y = r.of(0, 6); s.castShadow = s.receiveShadow = true; s.updateMatrixWorld(); group.add(s); rocks.push(s); hills.push({ x: q[0], z: q[1], y, r: rad * 0.95, tall }); } };
  const at = (tx, tz) => [box.x0 + w * tx, box.z0 + dep * tz], plan = (x, z, y, body, how, o) => { tuck(body, x, z); const m = put(body, how, o); m.position.set(x, y, z); return m; };
  // leaves that would stick out through the glass bend in along it
  function tuck(b, x, z) { for (let i = 0; i < b.p.length; i += 3) for (let k = 0; k < 12 && !(space.inside(x + b.p[i], z + b.p[i + 2]) && space.edge(x + b.p[i], z + b.p[i + 2]) > 0.5); k++) { b.p[i] *= 0.85; b.p[i + 2] *= 0.85; } }
  const ray = new THREE.Raycaster(), down = V(0, -1, 0), drop = (x, z) => { ray.set(V(x, 0, z), down); return ray.intersectObjects(rocks, false)[0]; };

  if (reef) {
    const R = Math.min(w * 0.24, dep * 0.46, 34), islands = w > 1.5 * dep ? [[0.27, 0.42, 1], [0.76, 0.4, 0.72]] : [[0.5, 0.42, 1.05]]; if (w > 150) islands.push([0.52, 0.32, 0.6]);
    for (const [x, z, s] of islands) pile(...at(x, z), R * s, Math.round(9 * s) + 2, floor + water * (0.36 + 0.24 * s));
    const glow = { sps: ['#58d68a', '#7a6cf0', '#e36bb4', '#3aa7e8', '#f0c04a', '#5ee0c8'], other: ['#4bd38c', '#e8703a', '#c65be0', '#38c2d0', '#e8406a', '#a6e04a'] };
    const menu = { 'reef-sps': ['staghorn', 'staghorn', 'plate', 'staghorn', 'brain', 'staghorn', 'plate', 'torch', 'buttons'], 'reef-lps': ['torch', 'brain', 'torch', 'plate', 'buttons', 'staghorn', 'brain', 'torch', 'leather'], 'reef-soft': ['leather', 'buttons', 'fan', 'leather', 'torch', 'buttons', 'fan', 'leather', 'brain'] }[preset];
    const spots = [], want = Math.min(34, Math.round(10 + space.area / 260));
    for (let i = 0; i < 900 && spots.length < want; i++) { const q = r.pick(rocks); if (!q) break; const x = q.position.x + r.of(-1, 1) * 9 * u * 2, z = q.position.z + r.of(-0.7, 1.1) * 9 * u * 1.7; if (!space.inside(x, z) || space.edge(x, z) < 3 * u + 1) continue; const h = drop(x, z); if (!h || h.face.normal.clone().transformDirection(h.object.matrixWorld).y < 0.25 || spots.some(s => s.p.distanceTo(h.point) < 6.2 * u)) continue; spots.push({ p: h.point, n: h.face.normal.clone().transformDirection(h.object.matrixWorld) }); }
    spots.sort((a, b) => b.p.y - a.p.y);
    spots.forEach((s, i) => { const kind = menu[i % menu.length], b = new Body(), size = { staghorn: 9, plate: 6.5, torch: 7.5, brain: 4.6, leather: 9, buttons: 3.6, fan: 13 }[kind] * u * r.of(0.8, 1.2), room = Math.max(3, -s.p.y - 3); grow[kind](b, r, Math.min(size, room * 0.8), r.pick(kind === 'leather' ? ['#c9a877', '#b7a06a', '#d6b98f'] : kind === 'fan' ? ['#9a4fc8', '#d65a8a', '#e0a13a'] : kind === 'staghorn' || kind === 'plate' ? glow.sps : glow.other), ...(kind === 'torch' ? [r.pick(['#e6ffb0', '#8affd0', '#ffd07a', '#f0b0ff'])] : [])); const m = put(b, { sway: ['torch', 'leather', 'fan', 'buttons'].includes(kind), glow: kind === 'leather' ? 0.12 : 0.3 }, { roughness: 0.55 }); m.position.copy(s.p).addScaledVector(s.n, -0.25); m.quaternion.setFromUnitVectors(UP, s.n.clone().lerp(UP, 0.6).normalize()); m.rotateY(kind === 'fan' ? r.of(-0.5, 0.5) : r.of(0, 6)); });
    const nest = fit(...at(0.5, 0.72), 7 * u); if (nest && w > 45) { const b = new Body(); grow.anemone(b, r, 9 * u); plan(nest[0], nest[1], height(...nest), b, { sway: true, glow: 0.2 }); space.nest = V(nest[0], height(...nest) + 11 * u, nest[1]); }
    // a sea star and a few snails on the sand
    const star = fit(...at(0.62, 0.86), 4); if (star) { const b = new Body(), c = C('#d3502c'); for (let i = 0; i < 5; i++) { const a = i * 1.2566, d = V(Math.cos(a), 0, Math.sin(a)); b.tube([0, 0.5, 1].map(t => d.clone().multiplyScalar(3.2 * u * t).add(V(0, 0.5, 0))), [0.8 * u, 0.62 * u, 0.25 * u], [c, c, c], [0, 0, 0], 7); } plan(star[0], star[1], floor, b, {}); }
    for (let i = 0; i < 5; i++) { const q = fit(...at(r(), r.of(0.6, 0.95)), 2); if (!q) continue; const b = new Body(), c = C(r.pick(['#6d5a48', '#a08a6c', '#3d3632'])); b.tube([0, 1, 2, 3, 4].map(t => V(Math.sin(t * 1.4) * 0.35, 0.25 + t * 0.32, Math.cos(t * 1.4) * 0.35)), [0.75, 0.62, 0.46, 0.28, 0.1], [0, 1, 2, 3, 4].map(t => c.clone().multiplyScalar(1 + 0.15 * (t % 2))), [0, 0, 0, 0, 0], 9); plan(q[0], q[1], floor, b, {}); }
  } else {
    const rich = preset === 'planted-high', bare = preset === 'fish-only', R = Math.min(w * 0.2, dep * 0.36, 26);
    pile(...at(0.33, 0.5), R, bare ? 7 : 5, floor + water * 0.5); if (w > 1.3 * dep) pile(...at(0.8, 0.62), R * 0.6, 3, floor + water * 0.3);
    const root = fit(...at(0.36, 0.45), 5), b = new Body(), limbs = [];
    if (root) { for (const [x, y, z] of w > dep ? [[1, 0.42, 0.12], [-0.5, 0.9, 0.05], [0.55, 1, -0.25]] : [[0.4, 1, 0.1], [-0.5, 0.9, 0.1]]) limbs.push(wood(b, r, V(root[0], floor + 1, root[1]), V(x, y, z), Math.min(w * 0.42, water * 0.72), 2.3 * u)); for (let i = 0; i < b.p.length; i += 3) { const q = fit(b.p[i], b.p[i + 2], 1); if (q) { b.p[i] = q[0]; b.p[i + 2] = q[1]; } b.p[i + 1] = Math.min(-2, b.p[i + 1]); } put(b, {}, { roughness: 0.9 }); }
    const on = limbs.flatMap(l => l.filter((_, i) => i > 1)), sit = (kind, n, h) => { for (let i = 0; i < n && on.length; i++) { const p = r.pick(on), g = new Body(), q = fit(p.x, p.z, 2); if (!q || p.y > -4) continue; plants[kind](g, r, h * r.of(0.8, 1.2)); plan(q[0], q[1], p.y + 1, g, { sway: true }); } };
    sit('anubias', bare ? 3 : 5, 7 * u); if (!bare) sit('moss', 7, 4 * u);
    const bed = (kind, tx, tz, h, ...c) => { const q = fit(...at(tx, tz), 2.5); if (!q || height(...q) > floor + 3) return; const g = new Body(); plants[kind](g, r, h, ...c); plan(q[0], q[1], floor, g, { sway: true }); };
    const n = Math.max(3, Math.round(w / (bare ? 26 : 9)));
    for (let i = 0; i < n; i++) { const x = (i + 0.5) / n; if (rich) bed('stems', x, 0.1 + 0.08 * r(), water * r.of(0.5, 0.82), ...r.pick([['#7dbb45'], ['#8fc24a', '#d8553c'], ['#a5543a', '#e0483f'], ['#5fa83c', '#b8dc5a']])); else bed('ribbon', x, 0.08 + 0.1 * r(), water * r.of(0.7, 0.96)); if (rich && i % 2) bed('stems', x, 0.28, water * r.of(0.3, 0.42), ...r.pick([['#c2503c', '#f06a50'], ['#86bf48']])); }
    if (!bare) for (let i = 0; i < Math.round(w / 9); i++) bed('crypt', r(), r.of(0.4, 0.85), r.of(6, 11) * u, r.pick(['#4f7a34', '#5d8a3a', '#7a5a36']));
    if (!bare) { // the carpet
      const many = Math.min(rich ? 2600 : 420, Math.round(space.area * (rich ? 0.62 : 0.09))), g = tuft(), m = new THREE.InstancedMesh(g, stuff({ side: THREE.DoubleSide }, { sway: true }), many), o = new THREE.Object3D(), tone = C('#fff'); let k = 0;
      for (let i = 0; i < many * 3 && k < many; i++) { const [x, z] = at(r(), r.of(0.3, 1)); if (!space.inside(x, z) || space.edge(x, z) < 1 || height(x, z) > floor + 0.5) continue; o.position.set(x, floor, z); o.rotation.y = r.of(0, 6.3); o.scale.setScalar(r.of(0.7, 1.25) * (0.7 + 0.4 * u)); o.updateMatrix(); m.setMatrixAt(k, o.matrix); m.setColorAt(k++, tone.setScalar(r.of(0.75, 1.1))); }
      m.count = k; m.receiveShadow = true; group.add(m);
    }
  }

  // ---- who swims there
  const big = w * dep * water / 1000, school = Math.max(5, Math.min(26, Math.round(big / (reef ? 26 : 9)))), list = reef ? [['clown', 2, 'nest'], [preset === 'reef-soft' ? 'anthias' : 'chromis', Math.min(12, school)], ['goby', big > 60 ? 1 : 0, 'low'], ...(big > 200 ? [['yellowtang', 1], ['anthias', Math.min(7, school >> 1)]] : []), ...(big > 330 ? [['bluetang', 1]] : [])]
    : preset === 'fish-only' ? [['rainbow', Math.min(11, school)], ['cory', Math.min(6, 2 + big / 60 | 0), 'low'], ...(big > 120 && water > 35 ? [['angel', 3]] : [])] : [['neon', school], ['cory', big > 40 ? Math.min(6, 2 + big / 60 | 0) : 0, 'low'], ...(big > 160 && water > 38 ? [['angel', 2]] : [])];
  const shoals = [];
  for (const [name, count, where] of list) {
    if (!count) continue;
    const k = KINDS[name], cm = k.cm * (big < 60 ? 0.8 : 1), g = fish(k), m = new THREE.InstancedMesh(g, stuff({ side: THREE.DoubleSide, roughness: 0.32, metalness: 0.08 }, { swim: true, glow: reef ? 0.05 : name === 'neon' ? 0.1 : 0 }), count), beat = new Float32Array(count * 2), ways = [], lowest = (x, z) => height(x, z) + cm * (k.low ? 0.24 : 0.7) + (k.low ? 0 : 2), highest = -cm * 0.55 - 2;
    for (let i = 0; i < count; i++) { beat[2 * i] = r.of(0, 6.3); beat[2 * i + 1] = r.of(6, 9) * Math.min(1.8, 7 / cm + 0.4); }
    g.setAttribute('beat', new THREE.InstancedBufferAttribute(beat, 2)); m.castShadow = true; m.frustumCulled = false; group.add(m);
    for (let i = 0; i < 800 && ways.length < 8; i++) { let x, z; if (where === 'nest' && space.nest) { x = space.nest.x + r.of(-9, 9) * u; z = space.nest.z + r.of(-5, 6) * u; } else [x, z] = at(r(), r.of(0.3, 0.95)); if (!space.inside(x, z) || space.edge(x, z) < Math.max(3, cm * 0.6)) continue; const lo = lowest(x, z), y = where === 'low' ? lo : where === 'nest' && space.nest ? Math.max(lo, space.nest.y + r.of(0, 6)) : r.of(Math.min(lo, highest), highest); if (y > highest + 0.1 || y < lo - 0.1 && where !== 'low') continue; ways.push(V(x, y, z)); }
    if (ways.length < 3) { group.remove(m); continue; }
    // round the tank and back, not across it at every turn
    if (where !== 'nest') ways.sort((a, b2) => Math.atan2(a.z - space.mid[1], a.x - space.mid[0]) - Math.atan2(b2.z - space.mid[1], b2.x - space.mid[0]));
    const path = new THREE.CatmullRomCurve3(ways, true, 'centripetal'), long = path.getLength(), one = ['yellowtang', 'bluetang', 'angel', 'goby', 'clown', 'cory'].includes(name);
    shoals.push({ m, path, cm, count, lowest, highest, low: k.low, pace: (where === 'nest' ? 2.2 : k.low ? 1.6 : 3.2 + 0.16 * cm) / long, slots: Array.from({ length: count }, (_, i) => one ? { lag: i / count + r.of(0, 0.05), x: 0, y: r.of(-1, 1) * 2, z: r.of(-1, 1) * 2 } : { lag: r.of(0, 0.11), x: 0, y: r.of(-1, 1) * Math.min(7, water * 0.12), z: r.of(-1, 1) * Math.min(6, dep * 0.13) }), size: Array.from({ length: count }, () => r.of(0.86, 1.12)) });
  }
  const o = new THREE.Object3D(), a = V(), c = V(), side = V();
  function swim(t) {
    for (const s of shoals) {
      s.slots.forEach((q, i) => {
        const f = ((t * s.pace + q.lag + 0.012 * Math.sin(t * 0.37 + i * 2)) % 1 + 1) % 1; s.path.getPoint(f, a); s.path.getPoint((f + 0.012) % 1, c); c.sub(a); c.y *= 0.45; if (c.lengthSq() < 1e-9) c.set(1, 0, 0); c.normalize(); side.set(-c.z, 0, c.x);
        const y = a.y + q.y + (s.low ? 0 : 0.7 * Math.sin(t * 0.8 + i)); let k = 1; for (; k > 0.05; k -= 0.25) { const x = a.x + side.x * q.z * k, z = a.z + side.z * q.z * k; if (space.inside(x, z) && space.edge(x, z) > s.cm * 0.45) break; }
        a.addScaledVector(side, q.z * Math.max(0, k)); a.y = s.low ? s.lowest(a.x, a.z) : Math.max(Math.min(s.lowest(a.x, a.z), s.highest), Math.min(s.highest, y));
        o.position.copy(a); o.rotation.set(0, Math.atan2(-c.z, c.x), Math.asin(Math.max(-0.5, Math.min(0.5, c.y))), 'YXZ'); o.scale.setScalar(s.cm * s.size[i]); o.updateMatrix(); s.m.setMatrixAt(i, o.matrix);
      });
      s.m.instanceMatrix.needsUpdate = true;
    }
  }
  swim(0);
  return { group, swim, count: shoals.reduce((s, q) => s + q.count, 0) };
}
