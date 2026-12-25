# LedCraft

An aquarium lamp made for one tank: its shape, its depth, and what lives in it, in salt water or fresh. You draw the
tank or tell your AI assistant about it; LedCraft works out the LEDs, where they go, the drivers, the light in the
water, and the settings of the controller, a Raspberry Pi Pico with Wi-Fi, Bluetooth and USB.

**[Open the design page](https://hardcraft-ai.github.io/ledcraft/designer/)** (runs in the browser, sends nothing anywhere)

![The design page: a tank that narrows towards the back, its light in three dimensions and from above, the day and the circuit board](docs/img/designer.jpg)

> **Status:** just started (December 2026). The design page, the command line tool, the AI skills and a first firmware
> exist. **No lamp has been built or measured, and the firmware has not run on a board.** The light figures are
> calculated: the table below says exactly what was checked and how.

## What it does

- **Any shape.** Rectangle, trapezoid, corner, bow front, round, L, or your own corners dragged with the mouse. The LED clusters
  spread evenly over it, and you move them where the corals or the plants are.
- **Made for the depth.** You say how much light you want and how deep. Light is followed through lens, surface and
  water, each colour by itself: red is lost first in clear water, blue in yellowed water.
- **Salt or fresh.** Starting points for stony and soft corals, for easy and demanding plants, and for fish alone: the
  mix of colours, the amount, the length of the day, and a slow start for animals new to the lamp.
- **See it first.** The tank in three dimensions, the light from above at any depth, the whole day played through.
- **LEDs you choose.** Counts, colours and current are yours to change; put the figures of the part you buy in the
  design file and everything follows.
- **The circuit boards too, and cheap ones.** One button makes a small LED board, the same for every cluster, one copper layer on
  aluminium, and a controller board with the drivers and the Pico, routed in front of you with [PCBCraft](https://hardcraft.ai/pcbcraft/)'s
  engine and shown in its 3D view. You get KiCad projects with 3D models, and a list of which wire goes where. Or everything on one
  large board.
- **Cool enough.** It works out the temperature of the LEDs and the heatsink the lamp needs. Every LED board has a thermometer,
  and the lamp dims itself when one gets hot.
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
| Firmware (`fw-pico/`) | Builds for Pico 2 W, Pico 2 and Pico W. The lamp's logic is tested on a computer. Not run on a board. |
| Heat | Worked out from the LEDs to the air, the way through the board on a grid (`test/thermal.mjs`). Not measured. |
| Circuit boards (`designer/board.js`) | Made from the design: schematic, board, parts list, 3D models. The boards of seven lamps, both ways of building, passed KiCad's electrical and design rule checks with no errors and schematic and board alike. **No board has been ordered or built.** What it rests on: [hw/README.md](hw/README.md). |
| AI skills (`skill/`) | First versions. |

## Use it from the command line

```sh
node tools/ledcraft.mjs show examples/corner-reef.json          # what the design gives
node tools/ledcraft.mjs files examples/corner-reef.json out     # LED places, strings, controller settings
node tools/ledcraft.mjs board examples/round-retrofit.json board # the circuit boards: KiCad projects, routed
node tools/ledcraft.mjs pack examples/round-retrofit.json lamp.zip # everything in one file, to open on the page or with an AI
node tools/ledcraft.mjs link examples/corner-reef.json          # the design page with this design in it
```

A design file holds only what differs from the defaults; `node tools/ledcraft.mjs presets` shows everything there is.

## The controller

A Raspberry Pi Pico 2 W by default, on [craftcore](https://github.com/hardcraft-ai/craftcore): the same line protocol
over USB, Wi-Fi and Bluetooth as every Hardcraft device, updates over the air, and a console in the browser. Eight
channels, a day of up to twelve points, sunrise and sunset, moonlight that follows the real moon, a slow start over
weeks, and dimming by the hottest of up to eight LED boards. It goes on by itself when the network is down. Commands:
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
