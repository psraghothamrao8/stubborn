// OFFLINE mutator for Node (the browser uses the same genes.js).
const G = require('../web/genes.js');
async function offlineMutate(req) {
  const t0 = Date.now();
  let v = G.offlineMutate(req.parents, req.n, req.seed);
  if (req.mode === 'surgeon') v = v.map((x, i) => (G.offlineMutate([x], 1, req.seed + i)[0] || x));
  return { variants: v, calls: [{ model: 'OFFLINE (no model)', ms: Date.now() - t0, tokensIn: 0, tokensOut: 0, variants: v.length }] };
}
module.exports = { offlineMutate };
