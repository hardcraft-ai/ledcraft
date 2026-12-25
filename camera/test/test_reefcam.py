# SPDX-License-Identifier: Apache-2.0
"""python3 test/test_reefcam.py [part ...]   Needs numpy. Made-up pictures: no camera and no real spawning has been through this yet."""
import datetime
import sys
import time
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from reefcam import night                                       # noqa: E402
from reefcam.grains import Grains, blobs                        # noqa: E402

W, H, FPS = 640, 360, 5


class Tank:
    """A dark tank with corals, noise, and things that move: each [x, y, vx, vy (px/s, up is minus), diameter, brightness]."""

    def __init__(self, seed=1, noise=3.0, current=0.0):
        self.r = np.random.default_rng(seed)
        y, x = np.mgrid[0:H, 0:W]
        self.back = 30 + 25 * np.sin(x / 23) * np.cos(y / 31) + 20 * (y > 250)
        self.noise, self.current, self.things, self.fish, self.t = noise, current, [], [], 0.0

    def step(self, **new):                                      # name=per second
        dt = 1 / FPS
        for kind, rate in new.items():
            for _ in range(self.r.poisson(rate * dt)):
                size, r = self.r.uniform(2.5, 8), self.r
                x, y = r.uniform(0, W), r.uniform(200, 340)
                if kind == 'bundle':
                    self.things.append([x, y, r.normal(0, .5) * size, -r.uniform(5, 10) * size, size, r.uniform(40, 120)])
                if kind == 'bubble':
                    self.things.append([x, y, 0, -r.uniform(60, 150) * size, size, 120])
                if kind == 'snow':
                    self.things.append([x, r.uniform(0, 200), r.normal(0, 1) * size, r.uniform(2, 5) * size, size, 70])
                if kind == 'dirt':
                    a = r.uniform(0, 6.283)
                    self.things.append([x, r.uniform(0, H), 6 * size * np.cos(a), 6 * size * np.sin(a), size, 70])
        p = self.back + self.r.normal(0, self.noise, (H, W))
        for o in self.things:
            o[0] += (o[2] + self.current * np.sin(self.t * 1.5)) * dt
            o[1] += o[3] * dt
        self.things = [o for o in self.things if 4 < o[0] < W - 4 and 4 < o[1] < H - 4]
        for x, y, _, _, d, bright in self.things:
            n = int(d) + 2
            x0, y0 = max(0, int(x) - n), max(0, int(y) - n)
            yy, xx = np.mgrid[y0:min(H, int(y) + n), x0:min(W, int(x) + n)]
            p[yy, xx] += bright * np.clip(d / 2 + .5 - np.hypot(xx - x, yy - y), 0, 1)
        for f in self.fish:
            f[0] = (f[0] + f[2] * dt) % W
            f[1] += np.sin(self.t * 2) * 3
            yy, xx = np.mgrid[0:H, 0:W]
            p[((xx - f[0]) / 45) ** 2 + ((yy - f[1]) / 18) ** 2 < 1] += 60
        self.t += dt
        return np.clip(p, 0, 255).astype(np.uint8)


def film(tank, plan, watch=None, every=1):
    """plan: [(seconds, {what: per second})]. Returns the events [(what, kind, second)] and the windows."""
    g, w, told, windows = Grains(), watch or night.Watch(), [], []
    for seconds, new in plan:
        for i in range(int(seconds * FPS)):
            picture = tank.step(**new)
            if i % every:
                continue
            window, what = w.add(g.see(picture, tank.t), tank.t)
            if window:
                windows.append(window)
            if what:
                told.append((what, w.event['kind'], round(tank.t)))
            if what == 'end':
                w.over()
    return told, windows


def quiet():
    told, ws = film(Tank(), [(120, dict(snow=1, dirt=.3))])
    assert told == [], (told, ws)
    assert max(w['rising'] for w in ws) <= night.Watch().least / 2, ws     # dirt that happens to rise: far from the limit


def spawning():
    told, ws = film(Tank(2), [(90, dict(snow=1)), (100, dict(snow=1, bundle=4)), (110, dict(snow=1))])
    kinds = [(a, b) for a, b, _ in told]
    assert kinds in ([('start', 'spawning'), ('end', 'spawning')], [('start', 'busy'), ('raise', 'spawning'), ('end', 'spawning')]), (told, ws)
    when = next(t for a, b, t in told if b == 'spawning')
    assert 110 <= when <= 140, told
    print('  spawning from 90 s, told at', when, 's; most in a window', max(w['rising'] for w in ws), 'of about 40')


def small():
    told, ws = film(Tank(3), [(60, {}), (90, dict(bundle=1.5))])
    assert any(b == 'spawning' for _, b, _ in told), (told, ws)


def bubbles():
    told, ws = film(Tank(4), [(60, {}), (90, dict(bubble=6))])
    assert not any(b == 'spawning' for _, b, _ in told), (told, ws)


def falling():
    told, ws = film(Tank(5), [(60, {}), (90, dict(snow=6))])
    assert not any(b == 'spawning' for _, b, _ in told), (told, ws)


def stirred():
    told, ws = film(Tank(6), [(60, {}), (90, dict(dirt=8))])
    assert not any(b == 'spawning' for _, b, _ in told), (told, ws)
    assert told and told[0][1] == 'busy', (told, ws)


def fish():
    t = Tank(7)
    t.fish = [[100, 150, 60], [400, 220, -40]]
    told, ws = film(t, [(100, dict(snow=1))])
    assert not any(b == 'spawning' for _, b, _ in told), (told, ws)


def swaying():
    told, ws = film(Tank(8, current=15), [(60, dict(snow=1)), (90, dict(bundle=5))])
    assert any(b == 'spawning' for _, b, _ in told), (told, ws)


def slow():
    """A small computer that manages only every other picture."""
    told, ws = film(Tank(11), [(60, dict(snow=1)), (90, dict(snow=1, bundle=5))], every=2)
    assert any(b == 'spawning' for _, b, _ in told), (told, ws)
    told, ws = film(Tank(12), [(60, {}), (60, dict(snow=4, bubble=4))], every=2)
    assert not any(b == 'spawning' for _, b, _ in told), (told, ws)


def lights():
    t, g = Tank(9), Grains()
    for _ in range(20):
        g.see(t.step(), t.t)
    t.back = t.back + 80 * (np.arange(W) > 100)
    seen = []
    for _ in range(60):
        seen.append(g.see(t.step(), t.t))
    assert seen[0]['blind'] and not seen[-1]['blind'], [s['blind'] for s in seen]
    assert sum(s['rising'] for s in seen) == 0


def shapes():
    m = np.zeros((20, 30), bool)
    m[2:5, 3:6] = m[10, 10:20] = m[11, 20] = m[19, 29] = m[0, 29] = m[1, 0] = True          # the row's end does not join the next row
    m[14:18, 2] = m[14:18, 6] = m[17, 2:7] = True                                       # a U is one
    b = blobs(m)
    assert sorted(b[:, 2].tolist()) == [1, 1, 1, 9, 11, 11], b
    assert blobs(np.zeros((5, 5), bool)).shape == (0, 5)
    r = np.random.default_rng(1).random((60, 80)) > .6                                 # against the slow and certain way
    left, n = set(zip(*np.nonzero(r))), 0
    while left:
        n, todo = n + 1, [left.pop()]
        while todo:
            y, x = todo.pop()
            for q in [(y + a, x + c) for a in (-1, 0, 1) for c in (-1, 0, 1)]:
                if q in left:
                    left.remove(q), todo.append(q)
    b = blobs(r)
    assert len(b) == n and b[:, 2].sum() == r.sum(), (len(b), n)


def sky():
    def at(*a):
        return datetime.datetime(*a, tzinfo=datetime.timezone.utc).timestamp()
    for full in ((2000, 1, 21, 4, 40), (2024, 9, 18, 2, 34), (2025, 11, 5, 13, 19)):    # known full moons
        lit, days = night.moon(at(*full))
        assert lit > .99 and min(days, 29.53 - days) < .7, (full, lit, days)
    assert night.within(30, 21 * 60, 9 * 60) and night.within(22 * 60, 21 * 60, 9 * 60) and not night.within(12 * 60, 21 * 60, 9 * 60)
    assert night.dark([0, 1.2]) and not night.dark([0, 30]) and not night.dark([])
    assert night.minutes('07:05') == 425


class Camera:
    """In the camera's place: notes what it is told."""
    def __init__(self, tank, plan):
        self.did, self.tank, self.part = [], tank, None
        self.frames = [new for seconds, new in plan for _ in range(int(seconds * FPS))]

    def look(self):
        if not self.frames:
            raise EOFError
        return self.tank.step(**self.frames.pop(0)), self.tank.t

    def night(self, on):
        self.did.append(('night', on))
        self.part = None

    def keep(self, path):
        self.part = path
        path.write_bytes(bytes(range(250)) * 4)
        self.did.append('keep')

    def enough(self):
        self.did.append('enough')

    def picture(self, path):
        path.write_bytes(b'jpg')
        self.did.append('picture')

    def focus(self, v):
        self.did.append(('focus', v))

    def find_focus(self):
        return 5.5


def whole():
    import json
    import tempfile
    from reefcam.keeper import Keeper
    from reefcam.store import Store
    with tempfile.TemporaryDirectory() as d:
        store = Store(d)
        assert (store.file.stat().st_mode & 0o777) == 0o600 and len(store.set['password']) >= 12
        password = store.set['password']
        cam = Camera(Tank(10), [(70, {}), (80, dict(bundle=5)), (200, {})])
        levels, said = [[0, 1]], []
        t0 = datetime.datetime(2027, 3, 24, 13, 30).timestamp()
        k = Keeper(store, cam, ask=lambda host: {'levels': levels[0], 'mode': 'curve', 'temp_c': 25.5}, clock=lambda: t0 + cam.tank.t)
        store.change(lamp='lamp.test', notify={'url': 'http://127.0.0.1:9/'})
        k.tell = said.append
        try:
            while True:
                k.step()
        except EOFError:
            pass
        assert cam.did[0] == ('night', True) and cam.did.count('keep') == 1 and cam.did.count('enough') == 1, cam.did
        assert len(said) == 1 and 'spawning?' in said[0], said
        clips = store.clips()
        assert len(clips) == 1 and clips[0]['kind'] == 'spawning' and clips[0]['peak'] >= 8 and clips[0]['temp_c'] == 25.5, clips
        assert not list((store.folder / 'clips').glob('*.part.mp4')) and len(list((store.folder / 'counts').iterdir())) == 1
        # the lamp goes on: rest, and at two o'clock the day's picture, once
        levels[0], cam.frames = [80, 50], [{}] * int(2400 * FPS)
        cam.tank.step = lambda **_: (setattr(cam.tank, 't', cam.tank.t + 1 / FPS), np.zeros((H, W), np.uint8))[1]
        try:
            while True:
                k.step()
        except EOFError:
            pass
        assert cam.did.count('picture') == 1 and ('night', False) in cam.did and store.pictures()[0].startswith('2027-03-24T14-0'), (cam.did, store.pictures())
        assert Store(d).set['password'] == password and json.loads(store.file.read_text())['lamp'] == 'lamp.test'
        page(k, clips[0]['name'])
        # room: the oldest go, the marked stay
        for i in range(4):
            (store.folder / 'clips' / f'2020-01-0{i + 1}T00-00-00.mp4').write_bytes(bytes(400_000))
        store.annotate('2020-01-01T00-00-00.mp4', mark='keep')
        store.change(keep_gb=0.0009)
        assert store.room() == ['2020-01-02T00-00-00.mp4', '2020-01-03T00-00-00.mp4'], store.clips()


def page(k, clip):
    import base64
    import json
    import threading
    import urllib.error
    import urllib.request
    from reefcam.web import server
    s = server(k, 0)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    key = 'Basic ' + base64.b64encode(f'x:{k.store.set["password"]}'.encode()).decode()

    def get(path, body=None, **h):
        q = urllib.request.Request(f'http://127.0.0.1:{s.server_port}{path}', None if body is None else json.dumps(body).encode(), {'Authorization': key, 'X-Reef-Camera': '1'} | h)
        try:
            with urllib.request.urlopen(q, timeout=5) as a:
                return a.status, a.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()
    try:
        assert get('/', Authorization='Basic eDp4')[0] == 401 and get('/state', Authorization='')[0] == 401
        assert get('/')[0] == 200 and get('/page.js')[0] == 200 and get('/now.jpg')[1][:2] == b'\xff\xd8'
        st = json.loads(get('/state')[1])
        assert st['clips'][0]['name'] == clip and k.store.set['password'] not in json.dumps(st)
        assert get('/kept/' + clip) == (200, bytes(range(250)) * 4)
        assert get('/kept/' + clip, Range='bytes=2-5') == (206, bytes([2, 3, 4, 5])) and get('/kept/' + clip, Range='bytes=-1') == (206, bytes([249]))
        assert get('/kept/' + clip, Range='bytes=5000-')[0] == 416
        for bad in ('/kept/settings.json', '/kept/../settings.json', '/settings.json', '/kept/%2e%2e/settings.json', '/kept/2020-01-01T00-00-00.mp4'):
            assert get(bad)[0] == 404, bad
        assert get('/mark', {'name': clip, 'mark': 'spawning'})[0] == 200 and k.store.note(clip)['mark'] == 'spawning'
        assert get('/mark', {'name': clip, 'mark': 'x'})[0] == 400 and get('/mark', {'name': '../settings.json', 'mark': 'keep'})[0] == 400
        assert get('/mark', {'name': clip, 'mark': None}, **{'X-Reef-Camera': ''})[0] == 400
        assert get('/settings', {'focus': 6})[0] == 200 and k.store.set['focus'] == 6 and ('focus', 6) in k.camera.did
        for bad in ({'focus': 99}, {'password': 'x'}, {'notify': {'url': 'http://x'}}, {'night': ['25:00', '1:00']}, {'least': 'x'}, [], {'night': 5}):
            assert get('/settings', bad)[0] == 400, bad
        assert k.store.set['focus'] == 6 and get('/focus', {})[0] == 200 and k.store.set['focus'] == 5.5
    finally:
        s.shutdown()


def lamp():
    import socket
    import threading
    from reefcam.cam import lamp as ask
    s, got = socket.create_server(('127.0.0.1', 0)), []

    def answer():
        c, _ = s.accept()
        got.append(c.recv(100))
        c.sendall(b'hello\r\n{"time":1,"mode":"curve","left_s":0,"lev')
        time.sleep(.05)
        c.sendall(b'els":[0.00,1.20],"temp_c":31.5}\n')
    threading.Thread(target=answer, daemon=True).start()
    a = ask(f'127.0.0.1:{s.getsockname()[1]}')
    assert got == [b'++lamp\n'] and a['levels'] == [0, 1.2], (got, a)
    s.close()
    assert ask(f'127.0.0.1:{s.getsockname()[1] if s.fileno() >= 0 else 9}', .2) is None


PARTS = [whole, lamp, quiet, spawning, small, bubbles, falling, stirred, fish, swaying, slow, lights, shapes, sky]
if __name__ == '__main__':
    for part in [p for p in PARTS if not sys.argv[1:] or p.__name__ in sys.argv[1:]]:
        t = time.time()
        part()
        print(f'{part.__name__}: ok, {time.time() - t:.1f} s')
