const S = require('../web/sim.js');
const smart = `
const near = s.ledgeDist < 2.5 && s.ledgeDist > -2.4;
const vt = near ? p[7] : p[3];
const lean = s.tilt - p[4] + p[2]*(s.wheelSpeed - vt);
const hop = s.ledgeDist < p[6] && s.ledgeDist > 0 && s.puffReady;
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: p[5], puff: hop };`;
const rnd=()=>[1+Math.random()*7,0.2+Math.random()*1.4,Math.random()*0.25,0.5+Math.random()*1.5,(Math.random()-0.5)*0.6,(Math.random()-0.3)*3,0.1+Math.random()*1.2,0.2+Math.random()*1.2];
let best=null;
for (let i=0;i<3000;i++){ const p=rnd(); const r=S.run(smart,p,['anvil','lockarm','ledge']); if(!best||r.score>best.r.score) best={r,p}; }
console.log('triple', best.r.score.toFixed(0), best.p.map(x=>x.toFixed(2)).join(','), best.r.why, 'puffs', best.r.puffs);
for (const a of [[],['anvil'],['anvil','lockarm']]) { const r=S.run(smart,best.p,a); console.log(' same code on',a.join('+')||'none', r.why);}
