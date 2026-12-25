// SPDX-License-Identifier: Apache-2.0
// What the engine knows about LEDs, water and animals. Typical figures to design with, not any maker's part: put the
// chosen part's own figures in the design file ("emitters") when it is known. Sources: docs/basis.md.

// peak and width in nm; wpe: light out per electric power in at 700 mA and a warm chip; vf at 700 mA; max: mA.
// A white is its blue chip and its phosphor: [nm, width, share of the radiant power].
export const EMITTERS = {
  violet:    { name: 'Violet 420 nm',      mark: 'V', colour: '#7a3fd0', lines: [[420, 15, 1]], wpe: 0.45, vf: 3.4, max: 1000 },
  royal:     { name: 'Royal blue 450 nm',  mark: 'R', colour: '#2348d8', lines: [[450, 20, 1]], wpe: 0.55, vf: 3.1, max: 1500 },
  blue:      { name: 'Blue 470 nm',        mark: 'B', colour: '#1f86e0', lines: [[470, 25, 1]], wpe: 0.40, vf: 3.3, max: 1000 },
  cyan:      { name: 'Cyan 500 nm',        mark: 'C', colour: '#13a5a5', lines: [[500, 30, 1]], wpe: 0.30, vf: 3.2, max: 1000 },
  green:     { name: 'Green 525 nm',       mark: 'G', colour: '#2f9e44', lines: [[525, 35, 1]], wpe: 0.22, vf: 3.3, max: 1000 },
  red:       { name: 'Deep red 660 nm',    mark: 'D', colour: '#c92a2a', lines: [[660, 20, 1]], wpe: 0.60, vf: 2.1, max: 1000 },
  coolwhite: { name: 'White 10000 K',      mark: 'W', colour: '#9db4cc', lines: [[450, 20, 0.42], [545, 115, 0.58]], wpe: 0.36, vf: 3.1, max: 1500 },
  daywhite:  { name: 'White 6500 K',       mark: 'N', colour: '#d6c27a', lines: [[450, 20, 0.30], [560, 125, 0.70]], wpe: 0.38, vf: 3.0, max: 1500 },
};

// Absorption of pure water, 1/m, at 400, 410 ... 700 nm
export const WATER = [0.00663, 0.00473, 0.00454, 0.00495, 0.00635, 0.00922, 0.00979, 0.0106, 0.0127, 0.0150, 0.0204, 0.0325,
  0.0409, 0.0434, 0.0474, 0.0565, 0.0619, 0.0695, 0.0896, 0.1351, 0.2224, 0.2644, 0.2755, 0.2916, 0.3108, 0.340, 0.410,
  0.439, 0.465, 0.516, 0.624];

// par: µmol/m²/s at the target depth; mix: shares of those photons; tint: what dissolved matter absorbs at 440 nm, 1/m
// (an assumption: measure). lead: minutes a channel is ahead of the whites in the morning and behind in the evening.
export const PRESETS = {
  'reef-sps':     { name: 'Reef: stony corals, small polyps (SPS)', water: 'reef', par: 275, tint: 0.10, hours: 10, beam: 80,
                    mix: { royal: 0.42, violet: 0.13, blue: 0.13, coolwhite: 0.25, cyan: 0.07 }, ramp: [50, 50], moon: 'royal' },
  'reef-lps':     { name: 'Reef: stony corals, large polyps (LPS)', water: 'reef', par: 100, tint: 0.10, hours: 9, beam: 90,
                    mix: { royal: 0.42, violet: 0.13, blue: 0.13, coolwhite: 0.25, cyan: 0.07 }, ramp: [50, 50], moon: 'royal' },
  'reef-soft':    { name: 'Reef: soft corals', water: 'reef', par: 75, tint: 0.10, hours: 9, beam: 90,
                    mix: { royal: 0.38, violet: 0.10, blue: 0.14, coolwhite: 0.32, cyan: 0.06 }, ramp: [50, 50], moon: 'royal' },
  'planted-high': { name: 'Fresh water: demanding plants, CO₂', water: 'fresh', par: 100, tint: 0.40, hours: 8, beam: 90,
                    mix: { daywhite: 0.70, red: 0.22, royal: 0.08 }, ramp: [28, 50], moon: 'royal' },
  'planted-low':  { name: 'Fresh water: easy plants', water: 'fresh', par: 30, tint: 0.40, hours: 7, beam: 100,
                    mix: { daywhite: 0.78, red: 0.16, royal: 0.06 }, ramp: [28, 50], moon: 'royal' },
  'fish-only':    { name: 'Fish only', water: 'fresh', par: 20, tint: 0.40, hours: 8, beam: 110,
                    mix: { daywhite: 0.88, red: 0.06, royal: 0.06 }, ramp: [7, 50], moon: 'royal' },
};

// How a driver's dimming input is fed from the controller's pin: ++ch N HZ OFF LO HI (duties in %), and the least light it
// gives before it is off, in %
// The ready-made module on the boards, from its data sheet (docs/wiring.md): the makes, mA; what it takes in, V; what it keeps for itself;
// the least a string may take; the warmest air it is meant for, °C
export const MODULE = { mA: [350, 500, 700, 1050], from: 10, to: 56, drop: 4, least: 6, air: 50 };
export const DRIVERS = {
  analog: { name: 'Analog input, 0.4 to 2.5 V (AL8862 kind)', hz: 100000, off: 0, lo: 12.1, hi: 75.8, floor: 10 },
  pwm:    { name: 'PWM input, 1 kHz (ready-made modules, NLDD-H kind)', hz: 1000, off: 0, lo: 0, hi: 100, floor: 0 },
  deep:   { name: 'Fast PWM input, 20 kHz, dims to 0.1 % (MP24881 kind)', hz: 20000, off: 0, lo: 0, hi: 100, floor: 0.1 },
};

// Heat on its way out, sources and reasons in docs/basis.md. pad: from an LED's heat pad to the aluminium, K/W, by build
// (test/thermal.mjs works it out); led: from the light-giving chip to the pad, K/W, on the careful side of 3535 parts
// ("rth" in an emitter of your own); joint: a board's contact to the heatsink with paste, K·cm²/W; sheet: what a
// square metre of level plate gives to still air, both sides together, W/K, painted or anodised and bare.
// fr4: two copper layers of an ordinary board, W/K for a square of it; the spot under an LED, m; a driver's loss, W for a volt of supply: idle, at work, and for an ampere.
export const HEAT = { pad: { panels: 19, tiles: 15, one: 19 }, fr4: { copper: 0.022, spot: 0.004, driver: [0.002, 0.001, 0.03] }, led: 9, joint: 2, sheet: { dark: 15, bare: 6 }, chip: 110,
  // in the housing, W/m²K: air above the boards, still, and blown by a fan in the middle of a square (that figure over the square's side in m); radiation to a dark or wooden face and to anodised or painted
  // metal; still air over the shield; the lid's and the shield's outer faces. W/mK of the lid's stuff; J/m³K of air
  house: { still: 2, blown: 1.9, radiant: 5.8, metal: 5, pocket: 1.6, outside: 9, under: 8, aluminium: 160, plywood: 0.13, air: 1150 } };
