# SPDX-License-Identifier: Apache-2.0
"""The program: look, decide, keep, tell."""
import threading
import time
import traceback
import urllib.request
from . import cam, night
from .grains import Grains

LONGEST_CLIP = 600                  # seconds; a longer event goes on in the next clip
BETWEEN = 3600                      # seconds between messages


class Keeper:
    def __init__(self, store, camera, ask=cam.lamp, clock=time.time):
        self.store, self.camera, self.ask, self.clock = store, camera, ask, clock
        self.grains, self.watch = Grains(), night.Watch(store.set['least'])
        self.watching, self.told, self.clip, self.checked, self.light, self.last, self.now = False, -BETWEEN, None, -1e9, None, None, None
        self.day = time.strftime('%F', time.localtime(clock())) if self.passed() else None       # no picture for a time already gone by
        self.trouble = None

    def passed(self):
        t, at = time.localtime(self.clock()), self.store.set['picture']
        return bool(at) and t.tm_hour * 60 + t.tm_min >= night.minutes(at)

    def is_night(self):
        s, t = self.store.set, time.localtime(self.clock())
        self.light = self.ask(s['lamp']) if s['lamp'] else None
        if self.light and self.light.get('mode') != 'no clock' and self.light.get('levels'):
            return night.dark(self.light['levels'])
        return night.within(t.tm_hour * 60 + t.tm_min, *map(night.minutes, s['night']))

    def tell(self, text):
        n = self.store.set['notify']
        if not n or self.clock() - self.told < BETWEEN:
            return
        self.told = self.clock()

        def send():
            try:
                q = urllib.request.Request(n['url'], text.encode(), {'Title': 'Reef camera', 'Content-Type': 'text/plain; charset=utf-8'} | n.get('headers', {}))
                urllib.request.urlopen(q, timeout=15).close()
            except Exception as e:
                self.trouble, self.told = f'message not sent: {e}', -BETWEEN
        threading.Thread(target=send, daemon=True).start()

    def begin(self, kind):
        lit, days = night.moon(self.clock())
        name = time.strftime('%FT%H-%M-%S.mp4', time.localtime(self.clock()))
        self.clip = {'name': name, 'part': self.store.folder / 'clips' / (name[:-4] + '.part.mp4'), 'since': self.clock(), 'peak': 0,
                     'moon': round(lit, 2), 'days_after_full_moon': round(days, 1), 'kind': kind, 'temp_c': (self.light or {}).get('temp_c')}
        self.camera.keep(self.clip['part'])

    def finish(self):
        c, self.clip = self.clip, None
        if not c:
            return
        self.camera.enough()
        if c['part'].exists():
            c['part'].replace(self.store.folder / 'clips' / c['name'])
            self.store.annotate(c['name'], **{k: c[k] for k in ('kind', 'peak', 'moon', 'days_after_full_moon', 'temp_c')}, seconds=round(self.clock() - c['since']))
        self.store.room()

    def step(self):
        picture, at = self.camera.look()
        self.now = picture
        if self.clock() - self.checked >= 60:
            self.checked = self.clock()
            on = self.is_night()
            if on != self.watching:
                self.camera.night(on)           # off: the rest of the ring goes into an open clip
                self.finish()
                self.watching = on
                self.grains = Grains()
                self.watch = night.Watch(self.store.set['least'])
            day = time.strftime('%F', time.localtime(self.clock()))
            if not self.watching and self.passed() and self.day != day:
                self.day = day
                self.camera.picture(self.store.folder / 'pictures' / time.strftime('%FT%H-%M-%S.jpg', time.localtime(self.clock())))
        if not self.watching:
            return None
        self.watch.least = self.store.set['least']
        window, what = self.watch.add(self.grains.see(picture, at), at)
        if window:
            self.last = window | {'t': self.clock()}
            self.store.count(self.last)
        if what == 'start':
            self.begin(self.watch.event['kind'])
        if self.clip and self.watch.event:
            self.clip['kind'], self.clip['peak'] = self.watch.event['kind'], max(self.clip['peak'], self.watch.event['peak'])
        if what in ('start', 'raise') and self.watch.event['kind'] == 'spawning':
            lit, days = night.moon(self.clock())
            self.tell(f'Many small grains are rising in the tank: spawning? {self.last["rising"]} in ten seconds, {days:.0f} days after the full moon.')
        if what == 'end':
            self.watch.over()
            self.finish()
        elif self.clip and self.clock() - self.clip['since'] > LONGEST_CLIP:
            kind = self.clip['kind']
            self.finish()
            self.begin(kind)
        return what

    def run(self):
        """For ever. Trouble that stays ends the program: systemd starts it again."""
        bad = 0
        while bad < 10:
            try:
                self.step()
                bad = 0
            except Exception as e:
                traceback.print_exc()
                self.trouble, bad = f'{type(e).__name__}: {e}', bad + 1
                time.sleep(1)
