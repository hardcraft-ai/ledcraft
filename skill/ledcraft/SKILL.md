---
name: ledcraft
description: Design an LED lamp for an aquarium with the user by talking - the tank's shape and water depth, reef or fresh water, what lives in it, how much light at which depth, which LEDs and how many, where the clusters go, the lens, the day's curve and a slow start for animals new to it - and show the result on a page with the light in the water drawn. Use when the user wants an aquarium light, a reef or plant lamp, asks how much PAR a tank needs or gets, how many LEDs of which colour, wants to replace metal halide or fluorescent light with LEDs, has a tank of an odd shape, or has a LedCraft design file or link.
---

# Designing a lamp with LedCraft

You ask, the engine calculates, the user sees it on the design page and changes what they like. Never work out PAR, LED counts or
strings in your head: run the tool.

**Be honest about the state.** The figures are calculated and have not been compared with a measured lamp. Say so once,
when you show the first result.

## 1. Ask only what matters

Two or three questions at a time, in the user's own words, and take what they already said:

1. **Salt or fresh, and what lives there.** Corals: small-polyp stony, large-polyp, soft? Plants: easy, or demanding with CO₂? Or fish only.
   Mixed: design for what needs the most and place it under the brightest spot.
2. **The tank.** Shape and inner sizes; **the depth of the water**, not the glass height. An odd shape: the corners in cm, going
   round, or let the user drag them on the page.
3. **How deep are the animals that need the light?** Corals on rock in the middle: that depth. Carpet plants: the bottom. This sets the lamp
   more than anything else.
4. **How high can the lamp hang**, and is there a cover glass?
5. **What light have they had until now?** It decides the slow start.
6. **Is there a power supply already?** An old laptop's (19 V, 65 to 90 W) runs a small lamp: `"supply": 19`, the lowest voltage it will get.

7. **What should it look like?** By default a frame of oak with a grey aluminium lid, one quiet fan, on legs that stand on the glass:
   `"housing": { "frame": "oak", "finish": "oiled", "lid": "aluminium", "lid_finish": "silver", "hang": "legs", "fan": true, "rim": 3 }`. Finishes: oak `oiled`, `white`, `dark`, `black`;
   aluminium `silver`, `black`, `bronze`, `white`; lid of aluminium `silver`, `black`, `white`, of plywood `birch`. They change the look and the price, not the light. Else `"aluminium"` frame, `"plywood"` lid, `"wires"` from the ceiling;
   `rim` is the glass above the water in cm. `"frame": "none"`: bare boards, for a hood they have. A closed hood gets warm: `"cooling": { "ambient": 35 }`.

8. **A camera too?** `"camera": "side"`: a small box with night vision on the rim at an end glass, for coral spawning, a time-lapse, night life.
   Its program, parts and setting up are in `camera/README.md`. Say that it has been tried with made-up pictures only, on no camera and no real spawning yet.

Take defaults for the rest and say which you took.

## 2. Write the design file

Only what differs from the defaults (`node tools/ledcraft.mjs presets` lists everything):

```json
{
  "name": "corner-reef",
  "preset": "reef-lps",
  "tank": { "shape": "corner", "width": 70, "depth_front_back": 70, "water": 50 },
  "target": { "depth": 25 },
  "lamp": { "height": 25 }
}
```

Presets: `reef-sps`, `reef-lps`, `reef-soft`, `planted-high`, `planted-low`, `fish-only`. Shapes: `rect`, `trapezoid` (`width` in front, `back`), `corner`,
`bow`, `round`, `ell`; any other as `"outline": [[x, y], …]` in cm. `"cover"` is what the sheets between LEDs and water let through: 0.92 for the housing's shield (default), 0.85 with a cover glass too, 1 for bare boards over open water. Brown water from wood: `"tint": 1` or more.

## 3. Run it, read the notes, mend

```sh
node tools/ledcraft.mjs show design.json
node tools/ledcraft.mjs link design.json
```

Lines with `WRONG` must go. Lines with `look` are for you to weigh, and to tell the user if you leave them:

| Note | Try |
|---|---|
| Uneven | more `clusters`, wider `beam`, higher `height`. The narrow corners of a triangle stay dim: put shade lovers there, or a cluster by hand in `positions` |
| Much brighter near the surface | hang it higher with a narrower `beam`: the light then falls less with depth |
| Colours do not mix | fewer, fuller clusters closer together, or higher |
| Driver has no moonlight | `"driver": "deep"` or `"pwm"` |
| LEDs added so that all LED boards are alike | `counts` that divide by the number of boards, or leave `counts` out |
| Boards over the tank too warm | the fan on (`housing.fan`), an aluminium lid, less `mA` and more LEDs, a smaller `lamp.margin` (larger boards), cooler or moving air |
| Very many drivers | larger `board.width` and `board.height`, fewer colours, or `"board": { "build": "tiles" }` |
| LED boards too warm, or no heatsink is enough | a better heatsink (a smaller `cooling.sink`), more clusters, less `mA` |
| Too many LEDs for the purse | more `mA` (heat, shorter life), narrower `beam`, or a smaller `target.par` said aloud |

By default the LEDs are spread evenly over boards that cover the tank and cool by themselves. Clusters at chosen places (`positions`) need
`"board": { "build": "tiles" }`: then `show` also tells the heatsink, as K/W and as the size of a plain aluminium sheet: say it to the user, it is part of what they must buy.

A **deep tank** (over 60 cm) wants a narrower lens, 60° or so. A **shallow** one a wide lens. Compare two or three variants in
a small table rather than describing them.

## 4. Show it

The page opens with a picture of the finished lamp on the tank, animals and plants included. They are the program's own, for the feel of it: do not
promise that these species fit the tank. Give the user the link from `link`: the design is inside the address and is not sent to any server. Tell them what to try: turn the tank, slide
the depth, drag the clusters over the corals, play the day. When they have changed it, they give you back the link, the design file, the ZIP or the
KiCad board: the tool reads each of them. The part after `#` is the design as base64url JSON.

## 5. Choose real LEDs

The engine's LEDs are typical ones. Before anything is ordered, choose parts with the user, read each data sheet, and put its figures under
`"emitters"` ([docs/basis.md](../../docs/basis.md) says how). Look for: 3535 size with a thermal pad, flux in mW for coloured LEDs, the current
and temperature the figure is given at, stock. Then run again: counts change. SourceCraft's `part-lookup` skill finds and
remembers parts, if the user has it.

## 6. What it costs

`node tools/ledcraft.mjs cost design.json` gives boards and soldering by maker, parts, housing, camera, and the same lamp on boards of other sizes. Ask first who
solders and who builds: `"order": { "lamps": 1, "assembled": 1, "solder": "self" | "leds" | "both", "housing": "self" | "cut" | "made", "tax": 25 }`. `assembled` is how many of each kind of board the maker solders. Give the range, not one figure, and say
that it is an estimate from the day it names; rows marked guess were asked of nobody. Smaller boards may be cheaper though they take more drivers:
show that table. Ask the makers with the real files before anything is ordered.

## 7. Hand over

`node tools/ledcraft.mjs files design.json out` writes the LED places, the strings and the controller's settings. `pack` puts
everything in one ZIP. Go on with the `ledcraft-build` skill.

## Say this about living things

- A new, stronger or bluer light harms corals that are not used to it, and feeds algae in a planted tank. Keep the slow start (`++ramp`), and
  look at the animals every day: pale corals, less light and more days.
- The targets are shops' advice and disagree with each other. A borrowed PAR meter settles it.
