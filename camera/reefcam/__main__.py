# SPDX-License-Identifier: Apache-2.0
"""python3 -m reefcam [run] [FOLDER] | film FILE [least] | password [FOLDER]"""
import sys
import threading
import time
from pathlib import Path
from . import night
from .grains import Grains


def folder(given):
    return Path(given) if given else Path.home() / 'reefcam-data'


def film(path, least=8):
    """What would have been seen in a film: for trying it on films of spawning, and of what is not."""
    from .cam import Film
    f, g, w = Film(path), Grains(), night.Watch(least)
    print('second rising falling across fast grains')
    try:
        while True:
            picture, at = f.look()
            window, what = w.add(g.see(picture, at), at)
            if window:
                print(f'{at:6.0f} {window["rising"]:6} {window["falling"]:7} {window["across"]:6} {window["fast"]:4} {window["grains"]:6}  {window["kind"]}')
            if what:
                print(f'       {what}: {w.event["kind"]}')
            if what == 'end':
                w.over()
    except EOFError:
        pass


def main(a):
    if a[:1] == ['film'] and len(a) in (2, 3):
        return film(a[1], int(a[2]) if len(a) == 3 else 8)
    from .store import Store
    if a[:1] == ['password'] and len(a) <= 2:
        return print(Store(folder(a[1] if len(a) == 2 else '')).set['password'])
    if a[:1] == ['run']:
        a = a[1:]
    if len(a) > 1 or a[:1] and a[0].startswith('-'):
        raise SystemExit(__doc__)
    from .cam import PiCamera
    from .keeper import Keeper
    from .web import server
    store = Store(folder(a[0] if a else ''))
    keeper = Keeper(store, PiCamera(store.set['focus'], store.set['flip'], store.set['infrared']))
    s = server(keeper)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    print(f'reef camera: port {store.set["port"]}, {time.strftime("%F %T")}', flush=True)
    keeper.run()
    raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv[1:])
