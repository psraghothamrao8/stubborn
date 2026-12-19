const S = require('../web/sim.js');
const seed = `
const lean = s.tilt + p[2]*(s.wheelSpeed - p[3]);
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: 0, puff: 0 };`;
const P = [[3,0.6,0.08,1.0],[2,0.4,0.05,1],[4,0.8,0.1,1.2],[6,1,0.1,1],[1.5,0.3,0.05,0.8]];
for (const p of P) for (const atk of [[],['anvil'],['lockarm'],['ledge']]) {
  const r = S.run(seed, p, atk); console.log(p.join(','), atk.join('+')||'none', r.score.toFixed(0), r.why);
}
