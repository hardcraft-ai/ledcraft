# The camera's program

A Raspberry Pi with a night camera at the end glass. In the dark it keeps the last fifty seconds of film in memory, looks for many small grains
that rise together, and when they do keeps a clip and sends you a line. By day it takes one picture. Its page is on your own network.

**State: tried on a computer with made-up pictures only. It has not run with a camera, nor seen a real spawning.** The part that talks to the camera
(`reefcam/cam.py`) is written from Picamera2's documentation and source. First things to check on a real one: that clips play, that a Zero 2 W has the
memory and the speed, that grains show at all in infrared at your distance.

## Parts

| | |
|---|---|
| Camera | Raspberry Pi Camera Module 3 Wide NoIR (SC0875, sold also as SC1226). Focuses from 5 cm |
| Computer | Raspberry Pi Zero 2 W, or a Raspberry Pi 3 Model B when a Zero is not to be had: the same processor, so both have a film encoder in hardware; the 3 is larger and has twice the memory. A Pi 4 has an encoder too; a Pi 5 makes the film in software |
| Cable | For a Zero: 22 to 15 ways, "standard - mini". **The one in the camera's box does not fit a Zero** (or a Pi 5). On a Pi 3 or 4 it fits |
| Memory card | 32 GB, a kind made for cameras |
| Supply | 5.1 V, 2.5 A, micro-USB |
| Infrared | LEDs of 850 nm, 100 mA: two in series and 22 Ω (¼ W) from 5 V, two such pairs, about 80 mA each, on one small NPN transistor: base from GPIO17 through 470 Ω. The pin itself cannot feed an LED like this |

Lens flat against the glass, black foam round it, the LEDs a few centimetres aside and behind a wall. Water takes infrared fast: some 30 cm is what to
expect. **Stop the pumps on the nights that matter if your animals allow it**: in a current grains do not rise, they fly, and the program then keeps a clip but does not send a message.

## Set up

1. Raspberry Pi OS Lite, 64 bit, with your Wi-Fi and a user of your own (Raspberry Pi Imager asks for them).
2. Copy this folder to it: `scp -r camera pi@reefcam.local:` and there `sh camera/install.sh`. It installs Picamera2 and the rest from the system's own
   packages, starts the program, now and at every start, and prints the page's address and password.
3. On the page, lamp on: press *Find focus* with a coral in the middle of the picture. The focus then stays put, so that the pictures of the days match.
4. Give the lamp's address, `ledcraft.local` or its number. The camera asks the lamp (`++lamp`) whether it is dark, moonlight counts as dark. It never tells the
   lamp anything. Without a lamp that answers, the hours on the page count.

A message to your phone: in `~/reefcam-data/settings.json`, then `sudo systemctl restart reefcam`

```json
"notify": { "url": "https://your-own-server/topic", "headers": {} }
```

One line of text is sent there with POST, at most once an hour (what ntfy and many others take). **Nothing is sent anywhere until you fill it in, and pictures never are.**
The page has a password but no encryption: keep it on the home network, do not open it to the internet.

## What it keeps, in `~/reefcam-data`

- `clips/`: the film, and beside it what was seen: most grains in ten seconds, moon, days after the full moon, the lamp's temperature. The oldest go when 8 GB is full. Say on the
  page what each was: what you mark as spawning or to keep stays.
- `pictures/`: one a day at the same moment. The camera has no infrared filter, so by day its colours are off: for growth, not for colour.
- `counts/`: every ten seconds of every night as a table. From these the limits can be set for your tank.

## How it decides

Grains are small round spots that were not there a moment ago. Each is followed from picture to picture, and its speed is measured **in its own diameters
a second**, so its distance need not be known: a bundle of eggs rises 5 to 10, an air bubble tens, dirt sinks or drifts.

- **Spawning?**: 8 or more rise in ten seconds, four times what is usual that night, twice as many as sink; for half a minute. Clip and message.
- **Much moving**: many grains, but no way in common: a current, something digging. Clip only.
- Fish, a light going on, a knock on the camera: left out.

It says "spawning?" with a question mark: the film tells. Try it on films of your own, of spawning and of what is not:

```sh
python3 -m reefcam film spawning.mp4        # needs ffmpeg and numpy, no camera
python3 test/test_reefcam.py                # made-up tanks: still, spawning, bubbles, snow, dirt, fish, lights
```

## Where the figures come from

- Bundles of *Acropora* are about 1 mm across and rise 5 to 10 mm a second in still water; one study measured 6.35 ± 1.37 mm/s
  ([on fertilisation in *Acropora*](https://www.biorxiv.org/content/10.1101/2025.05.13.653772v1.full), [on sediment and rising bundles](https://www.nature.com/articles/srep21567)). Others, above all
  corals that release eggs and sperm apart as a cloud, look different: **a cloud of sperm it does not see.**
- Whether 850 nm disturbs corals we could not find measured. Fish are thought not to see it.
- Speed: a picture with 400 grains takes 0.035 s on a Raspberry Pi 5 (measured). A Zero 2 W is several times slower; there are 0.2 s for each, and it still finds a made-up spawning when it
  manages only every other picture.
- The limits (8 grains, four times, half a minute) are our own guess.
