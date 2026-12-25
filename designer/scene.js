// SPDX-License-Identifier: Apache-2.0
// The finished lamp over the tank it was made for, in a room: drawn from the design's own measures. The light's colour, its
// strength by the hour and what the water leaves of it come from engine.js; stones, plants and animals from life.js.
// Lengths in cm; x to the right, y up from the water's surface, z towards the viewer.
import * as THREE from 'three';
import { OrbitControls } from './viewer/vendor/OrbitControls.js';
import { RoomEnvironment } from './viewer/vendor/RoomEnvironment.js';
import * as E from './engine.js';
import { place } from './camera.js';
import { DEPTH, FAN, STACK } from './housing.js';
import { CAUSTIC, noise, populate, soak, wet } from './life.js';
import { inset } from './panels.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), WALL = 1;          // cm of glass

// ---- surfaces, drawn on small canvases

function painted(w, h, f, more = {}) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'), d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, a, b] = f(x, y), i = 4 * (y * w + x); d.data[i] = r; d.data[i + 1] = a; d.data[i + 2] = b; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8; if (!more.plain) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Long grain with rings and pores; light and dark as [r, g, b]
const grain = (light, dark, rings, seed) => (x, y) => { const wave = noise(x / 170, y / 46, seed) * 9 + noise(x / 60, y / 17, seed + 3) * 1.6, ring = 0.5 + 0.5 * Math.sin((y / 9 + wave) * rings), pore = noise(x / 26, y * 0.9, seed + 7) > 0.74 ? 0.35 : 0, k = Math.min(1, ring ** 2 * 0.55 + pore + noise(x / 9, y / 1.4, seed + 5) * 0.22); return light.map((v, i) => v + (dark[i] - v) * k); };
const brushed = (x, y) => { const v = 200 + 34 * (noise(x / 40, y * 0.8, 2) - 0.5) + 16 * (noise(x / 5, y * 1.7, 5) - 0.5); return [v, v, v]; };
let kit = null;
function stuffs() {
  if (kit) return kit;
  const oak = painted(1024, 128, grain([205, 164, 112], [141, 97, 55], 1.15, 4)), walnut = painted(512, 256, grain([112, 80, 56], [62, 41, 28], 0.8, 9)), birch = painted(512, 256, grain([226, 200, 158], [196, 160, 112], 0.5, 14)), steel = painted(256, 256, brushed), sand = painted(256, 256, (x, y) => { const v = 205 + 60 * (noise(x / 1.6, y / 1.6, 1) - 0.5) + 30 * (noise(x / 24, y / 24, 3) - 0.5); return [v, v * 0.95, v * 0.86]; }), soil = painted(256, 256, (x, y) => { const v = 66 + 62 * (noise(x / 3.1, y / 3.1, 1) - 0.5) + 24 * (noise(x / 30, y / 30, 3) - 0.5); return [v * 1.08, v * 0.9, v * 0.74]; });
  const S = o => new THREE.MeshStandardMaterial(o);
  return kit = {
    oak: S({ map: oak, bumpMap: oak, bumpScale: 0.6, roughness: 0.62 }), aluminium: S({ map: steel, color: '#d6d8da', metalness: 0.9, roughness: 0.36 }), plywood: S({ map: birch, roughness: 0.6 }), ply: S({ map: painted(8, 64, (x, y) => (y / 8 | 0) % 2 ? [176, 138, 94] : [222, 194, 150]), roughness: 0.8 }), lid: S({ map: steel, color: '#b9bdc1', metalness: 0.85, roughness: 0.42 }),
    walnut: S({ map: walnut, roughness: 0.55 }), dark: S({ color: '#1b1b1d', roughness: 0.55 }), black: S({ color: '#0d0d0f', roughness: 0.8 }), blade: S({ color: '#3a3b3f', roughness: 0.5, side: THREE.DoubleSide }), screw: S({ color: '#c8cbd0', metalness: 1, roughness: 0.3 }), fr4: S({ color: '#0f5a34', roughness: 0.45 }), white: S({ color: '#efece2', roughness: 0.6 }), rubber: S({ color: '#222', roughness: 0.9 }),
    wall: S({ color: '#cdbf9f', roughness: 0.95 }), floor: S({ map: walnut, color: '#a58d72', roughness: 0.7 }), sand: S({ map: sand, bumpMap: sand, bumpScale: 1.4, roughness: 1 }), soil: S({ map: soil, bumpMap: soil, bumpScale: 2, roughness: 1 }), stone: S({ color: '#a7a196', roughness: 0.8 }),
  };
}
// The housing's surfaces by the names in housing.js, each made when it is first asked for
const TONES = { white: [[232, 220, 198], [196, 174, 140]], dark: [[122, 84, 56], [62, 40, 26]], black: [[56, 51, 47], [24, 21, 20]] };
const COATS = { silver: ['#e2e4e6', 0.4, 0.4], black: ['#2b2c30', 0.7, 0.42], bronze: ['#a27a57', 0.4, 0.4], white: ['#efece3', 0, 0.5] };
function coated(kind, id) {
  const K = stuffs(), name = `${kind} ${id}`; if (K[name]) return K[name];
  if (kind === 'oak') { if (!TONES[id]) return K.oak; const map = painted(1024, 128, grain(...TONES[id], 1.15, 4)); return K[name] = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, roughness: 0.62 }); }
  const [color, metalness, roughness] = COATS[id]; return K[name] = new THREE.MeshStandardMaterial({ map: id === 'white' ? null : K.aluminium.map, color, metalness, roughness });
}
const shared = m => Object.values(kit || {}).includes(m);

// An upright or lying plate from an outline [x, y] in plan; y0 its lower face. Texture 1:1 by size
function slab(line, y0, h, mat, { holes = [], grain: g = 40, bevel = 0 } = {}) {
  const s = new THREE.Shape(line.map(q => new THREE.Vector2(q[0], q[1]))); for (const [x, y, r] of holes) { const p = new THREE.Path(); p.absarc(x, y, r, 0, 7, false); s.holes.push(p); }
  const geo = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 36 }); geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + bevel, 0);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / g, uv.getY(i) / (g / 2)); return Object.assign(new THREE.Mesh(geo, mat), { castShadow: true, receiveShadow: true });
}
// One side of a frame, mitred: a, b outer corners, c, e inner ones, the grain along it
function rail(a, b, c, e, y0, h, mat, k) {
  if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0) [a, b, c, e] = [b, a, e, c];
  const p = [], uv = [], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], along = q => ((q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1]) / 84 + k * 0.37;
  const quad = (w, x, y, z, v0, v1) => { for (const [q, h1, v] of [[w, 0, v0], [x, 0, v0], [y, 1, v1], [w, 0, v0], [y, 1, v1], [z, 1, v1]]) { p.push(q[0], q[2] ?? y0 + h1 * h, -q[1]); uv.push(along(q), v + k * 0.21); } }, top = q => [...q, y0 + h], low = q => [...q, y0];
  quad(a, b, b, a, 0, h / 10); quad(c, e, e, c, 0, h / 10); quad(top(a), top(b), top(c), top(e), 0, 0.2); quad(low(e), low(c), low(b), low(a), 0, 0.2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return Object.assign(new THREE.Mesh(g, mat), { castShadow: true, receiveShadow: true });
}
const bar = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; };
const pin = (r, h, mat, x, y, z, k = 20) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, k), mat); m.position.set(x, y, z); m.castShadow = true; return m; };

// ---- the picture

export function start(canvas, trouble) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); trouble?.('The picture of the finished lamp stopped: this device ran out of room for it.'); });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 4, 3000), pm = new THREE.PMREMGenerator(gl); scene.background = new THREE.Color('#b9a985'); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  const hand = new OrbitControls(cam, canvas); Object.assign(hand, { enableDamping: true, dampingFactor: 0.08, minPolarAngle: 0.25, maxPolarAngle: 1.62, enablePan: false, zoomSpeed: 0.6 });
  hand.addEventListener('start', () => { idle = false; }); let idle = true;
  const sky = new THREE.HemisphereLight('#fff3dd', '#6b5a44', 0.55), sun = new THREE.DirectionalLight('#ffe7c4', 0.9); sun.castShadow = false; scene.add(sky, sun, sun.target);
  let world = null, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, seen = false, open = 0, wish = 0, near = false, dirty = true, fresh = 4, dpr = Math.min(2, devicePixelRatio || 1), slow = 0;

  // The old materials go only when the new ones have been drawn: the shaders they share then need no making again, which is what takes time
  const old = [];
  function clear() { if (!world) return; scene.remove(world.all); world.all.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.isLight) o.shadow?.dispose?.(); for (const m of [o.material].flat()) if (m && !shared(m)) old.push(m); }); world = null; }

  function build(d) {
    clear(); const K = stuffs(), all = new THREE.Group(), o = d.tank.outline, b = E.bounds(o), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, P = q => [q[0] - cx, q[1] - cy], line = o.map(P), w = b.x1 - b.x0, dep = b.y1 - b.y0, H = d.tank.water, h = d.house, rim = h ? d.housing.rim : 3, L = d.lamp.height;
    const inn = inset(line, 0.02), reef = d.preset.startsWith('reef'), ground = Math.min(5, H * 0.1), floor = -H + ground, span = Math.max(w, dep);
    // the room and the cabinet
    const base = -H - WALL - 3, tall = 72, back = -dep / 2 - 9;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1600, 700), K.wall); wall.position.set(0, base - tall + 350, back); wall.receiveShadow = true; all.add(wall);
    const ground0 = new THREE.Mesh(new THREE.PlaneGeometry(1600, 900), K.floor); ground0.rotation.x = -Math.PI / 2; ground0.position.set(0, base - tall, back + 450); ground0.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 12 : 9); }); ground0.receiveShadow = true; all.add(ground0);
    const wide = inset(line, -2.5); all.add(slab(wide, base, 3, K.walnut, { grain: 70, bevel: 0.25 }), slab(inset(line, 0.5), base - tall + 6, tall - 6, K.white), slab(inset(line, 4), base - tall, 6, K.dark));
    const doors = Math.max(1, Math.round(w / 45)); if (d.tank.shape === 'rect' && !d.tank_own) for (let i = 1; i < doors; i++) all.add(bar(0.35, tall - 7, 0.2, K.dark, -w / 2 + w * i / doors, base - tall / 2 + 3, dep / 2 - 0.45));
    // glass, sand, water
    const glass = new THREE.MeshPhysicalMaterial({ color: '#dff3ee', transparent: true, opacity: 0.1, roughness: 0.03, metalness: 0, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false }), edge = new THREE.MeshStandardMaterial({ color: '#7fc0ad', roughness: 0.2, transparent: true, opacity: 0.75, emissive: '#1d4a40', emissiveIntensity: 0.35 }), out = inset(line, -WALL);
    line.forEach((a, i) => { const j = (i + 1) % line.length, c = line[j], g = new THREE.BufferGeometry(), q = [out[i], out[j]], y0 = -H - WALL, y1 = rim, v = [...[q[0], y0], ...[q[1], y0], ...[q[1], y1], ...[q[0], y1]]; g.setAttribute('position', new THREE.Float32BufferAttribute([v[0], v[2], v[4], v[0], v[4], v[6]].flatMap((r, n) => [r[0], [y0, y0, y1, y0, y1, y1][n], -r[1]]), 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, glass); m.renderOrder = 6; all.add(m); const top = rail(out[i], out[j], c, a, rim - 0.3, 0.3, edge, 0); top.castShadow = false; top.renderOrder = 7; all.add(top); const z = line.at(i - 1), bend = Math.abs(Math.sin(Math.atan2(c[1] - a[1], c[0] - a[0]) - Math.atan2(a[1] - z[1], a[0] - z[0]))); if (bend > 0.45) { const post = bar(0.35, H + rim + WALL, 0.35, edge, (out[i][0] + a[0]) / 2, (rim - H - WALL) / 2, -(out[i][1] + a[1]) / 2); post.castShadow = false; post.renderOrder = 7; all.add(post); } });
    // the sides seen from within: the glass there mirrors the water, and the back has a dark sheet, as most tanks do.
    // Each shows only to one who looks through the tank at it
    const behind = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color() }, uH: { value: H }, a: { value: new THREE.Color(reef ? '#0b3f86' : '#24443c') }, b: { value: new THREE.Color(reef ? '#020a1c' : '#060d0b') } }, vertexShader: 'varying float y; void main() { y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying float y; uniform float uH; uniform vec3 uC, a, b; void main() { gl_FragColor = vec4(mix(a, b, smoothstep(0., 1., clamp(-y / uH, 0., 1.))) * (.06 + .8 * uC), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }), wayRound = Math.sign(line.reduce((s, a, i) => { const c = line[(i + 1) % line.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0));
    const veils = [];
    line.forEach((a, i) => { const c = line[(i + 1) % line.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); const g = new THREE.BufferGeometry(), far = -wayRound * (c[0] - a[0]) / l > 0.45, p = (far ? out : inn)[i], q = (far ? out : inn)[(i + 1) % line.length], y0 = -H, k = 0, rim = far ? h ? d.housing.rim : 3 : 0; g.setAttribute('position', new THREE.Float32BufferAttribute([p[0], y0, -p[1] - k, q[0], y0, -q[1] - k, q[0], rim, -q[1] - k, p[0], y0, -p[1] - k, q[0], rim, -q[1] - k, p[0], rim, -p[1] - k], 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, behind); m.userData.out = V(wayRound * (c[1] - a[1]) / l, 0, wayRound * (c[0] - a[0]) / l); m.position.copy(m.userData.out).multiplyScalar(0.02); m.userData.at = V((a[0] + c[0]) / 2, 0, -(a[1] + c[1]) / 2); all.add(m); veils.push(m); });
    const bed = slab(inn, -H, ground, soak(reef ? K.sand.clone() : K.soil.clone()), { grain: 22 }); all.add(bed);
    // the light in the water, by depth: what is left at the bottom, as a share
    const space = { inside: (x, z) => E.inside(line, x, -z), edge: (x, z) => E.toEdge(line, x, -z), box: { x0: -w / 2, x1: w / 2, z0: -dep / 2, z1: dep / 2 }, floor, area: E.area(o), mid: [0, 0] };
    if (!space.inside(0, 0)) { let best = null; for (let x = -w / 2; x < w / 2; x += w / 30) for (let z = -dep / 2; z < dep / 2; z += dep / 30) if (space.inside(x, z) && (!best || space.edge(x, z) > best.e)) best = { e: space.edge(x, z), m: [x, z] }; if (best) space.mid = best.m; }
    const life = populate(d.preset, space); all.add(life.group);
    const surface = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(inn.map(q => new THREE.Vector2(...q)))), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: wet.t, uC: { value: new THREE.Color() }, uRoom: { value: 1 } },
      vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform float uT, uRoom; uniform vec3 uC; varying vec3 w; ${CAUSTIC}
        float hill(vec2 p) { p += 2.2 * sin(p.yx * .19 + vec2(uT * .5, uT * .37)); return sin(p.x * .31 + uT * 1.3 + 1.7 * sin(p.y * .17)) + .8 * sin(p.y * .39 - uT * 1.1 + 1.9 * sin(p.x * .13)) + .4 * sin(p.x * .71 - p.y * .58 + uT * 1.9); }
        void main() { vec2 p = w.xz; float e = .4, a = hill(p); vec3 n = normalize(vec3(a - hill(p + vec2(e, 0.)), 9., a - hill(p + vec2(0., e)))), v = normalize(cameraPosition - w); float below = step(v.y, 0.), f = .03 + .97 * pow(1. - abs(dot(n, v)), 5.); vec3 r = reflect(-v, n);
          float lamp = pow(max(0., r.y), 14.); vec3 c = uC * (.1 + 1.3 * lamp * (.35 + net(p * 1.4, uT * 1.1))) + vec3(.62, .56, .45) * uRoom * f; gl_FragColor = vec4(c, clamp(.1 + f * .8 + lamp * .25, 0., .85) * mix(1., .8, below)); 
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); surface.rotation.x = -Math.PI / 2; surface.renderOrder = 4; all.add(surface);
    // light seen in the water itself: upright sheets with rays, clipped to the tank's shape
    const shaft = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: wet.t, uC: { value: new THREE.Color() }, uH: { value: H }, uLow: wet.low, uK: { value: 0.1 } },
      vertexShader: 'varying vec3 w; varying vec3 nn; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; nn = normal; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `uniform float uT, uH, uK; uniform vec3 uC, uLow; varying vec3 w; varying vec3 nn; void main() { float d = clamp(-w.y / uH, 0., 1.), s = w.x * nn.z + w.z * nn.x + w.y * .12; float ray = sin(s * .23 + uT * .21) * sin(s * .57 - uT * .33 + w.z) + .6 * sin(s * 1.1 + uT * .5 + w.z * 2.); float face = abs(dot(normalize(cameraPosition - w), nn)); gl_FragColor = vec4(uC * pow(uLow, vec3(d)) * uK * (.62 + .5 * smoothstep(-.2, 1.3, ray)) * (1. - .45 * d) * smoothstep(0., .1, d) * face * face, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const sheets = (n, wayX) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, fixed = wayX ? -dep / 2 + dep * t : -w / 2 + w * t, long = wayX ? w : dep, runs = []; let from = null; for (let s = 0; s <= 60; s++) { const q = -long / 2 + long * s / 60, on = s > 0 && s < 60 && (wayX ? space.inside(q, fixed) : space.inside(fixed, q)); if (on && from === null) from = q - long / 60; if (!on && from !== null) { runs.push([from, q]); from = null; } } for (const [a, c] of runs) { const m = new THREE.Mesh(new THREE.PlaneGeometry(c - a, H - ground), shaft); m.position.set(wayX ? (a + c) / 2 : fixed, (floor) / 2, wayX ? fixed : (a + c) / 2); if (!wayX) m.rotation.y = Math.PI / 2; m.geometry.computeVertexNormals(); if (!wayX) m.geometry.attributes.normal.array.forEach((v, j, A) => { A[j] = j % 3 === 0 ? 1 : 0; }); m.renderOrder = 3; all.add(m); } } };
    sheets(7, true); sheets(5, false);

    // the camera at the end glass: a box, its hook over the rim, the lens and two infrared LEDs to the glass, the lead down to the floor
    if (d.camera === 'side') {
      const c = place(line), g = new THREE.Group(), y = -H * 0.45, gap = WALL + 0.1; g.name = 'camera'; g.position.set(c.at[0], 0, -c.at[1]); g.rotation.y = Math.atan2(c.out[0], -c.out[1]);
      g.add(bar(4.2, 7.5, 2.6, K.black, 0, y, gap + 1.7), bar(1.6, rim + 0.3 - y, 0.25, K.aluminium, 0, (rim + 0.3 + y) / 2, gap + 0.15), bar(1.6, 0.25, gap + 1.4, K.aluminium, 0, rim + 0.35, (gap - 0.8) / 2), bar(1.6, 2.2, 0.25, K.aluminium, 0, rim - 0.7, -0.95));
      const eye = pin(0.9, 0.5, K.screw, 0, y + 1.6, gap + 0.2, 24); eye.rotation.x = Math.PI / 2; g.add(eye); for (const x of [-1.2, 1.2]) { const e = pin(0.28, 0.4, K.dark, x, y - 1.6, gap + 0.25, 12); e.rotation.x = Math.PI / 2; g.add(e); }
      const lead = pin(0.18, y - 3.7 - (base - tall), K.black, 0, (y - 3.7 + base - tall) / 2, gap + 2.6, 8); g.add(lead); all.add(g);
    }

    // the lamp. Its LEDs' faces are at y = L
    const lamp = new THREE.Group(), lidPart = new THREE.Group(), boards = new THREE.Group(), low = new THREE.Group(), spin = []; lamp.add(lidPart, boards, low); all.add(lamp);
    const lidY = L + DEPTH / 10, lit = [];
    if (h) {
      const f = h.frame, fm = coated(f.kind, h.finish.id), lm = h.lid.kind === 'plywood' ? null : coated('lid', h.lidFinish.id), legm = lm || (f.kind === 'aluminium' ? fm : K.aluminium), y0 = lidY - f.high / 10; h.sides.forEach((s, i) => { const n = h.sides.length; lamp.add(rail(P(s.from), P(s.to), P(h.inner[(i + 1) % n]), P(h.inner[i]), y0, f.high / 10, fm, i)); });
      const lt = h.lid.thick / 10; lidPart.add(slab(h.outer.map(P), lidY, lt, lm || [K.plywood, K.ply], { holes: h.fans.map(q => [...P(q), FAN.hole / 20]), grain: 90, bevel: lt * 0.15 }));
      for (const q of h.screws) { const [x, y] = P(q); lidPart.add(pin(0.3, 0.12, K.screw, x, lidY + lt + 0.04, -y, 14)); }
      for (const q of h.fans) {
        const [x, y] = P(q), g = new THREE.Group(), s = FAN.size / 10; g.position.set(x, lidY, -y);
        const shell = new THREE.Shape([[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]].map(v => new THREE.Vector2(...v))), hole = new THREE.Path(); hole.absarc(0, 0, FAN.hole / 20, 0, 7); shell.holes.push(hole); const box = new THREE.Mesh(new THREE.ExtrudeGeometry(shell, { depth: FAN.thick / 10, bevelEnabled: false, curveSegments: 32 }), K.dark); box.rotation.x = -Math.PI / 2; box.position.y = -FAN.thick / 10; g.add(box);
        const rotor = new THREE.Group(); rotor.add(pin(1.5, 1.9, K.black, 0, 0, 0, 26)); for (let i = 0; i < 9; i++) { const a = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 1.9, 4, 1), K.blade); a.geometry.translate(2.5, 0, 0); const A = new THREE.Group(); a.rotation.x = -0.95; A.add(a); A.rotation.y = i * 2 * Math.PI / 9; rotor.add(A); } rotor.position.y = -1.2; g.add(rotor); spin.push(rotor);
        for (const r of [0.9, 1.75, 2.6, 3.45, 4.05]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 6, 44), K.screw); t.rotation.x = Math.PI / 2; t.position.y = lt + 0.12; t.castShadow = true; g.add(t); } for (const a of [0.785, 2.356]) { const c = bar(8.6, 0.12, 0.16, K.screw, 0, lt + 0.2, 0); c.rotation.y = a; g.add(c); }
        for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.add(pin(0.32, 0.16, K.screw, i * FAN.pitch / 20, lt + 0.08, j * FAN.pitch / 20, 14)); lidPart.add(g);
      }
      const clear = new THREE.MeshPhysicalMaterial({ color: '#f4fbff', transparent: true, opacity: 0.16, roughness: 0.06, depthWrite: false, side: THREE.DoubleSide }), sh = slab(h.shield.map(P), L - (STACK.light + STACK.shield) / 10, STACK.shield / 10, clear); sh.castShadow = false; sh.renderOrder = 5; low.add(sh);
      for (const q of h.held) {
        const [x, y] = P(q.at), z = -y, ox = q.out[0], oz = -q.out[1], turn = Math.atan2(ox, oz);
        if (h.legs) { const g = new THREE.Group(), top = y0 + 6, end = rim - 4; g.position.set(x, 0, z); g.rotation.y = turn; g.add(bar(3, top - end, 0.3, legm, 0, (top + end) / 2, 0.16), bar(3, 0.2, 2, legm, 0, rim + 0.35, -0.9), bar(3, 0.25, 1.6, K.rubber, 0, rim + 0.12, -0.7)); for (const v of [y0 + 1.4, y0 + 4.4]) { const s = pin(0.35, 0.16, K.screw, 0, v, 0.38, 14); s.rotation.x = Math.PI / 2; g.add(s); } lamp.add(g); }
        else { const X = x - ox * (f.thick / 10 + 0.8), Z = z - oz * (f.thick / 10 + 0.8), wire = pin(0.09, 190, K.screw, X, lidY + 95, Z, 8); wire.castShadow = false; lamp.add(wire, pin(0.4, 1.4, K.screw, X, lidY + lt + 0.7, Z, 14)); }
      }
    } else for (const [x, y] of line.length === 4 ? inset(line, Math.min(w, dep) * 0.18) : [[-w / 4, 0], [w / 4, 0]]) { const wire = pin(0.08, 200, K.screw, x, L + 100.3, -y, 8); wire.castShadow = false; lamp.add(wire); }
    const plates = d.panels ? d.panels.list.map(p => p.line.map(P)) : d.tile ? d.clusters.map(([x, y]) => { const [X, Y] = P([x, y]), a = d.tile.half / 10, c = d.tile.tall / 10; return [[X - a, Y - c], [X + a, Y - c], [X + a, Y + c], [X - a, Y + c]]; }) : [inset(line, Math.min(5, 0.12 * Math.min(w, dep)))];
    for (const p of plates) { const m = slab(p, L + STACK.led / 10, STACK.board / 10, K.fr4); boards.add(m); }
    if (!d.panels) boards.add(slab(inset(line, 0.08 * Math.min(w, dep)), L + (STACK.led + STACK.board) / 10, 0.4, K.aluminium, { grain: 90 }));
    // driver modules, one a string, and the controller: seen when the lamp is taken apart
    if (d.panels) d.panels.list.forEach((p, i) => { const mine = d.strings.filter(s => s.clusters[0] === i + 1), q = E.bounds(p.line), W = q.x1 - q.x0, top = L + (STACK.led + STACK.board) / 10; mine.forEach((s, k) => { const n = Math.ceil(mine.length / 2), X = q.x0 + W * ((k % n) + 0.75) / (n + 0.5), Y = q.y0 + (q.y1 - q.y0) * (k < n ? 0.3 : 0.62); if (E.inside(p.line, X, Y)) boards.add(bar(3.2, 1.14, 2, K.black, X - cx, top + 0.57, cy - Y)); }); if (i === d.panels.master) { const X = (q.x0 + q.x1) / 2 - cx - 6, Z = cy - q.y1 + 1.8; if (E.inside(p.line, X + cx, cy - Z - 1)) boards.add(bar(2.1, 0.12, 5.1, K.fr4, X, top + 1.1, Z), bar(1, 0.25, 1, K.screw, X, top + 1.3, Z - 0.6)); } });
    // every LED: a lens and a spark of its own colour
    const n = d.leds.length, lens = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), n), halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; varying vec3 c; void main() { u = uv * 2. - 1.; c = instanceColor; vec4 p = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.); float down = smoothstep(.06, -.12, normalize((inverse(viewMatrix) * vec4(p.xyz, 0.)).xyz).y * -1.); p.xy += position.xy * 5. * down; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 u; varying vec3 c; void main() { float r = 1. - min(1., length(u)); gl_FragColor = vec4(c * r * r * r * 1.2, 1.); }' }), n), m4 = new THREE.Matrix4();
    halo.frustumCulled = lens.frustumCulled = false; halo.renderOrder = 8; d.leds.forEach((q, i) => { const [x, y] = P([q.x, q.y]); m4.makeTranslation(x, L + 0.05, -y); lens.setMatrixAt(i, m4); halo.setMatrixAt(i, m4); lens.setColorAt(i, new THREE.Color()); halo.setColorAt(i, new THREE.Color()); }); boards.add(lens, halo);
    // its light: a few spots stand for all the LEDs; the nearest to the middle throws the shadows
    const cols = Math.max(1, Math.min(4, Math.round(w / 45))), spots = []; for (let i = 0; i < cols; i++) { const x = -w / 2 + w * (i + 0.5) / cols, m = space.inside(x, 0) ? 0 : null; if (m === null && cols > 1) continue; const s = new THREE.SpotLight('#fff', 0, 0, Math.min(1.25, (d.lamp.beam / 2 + 22) * Math.PI / 180), 0.9, 0), X = m === null ? space.mid[0] : x, Z = m === null ? space.mid[1] : 0; s.position.set(X, L - 2.2, Z); s.target.position.set(X, -H, Z); all.add(s, s.target); spots.push(s); }
    const mainOnes = spots.slice().sort((a, c) => Math.abs(a.position.x) - Math.abs(c.position.x)).slice(0, 2); for (const s of mainOnes) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.camera.near = 1; s.shadow.camera.far = L + H + 20; s.shadow.bias = -0.0012; s.shadow.normalBias = 0.12; s.shadow.radius = 5; }
    const spill = new THREE.PointLight('#fff', 0, span * 4, 1.4); spill.position.set(0, L * 0.25, 0); all.add(spill);
    // the supply on the cabinet's edge side, and its lead from the back of the frame
    if (h) { const x = Math.min(w / 2 - 6, w * 0.22), z = -dep / 2, y = lidY - 3.35, side = w / 2 + 13, pts = [[x, y, z + 0.5], [x, y - 0.4, z - 3], [x + 2, y - 9, z - 5.5], [x + 3, -H * 0.6, z - 6], [side - 14, base - 14, z - 5], [side - 2, base - tall + 9, z + 2], [side, base - tall + 2, z + 9]].map(q => V(...q)), lead = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.32, 8), K.dark); lead.castShadow = true; all.add(lead, bar(6.4, 3.4, 14, K.dark, side, base - tall + 1.8, z + 16)); }

    scene.add(all);
    world = { all, d, lidPart, boards, low, spin, spots, spill, surface, shaft, behind, veils, lens, halo, life, bed, floor, H, L, w, dep, tall, base, rim, reef, high: L + 12, turning: 0 };
    wet.deep.value = H; sun.position.set(-span, span * 1.4 + 60, span * 1.6); sun.target.position.set(0, -H / 2, 0);
    frame(); dirty = true; fresh = 4;
  }
  // the tank fills the picture; from a little to the right and above, where frame, lid and water are all seen
  function frame() {
    if (near) {                                         // the lamp alone, a little from above: its frame, corners and lid
      const q = world, a = canvas.clientWidth / Math.max(1, canvas.clientHeight), k = Math.tan(cam.fov * Math.PI / 360), up = wish * lift(), far = Math.max((q.w * 0.9 + q.dep * 0.5) / 2 / k / a, (q.dep * 0.5 + 16 + up) / 2 / k) * 1.12 + q.dep * 0.5;
      hand.target.set(0, q.L + up / 2 - far * 0.05, 0); cam.position.copy(hand.target).add(V(0.5, 0.36, 0.8).normalize().multiplyScalar(far)); hand.minDistance = far * 0.25; hand.maxDistance = far * 3; cam.far = far * 6 + 900; cam.updateProjectionMatrix(); hand.update(); return;
    }
    const q = { ...world, high: world.high + wish * lift() }, a = canvas.clientWidth / Math.max(1, canvas.clientHeight), tall = q.H + q.high + 16, k = Math.tan(cam.fov * Math.PI / 360), far = Math.max(tall / 2 / k, (q.w * 0.98 + q.dep * 0.42) / 2 / k / a) + q.dep * 0.62;
    hand.target.set(0, (q.high - q.H) / 2 - 3, 0); cam.position.copy(hand.target).add(V(0.44, 0.2, 0.86).normalize().multiplyScalar(far)); hand.minDistance = far * 0.35; hand.maxDistance = far * 2; cam.far = far * 6 + 900; cam.updateProjectionMatrix(); hand.update();
  }
  const lift = () => Math.min(28, 14 + world.L * 0.7);
  // the hour's light: colour as an eye that has got used to it sees it, less blue than a meter would
  function light(levels) {
    if (!world) return; const d = world.d, all = d.channels.reduce((s, c) => s + d.counts[c] * d.on[c].photons, 0), now = d.channels.reduce((s, c) => s + d.counts[c] * d.on[c].photons * (levels[c] || 0) / 100, 0), most = d.channels.reduce((s, c) => s + d.counts[c] * d.on[c].photons * Math.min(100, d.peak[c]) / 100, 0) || all, k = Math.min(1, now / most) ** 0.6;
    const hue = depth => { const c = now > 0 ? E.rgb(E.spectrumAt(d, depth, levels)) : [0.3, 0.45, 1], m = Math.max(...c); return new THREE.Color(...c.map(v => (world.reef ? 0.42 : 0.5) + (world.reef ? 0.58 : 0.5) * v / m)); }, top = hue(0), low = hue(world.H), sum = c => c.r + c.g + c.b, fade = Math.max(0.35, Math.exp(-world.H / 130)), moon = 0.035;
    wet.low.value.setRGB(...['r', 'g', 'b'].map(x => Math.min(1, low[x] / top[x] * sum(top) / sum(low)) * fade)); const c = top.clone().multiplyScalar(k + (k < 0.02 ? moon : 0));
    for (const s of world.spots) { s.color.copy(top); s.intensity = 2.1 * (k || moon) / Math.sqrt(world.spots.length); } world.spill.color.copy(top); world.spill.intensity = 110 * k * Math.sqrt(world.w / 100); wet.air.value.copy(c).multiplyScalar(0.12); wet.net.value = k > 0 ? 1 : 0.4;
    wet.blue.value = Math.min(1, d.channels.reduce((s, x) => s + (['royal', 'violet', 'blue'].includes(x) ? d.counts[x] * (levels[x] || 0) / 100 : 0), 0) / Math.max(1, d.leds.length) * 2.2) * 0.55;
    world.shaft.uniforms.uC.value.copy(c); world.shaft.uniforms.uK.value = world.reef ? 0.02 : 0.013; world.behind.uniforms.uC.value.copy(c); world.surface.material.uniforms.uC.value.copy(c); d.leds.forEach((q, i) => { const v = (levels[q.channel] || 0) / 100, e = new THREE.Color(d.set[q.channel].colour); if (/white/i.test(d.set[q.channel].name)) e.set('#fff6e6'); world.lens.setColorAt(i, e.clone().lerp(new THREE.Color('#fff'), v * 0.6).multiplyScalar(0.25 + 2.4 * v ** 0.5)); world.halo.setColorAt(i, e.multiplyScalar(v ** 0.5)); }); world.lens.instanceColor.needsUpdate = world.halo.instanceColor.needsUpdate = true;
    // evening in the room when the lamp is low: the room's own light goes with the day
    const room = 0.28 + 0.6 * k; sky.intensity = 0.34 * room; sun.intensity = 0.62 * room; scene.environmentIntensity = 0.36 * room; world.surface.material.uniforms.uRoom.value = 0.3 * room; scene.background.set('#b9a985').multiplyScalar(room); world.bright = k; dirty = true;
  }
  // no graphics hardware at all: small and still from the start
  { const x = gl.getContext().getExtension('WEBGL_debug_renderer_info'); if (x && /swiftshader|llvmpipe|software|basic render/i.test(gl.getContext().getParameter(x.UNMASKED_RENDERER_WEBGL))) { calm = true; dpr = 0.5; } }
  let before = 0, clock = 0, drawn = 0, weak = 0;
  function draw(ms) {
    if (!seen || document.hidden || !world) { before = ms; return; }
    const real = (ms - before) / 1000, dt = Math.min(0.1, real); before = ms;
    // a device that cannot: a still picture, drawn when something in it changes, so that the rest of the page stays quick
    if (!calm && fresh-- <= 0) { weak = real > 0.12 ? weak + (real > 0.4 ? 3 : 1) : Math.max(0, weak - 1); if (weak >= 6) { weak = 0; if (dpr > 0.75 && real < 0.4) dpr = 0.75; else { dpr = Math.min(dpr, 0.75); calm = true; } } }
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const size = gl.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h || gl.getPixelRatio() !== dpr) { gl.setPixelRatio(dpr); gl.setSize(w, h, false); const ratio = cam.aspect; cam.aspect = w / h; cam.updateProjectionMatrix(); if (Math.abs(ratio - cam.aspect) > 0.01 && idle) frame(); dirty = true; }
    if (Math.abs(wish - open) > 0.001) { open += (wish - open) * Math.min(1, dt * 5); const q = world, s = lift(); q.lidPart.position.y = open * s; q.boards.position.y = open * s * 0.42; dirty = true; }
    if (calm && !dirty && !hand.update()) return; hand.update();
    if (!calm) { clock += dt; if (idle) { const a = Math.sin(clock * 0.13) * 0.0009; cam.position.sub(hand.target).applyAxisAngle(UP, a).add(hand.target); cam.lookAt(hand.target); } }
    wet.t.value = clock; world.life.swim(clock); const blow = world.d.watts.sink.fan || 0; for (const f of world.spin) f.rotation.y -= dt * 16 * blow * world.bright;
    for (const v of world.veils) v.visible = v.userData.out.dot(new THREE.Vector3().subVectors(cam.position, v.userData.at)) < 0;
    if (dirty || ++drawn % (slow ? 4 : 2) === 0) gl.shadowMap.needsUpdate = true;
    gl.render(scene, cam); dirty = false; for (const m of old.splice(0)) m.dispose();
    // a slow device gets fewer points before it gets fewer pictures
    if (dt > 0.036 && dt < 0.1) { if (++slow > 25 && dpr > 0.8) { dpr = Math.max(0.75, dpr * 0.8); slow = 1; } } else if (slow > 1) slow--;
  }
  gl.setAnimationLoop(draw); new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; dirty = true; }, { rootMargin: '80px' }).observe(canvas);
  return {
    show(d, levels) { build(d); light(levels); }, light, apart(on) { wish = on ? 1 : 0; if (idle && world) frame(); dirty = true; }, closer(on) { near = on; idle = true; if (world) frame(); dirty = true; }, get world() { return world; }, camera: cam, hand,
    async picture() { const was = [gl.getSize(new THREE.Vector2()), gl.getPixelRatio()], w = 2400, h = Math.round(w * canvas.clientHeight / canvas.clientWidth); gl.setPixelRatio(1); gl.setSize(w, h, false); gl.shadowMap.needsUpdate = true; gl.render(scene, cam); const b = await new Promise(r => canvas.toBlob(r, 'image/png')); gl.setPixelRatio(was[1]); gl.setSize(was[0].x, was[0].y, false); dirty = true; return b; },
    still(t) { calm = true; clock = t; dirty = true; },
  };
}
