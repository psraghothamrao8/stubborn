// STUBBORN guided demo: the robot runs in real planck.js physics in the browser,
// driven by the control code STUBBORN wrote in its recorded Nexus rounds (run.js).
(function () {
  const S = window.StubbornSim, G = window.StubbornGenes, A = window.StubbornArt, SND = window.StubbornSound, RUN = window.STUBBORN_RUN;
  const $ = (id) => document.getElementById(id);
  const SEED = { rules: [], params: [3, 0.6, 0.08, 1.0] };
  const R = RUN.map((r) => ({ rules: r.rules, params: r.params }));
  const W = { home: [], ledge: ['ledge'], lock: ['ledge', 'lockarm'], anvil: ['ledge', 'lockarm', 'anvil'] };
  const WN = [['home', 'home'], ['ledge', 'step ledge'], ['lock', 'locked arm'], ['anvil', 'welded anvil']];
  const TOOLNAME = { ledge: 'step ledge', lockarm: 'locked arm', anvil: 'welded anvil' };

  // ---------- stage ----------
  const cv = $('stage'), ctx = cv.getContext('2d'), cam = new A.Camera(800, 400);
  function fit() {
    const r = cv.parentElement.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
    ctx.setTransform(d, 0, 0, d, 0, 0); cam.w = r.width; cam.h = r.height; cam.groundY = r.height * 0.78;
    cam.scale = Math.max(80, Math.min(170, r.width / 7.4));
  }
  window.addEventListener('resize', fit); fit();
  window.__boil = 0;
  const st = { attacks: [], rep: null, t: 0, hold: 0, done: null, fx: [], played: new Set(), idle: true };
  function runProg(prog, attacks, offIdx, maxT) {
    const rules = prog.rules.filter((_, i) => i !== offIdx);
    return S.run(G.build(rules), prog.params, attacks, { record: true, every: 2, keepGoing: true, maxT: maxT || S.MAX_T });
  }
  const failWord = (r) => (r.fell ? 'IT FELL OVER' : 'IT\'S STUCK');
  function play(prog, attacks, offIdx, maxT) {
    return new Promise((res) => {
      const rep = runProg(prog, attacks, offIdx, maxT);
      st.attacks = attacks; st.rep = rep; st.t = 0; st.hold = 0; st.fx = []; st.played = new Set(); st.idle = false;
      st.done = () => res(rep);
      cam.x = rep.frames[0] ? rep.frames[0].bx : 0;
    });
  }
  let last = performance.now(), boil = 0;
  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
    boil += dt; if (boil > 1 / 12) { boil = 0; window.__boil = (window.__boil + 1) % 1000; }
    const ft = S.DT * 2;
    const rep = st.rep;
    if (rep) {
      st.t += dt;
      let i = Math.max(0, Math.floor(st.t / ft) || 0);
      if (i >= rep.frames.length) { i = rep.frames.length - 1; st.hold += dt; if (st.hold > 0.9 && st.done) { const d = st.done; st.done = null; d(); } }
      const f = rep.frames[i];
      if (!f) { requestAnimationFrame(frame); return; }
      cam.follow(f.bx + 1.2, dt);
      A.drawBackground(ctx, cam, st.attacks, st.t, st.attacks.length ? 'R' + st.attacks.length : '');
      for (let k = 0; k <= i; k++) {
        const g = rep.frames[k];
        if (g.puff && !st.played.has('p' + k)) { st.played.add('p' + k); st.fx.push({ kind: 'puff', x: g.wx, y: g.wy - 0.2, t0: st.t }); SND.puff(); }
      }
      if (rep.fell && !rep.reached && st.t > rep.fellAt && !st.played.has('bonk')) { st.played.add('bonk'); st.fx.push({ kind: 'bonk', t0: st.t }); SND.bonk(); }
      if (rep.reached && st.t > rep.reachedAt && !st.played.has('win')) { st.played.add('win'); SND.smug(); }
      st.fx.forEach((e) => { if (e.kind === 'puff') A.drawPuff(ctx, cam, e.x, e.y, st.t - e.t0); else A.drawBonk(ctx, cam, f.bx, f.by, st.t - e.t0); });
      A.drawCreature(ctx, cam, f, { blink: 0, look: 0 });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- panels ----------
  let capT = null;
  function caption(big, sub, ms) {
    $('caption').textContent = big || ''; $('caption').classList.toggle('show', !!big); $('sub').textContent = sub || '';
    clearTimeout(capT); if (ms) capT = setTimeout(() => { $('caption').classList.remove('show'); $('sub').textContent = ''; }, ms);
  }
  const worldState = {};
  function worlds(names) {
    $('worlds').innerHTML = '';
    names.forEach((k) => { const s = document.createElement('span'); s.textContent = WN.find((w) => w[0] === k)[1]; if (worldState[k]) s.className = worldState[k]; $('worlds').appendChild(s); });
  }
  const SCAR = ['', '// round 1 · your step ledge', '// round 2 · your locked arm', '// round 3 · your welded anvil'];
  function scarOf(round, line) {
    if (round === 0) return '';
    if (/ledgeDist/.test(line)) return SCAR[1];
    return SCAR[Math.min(round, 3)];
  }
  let shown = { prog: SEED, round: 0, fresh: new Set(), off: -1 };
  function renderCode() {
    const box = $('code'); box.innerHTML = '';
    const head = ['let target = p[3];', 'let trim = 0;', 'let arm = 0;', 'let puff = 0;'];
    const tail = ['let lean = s.tilt - trim + p[2]*(s.wheelSpeed - target);', 'return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: arm, puff: puff };'];
    head.forEach((l) => { const d = document.createElement('div'); d.className = 'ln'; d.textContent = l; box.appendChild(d); });
    shown.prog.rules.forEach((l, i) => {
      const d = document.createElement('div'); d.className = 'ln rule' + (shown.fresh.has(i) ? ' new' : '') + (shown.off === i ? ' off' : '');
      d.textContent = l + '  '; const sc = document.createElement('span'); sc.className = 'scar'; sc.textContent = scarOf(shown.round, l); d.appendChild(sc);
      d.title = 'a line STUBBORN wrote for itself'; box.appendChild(d);
    });
    tail.forEach((l) => { const d = document.createElement('div'); d.className = 'ln'; d.textContent = l; box.appendChild(d); });
    $('codeinfo').textContent = shown.prog.rules.length ? shown.prog.rules.length + ' lines it wrote' : 'starting code';
  }
  function stats(items) {
    $('stats').innerHTML = items.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  }
  stats([['0', 'generations'], ['0', 'programs written'], ['0', 'physics trials']]);
  renderCode();

  // Replay one recorded round: the clock, generations, programs, trials and every Nexus call it made.
  function rewrite(ri) {
    const r = RUN[ri];
    return new Promise((res) => {
      const box = $('calls'); box.innerHTML = '';
      const calls = r.calls.slice().sort((a, b) => a.gen - b.gen);
      const showSec = Math.max(5, Math.min(9, r.seconds / 10));
      let progs = 0, tok = 0, ci = 0; const t0 = performance.now();
      SND.whoosh && SND.whoosh();
      caption('REWRITING ITSELF', `round ${r.round} · Fireworks Nexus is writing new versions of its code`);
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / (showSec * 1000));
        const upto = Math.floor(k * calls.length);
        while (ci < upto) {
          const c = calls[ci++]; progs += c.variants || 0; tok += c.tin + c.tout;
          const d = document.createElement('div');
          const what = c.purpose === 'surgeon-diagnosis' ? '<span class="s">Lineage Surgeon · reads the crash logs</span>'
            : c.purpose === 'surgeon-variants' ? '<span class="s">Lineage Surgeon · writes the fix</span>'
              : c.purpose === 'repair' ? 'repairs a broken program' : `asks for 8 new programs`;
          d.innerHTML = `gen ${c.gen} · ${what} · <span class="m">${c.model.replace('-1214-ultrafast', '')}</span> · ${(c.tin + c.tout).toLocaleString()} tok · ${(c.ms / 1000).toFixed(1)} s`;
          box.appendChild(d); box.scrollTop = box.scrollHeight;
        }
        const gen = calls.length ? calls[Math.max(0, upto - 1)].gen : 1;
        stats([[String(gen) + ' / ' + r.gens, 'generations'], [String(progs), 'programs written'], [Math.round(k * r.trials).toLocaleString(), 'physics trials']]);
        $('clock').textContent = Math.round(k * r.seconds) + ' s of ' + r.seconds + ' s';
        $('bar').style.width = (k * 100) + '%';
        $('callinfo').textContent = upto + ' calls · ' + tok.toLocaleString() + ' tokens';
        if (r.round === 3 && gen < 6) $('sub').textContent = `generation ${gen}: every new program still falls`;
        if (r.round === 3 && gen >= 6) $('sub').textContent = 'stuck, so the Lineage Surgeon reads the crash logs and writes the fix';
        if (k < 1) requestAnimationFrame(tick); else res();
      };
      requestAnimationFrame(tick);
    });
  }
  function adopt(ri) {
    const before = shown.prog.rules;
    shown = { prog: R[ri], round: ri + 1, fresh: new Set(R[ri].rules.map((l, i) => (before.includes(l) ? -1 : i)).filter((i) => i >= 0)), off: -1 };
    renderCode();
  }

  // ---------- the guided steps ----------
  const STEPS = [
    { name: 'Meet it', say: 'Meet STUBBORN: one wheel, one brass arm, one air puff. Its code is on the right.', btn: 'Start',
      run: async () => { worlds(['home']); caption('STUBBORN', 'it only knows how to roll to the flag'); const r = await play(SEED, W.home); worldState.home = r.reached ? 'ok' : 'bad'; worlds(['home']); } },
    { name: 'Break it', say: 'Now break its world: put a ledge in the road, taller than its wheel.', btn: 'Add a ledge',
      run: async () => { worlds(['home', 'ledge']); caption('', ''); const r = await play(SEED, W.ledge, -1, 7); worldState.ledge = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge']); caption(failWord(r), 'its old code has never seen a ledge'); } },
    { name: 'It rewrites', say: 'Let STUBBORN rewrite its own code with Fireworks Nexus. Every new program is tested in physics on every world so far.', btn: 'Let it rewrite itself',
      run: async () => { await rewrite(0); adopt(0); caption('IT ADAPTED', 'new code, written by itself: it learned to jump'); const r = await play(R[0], W.ledge); worldState.ledge = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge']); } },
    { name: 'Lock arm', say: 'Break it again: lock its brass arm sticking forward.', btn: 'Lock its arm',
      run: async () => { worldState.lock = ''; worlds(['home', 'ledge', 'lock']); caption('', ''); const r = await play(R[0], W.lock); worldState.lock = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock']); caption(failWord(r), 'its arm is frozen'); } },
    { name: 'Adapts', say: 'Round 2. This time a new set of numbers is enough.', btn: 'Let it rewrite itself',
      run: async () => { await rewrite(1); adopt(1); caption('IT ADAPTED', 'it re-tuned its own numbers'); const r = await play(R[1], W.lock); worldState.lock = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock']); } },
    { name: 'Anvil', say: 'The hardest one: weld a heavy anvil to its face.', btn: 'Weld an anvil on',
      run: async () => { worldState.anvil = ''; worlds(['home', 'ledge', 'lock', 'anvil']); caption('', ''); const r = await play(R[1], W.anvil); worldState.anvil = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock', 'anvil']); caption(failWord(r), 'face first'); } },
    { name: 'Surgeon', say: 'Round 3. Watch it get stuck, then call the Lineage Surgeon.', btn: 'Let it rewrite itself',
      run: async () => { await rewrite(2); adopt(2); caption('IT ADAPTED', '3 new lines of code, written by itself'); const r = await play(R[2], W.anvil); worldState.anvil = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock', 'anvil']); } },
    { name: 'Memory', say: 'A new fix must never break an old one. Replay every world it has ever faced.', btn: 'Test every old trick',
      run: async () => {
        for (const [k, label] of WN) { caption('WORLD: ' + label.toUpperCase(), 'same code, every world it has faced'); const r = await play(R[2], W[k]); worldState[k] = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock', 'anvil']); }
        caption('PASSES EVERY OLD TRICK', 'it remembers every way you broke it');
      } },
    { name: 'Proof', say: 'Proof the code itself learned: switch off the jump line it wrote in round 1.', btn: 'Switch off its jump line',
      run: async () => { shown.off = 2; shown.fresh = new Set(); renderCode(); caption('', ''); const r = await play(R[2], W.ledge, 2); worldState.ledge = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock', 'anvil']); caption(r.fell ? 'FELL AGAIN' : 'STUCK AGAIN', 'without that one line, the ledge beats it'); } },
    { name: 'Back on', say: 'Switch the line back on.', btn: 'Switch it back on',
      run: async () => { shown.off = -1; renderCode(); caption('', ''); const r = await play(R[2], W.ledge); worldState.ledge = r.reached ? 'ok' : 'bad'; worlds(['home', 'ledge', 'lock', 'anvil']);
        caption('STUBBORN WINS', '59 Nexus calls · 238,727 tokens · 3 rounds beaten');
        stats([['59', 'Nexus calls'], ['88', 'programs written'], ['48,148', 'physics trials']]); $('clock').textContent = 'whole run'; } },
  ];
  let cur = 0, busy = false;
  function renderSteps() {
    $('steps').innerHTML = STEPS.map((s, i) => `<button class="${i < cur ? 'done' : i === cur ? 'cur' : ''}" data-i="${i}">${i + 1}. ${s.name}</button>`).join('');
    const s = STEPS[cur];
    $('say').textContent = s ? s.say : 'That is STUBBORN. Restart to watch it again.';
    $('go').textContent = s ? s.btn : 'Restart';
    $('go').disabled = busy;
    [...$('steps').querySelectorAll('button')].forEach((b) => { b.onclick = () => { if (!busy && +b.dataset.i < cur) restart(+b.dataset.i); }; });
  }
  async function restart(to) {
    cur = 0; shown = { prog: SEED, round: 0, fresh: new Set(), off: -1 }; Object.keys(worldState).forEach((k) => delete worldState[k]);
    renderCode(); $('calls').innerHTML = ''; $('callinfo').textContent = ''; $('clock').textContent = ''; $('bar').style.width = '0';
    stats([['0', 'generations'], ['0', 'programs written'], ['0', 'physics trials']]);
    busy = true; renderSteps();
    while (cur < (to || 0)) { await STEPS[cur].run(); cur++; }
    busy = false; renderSteps();
  }
  $('go').onclick = async () => {
    if (busy) return;
    if (cur >= STEPS.length) return restart(0);
    busy = true; renderSteps();
    await STEPS[cur].run();
    cur++; busy = false; renderSteps();
  };
  renderSteps();
  // idle stage: the starting code rolling at home
  (async () => { const rep = runProg(SEED, W.home); st.rep = rep; st.attacks = []; st.t = 0; st.done = null; caption('STUBBORN', 'press Start'); })();
})();
