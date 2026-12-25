// SPDX-License-Identifier: Apache-2.0
// A lamp of boards that cover the tank, none larger than a maker takes, that plug into each other. The LEDs are spread one by
// one over all of it, so that each has copper of its own to cool on. Every board carries drivers for its own LEDs; one has
// the controller. Boards of the same outline are the same board. Lengths in cm, seen from above, as in engine.js.

// The strips that join boards, 2 x 8 at 2.54 mm: four contacts for the supply, 1.5 A each, half of what such a contact is commonly rated at.
// cm: half its length, how deep plug and socket reach in from the board's edge
export const LINK = { pins: 16, vin: 4, amps: 6, half: 1.07, plug: 0.75, socket: 1.35 };
const cross = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const areaOf = p => Math.abs(cross(p));

// The outline moved inwards by m
export function inset(p, m) {
  const way = Math.sign(cross(p)), q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6; });
  const lines = q.map((a, i) => { const b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a: [a[0] - way * u[1] * m, a[1] + way * u[0] * m], u }; });
  return lines.map((l, i) => {
    const k = lines[(i + lines.length - 1) % lines.length], det = k.u[0] * l.u[1] - k.u[1] * l.u[0];
    if (Math.abs(det) < 1e-6) return l.a;
    const t = ((l.a[0] - k.a[0]) * l.u[1] - (l.a[1] - k.a[1]) * l.u[0]) / det;
    return [k.a[0] + k.u[0] * t, k.a[1] + k.u[1] * t];
  });
}
// The part of p in the box
function cut(p, [x0, y0, x1, y1]) {
  for (const [i, v, s] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    const out = [];
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length], da = s * (a[i] - v), db = s * (b[i] - v);
      if (da >= 0) out.push(a);
      if (da > 0 && db < 0 || da < 0 && db > 0) { const f = da / (da - db); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
    });
    p = out; if (p.length < 3) return [];
  }
  return p.filter((a, k) => { const b = p[(k + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.02; });
}
const size = p => { const x = p.map(q => q[0]), y = p.map(q => q[1]); return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }; };

// The boards' outlines, in rows from the back: { line, row, col } each
export function split(outline, most, inside) {
  const b = size(outline), w = b.x1 - b.x0, h = b.y1 - b.y0, tries = [];
  for (const [W, H] of [most, [most[1], most[0]]]) for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) tries.push([Math.ceil(w / W - 1e-9) + c, Math.ceil(h / H - 1e-9) + r]);
  let best = null;
  for (const [cols, rows] of tries) {
    const list = [], a = w / cols, e = h / rows, gap = cols * rows > 1 ? 0.05 : 0;       // half a millimetre off each side, so that boards that meet have room
    let sound = true;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const y1 = b.y1 - r * e, x0 = b.x0 + c * a, line = cut(outline, [x0 + gap, y1 - e + gap, x0 + a - gap, y1 - gap]);
      if (line.length < 3 || areaOf(line) < 1) continue;
      // two pieces hanging together by an edge that is not there: the middle of such an edge is outside
      if (line.some((p, i) => { const q = line[(i + 1) % line.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [(q[1] - p[1]) / l * 0.1, -(q[0] - p[0]) / l * 0.1]; return inside(outline, m[0] + n[0], m[1] + n[1]) === false && inside(outline, m[0] - n[0], m[1] - n[1]) === false; })) { sound = false; break; }
      const z = size(line); if (Math.min(z.x1 - z.x0, z.y1 - z.y0) < 5) { sound = false; break; }
      list.push({ line, row: r, col: c });
    }
    if (!sound || !list.length || !joined(list)) continue;
    const least = Math.min(...list.map(p => areaOf(p.line))), mean = list.reduce((s, p) => s + areaOf(p.line), 0) / list.length;
    const cost = list.length + (least < 0.3 * mean ? 0.9 : 0) + 0.02 * Math.abs(Math.log(a / e));
    if (!best || cost < best.cost - 1e-9) best = { cost, list };
  }
  if (!best) throw Error('The tank\'s shape does not divide into boards: choose small LED boards instead.');
  return best.list;
}

// n places spread evenly over a rectangle, in rows
export function lattice(w, h, n) {
  let rows = 1, off = Infinity; for (let r = 1; r <= n; r++) { const v = Math.abs(Math.log((w * r / n) / (h / r))); if (v < off) { off = v; rows = r; } }
  const out = [];
  for (let r = 0; r < rows; r++) { const k = Math.floor((r + 1) * n / rows) - Math.floor(r * n / rows); for (let i = 0; i < k; i++) out.push([(i + 0.5) * w / k, (r + 0.5) * h / rows]); }
  return out;
}
// Which colour goes where: LEDs of one colour as far from each other as they get, by changing places until nothing is won.
// wrap: the next board is the same again
export function colour(places, per, wrap) {
  const left = { ...per }, total = places.length, all = Object.keys(per), given = Object.fromEntries(all.map(k => [k, 0])), is = [];
  for (let i = 0; i < total; i++) { const k = all.filter(c => left[c] > 0).reduce((a, c) => !a || (given[c] + 0.5) / per[c] < (given[a] + 0.5) / per[a] ? c : a, null); is.push(k); left[k]--; given[k]++; }
  const near = (a, b) => { let x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1]); if (wrap) { x = Math.min(x, wrap[0] - x); y = Math.min(y, wrap[1] - y); } return 1 / Math.max(0.01, x * x + y * y); };
  const push = places.map(a => places.map(b => a === b ? 0 : near(a, b)));
  const pull = (i, k, not) => { let s = 0; for (let j = 0; j < total; j++) if (j !== i && j !== not && is[j] === k) s += push[i][j]; return s; };
  for (let round = 0, won = true; won && round < 12; round++) {
    won = false;
    for (let i = 0; i < total; i++) for (let j = i + 1; j < total; j++) if (is[i] !== is[j]) {
      const now = pull(i, is[i], j) + pull(j, is[j], i), then = pull(i, is[j], j) + pull(j, is[i], i);
      if (then < now - 1e-9) { [is[i], is[j]] = [is[j], is[i]]; won = true; }
    }
  }
  return is;
}

// Boards that lie side by side plug into each other: a pin strip bent to the side on one edge, a socket strip on the other, both on the
// upper face. The joints make a tree over all the boards, along the rows first and from row to row once. Boards of one
// outline have their strips at the same places, so that they stay the same board.
const EDGE = { right: [0, 1], left: [0, -1], back: [1, 1], front: [1, -1] };                       // the axis across the edge, and which end
const edgeOf = (line, side) => { const [i, s] = EDGE[side], v = s * Math.max(...line.map(q => s * q[i])), on = line.filter(q => Math.abs(q[i] - v) < 0.03).map(q => q[1 - i]); return { v, from: Math.min(...on), to: Math.max(...on) }; };
export function beside(list) {               // the pairs with an edge long enough in common: a's plug goes into b's socket
  const out = [], look = (a, b, side, other) => { const p = edgeOf(list[a].line, side), q = edgeOf(list[b].line, other); if (Math.min(p.to, q.to) - Math.max(p.from, q.from) >= 2 * LINK.half + 0.2) out.push({ a, b, side, other }); };
  list.forEach((p, a) => list.forEach((q, b) => { if (q.row === p.row && q.col === p.col + 1) look(a, b, 'right', 'left'); if (q.col === p.col && q.row === p.row + 1) look(a, b, 'front', 'back'); }));
  return out;
}
const knot = n => { const up = Array.from({ length: n }, (_, i) => i), top = i => up[i] === i ? i : (up[i] = top(up[i])); return { top, tie: (a, b) => { a = top(a); b = top(b); if (a === b) return false; up[a] = b; return true; } }; };
const joined = list => { const k = knot(list.length); let left = list.length - 1; for (const l of beside(list)) if (k.tie(l.a, l.b)) left--; return left === 0; };

// list: the boards with their type and place; types: their outlines and LEDs. amps: what each board takes. most: the whole
// lamp's supply comes in at one place (a round plug)
export function join(list, types, amps, single, inside) {
  // is there room for a strip at `off` along an edge of a board type: on the board, and clear of the LEDs below, as pins go through
  const free = (t, side, off) => {
    const [i, s] = EDGE[side], { v } = edgeOf(t.line, side), deep = (side === 'right' || side === 'front' ? LINK.plug : LINK.socket) + 0.1, at = (d, along) => { const q = []; q[i] = v - s * d; q[1 - i] = along; return q; };
    return [0.05, deep].every(d => [-1, -0.5, 0, 0.5, 1].every(k => { const q = at(d, off + k * LINK.half); return inside(t.line, q[0], q[1]); }))
      && t.leds.every(l => { const q = [l.x, l.y]; return Math.abs(q[1 - i] - off) > LINK.half + 0.42 || s * (v - q[i]) > deep + 0.42; });
  };
  const offs = (a, side) => { const e = edgeOf(types[list[a].type].line, side), out = [], mid = (e.from + e.to) / 2; for (let d = 0; d <= (e.to - e.from) / 2; d += 0.1) { out.push(mid + d); if (d) out.push(mid - d); } return out; };
  const shift = l => { const i = 1 - EDGE[l.side][0]; return list[l.a].at[i] - list[l.b].at[i]; };          // from a's measure along the edge to b's
  const fits = (l, off) => free(types[list[l.a].type], l.side, off) && free(types[list[l.b].type], l.other, off + shift(l));
  const cols = list.map(p => p.col), mid = (Math.min(...cols) + Math.max(...cols)) / 2, k = knot(list.length), tree = [];
  const found = beside(list).filter(l => offs(l.a, l.side).some(o => fits(l, o))).sort((p, q) => (p.side === 'front') - (q.side === 'front') || Math.abs(list[p.a].col - mid) - Math.abs(list[q.a].col - mid));
  for (const l of found) if (k.tie(l.a, l.b)) tree.push(l);
  const lost = () => Error('The boards have no room for the strips that join them: allow larger boards, or fewer LEDs.');
  if (tree.length < list.length - 1) throw lost();
  // strips of one type and edge share a place, and so do those they plug into
  const key = (i, side) => list[i].type + side, place = {}, left = [...tree];
  while (left.length) {
    const group = [left.shift()], known = { [key(group[0].a, group[0].side)]: 0 }; known[key(group[0].b, group[0].other)] = shift(group[0]);
    for (let more = true; more;) { more = false; for (const l of [...left]) { const a = key(l.a, l.side), b = key(l.b, l.other); if (!(a in known) && !(b in known)) continue; known[a] ??= known[b] - shift(l); known[b] ??= known[a] + shift(l); group.push(l); left.splice(left.indexOf(l), 1); more = true; } }
    if (group.some(l => Math.abs(known[key(l.a, l.side)] + shift(l) - known[key(l.b, l.other)]) > 0.005)) throw lost();
    const off = offs(group[0].a, group[0].side).find(o => group.every(l => fits(l, o + known[key(l.a, l.side)]))); if (off === undefined) throw lost();
    for (const n of Object.keys(known)) place[n] = off + known[n];
  }
  for (const [i, t] of types.entries()) t.joints = Object.keys(EDGE).filter(s => i + s in place).map(side => ({ side, off: place[i + side], plug: side === 'right' || side === 'front', on: t.boards.filter(b => tree.some(l => l.a === b && l.side === side || l.b === b && l.other === side)) }));
  // The current runs along the tree from the board that has the supply. Where a joint would carry too much, the part of the lamp
  // beyond it gets supply wires of its own, and the joint goes without its supply pins
  const next = list.map((_, i) => tree.filter(l => l.a === i || l.b === i).map(l => ({ l, to: l.a === i ? l.b : l.a })));
  const from = root => {
    const cut = new Set(), over = new Map(), order = [], feeds = [root];
    const flow = (i, up) => { order.push(i); const kids = next[i].filter(n => n.l !== up).map(n => ({ ...n, amps: flow(n.to, n.l) })); let sum = amps[i] + kids.reduce((s, n) => s + n.amps, 0); const most = up ? LINK.amps : 7.5;
      while (!single && sum > most && kids.length) { const big = kids.reduce((a, n) => n.amps > a.amps ? n : a); kids.splice(kids.indexOf(big), 1); cut.add(big.l); feeds.push(big.to); sum -= big.amps; }
      for (const n of kids) over.set(n.l, n.amps); return sum; };
    flow(root, null);
    const worst = Math.max(0, ...over.values()); return { root, cut, over, order, feeds, worst };
  };
  const first = Math.min(...list.map(p => p.row)), run = list.flatMap((p, i) => p.row === first ? [from(i)] : []).reduce((a, r) => r.feeds.length < a.feeds.length || r.feeds.length === a.feeds.length && r.worst < a.worst - 1e-9 ? r : a);
  const groups = run.feeds.map(feed => { const boards = [], walk = (i, up) => { boards.push(i); for (const n of next[i]) if (n.l !== up && !run.cut.has(n.l)) walk(n.to, n.l); }; walk(feed, null); return { feed, boards, amps: boards.reduce((s, i) => s + amps[i], 0), worst: Math.max(0, ...tree.filter(l => boards.includes(l.a) && !run.cut.has(l)).map(l => run.over.get(l))) }; });
  return { groups, master: run.root, links: tree.map(l => ({ from: l.a, to: l.b, side: l.side, cut: run.cut.has(l) })) };
}
