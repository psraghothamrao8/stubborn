// STUBBORN evolution engine. Works in the browser and in Node.
// It needs two functions from outside:
//   evalBatch(jobs) -> Promise<results>   runs physics trials (Web Workers or worker_threads)
//   mutate(request) -> Promise<{variants, calls}>   asks Nexus Auto (or the OFFLINE library) for new code
(function (root) {
  const G = root.StubbornGenes || (typeof require !== 'undefined' ? require('./genes.js') : null);
  const SIM = root.StubbornSim || (typeof require !== 'undefined' ? require('./sim.js') : null);
  const label = (t) => (SIM && SIM.ATTACKS[t] ? SIM.ATTACKS[t].label : t);

  const SPINS = [0, 0.35]; // every world is tried twice: still start, and a small shove
  const norm = (l) => l.replace(/\s*\/\/.*$/, '').replace(/p\[\d+\]/g, 'P').replace(/\s+/g, ' ').trim();

  function defaults(o) {
    return Object.assign({
      variants: 48,      // new programs per generation
      tunings: 12,       // random number settings tried per program
      climbSteps: 2,     // hill-climb rounds on the best setting of each program
      climbN: 4,         // tries per hill-climb round
      maxGens: 8,
      stallGens: 2,      // generations without progress before the Lineage Surgeon is called
      seed: 7,
    }, o || {});
  }

  function Engine(opts) {
    this.o = defaults(opts);
    this.evalBatch = opts.evalBatch;
    this.mutate = opts.mutate;
    this.on = opts.onEvent || function () {};
    this.R = G.rng(this.o.seed);
    this.rounds = [];         // [{tool, attacks}]
    this.worlds = [[]];       // world 0 = no sabotage
    this.champion = Object.assign({}, G.SEED);
    this.scars = {};          // normalised rule line -> {round, tool}
    this.history = [];        // champions per round
    this.calls = [];          // every model call, with served model, tokens, time
    this.trials = 0;
  }

  Engine.prototype.worldName = function (i) {
    return i === 0 ? 'home' : 'round ' + i + ' · ' + label(this.rounds[i - 1].tool);
  };

  // Score many (program, numbers) pairs on all worlds, both spins.
  Engine.prototype.score = async function (cands, worlds) {
    const jobs = [];
    cands.forEach((c, ci) => {
      const code = G.build(c.rules);
      worlds.forEach((att, wi) => SPINS.forEach((sp) => jobs.push({ ci, wi, code, params: c.params, attacks: att, spin0: sp })));
    });
    const res = await this.evalBatch(jobs.map((j) => ({ code: j.code, params: j.params, attacks: j.attacks, spin0: j.spin0 })));
    this.trials += jobs.length;
    const agg = cands.map(() => worlds.map(() => ({ ok: true, score: 0, why: '', worst: null })));
    jobs.forEach((j, k) => {
      const r = res[k]; const a = agg[j.ci][j.wi];
      a.ok = a.ok && r.reached; a.score += r.score / SPINS.length;
      if (!a.worst || r.score < a.worst.score) a.worst = r;
    });
    cands.forEach((c, ci) => {
      const per = agg[ci].map((a) => ({ ok: a.ok, score: a.score, why: a.worst.why }));
      c.perWorld = per;
      c.passed = per.filter((p) => p.ok).length;
      c.fitness = c.passed * 1000 + per.reduce((s, p) => s + p.score, 0) / per.length;
    });
    return cands;
  };

  function sample(R, ranges, base, sigma) {
    return ranges.map((r, i) => {
      const span = r[1] - r[0];
      let v = sigma == null ? r[0] + R() * span : base[i] + (R() + R() + R() - 1.5) * span * sigma;
      return Math.max(r[0] - span * 0.25, Math.min(r[1] + span * 0.25, v));
    });
  }

  // Try each program with several number settings, then hill-climb the best ones.
  Engine.prototype.tune = async function (progs, worlds) {
    const o = this.o, R = this.R;
    let cands = [];
    progs.forEach((pg, pi) => {
      cands.push({ pi, rules: pg.rules, ranges: pg.ranges, params: pg.params.slice() });
      for (let k = 1; k < o.tunings; k++) cands.push({ pi, rules: pg.rules, ranges: pg.ranges, params: sample(R, pg.ranges) });
    });
    await this.score(cands, worlds);
    const best = progs.map(() => null);
    const keep = (c) => { if (!best[c.pi] || c.fitness > best[c.pi].fitness) best[c.pi] = c; };
    cands.forEach(keep);
    for (let step = 0; step < o.climbSteps; step++) {
      const kids = [];
      best.forEach((b) => { if (b) for (let k = 0; k < o.climbN; k++) kids.push({ pi: b.pi, rules: b.rules, ranges: b.ranges, params: sample(R, b.ranges, b.params, 0.12 / (step + 1)) }); });
      await this.score(kids, worlds);
      kids.forEach(keep);
    }
    return best.map((b, i) => Object.assign({}, b, { note: progs[i].note, by: progs[i].by }));
  };

  // Honest control: change only the numbers of the current program, same trial budget as one generation.
  Engine.prototype.numbersOnly = async function (worlds) {
    const o = this.o;
    const per = o.variants * (o.tunings + o.climbSteps * o.climbN);
    const c = this.champion;
    const progs = []; const n = Math.max(1, Math.round(per / (o.tunings + o.climbSteps * o.climbN)));
    for (let i = 0; i < n; i++) progs.push({ rules: c.rules, ranges: c.ranges, params: i === 0 ? c.params : sample(this.R, c.ranges), note: 'numbers only' });
    const tuned = await this.tune(progs, worlds);
    tuned.sort((a, b) => b.fitness - a.fitness);
    return tuned[0];
  };

  Engine.prototype.failures = function (c, worlds) {
    return (c.perWorld || []).map((p, i) => ({ world: this.worldName(i), attacks: worlds[i], ok: p.ok, why: p.why }));
  };

  // One round: the human adds a sabotage tool, the creature has to beat it and every old one.
  Engine.prototype.round = async function (tool) {
    const prev = this.rounds.length ? this.rounds[this.rounds.length - 1].attacks : [];
    const attacks = prev.concat([tool]);
    this.rounds.push({ tool, attacks });
    this.worlds.push(attacks);
    const worlds = this.worlds;
    const rn = this.rounds.length;
    this.on({ type: 'round', round: rn, tool, worlds: worlds.map((w, i) => this.worldName(i)) });

    // 1. The old champion meets the new sabotage.
    const old = (await this.score([Object.assign({}, this.champion)], worlds))[0];
    this.on({ type: 'old-champion', round: rn, champion: old, failures: this.failures(old, worlds) });
    if (old.passed === worlds.length) {
      this.champion = old;
      this.history.push(this.champion);
      this.on({ type: 'already-immune', round: rn });
      this.on({ type: 'round-end', round: rn, solved: true, gens: 0, champion: old, scarred: [], numbersOnly: null, immune: true });
      return { solved: true, gens: 0, champion: old, scarred: [], numbersOnly: null, immune: true };
    }

    // 2. Control: numbers only.
    const base = await this.numbersOnly(worlds);
    this.on({ type: 'numbers-only', round: rn, best: base, solved: base.passed === worlds.length, failures: this.failures(base, worlds) });

    // 3. Evolve code.
    let parents = [old]; let bestFit = old.fitness; let stall = 0; let mode = 'fast';
    let best = old; let solved = false; let gen = 0;
    for (gen = 1; gen <= this.o.maxGens; gen++) {
      this.on({ type: 'gen-start', round: rn, gen, mode });
      const req = {
        round: rn, tool, gen, mode, n: this.o.variants,
        parents: parents.slice(0, 4).map((p) => ({ rules: p.rules, ranges: p.ranges, params: p.params, failures: this.failures(p, worlds) })),
        worlds: worlds.map((w, i) => ({ name: this.worldName(i), attacks: w })),
        previousChampion: this.history.length ? this.history[this.history.length - 1].rules : G.SEED.rules,
        seed: Math.floor(this.R() * 1e9),
      };
      let m;
      try { m = await this.mutate(req); } catch (e) { this.on({ type: 'error', where: 'mutate', message: String(e.message || e) }); break; }
      (m.calls || []).forEach((c) => this.calls.push(Object.assign({ round: rn, gen, mode }, c)));
      this.on({ type: 'calls', round: rn, gen, calls: m.calls || [] });
      const progs = (m.variants || []).filter((v) => v && Array.isArray(v.rules));
      if (!progs.length) { this.on({ type: 'error', where: 'mutate', message: 'no usable variants' }); stall++; continue; }
      const tuned = await this.tune(progs, worlds);
      const pool = tuned.concat(parents).sort((a, b) => b.fitness - a.fitness);
      // Keep distinct programs only.
      const seen = new Set(); parents = [];
      for (const c of pool) { const k = c.rules.map(norm).join('|'); if (!seen.has(k)) { seen.add(k); parents.push(c); } if (parents.length >= 6) break; }
      best = parents[0];
      const regress = best.perWorld.slice(0, -1).some((p, i) => !p.ok && old.perWorld[i] && old.perWorld[i].ok);
      this.on({ type: 'gen-end', round: rn, gen, mode, best, top: parents.slice(0, 4), population: tuned, regress });
      if (best.passed === worlds.length) { solved = true; break; }
      if (best.fitness > bestFit + 1) { bestFit = best.fitness; stall = 0; } else stall++;
      mode = (stall >= this.o.stallGens || regress) ? 'surgeon' : 'fast';
      if (mode === 'surgeon') stall = 0;
    }

    // 4. Prune: drop any rule the winner does not need (it must still beat every world).
    if (solved) best = await this.prune(best, worlds);

    // 5. Keep the result and mark the new lines with a scar.
    const before = new Set(this.champion.rules.map(norm));
    const scarred = [];
    if (best.fitness >= old.fitness) {
      best.rules.forEach((l) => { const k = norm(l); if (!before.has(k) && !this.scars[k]) { this.scars[k] = { round: rn, tool }; scarred.push(l); } });
      this.champion = best;
    }
    this.history.push(this.champion);
    this.on({ type: 'round-end', round: rn, solved, gens: gen, champion: this.champion, scarred, numbersOnly: base });
    return { solved, gens: gen, champion: this.champion, scarred, numbersOnly: base };
  };

  Engine.prototype.prune = async function (c, worlds) {
    let cur = c;
    for (let i = cur.rules.length - 1; i >= 0; i--) {
      const rules = cur.rules.filter((_, k) => k !== i);
      const t = G.tidy(rules, cur.ranges, cur.params);
      const r = (await this.score([{ rules: t.rules, ranges: t.ranges, params: t.params, note: cur.note, by: cur.by }], worlds))[0];
      if (r.passed === worlds.length) { this.on({ type: 'pruned', line: cur.rules[i] }); cur = r; }
    }
    return cur;
  };

  // The code panel: every line of the champion with its scar, if any.
  Engine.prototype.annotated = function (c) {
    c = c || this.champion;
    const out = [];
    G.HEAD.forEach((l) => out.push({ line: l, fixed: true }));
    c.rules.forEach((l, i) => { const sc = this.scars[norm(l)]; out.push({ line: l, rule: i, scar: sc ? '// round ' + sc.round + ' · your ' + label(sc.tool).toLowerCase() : null }); });
    G.TAIL.forEach((l) => out.push({ line: l, fixed: true }));
    return out;
  };

  // Switch rules off and see which old sabotage beats it again.
  Engine.prototype.withoutRules = async function (offIdx) {
    const c = this.champion;
    const rules = c.rules.filter((_, i) => !offIdx.includes(i));
    const r = (await this.score([{ rules, ranges: c.ranges, params: c.params }], this.worlds))[0];
    return { rules, result: r, failures: this.failures(r, this.worlds) };
  };

  Engine.prototype.scarName = function (l) { const s = this.scars[norm(l)]; return s ? s : null; };

  const api = { Engine, SPINS, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StubbornEvolve = api;
})(typeof self !== 'undefined' ? self : this);
