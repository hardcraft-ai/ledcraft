// SPDX-License-Identifier: Apache-2.0
// PCBCraft's engine (pcbcraft.wasm, see NOTICE), here in a worker so that the page stays alive, or straight in Node.
// Asked with { op: 'route' | 'view', board: TEXT, ... }; answers with the board's text and what to draw.
export async function engine(bytes, tell = () => {}) {
  let ex;
  const env = {
    pcbcraft_now_ms: () => performance.now(),
    pcbcraft_progress: (at, n) => tell(JSON.parse(new TextDecoder().decode(new Uint8Array(ex.memory.buffer, at, n)))),
  };
  ex = (await WebAssembly.instantiate(bytes, { env })).instance.exports;
  return ask => {
    const b = new TextEncoder().encode(JSON.stringify(ask)), at = ex.pcbcraft_alloc(b.length);
    new Uint8Array(ex.memory.buffer, at, b.length).set(b);
    ex.pcbcraft_call(at, b.length);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(ex.memory.buffer, ex.pcbcraft_answer_ptr(), ex.pcbcraft_answer_len())));
  };
}
export const routing = (board, project, live = false) => ({ op: 'route', router: 'vinka', grid: 0.5, print: false, live, board, project });

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const ready = fetch(new URL('pcbcraft.wasm', import.meta.url)).then(r => { if (!r.ok) throw Error('the router did not load'); return r.arrayBuffer(); }).then(b => engine(b, progress => postMessage({ progress })));
  onmessage = async e => { try { postMessage({ answer: (await ready)(e.data) }); } catch (err) { postMessage({ answer: { ok: false, error: String(err?.message || err) } }); } };
}
