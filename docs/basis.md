# What the figures rest on

Everything the engine assumes, where it comes from, and how sure it is. Written so that a person or an AI assistant can
correct one figure without guessing why it is there.

## Water

- **Pure water**: absorption by wavelength as measured by Pope and Fry (1997), from the table at
  <https://omlc.org/spectra/water/data/pope97.txt>, turned into 1/m. At 450 nm it is 0.009, at 660 nm 0.41: through
  60 cm, 99 % of the blue and 78 % of the red is left.
- **Yellowness** (`tint`): what dissolved matter absorbs, given at 440 nm and falling with wavelength as
  exp(−0.015 · (nm − 440)). The defaults, 0.10 1/m for a reef and 0.40 1/m for a planted tank, are **our assumption**. Tannins
  from wood give much more. Measure it if you can: the same light at two depths.
- Scattering is left out. In a tank, the spreading of the light takes more than the water does.

## Light

- A lens is taken as an even bell: intensity falls as a power of the cosine, to half at half the beam angle. Real lenses
  have edges and rings: use the maker's curve, or measure, before a large order.
- The surface is flat and the refractive index 1.34 for all water. Reflection by Fresnel's formulas. Ripples move light
  about but do not change the mean much.
- `optics` 0.88: what passes a lens. `cover` 0.92: what passes one clean sheet between LEDs and water: the housing's shield, or a cover glass under bare boards. Use 0.85 for both, 1 for neither. Typical values;
  salt on the glass takes more.
- Glass walls send much of the light that hits them back into the tank. That is **left out**: near the walls the real
  figure should be higher than the page says.
- PAR here is the photons from 400 to 700 nm on a level surface, µmol/m²/s.

## How much light

| Preset | Middle of | Source |
|---|---|---|
| SPS 275 | 200 to 350 | Bulk Reef Supply, [lighting schedule](https://bulkreefsupply.com/content/post/best-reef-tank-lighting-schedule) |
| LPS 100 | 50 to 150 | Bulk Reef Supply, [PAR and schedules](https://www.bulkreefsupply.com/content/post/par-and-reef-tank-lighting-schedules-whats-the-ideal-program-for-led-aquarium-lighting-reef-faqs) |
| Soft corals 75 | 75 to 150, its low end | the first of the two |
| Demanding plants 100, easy 30 | sources disagree by a factor of three | [Aquarium Co-Op](https://aquariumcoop.com/blogs/aquarium/par-for-planted-tanks) calls 40 and up high; [BucePlant](https://buceplant.com/blogs/aquascaping-guides-and-tips/lighting-requirements-for-a-planted-aquarium) calls 75 to 100 low |

These are shops' advice, not science, and species differ. The colour mixes and the length of the day are our starting
points within what those sources describe.

## The slow start

- **Reef: 50 days from 50 %**, as the [Red Sea ReefLED G2 manual](https://g1.redseafish.com/wp-content/uploads/2025/02/ReefLED-G2-Manual_ENG_V25B-portrait.pdf)
  advises for tanks new to LEDs. Look at the corals every day and lengthen it if they pale.
- **Planted: 28 days from 50 %** is **ours**. The published advice shortens the day instead:
  [Tropica](https://tropica.com/en/guide/get-the-right-start/growing-in/) says 6 hours for the first two or three weeks.

## LEDs

`designer/data.js` holds typical 3535-size LEDs at 700 mA with a warm chip, on the careful side:

- Royal blue, deep red and white: Cree's [XP-G3 data sheet](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/8859/XLamp_XPG3.pdf)
  gives more light per watt at 350 mA (about 70 % of the power for royal blue, 80 % for red); the cheaper parts many
  will buy give less.
- Violet: parts differ from 28 % to 53 %. We use 45 %, and **found no confirmed figure for 420 nm**.
- Blue, cyan and green: from an older data sheet and rough conversion from lumens. The least sure figures here.
- Efficiency falls by 12 % from zero to 700 mA, in a straight line: an approximation.

When a part is chosen, put its own figures into the design file:

```json
"emitters": { "royal": { "name": "Maker PART 450 nm", "lines": [[450, 20, 1]], "wpe": 0.62, "vf": 2.9, "max": 2000 } }
```

`lines` is `[peak nm, width at half height nm, share of the power]`, one line for a coloured LED and two for a white; `wpe` is light
power out by electric power in, at 700 mA and the temperature it will have. Photons per joule are nm / 119.6.

## Heat

All of it is worked out, nothing measured. From the light-giving chip outwards:

| Step | Figure | From |
|---|---|---|
| Electric power that is not light | from `wpe` above, about half | the LED figures |
| Chip to the LED's heat pad | 9 K/W | **our careful assumption** for 3535 parts, many are better. Your part's own: `"rth"` in `emitters` |
| Heat pad to the aluminium | 15 K/W on the small LED boards, 19 K/W on the one large board | worked out on a grid by `test/thermal.mjs`: 35 µm copper, 0.1 mm of insulation of 1 W/mK. The large board has a second layer of insulation |
| Heat pad to the board, ordinary FR-4 | 19 K/W | set so that the page is never below the ring-by-ring solution of `test/thermal.mjs`: two layers of 35 µm copper, four fifths of it left, 1.5 mm of FR-4 of 0.3 W/mK, four vias, patches of 15 to 170 cm² |
| FR-4 board to the air | 15 W/m²K, both faces together | as for the dark sheet: solder mask radiates well. Still air on both sides |
| A driver module's loss | at 48 V 0.86 W for 500 mA, 1.1 W for 700 mA; less at a lower supply; a tenth of a watt when dark | read off the efficiency curves of the NLDD-H's data sheet, within 0.2 W; dimming taken as on and off |
| LED board to heatsink | 2 K·cm²/W | **our assumption** for paste and a not quite flat surface |
| Heatsink to air | what the page asks for, or `cooling.sink` | |
| A level aluminium sheet | 15 W/K for a square metre painted or anodised dark, 6 bare | textbook formulas for a level plate 30 cm wide in still air, 27 °C above it, both sides together: about 6 by air, and 13 by radiation if dark (1 if bare); less a fifth, as no room is ideal |

### In the housing

Boards in a frame with a lid and a shield give their heat up by radiation to the lid, by air to the room the fan brings, and a
little through the shield. `rise()` in `designer/housing.js` solves the balance; the figures are in `HEAT.house` in `designer/data.js`:

| Step | Figure, W/m²K | From |
|---|---|---|
| Air above the boards, no fan | 2 | textbook, warm face up in a closed space 40 mm high, with parts in the way |
| Air above the boards, fan at full speed | 1.9 divided by the side in metres of the square that one fan cools, at most 10; falls with the root of the speed | **our estimate** for a jet that spreads along the board |
| Radiation to a painted or anodised lid; to a wooden or dark face | 5; 5.8 | black-body radiation at 45 °C, less what the surfaces reflect |
| Lid's outer face; shield's lower face | 9; 8 | still room air and radiation |
| Air the fan moves | 25 m³/h of the 55 that an 80 mm fan gives in the open | **our estimate**: guard, dust filter and the 8 mm gap round the shield hold it back |

- For the default lamp, 100 × 50 cm over a reef, that makes 49 °C under the LEDs at midday, 52 °C if the fan stops and 45 °C for bare boards.
- The fan starts at 38 °C and is at full speed at 52 °C. **It is not needed to keep an ordinary lamp alive**; it keeps the LEDs cooler, which
  they repay in years, and keeps damp and salt out because it blows room air in.
- The page works with the heat of midday; the lid is taken as painted or anodised. Bare aluminium radiates hardly at all: several degrees more.

### Good to know

- The heatsink is sized for **midday**, not for every LED full: the firmware dims a lamp that gets hot. The tool tells both temperatures.
- The defaults: 28 °C of air, 55 °C at the LED boards. Under a closed hood the air is warmer: measure and set it.

## Checking a built lamp

Until someone does this, the figures are calculated only. With a PAR meter: every colour alone at full current, under a
cluster and between clusters, in air, at 10 cm and at the target depth. Compare with the page, write both down with the
meter's name, and open an issue. That is the most valuable thing to add to this repository.

## Prices

Read on 25 December 2026, nothing ordered. `designer/cost.js` has the figures; dollars are taken at 1.07 for a euro. The tax you give is added
to boards and parts; what is bought in shops has it already.

| What | From |
|---|---|
| Boards, JLCPCB | their calculator, 5 and 10 pieces of 2-layer FR-4 of several sizes, with the extra for large boards; a curve is drawn through them |
| Soldering, JLCPCB | set-up, stencil and part fees of their calculator on other boards. The LEDs themselves are among the parts. JLCPCB solders two of a kind at the least; the page asks for one unless you say more |
| Boards, PCBWay | their calculator, 5 pieces from 250 to 466 mm; soldering at its lowest price; delivery as shown to the United States |
| Boards, AISLER | the formula they publish, sets of 3, delivery included. Soldering is not published: ask |
| LEDs, modules, Pico, converter, plugs | single pieces at a large seller |
| Clear acrylic, camera | a shop's price |
| Oak, lid, fan, legs, cutting, workshop, strips between the boards, supply where marked | **our guess**, wide on purpose |
