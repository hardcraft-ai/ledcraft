// SPDX-License-Identifier: Apache-2.0
// A lamp of boards that cover the tank, none larger than a maker takes, joined by flat cables. The LEDs are spread one by
// one over all of it, so that each has copper of its own to cool on. Every board carries drivers for its own LEDs; one has
// the controller. Boards of the same outline are the same board. Lengths in cm, seen from above, as in engine.js.

export const CABLE = { pins: 16, vin: 4, amps: 3 };             // 1 A a wire, three quarters of it used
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
    if (!sound || !list.length) continue;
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

// The flat cable goes from board to board, row by row to and fro. Where it would carry too much, a board gets the supply's
// own wires, and the supply's four wires in the cable are cut between the groups. The first group's fed board has the
// controller; it is in the row at the back, its aerial over the edge.
export function chain(list, amps, single) {
  const rows = Math.max(...list.map(p => p.row)) + 1, order = [];
  for (let r = 0, way = 1; r < rows; r++) { const mine = list.map((p, i) => i).filter(i => list[i].row === r).sort((a, b) => way * (list[a].col - list[b].col)); if (mine.length) { order.push(...mine); way = -way; } }
  const back = order.filter(i => list[i].row === list[order[0]].row).length, sum = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += amps[order[i]]; return s; }, groups = [];
  for (let from = 0; from < order.length;) {
    let best = null;
    for (let feed = from; feed < (from ? order.length : back); feed++) {
      if (!single && feed > from && sum(from, feed) > CABLE.amps) break;
      let to = feed + 1; while (to < order.length && (single || sum(feed + 1, to + 1) <= CABLE.amps && sum(from, to + 1) <= 7.5)) to++;
      const worst = Math.max(sum(from, feed), sum(feed + 1, to));
      if (!best || to > best.to || to === best.to && worst < best.worst) best = { from, feed, to, worst };
    }
    groups.push({ boards: order.slice(from, best.to), feed: order[best.feed], amps: sum(from, best.to), worst: best.worst });
    from = best.to;
  }
  const of = i => groups.findIndex(g => g.boards.includes(i));
  return { order, groups, master: groups[0].feed, cables: order.slice(1).map((b, i) => ({ from: order[i], to: b, cut: of(order[i]) !== of(b) })) };
}
