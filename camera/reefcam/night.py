# SPDX-License-Identifier: Apache-2.0
"""What to do with what is seen, and when to look. No hardware here: test/test_reefcam.py runs all of it."""
import math
import statistics
from collections import deque

WINDOW = 10.0                       # seconds counted together
SYNODIC = 29.530588853              # days from new moon to new moon, on average


def moon(unix):
    """(share of the disc that is lit, days since the last full moon). The mean moon: up to 14 hours off the real one."""
    new = (unix - 947_182_440) / 86400 / SYNODIC % 1            # a new moon: 2000-01-06 18:14 UTC
    return (1 - math.cos(2 * math.pi * new)) / 2, (new - 0.5) % 1 * SYNODIC


def minutes(text):
    h, m = text.split(':')
    if not (0 <= int(h) < 24 and 0 <= int(m) < 60):
        raise ValueError(f'time is "{text}": HH:MM')
    return int(h) * 60 + int(m)


def within(now, start, end):
    """Minutes of the day; the night goes past midnight."""
    return start <= now < end if start <= end else now >= start or now < end


def dark(levels, limit=5.0):
    """The lamp's levels in %, as `++lamp` tells them: moonlight is below the limit."""
    return bool(levels) and max(levels) < limit


class Watch:
    """Counts over windows of ten seconds. An event starts when many grains rise for `hold` windows, and ends after `quiet` seconds without."""

    def __init__(self, least=8, times=4, hold=3, quiet=60):
        self.least, self.times, self.hold, self.quiet = least, times, hold, quiet
        self.usual = {'up': deque(maxlen=180), 'moving': deque(maxlen=180)}         # half an hour
        self.reset()

    def reset(self):
        self.start, self.sum, self.run, self.last, self.event = None, None, {'spawning': 0, 'busy': 0}, None, None

    def limit(self, what, least):
        seen = self.usual[what]
        return max(least, self.times * statistics.median(seen) if len(seen) >= 6 else least)

    def add(self, seen, now):
        """seen: from Grains.see. Returns (window's counts or None, 'start' | 'raise' | 'end' | None)."""
        if self.start is None:
            self.start, self.sum = now, dict(rising=0, falling=0, across=0, fast=0, grains=0, blind=0, pictures=0)
        for k in ('rising', 'falling', 'across', 'fast'):
            self.sum[k] += seen[k]
        self.sum['grains'] = max(self.sum['grains'], seen['grains'])
        self.sum['blind'] += bool(seen['blind'])
        self.sum['pictures'] += 1
        if now - self.start < WINDOW:
            return None, None
        w, self.start = self.sum | {'t': now}, None
        up, moving = w['rising'], w['rising'] + w['falling'] + w['across']
        spawning = up >= self.limit('up', self.least) and up >= 2 * w['falling'] and up >= 0.5 * w['across']
        busy = moving >= self.limit('moving', 4 * self.least)
        self.run['spawning'] = self.run['spawning'] + 1 if spawning else 0
        self.run['busy'] = self.run['busy'] + 1 if spawning or busy else 0
        if not (spawning or busy):                              # an event does not become the usual
            self.usual['up'].append(up)
            self.usual['moving'].append(moving)
        kind = 'spawning' if self.run['spawning'] >= self.hold else 'busy' if self.run['busy'] >= self.hold else None
        w['kind'] = kind or ''
        if self.event is None:
            if not kind:
                return w, None
            self.event, self.last = {'kind': kind, 'since': now, 'peak': up}, now
            return w, 'start'
        self.event['peak'] = max(self.event['peak'], up)
        if spawning or busy:
            self.last = now
        if kind == 'spawning' and self.event['kind'] == 'busy':
            self.event['kind'] = kind
            return w, 'raise'
        if now - self.last >= self.quiet:
            return w, 'end'
        return w, None

    def over(self):
        e, self.event, self.last = self.event, None, None
        return e
