# Firmware for the Raspberry Pi Pico

The lamp's controller on [craftcore](https://github.com/hardcraft-ai/craftcore). Default board: Pico 2 W. **It builds and its logic is
tested on a computer; it has not run on a board yet.**

```sh
export PICO_SDK_PATH=/path/to/pico-sdk        # 2.2.0
cmake -G Ninja -S . -B build && ninja -C build      # -DPICO_BOARD=pico2 (USB only) or pico_w
# first time: hold BOOTSEL, copy build/ledcraft-pico-full.uf2 to the drive that appears
cc -Wall -Ilamp -o /tmp/test_lamp test/test_lamp.c lamp/lamp.c -lm && /tmp/test_lamp
```

Talk to it over USB serial, Bluetooth, or TCP port 5025; [craftcore's console](https://hardcraft-ai.github.io/craftcore/) does the
first two in the browser. Wi-Fi: `++wifi` over USB or Bluetooth (`++help`). With Wi-Fi it gets the time by itself.

| Command | |
|---|---|
| `++lamp` | everything now, one line of JSON |
| `++ch N [HZ OFF LO HI]` | channel N's dimming signal on GP(N+1): frequency; duty in % when off, at the least and at the most light |
| `++at [HH:MM L1 L2 …]` | a point of the day, levels in %; alone lists them; `++at HH:MM -` takes one away, `++at -` all |
| `++ramp [DAYS FROM]` | slow start from now, from FROM % of the curve; 0 ends it |
| `++moon [N LEVEL]` | moonlight on channel N, LEVEL % at full moon; 0 none |
| `++heat [WARM HOT LEVEL]` | °C where dimming starts and ends, % left then and without a sensor |
| `++temps [N]` | how many thermometers, 1 to 8: one on each LED board, joined to GP26 by a 74HC4051 that GP10 to GP12 steer. The hottest counts; if any is missing, the lamp stays at `++heat`'s level. `++lamp` shows them all |
| `++fan [N FROM FULL]` | N fans, 0 to 2: start at FROM °C, full speed at FULL °C. PWM on GP28 through a transistor, turn signals on GP27 and GP1. `++lamp` tells speed, turns a minute and `stuck`; with a stuck fan the lamp dims 10 °C earlier |
| `++noclock [LEVEL]` | % of the curve's highest levels while the time is not known; 0, dark, by default |
| `++time [UNIX]`, `++utc [MINUTES]` | the clock; the lamp's day against UTC, no summer time |
| `++set L1 L2 … [for SECONDS]` | these levels for a while (an hour), then the curve again; `++auto` at once |
| `++save`, `++defaults` | keep the settings; forget them |

Settings change only over USB or a paired Bluetooth link. Anybody on the network can read, and `++set` no brighter than
the day's curve and the slow start allow.

After a power cut the time is unknown until Wi-Fi, or `++time`, gives it: until then the lamp is dark, unless `++noclock` says
otherwise.

`lamp/` is the logic without hardware, `src/main.c` the pins, commands, clock and flash. `lamp_config_t` is stored as
it is: change `MAGIC` in `main.c` when it changes.
