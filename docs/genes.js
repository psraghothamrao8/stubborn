// Control-code template, line tools and the OFFLINE mutator.
// The OFFLINE mutator is a fixed library of rule lines written by hand. It exists so the
// app runs end to end without a Fireworks key. Anything it makes is labelled OFFLINE.
(function (root) {
  // Every program has the same shape: four setup lines, any number of one-line rules,
  // then two closing lines. One rule per line, so any rule can be switched off safely.
  const HEAD = [
    'let target = p[3];',
    'let trim = 0;',
    'let arm = 0;',
    'let puff = 0;',
  ];
  const TAIL = [
    'let lean = s.tilt - trim + p[2]*(s.wheelSpeed - target);',
    'return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: arm, puff: puff };',
  ];
  const BASE_RANGES = [[1, 8], [0.2, 1.6], [0, 0.25], [0.5, 2.5]];
  const SEED = { rules: [], ranges: BASE_RANGES.slice(), params: [3, 0.6, 0.08, 1.0], note: 'seed: balance and roll' };

  function build(rules) { return HEAD.concat(rules, TAIL).join('\n'); }

  // Split a program into its rule lines (everything between HEAD and TAIL).
  function rulesOf(code) {
    const lines = code.split('\n').map((l) => l.replace(/\s*\/\/.*$/, '').trim()).filter(Boolean);
    return lines.filter((l) => !HEAD.includes(l) && !TAIL.includes(l));
  }

  // Rule genes. Each uses its own new parameter, written as P and numbered on insert.
  const GENES = [
    { id: 'slow-near-ledge', line: 'if (s.ledgeDist < 2.5 && s.ledgeDist > -2.4) target = P;', r: [0.2, 1.8], why: 'slows down near the ledge' },
    { id: 'hop', line: 'if (s.ledgeDist < P && s.ledgeDist > 0) puff = 1;', r: [0.1, 1.4], why: 'puffs to hop the ledge' },
    { id: 'arm-hold', line: 'arm = P;', r: [-1.6, 1.6], why: 'holds the brass arm as a counterweight' },
    { id: 'arm-follow', line: 'arm = arm + P*s.tilt;', r: [-4, 4], why: 'swings the arm against the lean' },
    { id: 'trim', line: 'trim = P;', r: [-0.3, 0.3], why: 'leans to carry extra weight' },
    { id: 'trim-speed', line: 'trim = trim + P*s.wheelSpeed;', r: [-0.1, 0.1], why: 'leans more at speed' },
    { id: 'arm-hop', line: 'if (s.ledgeDist < 1.6 && s.ledgeDist > -0.4) arm = P;', r: [-2, 2], why: 'throws the arm while hopping' },
    { id: 'slip', line: 'if (M.abs(s.vx - s.wheelSpeed) > P) target = 0;', r: [0.2, 2], why: 'stops pushing when the wheel slips' },
    { id: 'wind-lean', line: 'trim = trim + P*s.wind;', r: [0, 0.2], why: 'leans into the wind' },
    { id: 'wind-push', line: 'target = target + P*s.wind;', r: [0, 0.6], why: 'pushes harder into the wind' },
    { id: 'land-soft', line: 'if (s.vy < -P) target = target*0.5;', r: [0.3, 3], why: 'eases off when landing' },
  ];

  function rng(seed) {
    let a = seed >>> 0;
    return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // Count parameters a program uses (largest p[i] + 1).
  function nParams(code) {
    let n = 0; const re = /p\[(\d+)\]/g; let m;
    while ((m = re.exec(code))) n = Math.max(n, +m[1] + 1);
    return n;
  }

  // Renumber rule parameters so they run 4..n-1 in order of first use (p[0..3] belong to
  // the fixed setup and closing lines). Carries each parameter's range and value along.
  function tidy(rules, ranges, params) {
    const NB = BASE_RANGES.length;
    const order = []; const re = /p\[(\d+)\]/g; let m;
    rules.forEach((l) => { re.lastIndex = 0; while ((m = re.exec(l))) if (+m[1] >= NB && !order.includes(+m[1])) order.push(+m[1]); });
    const map = {}; order.forEach((old, i) => { map[old] = NB + i; });
    const nr = rules.map((l) => l.replace(/p\[(\d+)\]/g, (_, i) => 'p[' + (+i < NB ? +i : map[+i]) + ']'));
    const idx = [0, 1, 2, 3].concat(order);
    const nRanges = idx.map((o) => ranges[o] || [-1, 1]);
    const nParamsArr = idx.map((o) => (params && params[o] !== undefined ? params[o] : (nRanges[idx.indexOf(o)][0] + nRanges[idx.indexOf(o)][1]) / 2));
    return { rules: nr, ranges: nRanges, params: nParamsArr };
  }

  // OFFLINE mutation: add, drop or swap one rule. Returns n distinct variants.
  function offlineMutate(parents, n, seed) {
    const R = rng(seed || 1);
    const out = []; const seen = new Set();
    let guard = 0;
    while (out.length < n && guard++ < n * 20) {
      const par = parents[Math.floor(R() * parents.length)];
      let rules = par.rules.slice(); let ranges = par.ranges.slice(); let params = par.params.slice();
      const r = R(); let note;
      const used = new Set(rules.map((l) => l.replace(/p\[\d+\]/g, 'P')));
      const fresh = GENES.filter((g) => !used.has(g.line));
      if (r < 0.6 && fresh.length) {
        const g = fresh[Math.floor(R() * fresh.length)];
        const i = ranges.length; ranges.push(g.r); params.push((g.r[0] + g.r[1]) / 2);
        const line = g.line.replace('P', 'p[' + i + ']');
        rules.splice(Math.floor(R() * (rules.length + 1)), 0, line);
        note = 'added a rule that ' + g.why;
      } else if (r < 0.8 && rules.length) {
        const k = Math.floor(R() * rules.length); rules.splice(k, 1); note = 'dropped a rule';
      } else if (rules.length > 1) {
        const a = Math.floor(R() * rules.length); const b = Math.floor(R() * rules.length);
        const t = rules[a]; rules[a] = rules[b]; rules[b] = t; note = 'reordered two rules';
      } else continue;
      const t = tidy(rules, ranges, params);
      const key = t.rules.join('|');
      if (seen.has(key)) continue; seen.add(key);
      out.push({ rules: t.rules, ranges: t.ranges, params: t.params, note, by: 'OFFLINE' });
    }
    return out;
  }

  const api = { HEAD, TAIL, SEED, BASE_RANGES, GENES, build, rulesOf, nParams, tidy, offlineMutate, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StubbornGenes = api;
})(typeof self !== 'undefined' ? self : this);
