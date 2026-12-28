# LedCraft

An aquarium lamp made for one tank: its shape, its depth, and what lives in it, in salt water or fresh. You draw the
tank or tell your AI assistant about it; LedCraft works out the LEDs, where they go, the drivers, the light in the
water, and the settings of the controller, a Raspberry Pi Pico with Wi-Fi, Bluetooth and USB.

**[Open the design page](https://ledcraft.hardcraft.ai/)** (runs in the browser, sends nothing anywhere)

![A drawing of a finished lamp, oak frame and grey aluminium lid, standing on legs on a reef tank with corals and fish](docs/img/finished.jpg)

*Drawn by the design page from the design, not a photograph: nobody has built one yet.*

![The design page: a tank, its light in three dimensions and from above, the day and the circuit board](docs/img/designer.jpg)

> **Status:** just started (December 2026). The design page, the command line tool, the AI skills and a first firmware
> exist. **No lamp has been built or measured, and the firmware has not run on a board.** The light figures are
> calculated: the table below says exactly what was checked and how.

## What it does

- **Any shape.** Rectangle, trapezoid, corner, bow front, round, L, or your own corners dragged with the mouse. The LEDs
  spread evenly over it.
- **Made for the depth.** You say how much light you want and how deep. Light is followed through lens, surface and
  water, each colour by itself: red is lost first in clear water, blue in yellowed water.
- **Salt or fresh.** Starting points for stony and soft corals, for easy and demanding plants, and for fish alone: the
  mix of colours, the amount, the length of the day, and a slow start for animals new to the lamp.
- **Five steps.** Your tank and wishes, the light and its LEDs, the boards made, what it costs, the finished lamp.
- **Standard or Expert.** Standard asks a few plain things, such as how bright and how deep, and works out the LEDs, their colours and the
  boards. Expert shows every figure: PAR, spectrum, lens, current, heat. The design is the same, and one can change over at any time.
- **See it first.** The finished lamp on your tank, with corals or plants and fish in its light at any hour. The tank in three dimensions, the light from above at any depth, the whole day played through.
- **LEDs you choose.** Counts, colours and current are yours to change; put the figures of the part you buy in the
  design file and everything follows.
- **The circuit boards too, no wiring.** Ordinary two-layer boards cover the tank, none larger than the size you give (570 × 470 mm to
  start with), and plug into each other edge to edge. The LEDs are at their right places on the lower side, the drivers and the Pico
  above. Routed in front of you with [PCBCraft](https://hardcraft.ai/pcbcraft/)'s engine, shown in its 3D view, taken along as KiCad projects
  with 3D models. Two other ways to build are there: [hw/README.md](hw/README.md).
- **A lamp, not only boards.** A frame of oak or aluminium, a lid of aluminium or plywood, a clear shield, one quiet fan, on legs
  or on wires. The package has the saw list, the shopping list and drawings that a laser cutter takes.
- **The finished lamp in your finish.** Oiled, white, brown or black oak; silver, black, bronze or white aluminium: seen in 3D over your tank, with an estimate of what it costs to have
  it built, and a form to ask for a quote. Requests wait in a queue for now: a workshop to build the lamps is still being looked for. One pays for the work, never for the design: all the files stay free.
- **What it costs, before you start.** Boards and soldering at three makers, parts, housing by who makes it, and the same lamp on boards of other
  sizes. An estimate from the makers' own calculators on a day that is told, not an offer.
- **A camera, if you like**, at the end glass: coral spawning at night, a time-lapse. [Its program](camera/README.md) keeps a clip when many small grains rise in the dark; **tried with made-up pictures only so far**.
- **Cool without a heatsink.** The LEDs stand apart, so that each has copper to cool on, and the fan runs as fast as the heat asks. The page
  tells how warm it gets, and the lamp dims itself when it gets hot.
- **Power from a drawer.** Up to 24 V the controller takes the supply of an old laptop or the like: two sizes of round plug,
  either way round, with a fuse and surge protection. Larger lamps run on 48 V.
- **Take it along, bring it back.** One ZIP has the design, the board, the settings and the AI skills. Open it on the page
  again, go on with an AI assistant, or put it into your PCBCraft workspace as it is.
- **AI does the work.** [skill/ledcraft](skill/ledcraft/SKILL.md) designs the lamp with you by talking,
  [skill/ledcraft-build](skill/ledcraft-build/SKILL.md) takes it to drivers, wiring, controller and board.

## What exists

| Part | State |
|---|---|
| Engine (`designer/engine.js`) | Checked against a closed formula (a bare LED in air), against the total light (nothing lost or made), and against a separate ray-by-ray calculation through the water's surface. Not compared with a measurement. Light reflected by the glass walls is left out, so a real tank should be somewhat brighter near them. |
| Design page (`designer/`) | Works; tested in Chrome by a script that uses it (`test/page.mjs`). |
| LED, water and animal data (`designer/data.js`) | Typical figures with sources in [docs/basis.md](docs/basis.md). The LED efficiencies are typical ones, not a chosen part's. |
| Command line (`tools/ledcraft.mjs`) | Works on the same engine: figures, LED places, strings, controller settings. |
| Camera (`camera/`) | Finds made-up spawning on a computer and leaves bubbles, snow, dirt and fish alone. Not run with a camera, no real spawning seen. |
| Firmware (`fw-pico/`) | Builds for Pico 2 W, Pico 2 and Pico W. The lamp's logic is tested on a computer. Not run on a board. |
| Heat | Worked out from the LEDs to the air, the way through the board on a grid (`test/thermal.mjs`). Not measured. |
| Circuit boards (`designer/board.js`) | Made from the design: schematic, board, parts list, 3D models. The boards of twelve lamps, all three ways of building, passed KiCad's electrical and design rule checks with no errors and schematic and board alike. **No board has been ordered or built.** What it rests on: [hw/README.md](hw/README.md). |
| Housing (`designer/housing.js`) | Sizes, saw list and drawings made from the design; the drilled holes are tested against the boards. Heat, weight and air worked out. **Not built.** |
| Picture of the finished lamp (`designer/scene.js`, `designer/life.js`) | To look at: colours and brightness are made for the eye, the figures are in the other views. The animals and plants are drawn by the program, of no particular tank. |
| Prices (`designer/cost.js`) | Rows are marked as read from a maker or seller, or as our guess: [docs/basis.md](docs/basis.md#prices). Nothing has been ordered. |
| Driver modules | The boards take the NLDD-H, which was sold and in stock on 25 December 2026. Only the build on one large aluminium board still needs its predecessor, which is going out of production. |
| AI skills (`skill/`) | First versions. |

## Use it from the command line

```sh
node tools/ledcraft.mjs show examples/corner-reef.json          # what the design gives
node tools/ledcraft.mjs files examples/corner-reef.json out     # LED places, strings, controller settings
node tools/ledcraft.mjs board examples/round-retrofit.json board # the circuit boards: KiCad projects, routed
node tools/ledcraft.mjs housing examples/planted-120.json housing # saw list, shopping list, drawings of lid and shield
node tools/ledcraft.mjs cost examples/planted-120.json          # what it costs, about, by maker and board size
node tools/ledcraft.mjs pack examples/round-retrofit.json lamp.zip # everything in one file, to open on the page or with an AI
node tools/ledcraft.mjs link examples/corner-reef.json          # the design page with this design in it
```

A design file holds only what differs from the defaults; `node tools/ledcraft.mjs presets` shows everything there is.

## The controller

A Raspberry Pi Pico 2 W by default, on [craftcore](https://github.com/hardcraft-ai/craftcore): the same line protocol
over USB, Wi-Fi and Bluetooth as every Hardcraft device, updates over the air, and a console in the browser. Eight
channels, a day of up to twelve points, sunrise and sunset, moonlight that follows the real moon, a slow start over
weeks, a fan that follows the heat, and dimming when the boards get hot, by up to eight thermometers. It goes on by itself when the network is down. Commands:
[fw-pico/README.md](fw-pico/README.md).

## Safety in short

Mains voltage stays in a bought, closed supply, away from the splashes. The lamp runs on 60 V DC or less. Everything
above the water is made to stand salt spray, and hangs so that it cannot fall in. More in
[docs/wiring.md](docs/wiring.md).

## Licences

Code and data: Apache-2.0 ([LICENSE](LICENSE)). Documentation: CC BY 4.0 ([docs/LICENSE](docs/LICENSE)). Hardware design
files: CERN-OHL-S-2.0 ([hw/LICENSE](hw/LICENSE)). `designer/pcbcraft.wasm` and `designer/viewer/` are PCBCraft's engine and board
view, Apache-2.0; the view uses three.js, MIT ([NOTICE](NOTICE)). A board you make from your design is yours. Original work only: [CONTRIBUTING.md](CONTRIBUTING.md).

[LedCraft](https://hardcraft.ai/ledcraft/) is part of [Hardcraft](https://hardcraft.ai): open bench tools for embedded developers, designed with AI.
