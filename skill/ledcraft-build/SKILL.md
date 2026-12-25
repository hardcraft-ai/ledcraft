---
name: ledcraft-build
description: Build the lamp a LedCraft design describes - choose the LED drivers and the controller (a Raspberry Pi Pico 2 W with Wi-Fi, Bluetooth and USB unless another board fits better), wire and test it on the bench, build and load the firmware, set the day's curve, the slow start and the moonlight, and take the LED places to a circuit board. Use when the user has a LedCraft design and wants parts, wiring, a board, firmware or settings, when a LedCraft lamp is dark, too bright, hot or flickers, or when the firmware is to be moved to another microcontroller.
---

# Building a LedCraft lamp

**State: no lamp has been built and the firmware has not run on a board.** The user may be the first. Say it, go step by step,
measure at every step, and write down what you found: it belongs in the repository.

Read first: [docs/wiring.md](../../docs/wiring.md) (drivers, pull-downs, heat, salt, first light) and
[fw-pico/README.md](../../fw-pico/README.md) (commands).

## Choose the way to build

- **First lamp, no board of one's own:** LEDs on ready-made aluminium stars, screwed or glued to a heatsink at the places in `leds.csv`, LDD-H
  kind of driver modules, a Pico 2 W. `"driver": "pwm"`, `mA` = the module's current. A star is about 2 cm wide: set
  `"emitter_pitch": 2.1` so that the clusters have room, and run the design again.
- **Boards of one's own over the tank (default, `"panels"`):** `node tools/ledcraft.mjs board design.json kicad` makes a KiCad project for each kind of board, placed and
  routed: ordinary FR-4, LEDs below, drivers and Pico above, joined by ready-made 16-way flat cables. No wires to solder, no heatsink. `wiring.md` gives
  the order. Ask which maker, and set `"board": { "width": 570, "height": 470 }` to the largest board they make, or solder if they are to solder. See "The boards" below.
- **Small LED boards (`"board": { "build": "tiles" }`):** one small aluminium board for each cluster and a controller board, wired by hand, screwed to a
  heatsink. Worth it in a large lamp, where it takes far fewer driver modules, or when clusters are to stand at chosen places.
- **Everything on one large board:** `"board": { "build": "one" }`, two copper layers on aluminium. No wiring, but several times the price: only if
  the user asks for it.
- **Into an old lamp's case:** its opening as the lamp's place. Take the old ballast, igniter and all mains parts out; the new supply stays outside.

## The boards

Read [hw/README.md](../../hw/README.md) first: what each part is there for, and what ordering costs. They take `"driver": "pwm"` and a current the
driver module is made for (300, 350, 500, 600, 700 or 1000 mA).

1. `node tools/ledcraft.mjs board design.json kicad`. Every line with `WRONG` is mended in the design, and the board made again.
2. **Supply:** 10 to 24 V gives two round jacks, either polarity, and 5 V made on the board. More gives terminals, and 5 V must be brought too. For an old laptop supply:
   `"supply": 19`, and compare the amperes in the README of the board with the controller with the supply's label.
3. **The LED chosen decides the pads.** Hold its data sheet against `LED_3535`: size, which side is +, and that the heat pad is not joined to
   either. If they differ, change the pads in `LED` in `designer/board.js` and make the board again.
4. **Changes by hand or with PCBCraft:** the folder of a packed ZIP is laid out as PCBCraft has its projects. Put it into the user's workspace
   (`pcbcraft home` tells where) and use its name: `pcbcraft check NAME`, `pcbcraft move`, `pcbcraft route`. LEDs are moved in the design, not on the
   board. A new board from the design overwrites the old one: agree with the user first.
5. **Before ordering:** fill the zones, run KiCad's checks, have someone review them. Boards over the tank: FR-4, 2 layers. Boards of one
   kind are alike, but `parts.csv` has parts for the controller's board alone. Small LED boards: aluminium, 1 layer, one for each cluster. For one large board ask the maker about two layers with the metal **at the bottom**, the vias and the size. Say that no such board
   has been built yet.
6. **Heat:** boards over the tank need moving air above and below, nothing else. For the other two `show` gives the heatsink: paste and four screws under every LED board; the thermometer of each to the controller, as `wiring.md` says.

## Choose the controller

Pico 2 W unless there is a reason: it has the firmware, Wi-Fi, Bluetooth and USB. Reasons to choose otherwise:

| Wanted | Take |
|---|---|
| No radio in the lamp, USB only | Pico 2, same firmware (`-DPICO_BOARD=pico2`) |
| A wired bus along many lamps | an STM32 with CAN; craftcore has the line protocol for the STM32F042 and F072 |
| Bluetooth or a low-power radio, no Wi-Fi | nRF52840, craftcore's `fw-nrf52` |

Moving it: `fw-pico/lamp/` has no hardware in it and goes as it is. `src/main.c` uses craftcore's `hal.h` for pins, PWM and ADC; new are the
flash sector for the settings and the clock. Eight PWM outputs with the frequencies of `++ch`: check the chip's timers first. Say that it is untested.

## Rules

- **Dark when in doubt.** A 10 kΩ pull-down on every dimming pin, and check it: with the controller unplugged and the supply on, the lamp is
  dark. Some drivers give full light with an open input.
- **One driver per string.** Never two strings in parallel on one driver.
- **Never the full current at once over living animals.** Bench first; over the tank only with `++ramp` on.
- **Read the driver's data sheet** for the exact part: dimming voltage, frequency, what an open input does, what it needs above the string's
  voltage. Then set `++ch`. The three kinds in the design file are examples.
- **Mains voltage is not part of this project.** A closed, approved supply is bought. If the user wants to open one, say no.
- Ask before you load firmware, and find the serial port by the board's name (`++id` answers `ledcraft-…`): other
  boards may be connected.

## Load the settings

Send the lines of `lamp.txt` one by one over USB or Bluetooth, and wait for `ok` after each. `++time UNIX` first if there is no Wi-Fi, because
`++ramp` needs the time. Then `++utc` with the user's offset (winter time), `++lamp`, `++save`.

## When something is wrong

| Seen | Look at |
|---|---|
| Dark, `"mode":"no clock"` | no time: Wi-Fi, or `++time`; `++noclock` for the next power cut |
| Never above 20 %, `"temp_c":null` | a thermometer is missing or broken: `temps_c` shows which. `++temps` must be the number there really is |
| One figure of `temps_c` well above the others | that LED board: screws, paste, air blocked |
| Boards after one place are dark or dim | the flat cable there: pin 1 to pin 1, wires 1 to 4 cut only where `wiring.md` says, and supply on every board it names |
| Fuse F1 blows at full power | the current: a fuse carries three quarters of its figure for good. A higher supply voltage; never a larger fuse behind the round jacks |
| Full light while starting | the pull-downs |
| Weakest level is bright, then off | the driver's floor: 10 % with an analog input. `deep` or `pwm` |
| Stripes on video | PWM dimming at 1 kHz: another driver |
| One colour dead | that string: a reversed or open LED stops all of it |
| Less light than calculated | measure the current, then the LED's real figures, dirty cover, water colour |

## Measure and give back

PAR under a cluster and between clusters, in air and at the target depth, each colour alone. Put it beside the page's
figure, name the meter, and offer the user to open an issue with it.
