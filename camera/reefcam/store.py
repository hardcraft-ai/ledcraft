# SPDX-License-Identifier: Apache-2.0
"""Settings and what is kept: clips/, pictures/, counts/ in one folder."""
import json
import os
import re
import secrets
import shutil
import threading
import time
from pathlib import Path
from . import night

DEFAULTS = {
    'password': '',                 # of the web page; made up at the first start
    'port': 8080,
    'lamp': '',                     # the lamp's address, e.g. "ledcraft.local": it is asked whether it is dark. Empty: the hours below
    'night': ['21:00', '09:00'],    # watched between these when no lamp answers
    'focus': 4.0,                   # 1 / metres to what should be sharp, in air: 4 is 25 cm
    'flip': False,                  # the camera hangs upside down
    'infrared': 17,                 # GPIO that switches the infrared LEDs on for the night; null: none
    'least': 8,                     # grains rising in ten seconds that are worth a clip, on a still night
    'picture': '14:00',             # the day's picture; null: none
    'notify': None,                 # {"url": "https://...", "headers": {}}: words are sent there, never pictures
    'keep_gb': 8,                   # oldest clips not marked to be kept go when there are more than this
}
NAME = re.compile(r'\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.(mp4|jpg)')
MARKS = ('spawning', 'something else', 'keep')


def checked(s):
    unknown = set(s) - set(DEFAULTS)
    if unknown:
        raise ValueError(f'unknown setting: {", ".join(sorted(unknown))}')
    s = DEFAULTS | s
    for t in [*s['night'], *([s['picture']] if s['picture'] else [])]:
        night.minutes(t)
    if len(s['night']) != 2:
        raise ValueError('night is two times: ["21:00", "09:00"]')
    if not isinstance(s['focus'], (int, float)) or not 0 <= s['focus'] <= 20:
        raise ValueError('focus is 0 to 20')
    if not isinstance(s['least'], int) or s['least'] < 2:
        raise ValueError('least is 2 or more')
    if not s['keep_gb'] > 0:
        raise ValueError('keep_gb is above 0')
    if s['notify'] and not str(s['notify'].get('url', '')).startswith(('http://', 'https://')):
        raise ValueError('notify.url is an http(s) address')
    return s


class Store:
    def __init__(self, folder):
        self.folder, self.lock = Path(folder), threading.RLock()
        for d in ('clips', 'pictures', 'counts'):
            (self.folder / d).mkdir(parents=True, exist_ok=True)
        self.file = self.folder / 'settings.json'
        given = json.loads(self.file.read_text()) if self.file.exists() else {}
        self.set = checked(given)
        if not self.set['password']:
            self.change(password=secrets.token_urlsafe(9))
        for half in (self.folder / 'clips').glob('*.part.mp4'):         # the power went
            half.unlink()

    def write(self, path, text):
        new = path.with_name(path.name + '.new')
        with os.fdopen(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
            f.write(text)
        new.replace(path)

    def change(self, **what):
        with self.lock:
            self.set = checked(self.set | what)
            self.write(self.file, json.dumps(self.set, indent=2) + '\n')

    def path(self, name):
        """A clip or a picture by its name; None if it is not one."""
        if not NAME.fullmatch(name):
            return None
        p = self.folder / ('clips' if name.endswith('.mp4') else 'pictures') / name
        return p if p.is_file() else None

    def note(self, name):
        try:
            return json.loads((self.folder / 'clips' / name).with_suffix('.json').read_text())
        except (OSError, ValueError):
            return {}

    def annotate(self, name, **what):
        with self.lock:
            self.write((self.folder / 'clips' / name).with_suffix('.json'), json.dumps(self.note(name) | what) + '\n')

    def clips(self):
        return [{'name': p.name, 'mb': round(p.stat().st_size / 1e6, 1)} | self.note(p.name)
                for p in sorted((self.folder / 'clips').iterdir(), reverse=True) if NAME.fullmatch(p.name)]

    def pictures(self):
        return sorted(p.name for p in (self.folder / 'pictures').iterdir() if NAME.fullmatch(p.name))

    def count(self, w):
        """Every window goes to a table of the day: from these the limits are set once real nights have been seen."""
        path, keys = self.folder / 'counts' / time.strftime('%Y-%m-%d.csv', time.localtime(w['t'])), ('rising', 'falling', 'across', 'fast', 'grains', 'blind', 'pictures', 'kind')
        first = not path.exists()
        with path.open('a') as f:
            f.write((','.join(('time', *keys)) + '\n' if first else '') + ','.join(str(v) for v in (round(w['t']), *(w[k] for k in keys))) + '\n')

    def room(self):
        """The oldest clips nobody marked go first; a clip marked as spawning or to be kept never does."""
        with self.lock:
            clips, gone = self.clips()[::-1], []
            total, free = sum(c['mb'] for c in clips) / 1000, shutil.disk_usage(self.folder).free / 1e9
            for c in clips:
                if total <= self.set['keep_gb'] and free >= 1:
                    break
                if c.get('mark') in ('spawning', 'keep'):
                    continue
                p = self.folder / 'clips' / c['name']
                p.unlink()
                p.with_suffix('.json').unlink(missing_ok=True)
                total, free = total - c['mb'] / 1000, free + c['mb'] / 1000
                gone.append(c['name'])
            return gone
