// SPDX-License-Identifier: Apache-2.0
// PCBCraft's page as the board viewer of LedCraft: the board is drawn as PCBCraft's app draws it, from what the design
// page around it sends. PCBCraft's sandbox/web/board.js with two things added: the parts' 3D models come with the
// board, and another board is shown whole.
// Loaded before app.js, in place of the app's backend (as review-board.js is in a review).
(() => {
  const handlers = {};
  const emit = (ev, payload) => (handlers[ev] || []).forEach((fn) => fn({ payload }));
  let scene = null;
  let models = {};
  let first;
  const firstScene = new Promise((r) => (first = r));
  const reply = {
    startup_path: () => 'ledcraft.kicad_pcb',
    startup_script: () => JSON.stringify({ auto: [] }),
    workspace_place: ({ path }) => JSON.stringify({ inside: true, path }),
    open_board: async () => JSON.stringify(await firstScene),
    read_model: async ({ path }) => { if (!models[path]) throw new Error(`${path}: not with this board`); return models[path]; },
    board_view: async () => JSON.stringify(scene ?? (await firstScene)),
    // The size the board has: the sandbox page sets it.
    propose_size: async () => {
      const b = (scene ?? (await firstScene)).bbox || [0, 0, 0, 0];
      return JSON.stringify({ width: b[2] - b[0], height: b[3] - b[1] });
    },
  };
  window.__TAURI__ = {
    core: {
      invoke: async (cmd, args) => {
        const f = reply[cmd];
        if (!f) throw new Error('Only for looking at, here');
        return f(args || {});
      },
    },
    event: { listen: async (ev, fn) => { (handlers[ev] ||= []).push(fn); return () => {}; } },
    dialog: { open: async () => null },
  };

  // The board alone: the sandbox page has the parameters, the runs and the history.
  document.head.insertAdjacentHTML(
    'beforeend',
    '<style>aside.left,aside.right,#drop,#t_track{display:none!important}body{grid-template-columns:1fr!important}</style>',
  );

  const say = (html) => {
    const st = document.getElementById('status');
    if (st && html) st.innerHTML = html;
  };
  // The routing as it runs: every net drawn as it is laid, taken up or laid anew. The engine is
  // often faster than the eye: what it tells waits in a line and goes on the board over the next
  // pictures, the faster the longer the line. The finished board comes when the line is empty.
  let nets = new Map();
  let line = [];
  let then = null;
  let drawing = false;
  let routing = false;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const draw = () => {
    const P = window.pcbcraft;
    const all = [...nets.values()];
    const tracks = all.flatMap((n) => n[0]);
    const vias = all.flatMap((n) => n[1]);
    P.view.setCopper(tracks, vias);
    P.flat.setCopper(tracks, vias);
  };
  let last = 0;
  const step = () => {
    drawing = false;
    // By the clock, not by the picture: a slow screen is not left behind.
    const now = performance.now();
    const ms = Math.min(100, Math.max(8, now - last));
    last = now;
    const n = still.matches || document.hidden ? line.length : Math.min(line.length, Math.ceil((line.length * ms) / 250 + ms / 25));
    for (const [net, t, v] of line.splice(0, n)) {
      if (t.length || v.length) nets.set(net, [t, v]);
      else nets.delete(net);
    }
    if (n) draw();
    if (line.length) next();
    else if (then) {
      const f = then;
      then = null;
      f();
    }
  };
  // A page out of sight gets no pictures: it goes on without them.
  const next = () => {
    if (drawing) return;
    drawing = true;
    if (document.hidden) setTimeout(step, 0);
    else requestAnimationFrame(step);
  };
  const drop = () => {
    line = [];
    then = null;
  };

  // What goes wrong here is told to the page around: the board must not just be missing.
  const told = new Set();
  const trouble = (text) => {
    if (told.has(text)) return;
    told.add(text);
    window.parent.postMessage({ from: 'board', type: 'trouble', text }, '*');
  };
  window.addEventListener('error', (e) => e.message && !/WebGL/.test(e.message) && trouble(e.message));
  window.addEventListener('unhandledrejection', (e) => trouble(String(e.reason?.message || e.reason)));
  // The flat drawing needs no 3D: for when the 3D picture cannot be had.
  let flat = null; // of its own, when the app's page did not start at all
  const goFlat = (why) => {
    trouble(`${why} The board is shown flat instead.`);
    document.querySelector('[data-mode=flat]')?.click();
  };
  document.addEventListener('webglcontextlost', () => goFlat('This device stopped the 3D picture.'), true);
  // Is anything in the 3D picture? Looked at a moment after a board came.
  const empty = (v) => {
    v.renderer.render(v.scene, v.camera);
    const gl = v.renderer.getContext();
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    if (!w || !h || gl.isContextLost()) return false; // out of sight, or told already
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 3; i < px.length; i += 4) if (px[i]) return false;
    return true;
  };
  const check = () => {
    const v = window.pcbcraft?.view;
    if (!v?.data || document.querySelector('[data-mode=flat].on') || !empty(v)) return;
    v.frame();
    v.controls.update();
    if (empty(v)) goFlat('The 3D picture came out empty on this device.');
  };
  let soon = 0;

  let words = '';
  window.addEventListener('message', (e) => {
    // By the address: on iOS 27 a message's source is not the page around, though it comes from there.
    if (e.origin !== location.origin) return;
    const m = e.data || {};
    if (flat) {
      if (m.type === 'board') { flat.setScene(m.scene); say(m.say); }
      return;
    }
    if (m.type === 'board') { clearTimeout(soon); soon = setTimeout(check, 1500); }
    if (m.type === 'board') {
      words = m.say || '';
      if (m.models) models = { ...models, ...m.models };
      if (!scene) {
        scene = m.scene;
        first(scene);
        return;
      }
      scene = m.scene;
      routing = false;
      // As a finished run: the GPU's candidates go away, the board is shown, the camera kept.
      const show = () => {
        emit('done', scene);
        if (m.fresh) { window.pcbcraft.view.frame(); window.pcbcraft.flat.fit(); }
        say(words);
      };
      if (m.after && (line.length || drawing)) then = show;
      else {
        drop();
        show();
      }
    } else if (m.type === 'bricks') {
      window.pcbcraft.view.set('bricks', !!m.on);
      // Drawn anew, the board has the links to make back.
      if (routing) window.pcbcraft.view.setAirwires([]);
    } else if (m.type === 'route_start') {
      drop();
      nets = new Map();
      routing = true;
      // The links to make go: drawn loud beside the first tracks, they would hide them.
      window.pcbcraft.view.setAirwires([]);
      draw();
    } else if (m.type === 'live') {
      line.push(...m.live);
      next();
    } else if (m.type === 'gplace_start') {
      drop();
      emit('gplace_start', m.prob);
    } else if (m.type === 'gplace_look') {
      emit('gplace_look', m.look);
    }
  });

  window.addEventListener('DOMContentLoaded', async () => {
    const P = window.pcbcraft;
    if (!P?.view) {
      const { LayerPanels } = await import('./panels.js');
      const root = document.getElementById('panels');
      root.style.display = 'grid';
      flat = new LayerPanels(root);
      flat.editable = false;
      document.querySelector('.bar').style.display = 'none';
      trouble('This browser gives no 3D picture. The board is shown flat instead.');
    }
    if (P?.view) {
      P.view.editable = false;
      // The parts let the tracks under them show: here the routing is the thing to see.
      P.view.bodyOpacity = 0.75;
    }
    if (P?.flat) P.flat.editable = false;
    // The app's word on a board just opened is for its editor: the sandbox's is said instead.
    const st = document.getElementById('status');
    if (st) new MutationObserver(() => /^Board loaded/.test(st.textContent) && say(words)).observe(st, { childList: true, characterData: true, subtree: true });
    window.parent.postMessage({ from: 'board', type: 'ready' }, '*');
  });
})();
