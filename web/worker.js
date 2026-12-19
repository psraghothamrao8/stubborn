// Physics worker: runs batches of STUBBORN trials.
importScripts('vendor/planck.js', 'sim.js');
const S = self.StubbornSim;
const cache = new Map();
self.onmessage = (ev) => {
  const { id, jobs } = ev.data;
  const out = jobs.map((j) => {
    let f = cache.get(j.code);
    if (!f) { try { f = S.compile(j.code); } catch (e) { f = { err: String(e.message) }; } if (cache.size > 2000) cache.clear(); cache.set(j.code, f); }
    if (f.err) return { score: -100, reached: false, fell: false, why: 'code error: ' + f.err, maxX: 0, puffs: 0 };
    const r = S.run(f, j.params, j.attacks, { spin0: j.spin0, record: !!j.record, every: 2, keepGoing: !!j.record, maxT: j.record ? Math.min(S.MAX_T, (j.maxT || S.MAX_T)) : undefined });
    const o = { score: r.score, reached: r.reached, fell: r.fell, why: r.why, maxX: r.maxX, puffs: r.puffs, reachedAt: r.reachedAt, fellAt: r.fellAt };
    if (j.record) o.frames = r.frames;
    return o;
  });
  self.postMessage({ id, out });
};
