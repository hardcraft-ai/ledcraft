// SPDX-License-Identifier: Apache-2.0
const $ = id => document.getElementById(id), make = (tag, text, more = {}) => Object.assign(document.createElement(tag), { textContent: text }, more);
let s = null, playing = 0, drawn = '';
const post = async (path, what) => {
  const a = await fetch(path, { method: 'POST', headers: { 'X-Reef-Camera': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(what) });
  if (!a.ok) throw Error(await a.text());
  s = await a.json(); show();
};
const say = (work, done) => work.then(() => { $('said').textContent = done; }, e => { $('said').textContent = e.message; });
const when = name => name.slice(0, 10) + ' ' + name.slice(11, 16).replace('-', ':');
function clip(c) {
  const li = make('li', ''), row = make('div', '', { className: 'row' });
  li.append(make('strong', when(c.name)), make('div', [c.kind === 'spawning' ? 'grains rising: spawning?' : 'much moving', c.peak && `${c.peak} rising in 10 s`, c.seconds && `${c.seconds} s`,
    c.days_after_full_moon != null && `${Math.round(c.days_after_full_moon)} days after the full moon`, `${c.mb} MB`].filter(Boolean).join(', '), { className: 'soft' }));
  row.append(make('button', 'Play', { onclick: () => { $('film').hidden = false; $('film').src = 'kept/' + c.name; $('film').play().catch(() => {}); } }));
  for (const m of ['spawning', 'something else', 'keep']) {
    const b = make('button', m, { onclick: () => say(post('mark', { name: c.name, mark: c.mark === m ? null : m }), '') }); b.setAttribute('aria-pressed', c.mark === m); row.append(b);
  }
  li.append(row); return li;
}
function day() {
  const p = s.pictures[+$('which').value]; $('day').hidden = !p; $('date').textContent = p ? p.slice(0, 10) : 'none yet';
  if (p) $('day').src = 'kept/' + p;
}
function show() {
  const l = s.last;
  $('what').textContent = [s.event ? (s.event === 'spawning' ? 'Grains are rising: a clip is being kept.' : 'Much is moving: a clip is being kept.') : s.watching ? 'Dark: watching.' : 'Light: resting.',
    s.watching && l && `${l.rising} grains rising in the last ten seconds.`, s.settings.lamp && !s.lamp && 'The lamp does not answer: by the hours below.', `Moon ${Math.round(s.moon * 100)} %, ${Math.round(s.days_after_full_moon)} days after full.`].filter(Boolean).join(' ');
  $('trouble').textContent = s.trouble || '';
  const now = JSON.stringify([s.clips, s.pictures]);
  if (now !== drawn) {
    drawn = now; $('clips').replaceChildren(...(s.clips.length ? s.clips.map(clip) : [make('li', 'None yet.')]));
    const last = +$('which').value >= +$('which').max; $('which').max = Math.max(0, s.pictures.length - 1); if (last) $('which').value = $('which').max; day();
  }
}
function fill() {
  const f = $('set'), v = s.settings;
  Object.entries({ lamp: v.lamp, from: v.night[0], to: v.night[1], picture: v.picture || '', focus: v.focus, least: v.least, keep_gb: v.keep_gb }).forEach(([k, x]) => { f.elements[k].value = x; });
}
$('set').onsubmit = e => {
  e.preventDefault(); const f = e.target.elements;
  say(post('settings', { lamp: f.lamp.value.trim(), night: [f.from.value, f.to.value], picture: f.picture.value || null, focus: +f.focus.value, least: +f.least.value, keep_gb: +f.keep_gb.value }), 'Saved.');
};
$('sharpen').onclick = () => { $('said').textContent = 'Sharpening...'; say(post('focus', {}).then(fill), 'Focus found and kept.'); };
$('which').oninput = day;
$('play').onclick = () => {
  if (playing) { clearInterval(playing); playing = 0; $('play').textContent = 'Play'; return; }
  $('play').textContent = 'Stop'; playing = setInterval(() => { const w = $('which'); w.value = +w.value >= +w.max ? 0 : +w.value + 1; day(); }, 200);
};
const ask = async () => { try { s = await (await fetch('state')).json(); show(); return true; } catch { $('trouble').textContent = 'The camera does not answer.'; return false; } };
const look = () => { const i = new Image(); i.onload = () => { $('now').src = i.src; setTimeout(look, 1000); }; i.onerror = () => setTimeout(look, 5000); i.src = 'now.jpg?' + Date.now(); };
ask().then(ok => ok && fill()); setInterval(ask, 5000); look();
