# SPDX-License-Identifier: Apache-2.0
"""The camera itself (Raspberry Pi, Picamera2), and a film in its place for trying things out."""
import json
import subprocess
import threading
import time

FILM, SMALL, RATE, EVERY = (1920, 1080), (1280, 720), 15, 3         # film; what is searched for grains; pictures a second; every third is searched
RING = 50                                                           # seconds of film kept in memory


class PiCamera:
    def __init__(self, focus, flip, infrared):
        from libcamera import Transform, controls
        from picamera2 import Picamera2
        self.auto, self.lock, self.recording, self.writing, self.n = controls, threading.Lock(), None, None, 0
        self.cam, self.turn = Picamera2(), Transform(hflip=flip, vflip=flip)
        self.film = self.cam.create_video_configuration(main={'size': FILM, 'format': 'YUV420'}, lores={'size': SMALL, 'format': 'YUV420'},
                                                        transform=self.turn, controls={'FrameRate': RATE}, buffer_count=4)
        self.cam.configure(self.film)
        self.led = None
        if infrared is not None:
            from gpiozero import LED
            self.led = LED(infrared)
        self.cam.start()
        self.focus(focus)

    def focus(self, dioptres):
        self.dioptres = dioptres
        self.cam.set_controls({'AfMode': self.auto.AfModeEnum.Manual, 'LensPosition': float(dioptres)})

    def find_focus(self):
        """Sharpen on the middle of the picture, in light. Returns the value to keep, or None."""
        with self.lock:
            try:
                done = self.cam.autofocus_cycle(wait=False).get_result(timeout=10)
                found = round(float(self.cam.capture_metadata()['LensPosition']), 2)
            except TimeoutError:                        # it never began: nobody waits for ever
                self.cam.cancel_all_and_flush()
                done = False
            if not done:
                self.focus(self.dioptres)
        return found if done else None

    def look(self):
        """The next picture to search: (grey rows, seconds). The clock is the camera's own, so a late picture does no harm."""
        while True:
            with self.lock:
                r = self.cam.capture_request()
                try:
                    self.n += 1
                    if self.n % EVERY:
                        continue
                    return r.make_array('lores')[:SMALL[1], :SMALL[0]].copy(), r.get_metadata()['SensorTimestamp'] / 1e9
                finally:
                    r.release()

    def night(self, on):
        """Infrared and the ring of film, on or off."""
        if self.led:
            (self.led.on if on else self.led.off)()
        if on and not self.recording:
            from picamera2.encoders import H264Encoder
            from picamera2.outputs import CircularOutput2
            self.ring, self.recording = CircularOutput2(buffer_duration_ms=RING * 1000), H264Encoder(6_000_000, repeat=True, iperiod=RATE)
            self.cam.start_encoder(self.recording, self.ring)
        elif not on and self.recording:
            self.cam.stop_encoder(self.recording)       # what is left in the ring goes into an open clip
            self.recording = self.writing = None

    def keep(self, path):
        """Start a clip: what the ring holds, then what follows, as far behind as the ring is long."""
        from picamera2.outputs import PyavOutput
        if self.recording and not self.writing:
            self.writing = path
            self.ring.open_output(PyavOutput(str(path), format='mp4'))

    def enough(self):
        if self.writing:
            self.ring.close_output()
            self.writing = None

    def picture(self, path):
        """The day's picture, at half the sensor's width: all of it at once is more than a Zero's memory likes."""
        with self.lock:
            still = self.cam.create_still_configuration(main={'size': (2304, 1296)}, transform=self.turn, buffer_count=1)
            self.cam.switch_mode_and_capture_file(still, str(path))
            self.focus(self.dioptres)


class Film:
    """A film read with ffmpeg in the camera's place: no clips, no pictures."""

    def __init__(self, path, rate=RATE / EVERY, size=SMALL):
        self.size, self.rate, self.n = size, rate, 0
        self.run = subprocess.Popen(['ffmpeg', '-v', 'error', '-nostdin', '-i', str(path), '-vf',
                                     f'fps={rate},scale={size[0]}:{size[1]}:force_original_aspect_ratio=decrease,pad={size[0]}:{size[1]}', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
                                    stdout=subprocess.PIPE)

    def look(self):
        import numpy as np
        b = self.run.stdout.read(self.size[0] * self.size[1])
        if len(b) < self.size[0] * self.size[1]:
            raise EOFError
        self.n += 1
        return np.frombuffer(b, np.uint8).reshape(self.size[1], self.size[0]), self.n / self.rate


def lamp(host, timeout=3):
    """What the lamp tells of itself (`++lamp`), or None. It is only asked, never told anything."""
    import socket
    name, _, port = host.partition(':')
    try:
        with socket.create_connection((name, int(port or 5025)), timeout) as s:
            s.sendall(b'++lamp\n')
            end, got = time.monotonic() + timeout, b''
            while time.monotonic() < end and len(got) < 8192:
                more = s.recv(1024)
                if not more:
                    break
                got += more
                for line in got.split(b'\n')[:-1]:
                    if line.strip().startswith(b'{') and b'"levels"' in line:
                        return json.loads(line)
    except (OSError, ValueError):
        pass
    return None
