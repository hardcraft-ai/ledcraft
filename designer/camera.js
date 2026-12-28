// SPDX-License-Identifier: Apache-2.0
// The camera beside the tank: a small box with its lens against an end glass, on a hook over the rim. It sees along the tank
// through glass and not through the ripples, stands in nobody's view, and is lifted off when the glass is cleaned.
export const CAMERAS = { none: 'None', side: 'At the end glass, night vision' };
// The side it hangs on: { at: [x, y] on the glass, out: outward unit vector }, cm seen from above; an end rather than the front
export function place(outline) {
  const turn = Math.sign(outline.reduce((s, a, i) => { const c = outline[(i + 1) % outline.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0)); let best = null;
  outline.forEach((a, i) => {
    const c = outline[(i + 1) % outline.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]), out = [turn * (c[1] - a[1]) / l, -turn * (c[0] - a[0]) / l];
    const v = Math.abs(out[0]) + (out[0] > 0 ? 0.1 : 0) - 0.8 * Math.max(0, -out[1]) - (l < 8 ? 1 : 0); if (!best || v > best.v + 1e-9) best = { v, at: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], out };
  });
  return { at: best.at, out: best.out };
}
export const guide = d => `# The camera

**Not built. Its program is written, but has been tried with made-up pictures only**, on no camera yet: [camera/README.md](https://github.com/hardcraft-ai/ledcraft/blob/main/camera/README.md) has
the parts, the setting up and what it does. The lamp works without it.

- A Raspberry Pi Camera Module 3, wide, NoIR (it has no infrared filter, so it sees infrared light), on a Raspberry Pi Zero 2 W in a small
  closed box, with its own 5 V supply. The lamp's Pico is too small for video, and the two need no wire between them: both are on your Wi-Fi.
- The box hangs on a hook over the rim, the lens flat against the end glass about ${Math.round(d.tank.water * 0.45)} cm below the water. Black foam round the lens keeps
  reflections out. Nothing goes into the water.
- Two infrared LEDs of 850 nm beside the lens, behind a wall of their own so that they do not shine into it. Water takes infrared fast: it
  shows the nearest 30 cm or so. What is farther needs a little light from the lamp.

## What it is for

- **Coral spawning.** Many corals spawn in the dark, some hours after the lights go out and some nights after the full moon, often once a year. The
  camera keeps the last fifty seconds all the time while it is dark; many small round grains that rise together are kept as a clip and, if you like, told to your phone. The
  lamp's moonlight follows the real moon already (\`++moon\`), which is thought to matter to them.
- **Time-lapse**: one picture at the same moment every day, with the lamp at the same level: growth, colour, algae.
- **Who comes out at night**: crabs, worms, snails.

## Good to know

- The cable in the camera's box does not fit a Zero: buy the one with 22 and 15 ways. On a Raspberry Pi 3 it fits.
- No Zero 2 W to be had? A Raspberry Pi 3 Model B has the same processor and runs the same program. It is larger, so its box is too.
- The camera asks the lamp whether it is dark; it never steers it.
- Pictures stay at home: nothing is sent anywhere unless you tell it to, and then a line of text only.
`;
