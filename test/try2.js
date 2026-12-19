const S = require('../web/sim.js');
const seed = `
const lean = s.tilt + p[2]*(s.wheelSpeed - p[3]);
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: 0, puff: 0 };`;
const smart = `
const lean = s.tilt - p[4] + p[2]*(s.wheelSpeed - p[3]);
const hop = s.ledgeDist < p[6] && s.ledgeDist > 0 && s.puffReady;
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: p[5], puff: hop };`;
const ATK=[[],['anvil'],['lockarm'],['ledge'],['anvil','lockarm'],['anvil','lockarm','ledge']];
for (const p of [[3,0.6,0.08,1.0]]) for (const atk of ATK) { const r=S.run(seed,p,atk); console.log('seed',atk.join('+')||'none', r.score.toFixed(0), r.why); }
let best=null;
for (let i=0;i<3000;i++){ const p=[1+Math.random()*6,0.2+Math.random()*1.2,Math.random()*0.2,0.5+Math.random()*1.5,(Math.random()-0.5)*0.4,(Math.random()-0.3)*3,0.2+Math.random()*1.2];
 let tot=0, rs=[]; for (const atk of [['anvil','lockarm','ledge']]) { const r=S.run(smart,p,atk); tot+=r.score; rs.push(r.why);} if(!best||tot>best.tot) best={tot,p,rs}; }
console.log('smart best', best.tot.toFixed(0), best.p.map(x=>x.toFixed(2)).join(','), best.rs);
