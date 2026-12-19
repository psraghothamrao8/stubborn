const S = require('../web/sim.js');
const smart = `
const lean = s.tilt - p[4] + p[2]*(s.wheelSpeed - p[3]);
const hop = s.ledgeDist < p[6] && s.ledgeDist > -0.1 && s.puffReady;
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: p[5], puff: hop };`;
let best=null;
for (let i=0;i<3000;i++){ const p=[1+Math.random()*6,0.2+Math.random()*1.2,Math.random()*0.2,0.5+Math.random()*1.5,(Math.random()-0.5)*0.4,(Math.random()-0.3)*3,0.1+Math.random()*1.2];
 const r=S.run(smart,p,['anvil','lockarm','ledge']); if(!best||r.score>best.r.score) best={r,p}; }
console.log(best.r.score.toFixed(0), best.p.map(x=>x.toFixed(2)).join(','), best.r.why, 'puffs', best.r.puffs);
