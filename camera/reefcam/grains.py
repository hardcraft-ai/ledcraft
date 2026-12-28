# SPDX-License-Identifier: Apache-2.0
"""Finds small round grains in grey pictures and follows them: do many of them rise, as bundles of coral eggs do?

A bundle is about 1 mm across and rises 5 to 10 mm a second in still water (README.md, "Where the figures come from").
How far a grain is from the lens is not known, so neither is its size in mm. But speed over its own size does not depend on
the distance: a bundle rises some 5 to 10 of its own diameters a second, an air bubble tens of them."""
import math
import numpy as np

SLOWEST, FASTEST = 1.5, 25.0        # diameters a second, upwards: slower is drifting dirt, faster a bubble
LONGEST = 40.0                      # farther than this many diameters a second a grain is not looked for
SMALLEST, LARGEST = 2, 400          # pixels: area of a grain
MOST = 700                          # grains looked at in one picture
SEEN = 5                            # pictures a grain must be followed in before it counts


def blobs(hits):
    """Joined areas of a map of true and false: rows of (x, y, area, width, height)."""
    width = hits.shape[1]
    at = np.flatnonzero(hits)
    if not at.size:
        return np.zeros((0, 5))
    cut = np.flatnonzero((np.diff(at) > 1) | (at[1:] % width == 0)) + 1
    first, last = at[np.r_[0, cut]], at[np.r_[cut - 1, at.size - 1]]
    rows, lefts, rights = (first // width).tolist(), (first % width).tolist(), (last % width).tolist()
    up = list(range(len(rows)))

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    start, above, here = 0, 0, 0
    for i, row in enumerate(rows):
        if row != rows[here]:
            start, above, here = (here, i, i) if row == rows[here] + 1 else (i, i, i)
        j = start
        while j < above and rights[j] < lefts[i] - 1:
            j += 1
        start = j
        while j < above and lefts[j] <= rights[i] + 1:
            up[root(j)] = root(i)
            j += 1
    group = np.array([root(i) for i in range(len(rows))])
    _, group = np.unique(group, return_inverse=True)
    n = int(group.max()) + 1
    y, a, b = np.array(rows), np.array(lefts), np.array(rights)
    length = b - a + 1
    area = np.bincount(group, length, n)
    x0, y0, x1, y1 = np.full(n, 1 << 30), np.full(n, 1 << 30), np.full(n, -1), np.full(n, -1)
    np.minimum.at(x0, group, a), np.minimum.at(y0, group, y), np.maximum.at(x1, group, b), np.maximum.at(y1, group, y)
    return np.stack([np.bincount(group, (a + b) / 2 * length, n) / area, np.bincount(group, y * length, n) / area,
                     area, x1 - x0 + 1, y1 - y0 + 1], 1)


class Grains:
    """Give it pictures in order; it tells the grains whose way is known, each once."""

    def __init__(self):
        self.still = None           # the picture without what moves
        self.rest = 0               # pictures left to wait after a change of light
        self.before = None          # (time, grains, their tracks)

    def see(self, picture, now):
        """picture: rows of 0..255; now: seconds. Returns {grains, rising, falling, across, fast, blind}."""
        out = dict(grains=0, rising=0, falling=0, across=0, fast=0, blind=False)
        if self.still is None or self.still.shape != picture.shape:
            self.still, self.rest, self.before = picture.astype(np.float32), 5, None
            self.d, self.a = np.empty_like(self.still), np.empty_like(self.still)       # used again for every picture: a Zero is slow
            return out | {'blind': True}
        d = np.subtract(picture, self.still, out=self.d, dtype=np.float32)
        sample = d[::7, ::7]
        middle = float(np.median(sample))
        noise = 1.48 * float(np.median(np.abs(sample - middle)))
        a = np.subtract(d, np.float32(middle), out=self.a)
        hits = np.abs(a, out=a) > np.float32(max(8.0, 6 * noise))
        changed = np.count_nonzero(hits) > 0.05 * hits.size     # a light went on, or the camera was touched
        d *= np.float32(0.5 if changed or self.rest else 0.04)
        self.still += d
        if changed:
            self.rest = 5
        if changed or self.rest:
            self.rest = max(0, self.rest - 1)
            self.before = None
            return out | {'blind': True}
        b = blobs(hits)
        large = b[b[:, 2] > LARGEST]
        wide = np.maximum(b[:, 3], b[:, 4])
        g = b[(b[:, 2] >= SMALLEST) & (b[:, 2] <= LARGEST) & (wide <= 2.5 * np.minimum(b[:, 3], b[:, 4]) + 1)
              & (b[:, 2] >= 0.4 * b[:, 3] * b[:, 4])]
        for x, y, _, w, h in large:                             # what comes off the outline of a fish is not a grain
            g = g[(np.abs(g[:, 0] - x) > 0.75 * w + 5) | (np.abs(g[:, 1] - y) > 0.75 * h + 5)]
        if len(g) > MOST:
            g = g[np.linspace(0, len(g) - 1, MOST).astype(int)]
        out['grains'] = len(g)
        size = np.sqrt(4 / math.pi * g[:, 2]) if len(g) else np.zeros(0)
        tracks = [None] * len(g)
        if self.before and len(g) and len(self.before[1]) and 0 < now - self.before[0] < 1:
            then, old, olds, paths = self.before
            dt = now - then
            # where each is expected: on its way so far
            guess = np.array([[o[0] + t['v'][0] * dt, o[1] + t['v'][1] * dt] for o, t in zip(old, paths)])
            far = np.hypot(g[:, None, 0] - guess[None, :, 0], g[:, None, 1] - guess[None, :, 1])
            both = np.sqrt(size[:, None] * olds[None, :])
            known = np.array([t['n'] > 2 for t in paths])
            reach = np.where(known, np.minimum(LONGEST * dt * both, 1.5 * both + 2), LONGEST * dt * both)
            ratio = size[:, None] / olds[None, :]
            far = np.where((far <= reach) & (ratio < 2.2) & (ratio > 1 / 2.2), far, np.inf)
            mine, theirs = far.argmin(1), far.argmin(0)
            for i, j in enumerate(mine):
                if theirs[j] == i and np.isfinite(far[i, j]):
                    t = paths[j]
                    long = now - t['t']
                    v = ((g[i, 0] - t['x']) / long, (g[i, 1] - t['y']) / long)
                    tracks[i] = t | {'n': t['n'] + 1, 'v': v, 'd': t['d'] + size[i]}
        for i, t in enumerate(tracks):
            if t is None:
                tracks[i] = dict(t=now, x=g[i, 0], y=g[i, 1], n=1, v=(0.0, 0.0), d=size[i], told=False)
            elif t['n'] >= SEEN and not t['told']:
                t['told'] = True
                across, upward = (s * t['n'] / t['d'] for s in (abs(t['v'][0]), -t['v'][1]))     # in its own diameters
                kind = ('fast' if max(across, abs(upward)) > FASTEST else 'across' if max(across, abs(upward)) < SLOWEST or across > abs(upward)
                        else 'rising' if upward > 0 else 'falling')
                out[kind] += 1
        self.before = (now, g, size, tracks)
        return out
