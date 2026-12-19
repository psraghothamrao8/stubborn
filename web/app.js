// STUBBORN app: wires the engine, the workers, the stage and the panels together.
(function () {
  const S = window.StubbornSim, G = window.StubbornGenes, E = window.StubbornEvolve, A = window.StubbornArt, SND = window.StubbornSound;
  const $ = (id) => document.getElementById(id);

  // ---------- worker pool ----------
  const N = Math.max(2, (navigator.hardwareConcurrency || 4) - 1);
  const workers = Array.from({ length: N }, () => new Worker('worker.js'));
  let seq = 0; const waiting = new Map();
  workers.forEach((w) => { w.onmessage = (ev) => { const cb = waiting.get(ev.data.id); waiting.delete(ev.data.id); cb(ev.data.out); }; });
  async function evalBatch(jobs) {
    const size = Math.max(1, Math.ceil(jobs.length / (N * 3)));
    const chunks = []; for (let i = 0; i < jobs.length; i += size) chunks.push(jobs.slice(i, i + size));
    const parts = await Promise.all(chunks.map((c, k) => new Promise((res) => { const id = ++seq; waiting.set(id, res); workers[k % N].postMessage({ id, jobs: c }); })));
    return [].concat(...parts);
  }
  const record = (cands, attacks) => evalBatch(cands.map((c) => ({ code: G.build(c.rules), params: c.params, attacks, spin0: 0, record: true })));

  // ---------- mutation: server (Nexus or OFFLINE) with a local OFFLINE fallback ----------
  let online = false, serverUp = false;
  async function mutate(req) {
    if (serverUp) {
      try {
        const r = await fetch('api/mutate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
        if (r.ok) return await r.json();
      } catch (e) { /* fall through */ }
    }
    let v = G.offlineMutate(req.parents, req.n, req.seed);
    if (req.mode === 'surgeon') v = v.map((x, i) => (G.offlineMutate([x], 1, req.seed + i)[0] || x));
    return { offline: true, variants: v, calls: [{ model: 'OFFLINE (no server)', ms: 0, tokensIn: 0, tokensOut: 0, variants: v.length }] };
  }
  fetch('api/status').then((r) => r.json()).then((s) => { serverUp = true; online = !!s.online; setMode(); }).catch(() => setMode());
  function setMode() {
    const m = $('mode');
    if (online) { m.className = 'mode online'; m.textContent = 'Nexus Auto · writing its code live'; }
    else { m.className = 'mode offline'; m.textContent = 'OFFLINE · built-in mutations, no model'; }
  }

  // ---------- engine ----------
  const eng = new E.Engine({ evalBatch, mutate, onEvent: onEvent, seed: Date.now() % 100000 });
  let busy = false;

  // ---------- stage ----------
  const cv = $('stage'); const ctx = cv.getContext('2d');
  const cam = new A.Camera(cv.width, cv.height);
  function fit() {
    const r = cv.parentElement.getBoundingClientRect(); const d = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); cv.style.height = r.height + 'px';
    ctx.setTransform(d, 0, 0, d, 0, 0); cam.w = r.width; cam.h = r.height; cam.groundY = r.height * 0.78;
    cam.scale = Math.max(100, Math.min(200, r.width / 7.2));
  }
  window.addEventListener('resize', fit); fit();
  const stage = { attacks: [], replays: [], t: 0, len: 0, hold: 0, loop: true, blink: 0, onDone: null, fx: [] };
  function play(replays, attacks, opts) {
    opts = opts || {};
    stage.replays = replays; stage.attacks = attacks; stage.t = 0; stage.loop = opts.loop !== false; stage.onDone = opts.onDone || null;
    stage.len = Math.max(...replays.map((r) => r.frames.length)) || 1; stage.fx = []; stage.played = new Set();
    const lead = replays.find((r) => !r.ghost) || replays[0];
    cam.x = lead && lead.frames[0] ? lead.frames[0].bx : 0;
  }
  let last = performance.now(), boilT = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    boilT += dt; if (boilT > 1 / 12) { boilT = 0; window.__boil = (window.__boil + 1) % 1000; }
    const ft = S.DT * 2; // seconds per recorded frame
    stage.t += dt;
    let i = Math.floor(stage.t / ft);
    if (i >= stage.len) {
      stage.hold += dt;
      i = stage.len - 1;
      if (stage.hold > 1.2) { stage.hold = 0; if (stage.onDone) { const d = stage.onDone; stage.onDone = null; d(); } else if (stage.loop) { stage.t = 0; stage.played = new Set(); stage.fx = []; i = 0; } }
    }
    const lead = stage.replays.find((r) => !r.ghost);
    const lf = lead && lead.frames[Math.min(i, lead.frames.length - 1)];
    // camera follows the solid creature, or the furthest ghost
    let tx = lf ? lf.bx : 0;
    if (!lf && stage.replays.length) tx = Math.max(...stage.replays.map((r) => r.frames[Math.min(i, r.frames.length - 1)].bx)) - 1.5;
    cam.follow(tx + 1.2, dt);
    A.drawBackground(ctx, cam, stage.attacks, stage.t, stage.attacks.length ? 'R' + stage.attacks.length : '');
    stage.replays.forEach((r) => { if (r.ghost) { const f = r.frames[Math.min(i, r.frames.length - 1)]; if (f) A.drawCreature(ctx, cam, f, { ghost: true, alpha: r.alpha || 0.2 }); } });
    if (lead && lf) {
      // puffs and bonks for the solid creature
      for (let k = 0; k <= Math.min(i, lead.frames.length - 1); k++) {
        const f = lead.frames[k];
        if (f.puff && !stage.played.has('p' + k)) { stage.played.add('p' + k); stage.fx.push({ kind: 'puff', x: f.wx, y: f.wy - 0.2, t0: stage.t }); SND.puff(); }
      }
      if (lead.fellAt && !lead.reached && stage.t > lead.fellAt && !stage.played.has('bonk')) { stage.played.add('bonk'); stage.fx.push({ kind: 'bonk', x: lf.bx, y: lf.by, t0: stage.t }); SND.bonk(); }
      if (lead.reachedAt && stage.t > lead.reachedAt && !stage.played.has('win')) { stage.played.add('win'); SND.smug(); stage.fx.push({ kind: 'puff', x: lf.wx, y: lf.wy - 0.2, t0: stage.t }); }
      stage.fx.forEach((e) => { if (e.kind === 'puff') A.drawPuff(ctx, cam, e.x, e.y, stage.t - e.t0); if (e.kind === 'bonk') A.drawBonk(ctx, cam, lf.bx, lf.by, stage.t - e.t0); });
      stage.blink = Math.max(0, stage.blink - dt * 3);
      A.drawCreature(ctx, cam, lf, { blink: stage.blinkHold ? 1 : Math.min(1, stage.blink > 1 ? 2 - stage.blink : stage.blink), look: stage.look || 0 });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- captions ----------
  let capTimer = null;
  function caption(big, sub, ms) {
    const c = $('caption'); c.textContent = big || ''; c.classList.toggle('show', !!big); $('sub').textContent = sub || '';
    clearTimeout(capTimer); if (ms) capTimer = setTimeout(() => { c.classList.remove('show'); $('sub').textContent = ''; }, ms);
  }

  // ---------- tools ----------
  const TOOLS = [['ledge', 'Step Ledge'], ['lockarm', 'Lock Arm'], ['anvil', 'Weld Anvil'], ['ice', 'Ice Patch'], ['gale', 'Gale Fan']];
  TOOLS.forEach(([id, name], i) => {
    const b = document.createElement('button'); b.className = 'tool'; b.id = 'tool-' + id; b.title = S.ATTACKS[id].note + ' (key ' + (i + 1) + ')';
    const ic = document.createElement('canvas'); ic.width = 92; ic.height = 68; drawIcon(ic.getContext('2d'), id); b.appendChild(ic);
    const s = document.createElement('span'); s.textContent = name; b.appendChild(s);
    b.onclick = () => sabotage(id); $('tools').appendChild(b);
  });
  function drawIcon(c, id) {
    c.lineWidth = 4; c.strokeStyle = A.C.ink; c.fillStyle = A.C.brass; c.lineJoin = 'round';
    if (id === 'ledge') { c.fillStyle = A.C.paperDark; c.fillRect(40, 30, 46, 30); c.strokeRect(40, 30, 46, 30); c.beginPath(); c.moveTo(4, 60); c.lineTo(88, 60); c.stroke(); }
    if (id === 'lockarm') { c.fillStyle = A.C.brass; c.fillRect(18, 28, 56, 16); c.strokeRect(18, 28, 56, 16); c.beginPath(); c.arc(46, 36, 12, 0, 7); c.fillStyle = '#3b3733'; c.fill(); c.stroke(); c.fillStyle = A.C.paper; c.fillRect(44, 32, 4, 8); }
    if (id === 'anvil') { c.beginPath(); c.moveTo(20, 58); c.lineTo(28, 40); c.lineTo(10, 24); c.lineTo(84, 24); c.quadraticCurveTo(64, 34, 62, 40); c.lineTo(70, 58); c.closePath(); c.fillStyle = '#3b3733'; c.fill(); c.stroke(); }
    if (id === 'ice') { c.fillStyle = '#a8cdd8'; c.fillRect(6, 44, 80, 14); c.strokeRect(6, 44, 80, 14); c.strokeStyle = '#fff'; c.lineWidth = 3; for (let x = 14; x < 80; x += 18) { c.beginPath(); c.moveTo(x, 50); c.lineTo(x + 10, 50); c.stroke(); } }
    if (id === 'gale') { c.save(); c.translate(46, 34); for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.ellipse(0, -13, 6, 13, 0, 0, 7); c.fillStyle = A.C.brass; c.fill(); c.stroke(); } c.restore(); }
  }
  function setTools(on) { TOOLS.forEach(([id]) => { $('tool-' + id).disabled = !on || eng.rounds.some((r) => r.tool === id); $('tool-' + id).classList.toggle('used', eng.rounds.some((r) => r.tool === id)); }); }

  // ---------- panels ----------
  const fresh = new Set(); let stampLines = new Set(); const off = new Set();
  function renderCode(champ) {
    const box = $('code'); box.innerHTML = '';
    const lines = eng.annotated(champ);
    lines.forEach((l) => {
      const d = document.createElement('div'); d.className = 'ln ' + (l.fixed ? 'fixed' : 'rule');
      d.textContent = l.line;
      if (!l.fixed) {
        const t = document.createElement('span'); t.className = 'tog'; d.prepend(t);
        if (off.has(l.rule)) d.classList.add('off');
        if (fresh.has(E.norm(l.line))) d.classList.add('fresh');
        if (l.scar) { const s = document.createElement('span'); s.className = 'scar'; s.textContent = l.scar; d.appendChild(s); if (stampLines.has(E.norm(l.line))) d.classList.add('stamp'); }
        d.onclick = () => toggleRule(l.rule);
      }
      box.appendChild(d);
    });
    // kintsugi thread through scarred lines
    requestAnimationFrame(() => {
      const sc = [...box.querySelectorAll('.ln.rule')].filter((d) => d.querySelector('.scar'));
      if (sc.length > 1) { const t = document.createElement('div'); t.className = 'thread'; const a = sc[0].offsetTop + 10, b = sc[sc.length - 1].offsetTop + sc[sc.length - 1].offsetHeight - 10; t.style.top = a + 'px'; t.style.height = (b - a) + 'px'; box.appendChild(t); }
    });
    $('codeinfo').textContent = champ.rules.length + ' rules · ' + champ.params.length + ' tuned numbers';
  }

  function renderWorlds(c) {
    const w = $('worlds'); w.innerHTML = '';
    eng.worlds.forEach((att, i) => {
      const b = document.createElement('button'); b.textContent = i === 0 ? 'home' : 'R' + i + ' ' + S.ATTACKS[eng.rounds[i - 1].tool].label;
      if (c && c.perWorld && c.perWorld[i]) b.className = c.perWorld[i].ok ? 'ok' : 'bad';
      b.onclick = () => showChampion(i, c);
      w.appendChild(b);
    });
  }
  async function showChampion(wi, c) {
    c = c || eng.champion; const rules = c.rules.filter((_, k) => !off.has(k));
    const rr = await record([{ rules, params: c.params }], eng.worlds[wi]);
    play([Object.assign({ ghost: false }, rr[0])], eng.worlds[wi]);
    [...$('worlds').children].forEach((b, k) => b.classList.toggle('on', k === wi));
  }

  const roundBox = { lines: [] };
  function stat(html) { roundBox.lines.push(html); $('round').innerHTML = roundBox.lines.slice(-6).join('<br>'); }
  function callLine(c) {
    const d = document.createElement('div'); d.className = 'call' + (c.mode === 'surgeon' ? ' surgeon' : '') + (/OFFLINE/.test(c.model) ? ' offline' : '');
    const tok = c.tokensIn || c.tokensOut ? ` · ${c.tokensIn}→${c.tokensOut} tok` : '';
    d.innerHTML = `R${c.round || ''} g${c.gen || ''} · ${c.purpose || (c.mode === 'surgeon' ? 'surgeon' : 'variants')} · <span class="m">${esc(c.model || 'no reply')}</span> · ${(c.ms / 1000).toFixed(1)} s${tok} · ${c.variants != null ? c.variants + ' variants' : ''}${c.error ? ' <span class="err">' + esc(c.error) + '</span>' : ''}`;
    $('calls').appendChild(d);
    if (c.purpose === 'surgeon-diagnosis' && c.note) { const n = document.createElement('div'); n.className = 'diag'; n.textContent = 'Lineage Surgeon: ' + c.note; $('calls').appendChild(n); }
    $('calls').scrollTop = 1e9;
  }
  const esc = (s) => String(s).replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));

  // ---------- engine events ----------
  let curRound = 0; let waitStage = Promise.resolve(); let pruned = 0;
  function onEvent(ev) {
    if (ev.type === 'round') { curRound = ev.round; pruned = 0; roundBox.lines = []; stat(`<b>Round ${ev.round}</b> · ${S.ATTACKS[ev.tool].label}`); }
    if (ev.type === 'old-champion') {
      const bad = ev.failures.filter((f) => !f.ok);
      stat(`old code: <span class="bad">fails ${bad.map((f) => f.world).join(', ')}</span>`);
      renderWorlds(ev.champion);
    }
    if (ev.type === 'already-immune') { stat('<span class="good">already immune. Nothing to learn.</span>'); $('numbers').innerHTML = '<span class="good">nothing to re-tune: the old code already passes</span>'; }
    if (ev.type === 'numbers-only') {
      $('numbers').innerHTML = ev.solved
        ? `<span class="good">numbers alone were enough this time</span><br>passes ${ev.best.passed}/${ev.failures.length} worlds`
        : `<span class="bad">numbers alone: still fails</span><br>${ev.failures.filter((f) => !f.ok).map((f) => esc(f.world + ': ' + f.why)).join('<br>')}`;
    }
    if (ev.type === 'gen-start') { stat(`gen ${ev.gen} · ${ev.mode === 'surgeon' ? '<span class="m" style="color:var(--glass)">Lineage Surgeon called</span>' : 'asking for ' + eng.o.variants + ' new programs'}`); }
    if (ev.type === 'calls') ev.calls.forEach((c) => callLine(Object.assign({ round: ev.round, gen: ev.gen }, c)));
    if (ev.type === 'gen-end') {
      stat(`gen ${ev.gen}: best passes <b>${ev.best.passed}/${eng.worlds.length}</b> worlds · ${eng.trials.toLocaleString()} trials so far${ev.regress ? ' · <span class="bad">broke an old world</span>' : ''}`);
      renderWorlds(ev.best);
      // onion-skin: the whole generation tumbling at once
      const top = ev.population.slice().sort((a, b) => b.fitness - a.fitness).slice(0, 36);
      waitStage = waitStage.then(async () => {
        const rr = await record(top, eng.worlds[eng.worlds.length - 1]);
        play(rr.map((r, k) => Object.assign({ ghost: k > 0, alpha: 0.12 + 0.1 * (k < 6) }, r)), eng.worlds[eng.worlds.length - 1], { loop: false });
        caption('GEN ' + ev.gen, top.length + ' of its ' + ev.population.length + ' new programs, all at once', 1800);
        await sleep(Math.min(4500, stage.len * S.DT * 2 * 1000 + 600));
      });
    }
    if (ev.type === 'pruned') { pruned++; $('round').innerHTML = roundBox.lines.slice(-5).join('<br>') + `<br>trimmed ${pruned} rule${pruned > 1 ? 's' : ''} it did not need`; }
    if (ev.type === 'error') stat(`<span class="bad">${esc(ev.message)}</span>`);
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- the loop a human plays ----------
  async function sabotage(tool) {
    if (busy || eng.rounds.some((r) => r.tool === tool)) return;
    busy = true; setTools(false); off.clear(); fresh.clear(); stampLines = new Set();
    const label = S.ATTACKS[tool].label;
    if (tool === 'anvil') SND.clank(); else SND.whoosh();
    caption(label.toUpperCase(), S.ATTACKS[tool].note, 2200);
    const before = eng.champion;
    // show the old champion meeting the new sabotage first
    const attacksNext = (eng.rounds.length ? eng.rounds[eng.rounds.length - 1].attacks : []).concat([tool]);
    const oldRun = (await record([before], attacksNext))[0];
    stage.blink = tool === 'anvil' ? 2 : 0; // the judgmental blink
    await new Promise((res) => play([Object.assign({ ghost: false }, oldRun)], attacksNext, { loop: false, onDone: res }));
    caption(oldRun.reached ? 'IT SHRUGGED' : oldRun.fell ? 'IT FELL OVER' : 'IT GOT STUCK', oldRun.why, 1800);
    const t0 = performance.now();
    const res = await eng.round(tool);
    await waitStage; waitStage = Promise.resolve();
    const secs = ((performance.now() - t0) / 1000).toFixed(0);
    res.scarred.forEach((l) => { fresh.add(E.norm(l)); stampLines.add(E.norm(l)); });
    renderCode(eng.champion); renderWorlds(eng.champion);
    if (res.scarred.length) SND.stamp();
    if (!res.immune) stat(res.solved ? `<span class="good">beat it in ${res.gens} gen${res.gens === 1 ? '' : 's'} · ${secs} s</span>` : `<span class="bad">not beaten yet after ${res.gens} gens</span>`);
    caption(res.immune ? 'ALREADY IMMUNE' : res.solved ? 'IT ADAPTED' : 'NOT YET', res.immune ? 'its old code already beats this one' : res.scarred.length ? res.scarred.length + ' new line' + (res.scarred.length > 1 ? 's' : '') + ' of code, scarred with your ' + label : (res.solved ? 'it only re-tuned its numbers' : 'try again or add more generations'), 3000);
    await showChampion(eng.worlds.length - 1);
    // keep a record of the round so every number in the video is on disk
    if (serverUp) fetch('api/runlog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      at: new Date().toISOString(), mode: online ? 'nexus' : 'offline', round: eng.rounds.length, tool, solved: res.solved, gens: res.gens, seconds: +secs,
      trials: eng.trials, scarred: res.scarred, rules: eng.champion.rules, params: eng.champion.params,
      numbersOnly: res.numbersOnly ? { passed: res.numbersOnly.passed, of: eng.worlds.length } : null, immune: !!res.immune, calls: eng.calls.filter((c) => c.round === eng.rounds.length),
    }) }).catch(() => {});
    busy = false; setTools(true);
  }

  // Kill switch: click a scarred line to switch it off and watch the old trick work again.
  async function toggleRule(k) {
    if (busy) return; busy = true;
    if (off.has(k)) off.delete(k); else off.add(k);
    renderCode(eng.champion);
    const r = await eng.withoutRules([...off]);
    const bad = r.failures.filter((f) => !f.ok);
    $('killnote').textContent = off.size === 0 ? 'all rules on: passes every world' : bad.length ? 'without that: fails ' + bad.map((f) => f.world).join(', ') : 'still passes every world without it';
    renderWorlds(r.result);
    const wi = bad.length ? eng.worlds.findIndex((_, i) => !r.result.perWorld[i].ok) : eng.worlds.length - 1;
    const rr = await record([{ rules: r.rules, params: eng.champion.params }], eng.worlds[wi]);
    play([Object.assign({ ghost: false }, rr[0])], eng.worlds[wi]);
    [...$('worlds').children].forEach((b, i) => b.classList.toggle('on', i === wi));
    if (!bad.length) SND.beep();
    busy = false;
  }

  window.addEventListener('keydown', (e) => {
    if (e.key >= '1' && e.key <= '5') sabotage(TOOLS[+e.key - 1][0]);
    if (e.key === 'm') SND.mute(true);
    if (e.key === 'b') { stage.blink = 2; }
  });

  // first screen: the seed program rolling home
  renderCode(eng.champion); renderWorlds(null); setTools(true);
  (async () => { const rr = await record([eng.champion], []); play([Object.assign({ ghost: false }, rr[0])], []); caption('STUBBORN', 'pick a way to ruin its day', 3500); })();
  window.STUBBORN = { eng, sabotage, toggleRule, showChampion, stage, caption };
})();
