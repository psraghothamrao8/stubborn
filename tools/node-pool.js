// Runs physics trials on all CPU cores in Node (used by headless runs and tests).
const { Worker } = require('worker_threads');
const os = require('os');
const path = require('path');
function makePool(n) {
  n = n || Math.max(1, os.cpus().length);
  const src = `
    const { parentPort } = require('worker_threads');
    const S = require(${JSON.stringify(path.join(__dirname, '..', 'web', 'sim.js'))});
    const cache = new Map();
    parentPort.on('message', ({ id, jobs }) => {
      const out = jobs.map((j) => {
        let f = cache.get(j.code);
        if (!f) { try { f = S.compile(j.code); } catch (e) { f = { err: String(e.message) }; } if (cache.size > 2000) cache.clear(); cache.set(j.code, f); }
        if (f.err) return { score: -100, reached: false, fell: false, why: 'code error: ' + f.err, maxX: 0, puffs: 0 };
        const r = S.run(f, j.params, j.attacks, { spin0: j.spin0 });
        return { score: r.score, reached: r.reached, fell: r.fell, why: r.why, maxX: r.maxX, puffs: r.puffs, reachedAt: r.reachedAt };
      });
      parentPort.postMessage({ id, out });
    });`;
  const ws = Array.from({ length: n }, () => new Worker(src, { eval: true }));
  let seq = 0; const waiting = new Map();
  ws.forEach((w) => w.on('message', ({ id, out }) => { const cb = waiting.get(id); waiting.delete(id); cb(out); }));
  async function evalBatch(jobs) {
    const size = Math.ceil(jobs.length / (n * 3)) || 1;
    const chunks = []; for (let i = 0; i < jobs.length; i += size) chunks.push(jobs.slice(i, i + size));
    const parts = await Promise.all(chunks.map((c, k) => new Promise((res) => { const id = ++seq; waiting.set(id, res); ws[k % n].postMessage({ id, jobs: c }); })));
    return [].concat(...parts);
  }
  return { evalBatch, close: () => ws.forEach((w) => w.terminate()) };
}
module.exports = { makePool };
