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

- **First lamp, no board of one's own:** LEDs on ready-made aluminium stars, screwed or glued to a heatsink at the places in `leds.csv`, NLDD-HW
  driver modules (with wires), a Pico 2 W. `"driver": "pwm"`, `mA` = the module's current. A star is about 2 cm wide: set
  `"emitter_pitch": 2.1` so that the clusters have room, and run the design again.
- **Boards of one's own over the tank (default, `"panels"`):** `node tools/ledcraft.mjs board design.json kicad` makes a KiCad project for each kind of board, placed and
  routed: ordinary FR-4, LEDs below, drivers and Pico above, plugged into each other edge to edge with pin and socket strips. No wires to solder, no heatsink. `wiring.md` tells
  which strip goes where. Ask which maker, and set `"board": { "width": 570, "height": 470 }` to the largest board they make, or solder if they are to solder. See "The boards" below.
- **Small LED boards (`"board": { "build": "tiles" }`):** one small aluminium board for each cluster and a controller board, wired by hand, screwed to a
  heatsink. Worth it in a large lamp, where it takes far fewer driver modules, or when clusters are to stand at chosen places.
- **Everything on one large board:** `"board": { "build": "one" }`, two copper layers on aluminium. No wiring, but several times the price: only if
  the user asks for it.
- **Into an old lamp's case:** its opening as the lamp's place. Take the old ballast, igniter and all mains parts out; the new supply stays outside.

## The boards

Read [hw/README.md](../../hw/README.md) first: what each part is there for, and what ordering costs. They take `"driver": "pwm"` and a current the
driver module is made for (350, 500, 700 or 1050 mA).

1. `node tools/ledcraft.mjs board design.json kicad`. Every line with `WRONG` is mended in the design, and the board made again.
2. **Supply:** one supply for the whole lamp. 12 to 24 V gives two round jacks, either polarity; more gives terminals. The boards over the tank make their own 5 V. For an old laptop supply:
   `"supply": 19`, and compare the amperes in the README of the board with the controller with the supply's label.
3. **The LED chosen decides the pads.** Hold its data sheet against `LED_3535`: size, which side is +, and that the heat pad is not joined to
   either. If they differ, change the pads in `LED` in `designer/board.js` and make the board again.
4. **Changes by hand or with PCBCraft:** the folder of a packed ZIP is laid out as PCBCraft has its projects. Put it into the user's workspace
   (`pcbcraft home` tells where) and use its name: `pcbcraft check NAME`, `pcbcraft move`, `pcbcraft route`. LEDs are moved in the design, not on the
   board. A new board from the design overwrites the old one: agree with the user first.
5. **The driver modules** are NLDD-H on pins (350, 500, 700, 1050 mA). They and the strips between boards go on by hand after the maker has soldered the LEDs. Only
   `"build": "one"` takes the older LDD-HS, which is going out of production: find the modules first, or advise against that build.
6. **Before ordering:** fill the zones, run KiCad's checks, have someone review them. Boards over the tank: FR-4, 2 layers. Boards of one
   kind are alike, but `parts.csv` has parts for the controller's board alone. Small LED boards: aluminium, 1 layer, one for each cluster. For one large board ask the maker about two layers with the metal **at the bottom**, the vias and the size. Say that no such board
   has been built yet.
7. **Heat:** boards over the tank need the housing's fan, or as bare boards moving air above and below, nothing else. For the other two `show` gives the heatsink: paste and four screws under every LED board; the thermometer of each to the controller, as `wiring.md` says.

## The housing

`node tools/ledcraft.mjs housing design.json housing` (it is in the ZIP too, under `housing/`) gives a README with the order of work, `cutlist.csv`, `shopping.csv`, and the
lid and shield as DXF for a laser cutter and SVG to print 1:1. Go through it with the user:

1. **What do they have?** A mitre saw and clamps are enough for oak. The lid and shield can be ordered cut. Without tools: ask a joiner, with the same files.
2. **Measure the tank first**, the outer edges of the glass and the braces: legs of 3 mm bar go outside the glass, and need room there.
3. **Boards before wood.** Order the lid when the boards are final: its holes come from them. A board moved by hand moves its holes when the files are made from the same package.
4. The fan is a **5 V** one with four pins and blows **down into** the lamp: room air in, damp out. Below the fan nothing taller than 15 mm.
5. Weight is in the README: a lamp on wires hangs from the ceiling's structure, not from the panelling, and by two ways each able to hold it.
6. Nobody has built one: check every size against the parts in hand before sawing, and send back what was wrong.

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
| `"stuck":true` under `fan` | the fan's plug, dust, a 12 V fan, or one without a turn signal; no fan at all: `++fan 0` |
| One figure of `temps_c` well above the others | that LED board: screws, paste, air blocked |
| Boards after one place are dark or dim | the strips there: pushed fully together, every pin soldered, + pins left out only where `wiring.md` says, and supply on every board it names |
| Fuse F1 blows at full power | the current: a fuse carries three quarters of its figure for good. A higher supply voltage; never a larger fuse behind the round jacks |
| Full light while starting | the pull-downs |
| Weakest level is bright, then off | the driver's floor: 10 % with an analog input. `deep` or `pwm` |
| Stripes on video | PWM dimming at 1 kHz: another driver |
| One colour dead | that string: a reversed or open LED stops all of it |
| Less light than calculated | measure the current, then the LED's real figures, dirty cover, water colour |

## Measure and give back

PAR under a cluster and between clusters, in air and at the target depth, each colour alone. Put it beside the page's
figure, name the meter, and offer the user to open an issue with it.
