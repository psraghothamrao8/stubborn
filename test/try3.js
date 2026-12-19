const S = require('../web/sim.js');
const smart = `
const lean = s.tilt - p[4] + p[2]*(s.wheelSpeed - p[3]);
const hop = s.ledgeDist < p[6] && s.ledgeDist > -0.1 && s.puffReady;
return { wheel: p[0]*lean + p[1]*s.tiltRate, arm: p[5], puff: hop };`;
function search(atks, n){ let best=null;
for (let i=0;i<n;i++){ const p=[1+Math.random()*6,0.2+Math.random()*1.2,Math.random()*0.2,0.5+Math.random()*1.5,(Math.random()-0.5)*0.4,(Math.random()-0.3)*3,0.1+Math.random()*1.2];
 let tot=0, rs=[]; for (const atk of atks) { const r=S.run(smart,p,atk); tot+=r.score; rs.push(r.why);} if(!best||tot>best.tot) best={tot,p,rs}; }
 return best;}
for (const a of [[['ledge']],[['anvil']],[['lockarm']],[['anvil','lockarm']]]) { const b=search(a,800); console.log(JSON.stringify(a), b.tot.toFixed(0), b.p.map(x=>x.toFixed(2)).join(','), b.rs); }
