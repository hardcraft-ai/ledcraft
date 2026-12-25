# From the design to a lamp on the bench

> Not built yet. The pin numbers are the firmware's; the driver figures are from the makers' data sheets.

```
closed mains supply, 48 V DC ──► one LED driver per string ──► LEDs in series, on small aluminium boards or stars
                             └─► 5 V converter ──► Pico 2 W (VSYS)
Pico GP2 … GP9 ──► dimming inputs, channels 1 … 8        GP26 ◄── temperature of the LED board
Pico GP28 ──► fan speed, through a transistor            GP27, GP1 ◄── fan 1, fan 2 turn signal
all grounds joined at one point
```

Or let the design page make the boards: they cover the tank, carry all of this, and plug into each other as `wiring.md` in the package tells. Then there is nothing to wire but the supply: [hw/README.md](../hw/README.md).

## Supply

48 V for a lamp of more than about 100 W. Below that 19 to 24 V does: an old laptop's supply, for example. The strings are
then shorter and there are more drivers. Set `supply` to the lowest voltage the lamp will get. The Pico's USB port gives 5 V
and half an ampere: enough for the Pico, not for the LEDs.

## Drivers: three kinds, one setting in the design file

| `driver` | Example | Dimming | Good for |
|---|---|---|---|
| `pwm` | Mean Well NLDD-H module, with pins ([data sheet](https://www.meanwell.com/Upload/PDF/NLDD-H/NLDD-H-SPEC.PDF)); NLDD-HW with wires | 1 kHz straight from the pin, 0 to 100 % | The first lamp: no soldering of small parts. A camera may see stripes. The current is fixed by the model: set `mA` to it. **A string of 6 V or more** |
| `analog` | Diodes AL8862 ([data sheet](https://www.diodes.com/assets/Datasheets/AL8862.pdf)) | 0.4 to 2.5 V from the pin through a filter, 10 to 100 %, then off | Steady current, nothing for a camera to see. No moonlight, a step at dawn |
| `deep` | MPS MP24881 ([data sheet](https://www.farnell.com/datasheets/4555683.pdf)) | fast PWM of 10 kHz or more, down to 0.1 % | Moonlight and a smooth dawn on your own board |

**One driver per string, never strings in parallel.** The strings of a channel share its dimming pin.
An AL8862 string hangs between the driver and the supply, so every string needs both its wires; no common minus.

**A pull-down on every dimming pin: 10 kΩ from the Pico's pin to ground.** An NLDD-H with its dimming input open gives
full light, and the pins are not driven while the Pico starts or is being programmed. With a filter, the pull-down goes on the
Pico's side of the filter's resistor. For `analog` the filter is 10 kΩ and 1 µF: check with a meter that the input
sees 0 V at 0 % and about 2.5 V at 100 %, and correct `++ch` if not.

The driver keeps 4 V of the supply: the engine lets a string have 85 % of the supply's voltage and leaves 4 V at least, 5.2 V behind a round plug.
The data sheet does not say how much current the dimming input gives out when it is held low. **Measure it with the first module**: with 10 kΩ to ground it must stay below 0.8 V.

## Heat

About half of the power becomes heat in the LEDs. **Boards over the tank** cool themselves, if the air can move above and below them: no
heatsink. One thermometer stands for all of them; it is on the board with the controller.

For small LED boards or stars the design page works out the heatsink: tell it how warm the air round the lamp gets and
how warm the LED boards may be. A level aluminium sheet of 3 mm, painted dark, with air on both sides, does for most small lamps and
carries the LED boards too: M3 screws and a thin layer of heat paste under each. The figures: [basis.md](basis.md#heat).

**A thermometer on every small LED board**, because one badly seated board gets hot alone: a 10 kΩ NTC (B 3950) to ground, 10 kΩ to 3.3 V, read
at GP26. With more than one, a 74HC4051 chooses which: GP10 to GP12 steer it, `++temps N` says how many there are. The firmware goes by the
hottest: it dims from 60 °C, down to 20 % at 75 °C, and goes to 20 % if any is missing: **without its thermometers the lamp stays at 20 %.**

## The fan, and a place for a panel

The boards over the tank have these ready; with other ways to build, wire them if you want them.

- **Fan:** 80 mm, **5 V**, four pins: ground, 5 V, turn signal, speed. The speed input is pulled up inside the fan. GP28 pulls it down through a
  small transistor (2N7002), 25 kHz: so the signal is upside down, and **a controller that is dead or restarting lets the fan run at full speed**.
  The turn signal gives two pulses a turn, with a pull-up of 10 kΩ to 3.3 V. `++fan 1 38 52`: one fan, starts at 38 °C, full at 52 °C. A fan that ought to turn and does not is told
  by `++lamp`, and the lamp then starts to dim 10 °C earlier.
- **5 V:** the boards make it from the supply themselves, 0.5 A in all: the Pico takes up to 0.3 A at its peaks, a fan 0.15 A at most. Two fans together
  with Wi-Fi at its busiest are at the limit: take fans of 0.1 A or less.
- **J63, for a panel later:** a box header of 2 × 5 pins with 3.3 V, ground, a display's SCK GP22, MOSI GP19, CS GP21 and DC GP20, and a
  knob's A GP10, B GP11 and push GP12. The firmware does not use it yet.

## Above salt water

- Mains voltage in a bought, closed, approved supply with isolated output, outside the reach of splashes, behind a residual-current device.
- 60 V DC or less in the lamp. On wet skin even that is felt: cover every joint.
- Coat the boards, drain the cables with a drip loop, use stainless or plastic fittings. Salt creeps.
- Two ways of hanging, so that one failing does not drop the lamp into the water.
- Bright blue and violet LEDs harm eyes: do not look into them, start at 5 %.

## First light

1. The controller alone: `++ver`, then the lines of `lamp.txt`, then `++lamp`.
2. One driver and one string, a current meter in the string: `++set 5 for 60`, then 50 and 100. The current is what the driver's
   resistor or model says.
3. All strings at 30 % for an hour, watching `temp_c` in `++lamp`. In `temps_c`, a board much hotter than the others is badly screwed down.
4. Restart the controller with the supply on: the lamp stays dark until the firmware runs.
5. Only then above the tank, with the slow start on: `++ramp`.
