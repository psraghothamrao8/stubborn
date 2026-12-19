// Headless STUBBORN run: node tools/headless.js ledge anvil lockarm [--online]
const { Engine } = require('../web/evolve.js');
const { makePool } = require('./node-pool.js');
const { offlineMutate } = require('./offline-mutator.js');
(async () => {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const online = process.argv.includes('--online');
  const pool = makePool();
  let mutate = offlineMutate;
  if (online) mutate = require('../server/nexus.js').mutate;
  const e = new Engine({ evalBatch: pool.evalBatch, mutate, seed: +(process.env.SEED || 7), onEvent: (ev) => {
    if (ev.type === 'old-champion') console.log(`  old code: passes ${ev.champion.passed}/${ev.failures.length}`, ev.failures.filter(f=>!f.ok).map(f=>f.world+': '+f.why).join('; '));
    if (ev.type === 'numbers-only') console.log(`  numbers only: passes ${ev.best.passed}/${ev.failures.length}`);
    if (ev.type === 'gen-end') console.log(`  gen ${ev.gen} [${ev.mode}] best passes ${ev.best.passed} fit ${ev.best.fitness.toFixed(0)}${ev.regress?' REGRESS':''}`);
    if (ev.type === 'calls') ev.calls.forEach(c=>console.log('    call', c.model, c.ms+'ms', c.tokensIn+'/'+c.tokensOut, c.variants+' variants', c.error||''));
    if (ev.type === 'error') console.log('  ERROR', ev.message);
  }});
  const t0 = Date.now();
  for (const tool of args) {
    console.log('ROUND', tool);
    const r = await e.round(tool);
    console.log(`  => solved=${r.solved} gens=${r.gens} trials so far ${e.trials} (${((Date.now()-t0)/1000).toFixed(0)} s)`);
    e.annotated().forEach((l) => console.log('     ' + l.line + (l.scar ? '   ' + l.scar : '')));
  }
  console.log('params', e.champion.params.map((x) => x.toFixed(2)).join(','));
  require('fs').writeFileSync('/tmp/stubborn-last.json', JSON.stringify({ champion: e.champion, scars: e.scars, calls: e.calls, worlds: e.worlds }, null, 1));
  pool.close();
})();
