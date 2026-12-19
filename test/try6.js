const S = require('../web/sim.js');
const seed = `
const lean = s.tilt + p[2]*(s.wheelSpeed - p[3]);
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: 0, puff: 0 };`;
for (const atk of [['anvil'],['lockarm'],['ledge']]) { let best=null, ok=0;
for (let i=0;i<300;i++){ const p=[0.5+Math.random()*8,0.1+Math.random()*1.5,Math.random()*0.3,0.3+Math.random()*2]; const r=S.run(seed,p,atk); if(r.reached) ok++; if(!best||r.score>best.r.score) best={r,p}; }
console.log(atk[0], 'numeric-only successes', ok, '/300 best:', best.r.why, best.p.map(x=>x.toFixed(2)).join(',')); }
