# SPDX-License-Identifier: Apache-2.0
"""The page on the home network. Everything on it needs the password; changes also need a header that other sites' pages cannot send."""
import base64
import hmac
import io
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from . import night
from .store import MARKS, checked

SAFE = {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self'; connect-src 'self'"}
OPEN = ('lamp', 'night', 'focus', 'least', 'picture', 'keep_gb')            # may be changed on the page; the rest in settings.json


def state(k):
    lit, days = night.moon(time.time())
    return {'watching': k.watching, 'event': k.clip and k.clip['kind'], 'last': k.last, 'lamp': k.light, 'trouble': k.trouble, 'moon': round(lit, 2),
            'days_after_full_moon': round(days, 1), 'settings': {n: k.store.set[n] for n in OPEN}, 'clips': k.store.clips(), 'pictures': k.store.pictures()}


def server(k, port=None):
    here = Path(__file__).parent

    class Page(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'
        timeout = 30

        def log_message(self, *_):
            pass

        def allowed(self):
            kind, _, given = self.headers.get('Authorization', '').partition(' ')
            try:
                word = base64.b64decode(given).decode().partition(':')[2] if kind == 'Basic' else ''
            except ValueError:
                word = ''
            if hmac.compare_digest(word.encode(), k.store.set['password'].encode()):
                return True
            time.sleep(1)
            self.answer(401, 'password', **{'WWW-Authenticate': 'Basic realm="reef camera", charset="UTF-8"'})
            return False

        def answer(self, code, body, kind='text/plain; charset=utf-8', **more):
            body = body if isinstance(body, bytes) else body.encode()
            self.send_response(code)
            for a, b in (SAFE | {'Content-Type': kind, 'Content-Length': str(len(body))} | more).items():
                self.send_header(a, b)
            if code >= 400:
                self.send_header('Connection', 'close')
                self.close_connection = True
            self.end_headers()
            self.wfile.write(body)

        def file(self, path):
            """In parts when asked so: Safari plays films no other way."""
            size, kind = path.stat().st_size, 'video/mp4' if path.suffix == '.mp4' else 'image/jpeg'
            first, last, ask = 0, size - 1, self.headers.get('Range', '')
            if ask.startswith('bytes=') and ',' not in ask:
                a, _, b = ask[6:].partition('-')
                try:
                    first, last = (int(a), min(int(b), size - 1) if b else size - 1) if a else (max(0, size - int(b)), size - 1)
                except ValueError:
                    return self.answer(400, 'range')
                if first > last or first < 0:
                    return self.answer(416, 'range', **{'Content-Range': f'bytes */{size}'})
            self.send_response(206 if ask else 200)
            for a, b in (SAFE | {'Content-Type': kind, 'Accept-Ranges': 'bytes', 'Content-Length': str(last - first + 1), 'Cache-Control': 'private, max-age=86400'}
                         | ({'Content-Range': f'bytes {first}-{last}/{size}'} if ask else {})).items():
                self.send_header(a, b)
            self.end_headers()
            with path.open('rb') as f:
                f.seek(first)
                left = last - first + 1
                while left > 0 and (b := f.read(min(left, 1 << 16))):
                    self.wfile.write(b)
                    left -= len(b)

        def do_GET(self):
            if not self.allowed():
                return None
            path = self.path.partition('?')[0]
            if path in ('/', '/page.js'):
                f = here / ('page.html' if path == '/' else 'page.js')
                return self.answer(200, f.read_bytes(), 'text/html; charset=utf-8' if path == '/' else 'text/javascript; charset=utf-8')
            if path == '/state':
                return self.answer(200, json.dumps(state(k)), 'application/json')
            if path == '/now.jpg':
                if k.now is None:
                    return self.answer(503, 'no picture yet')
                from PIL import Image
                b = io.BytesIO()
                Image.fromarray(k.now).save(b, 'JPEG', quality=80)
                return self.answer(200, b.getvalue(), 'image/jpeg')
            f = k.store.path(path.rpartition('/')[2]) if path.count('/') == 2 and path.startswith('/kept/') else None
            return self.file(f) if f else self.answer(404, 'not here')

        def do_POST(self):
            if not self.allowed():
                return None
            size = self.headers.get('Content-Length', '')
            if self.headers.get('X-Reef-Camera') != '1' or not size.isdigit() or int(size) > 4096:
                return self.answer(400, 'not from this page')
            try:
                what = json.loads(self.rfile.read(int(size)) or b'{}')
                if self.path == '/mark':
                    if not k.store.path(str(what['name'])) or not what['name'].endswith('.mp4') or what['mark'] not in (*MARKS, None):
                        raise ValueError('no such clip or mark')
                    k.store.annotate(what['name'], mark=what['mark'])
                elif self.path == '/settings':
                    if set(what) - set(OPEN):
                        raise ValueError('these are changed in settings.json: ' + ', '.join(sorted(set(what) - set(OPEN))))
                    checked(k.store.set | what)
                    if 'focus' in what:
                        k.camera.focus(what['focus'])
                    k.store.change(**what)
                elif self.path == '/focus':
                    found = k.camera.find_focus()
                    if found is None:
                        raise ValueError('nothing to sharpen on: more light, or a coral in the middle of the picture')
                    k.camera.focus(found)
                    k.store.change(focus=found)
                else:
                    return self.answer(404, 'not here')
            except (ValueError, KeyError, TypeError, AttributeError) as e:
                return self.answer(400, str(e))
            return self.answer(200, json.dumps(state(k)), 'application/json')

    s = ThreadingHTTPServer(('', k.store.set['port'] if port is None else port), Page)
    s.daemon_threads = True
    return s
