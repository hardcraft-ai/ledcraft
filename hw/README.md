# Hardware: boards made from the design

There is no fixed board here. `designer/board.js` makes them for each lamp: "Make the boards" on the design page, or
`node tools/ledcraft.mjs board DESIGN.json DIR`. **None has been ordered, built or tested.**

## Three ways to build, `board.build` in the design

**`panels` (default): boards that cover the tank and plug into each other.** Ordinary FR-4, two layers, 1.6 mm. The tank's outline, 2 cm in from the
glass, is divided into boards of at most `board.width` × `board.height` (570 × 470 mm), as few as it goes. A straight tank takes one board several
times over; other shapes take a few kinds.

- **LEDs alone on the lower side**, one by one and evenly spread, each colour as far from its own kind as it gets. All the rest is on the upper
  side: dry, and out of the light.
- **Every board drives its own LEDs.** One has the controller, a thermometer and the jacks or terminals. In a straight tank all are the same
  board, and `parts.csv` tells which parts go only on that one.
- **Boards plug into each other, edge to edge:** a strip of 2 x 8 pins bent to the side on one, a socket strip on the other, both on the upper
  side: J41 on the left edge, J42 right, J43 front, J44 back, as seen from above in the tank's own directions. Four contacts supply, four or more
  return, up to eight dimming. The joints make a tree: along each row, and from row to row once; `wiring.md` lists them. A joint carries 6 A at most by our own limit,
  1.5 A a contact. A larger lamp gets its supply at several boards, and the joints between those parts go without their + pins. The strips carry no weight.
- **No heatsink.** The copper of both layers cools the LEDs, 40 to 60 °C in the lamps we tried on paper: [docs/basis.md](../docs/basis.md#heat).
- **What it costs in drivers:** at least one module for each colour on every board. A 4 m tank takes four times as many as with
  `tiles`; for lamps of up to four boards the difference is small.
- **Size:** makers take more than one thinks as a bare board (JLCPCB says 670 × 600 mm for two layers), but less when they solder too
  (500 × 460 mm there). The design page estimates the price.

The two others:

| | `tiles` | `one` |
|---|---|---|
| Boards | A small LED board for every cluster, all alike, and one controller board, joined with wires | Everything on one board as large as the lamp |
| LED side | **One** copper layer on aluminium, 1.6 mm | **Two** copper layers on an aluminium base, 1.6 mm |
| Rest | Ordinary FR-4, two layers | on the same board |
| Price of the boards, a lamp of about 100 × 50 cm | about 78 US dollars: ten LED boards of 43 × 60 mm 32.20, five controller boards of 130 × 130 mm 45.71 | about 740 US dollars for five of 512 × 332 mm |
| Good | Cheap, small, many makers do it. A broken board is changed alone | No wiring |
| Bad | Wires to solder: two for each colour on every board | Few makers do two layers on aluminium |

Prices are from PCBWay's calculator on 25 December 2026, the smallest order, without shipping, duty and tax. They follow the size: up to
100 × 100 mm is the cheapest class.

## Ordering

- **Boards over the tank (`panels`):** FR-4, 2 layers, 1.6 mm, white solder mask if it costs no more. If the maker solders, the LED side alone.
- **LED boards (`tiles`):** aluminium, 1 layer, 1.6 mm, white solder mask, black print. Heat conductivity 1 W/mK, the cheapest, is what the figures
  are worked out with.
- **Controller board (`tiles`):** FR-4, 2 layers, 1.6 mm.
- **One large board (`one`):** aluminium, 2 layers. On PCBWay's form choose **"Metal base on the bottom side"**: the form's own choice, "Metal core
  in the middle", is another build with copper on both faces. Ask any maker about the vias, which end above the metal, and
  about the size: about 600 × 500 mm is a common limit.

## What is on them

| What | How | Why |
|---|---|---|
| LEDs | 3535 size. LED boards: the heat pad's copper widens above and below the LED and is joined to nothing. One board: on ground copper with four vias | The heat pad must have no contact to + or −: check the LED's data sheet |
| Wire pads | 5 × 3.4 mm on the LED boards | On aluminium they need a strong iron or a hot plate |
| Drivers | Mean Well NLDD-350H, 500H, 700H or 1050H, one for each string ([data sheet](https://www.meanwell.com/Upload/PDF/NLDD-H/NLDD-H-SPEC.PDF), read 25 December 2026) | 10 to 56 V in, 4 V less out, **6 V at the least**: every string has LEDs enough for that. Dimmed at 1 kHz straight from the Pico. An open dimming input gives full light, so each channel has a 10 kΩ pull-down. For air of 50 °C at most: the page works out the air in the housing. On nine pins, soldered by hand after the LEDs; the pins come out on the LED side |
| Driver on one large aluminium board | Mean Well LDD-…HS, surface mounted | Pins do not go through aluminium. **Going out of production**: marked obsolete at a large seller, none in stock (25 December 2026) |
| Joints J41 to J44 | Pin strip and socket strip, 2 x 8, 2.54 mm, right angle: pins 6 mm long, socket 8.5 mm deep | Common sizes from many makers, drawn after KiCad's own library. Nobody has plugged two of these boards together yet |
| Controller | Raspberry Pi Pico 2 W on two surface-mounted socket strips of 16 ([data sheet](https://datasheets.raspberrypi.com/picow/pico-2-w-datasheet.pdf)) | Easy to change. Its last four pins a side, and the aerial, stand out over the edge |
| Supply up to 24 V | Two DC jacks, 5.5 × 2.1 mm ([PJ-036AH-SMT-TR](https://www.sameskydevices.com/product/resource/pj-036ah-smt-tr.pdf)) and 5.5 × 2.5 mm ([PJ-036BH-SMT-TR](https://www.sameskydevices.com/product/resource/pj-036bh-smt-tr.pdf)), four Schottky diodes, a 5 V converter ([TSR 0.5-2450SM](https://www.tracopower.com/products/tsr0.5sm.pdf)) | Old laptop supplies: either polarity, 5 A at most. The second jack is fed through the switch of the first: a plug in J1 cuts J2 off |
| Supply above 24 V | Terminals, and a 5 V converter for 9 to 72 V ([R-78HB5.0-0.5](https://recom-power.com/pdf/Innoline/R-78HB-0.5.pdf)). The one large board on aluminium takes 5 V, 0.5 A from outside instead | For lamps of more than about 100 W: one supply for all of it |
| Fan headers J61, J62 | Four pins: ground, 5 V, turn signal, speed, through Q1 (2N7002). Boards over the tank only | Q1 turns the signal round: without a working controller the fan runs at full speed |
| Panel header J63 | Box header 2 × 5, 2.54 mm: 3.3 V, ground, display and knob | For a knob and a display in the housing; no firmware for it yet |
| Holes | M3, clear of the fans; the housing's drawings are made from them | The boards hang from the lid on spacers |
| Fuse F1 | A changeable NANO2 size fuse in a holder ([Littelfuse 154](https://www.littelfuse.com/~/media/electronics/datasheets/fuses/littelfuse_fuse_154_154t_154l_154tl_datasheet.pdf.pdf)), right after the jacks | A supply may go on feeding a short of a few amperes; copper and a jack do not stand it for long. A fuse carries three quarters of its figure for good: the smallest that does is chosen, 5 A at most behind the jacks |
| Suppressor D6 | SMCJ24A behind the jacks; for wires the SMCJ type at least 5 % above the supply | Short spikes. With + and − swapped at the wires it conducts and blows F1 |
| Capacitor C3 | 100 µF electrolytic at the drivers' supply | **The one that matters when a live plug goes in.** The cable and the small ceramic capacitors ring: by our calculation 24 V swings to about 43 V, and the 5 V converter stands 32 V. With the electrolytic beside them it stays at 24 V. D6 alone starts at 27 V and is at 39 V at its full current: not enough |
| Temperature | A 10 kΩ NTC on every LED board, up to eight, to the Pico through a 74HC4051 analog switch | The firmware goes by the hottest and dims. The switch's own resistance makes it read a degree or two low when hot |

## Things to know

- **The supply voltage in the design is the lowest one the lamp will get.** Strings are made short enough for it: at least 4 V are
  left for the driver, and 1.2 V for the diodes behind the round plugs. A lamp made for 19 V also runs on 24 V; on 12 V its strings stay dark or dim. Below
  about 12 V at the plug the drivers do not start, so 5 V is not enough, and neither is a USB port: that feeds the Pico alone.
- **A laptop supply has its own limit.** The page gives the current with all LEDs full; the supply must give that. Plugs of other
  sizes, and supplies that ask for a signal from the computer, need an adapter.
- **A higher voltage makes a smaller controller board:** longer strings, fewer drivers.
- F1, D6 and C3 do not help against a supply of too high a voltage, and nobody has tried them on a real board.
- The ground areas are filled in KiCad (key **B**): the page leaves them open.
- The 3D models in `ledcraft.3dshapes` are drawn from plain shapes in `designer/models.js`: right in size and height, plain to look at.

Figures the footprints rest on are from the data sheets above, each drawn anew. Hardware files that come here:
CERN-OHL-S-2.0 ([LICENSE](LICENSE)). A board you make from your own design is yours.
