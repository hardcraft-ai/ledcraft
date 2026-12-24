# Hardware: one board, made from the design

There is no fixed board here. `designer/board.js` makes one for each lamp: "Make the board" on the design page, or
`node tools/ledcraft.mjs board DESIGN.json DIR`. **None has been ordered, built or tested.**

| What | How | Why |
|---|---|---|
| Base | Aluminium, two copper layers, 1.6 mm | Heat goes into the metal; the second layer lets strings cross. Everything is surface mounted on one side: a pin through the board would touch the metal |
| Size | The clusters and a margin round them, a mirror image of the plan from above | The parts look down into the water |
| LEDs | 3535 size, heat pad on ground copper with four vias to the lower layer | The heat pad must have no contact to + or −: check the LED's data sheet |
| Drivers | Mean Well LDD-…HS, one for each string ([data sheet](https://www.meanwell.com/Upload/PDF/LDD-H/LDD-H-SPEC.PDF)) | 9 to 56 V in, up to 3 V less out, dimmed at 1 kHz straight from the Pico. An open dimming input gives full light, so each channel has a 10 kΩ pull-down |
| Controller | Raspberry Pi Pico 2 W on two surface-mounted socket strips of 16 ([data sheet](https://datasheets.raspberrypi.com/picow/pico-2-w-datasheet.pdf)) | Off the hot metal and easy to change. Its last four pins a side, and the aerial, stand out over the edge: a radio does not work above metal |
| Supply up to 24 V | Two DC jacks, 5.5 × 2.1 mm ([PJ-036AH-SMT-TR](https://www.sameskydevices.com/product/resource/pj-036ah-smt-tr.pdf)) and 5.5 × 2.5 mm ([PJ-036BH-SMT-TR](https://www.sameskydevices.com/product/resource/pj-036bh-smt-tr.pdf)), four Schottky diodes, a 5 V converter ([TSR 0.5-2450SM](https://www.tracopower.com/products/tsr0.5sm.pdf)) | Old laptop supplies: either polarity, 5 A at most. The second jack is fed through the switch of the first: a plug in J1 cuts J2 off |
| Supply above 24 V | Wire pads for it, and for 5 V, 0.5 A to the controller | For lamps of more than about 100 W. No protection against a wrong polarity |
| Temperature | 10 kΩ NTC in the middle cluster | The firmware dims a hot lamp |

## Things to know

- **The supply voltage in the design is the lowest one the lamp will get.** Strings are made short enough for it: at least 4 V are
  left for the diodes and the driver. A lamp made for 19 V also runs on 24 V; on 12 V its strings stay dark or dim. Below
  10 V the drivers do not start, so 5 V is not enough, and neither is a USB port: that feeds the Pico alone.
- **A laptop supply has its own limit.** The page gives the current with all LEDs full; the supply must give that. Plugs of other
  sizes, and supplies that ask for a signal from the computer, need an adapter.
- **Not every maker does two layers on aluminium.** Many offer one. Ask first, also about vias, which join the two copper layers and
  end above the metal, and about size: about 600 × 500 mm is a common limit.
- The ground areas are filled in KiCad (key **B**): the page leaves them open.
- Not in this version: a fuse, protection against voltage spikes, wires soldered to large pads made easier. On an aluminium
  board those pads need a strong iron or a hot plate.

Figures the footprints rest on are from the data sheets above, each drawn anew. Hardware files that come here:
CERN-OHL-S-2.0 ([LICENSE](LICENSE)). A board you make from your own design is yours.
