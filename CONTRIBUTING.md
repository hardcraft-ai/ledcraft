# Contributing

Most wanted: **measurements** of a built lamp against the page's figures ([docs/basis.md](docs/basis.md)), figures of real
LED parts, designs of tanks that were built, ports to other controllers.

## Original work only

Everything here is written by you or your AI assistant and released under the licences in
[README.md](README.md#licences). Not allowed, even in part: data sheets, copied text, tables or pictures, makers'
example schematics, code from other lamps or projects. Facts are fine (a voltage, a pin number, an efficiency): in your own words,
with a link to the source. Open-source dependencies stay under their own licences and are not copied in. Every source file starts with an SPDX line.

## Say what was tested

A claim is either tested, and says on what and with which instrument, or marked as not tested.

## Before a pull request

```sh
node test/engine.mjs
CHROME=/path/to/chrome node test/page.mjs
```

and the firmware's host test ([fw-pico/README.md](fw-pico/README.md)). The arithmetic lives in `designer/engine.js`
only: the page and the command line tool both use it. The levels between two points of the day are the same straight lines in
`engine.js` and in `fw-pico/lamp/lamp.c`: change both.
