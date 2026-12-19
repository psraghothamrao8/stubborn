// STUBBORN canvas art: charcoal ink on bone paper, brass and terracotta, hand-drawn wobble.
(function (root) {
  const C = {
    ink: '#121110', paper: '#EAE3D5', paperDark: '#DCD3C1', brass: '#D99B38', brassDark: '#A8711F',
    clay: '#C85A32', clayDark: '#8E3B1E', glass: '#4CE0D2', ghost: 'rgba(18,17,16,0.16)',
  };
  const K = () => root.StubbornSim.K;

  let noise = null;
  function paperPattern(ctx) {
    if (noise) return ctx.createPattern(noise, 'repeat');
    noise = document.createElement('canvas'); noise.width = noise.height = 256;
    const n = noise.getContext('2d'); const img = n.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 226 + Math.floor(Math.random() * 14) - 7;
      img.data[i] = v + 8; img.data[i + 1] = v + 1; img.data[i + 2] = v - 12; img.data[i + 3] = 255;
    }
    n.putImageData(img, 0, 0);
    // a few fibres
    n.strokeStyle = 'rgba(120,100,70,0.08)';
    for (let i = 0; i < 60; i++) { n.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; n.moveTo(x, y); n.quadraticCurveTo(x + 10, y + Math.random() * 8, x + 20 + Math.random() * 20, y + Math.random() * 6); n.stroke(); }
    return ctx.createPattern(noise, 'repeat');
  }

  // Seeded wobble so lines "boil" a little, like hand-drawn animation at 12 fps.
  function wob(seed, amt) { const s = Math.sin(seed * 12.9898 + root.__boil * 78.233) * 43758.5453; return ((s - Math.floor(s)) - 0.5) * amt; }
  root.__boil = 0;

  function inkLine(ctx, pts, w, color, seed) {
    ctx.strokeStyle = color || C.ink; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => { const x = p[0] + wob(seed + i, 1.2), y = p[1] + wob(seed + i + 50, 1.2); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.stroke();
  }

  // Camera: metres -> pixels. y up in the world, down on screen.
  function Camera(w, h) { this.w = w; this.h = h; this.scale = 120; this.x = 0; this.groundY = h * 0.78; }
  Camera.prototype.X = function (x) { return (x - this.x) * this.scale + this.w * 0.38; };
  Camera.prototype.Y = function (y) { return this.groundY - y * this.scale; };
  Camera.prototype.follow = function (tx, dt) { this.x += (tx - this.x) * Math.min(1, dt * 3); };

  function drawBackground(ctx, cam, attacks, t, roundLabel) {
    ctx.fillStyle = paperPattern(ctx); ctx.fillRect(0, 0, cam.w, cam.h);
    if (roundLabel) {
      // a big pencilled round number on the paper, like a page in a sketchbook
      ctx.save(); ctx.fillStyle = 'rgba(18,17,16,0.06)'; ctx.font = 'italic 800 ' + Math.round(cam.h * 0.42) + 'px Georgia, serif';
      ctx.textAlign = 'right'; ctx.fillText(roundLabel, cam.w - 30, cam.h * 0.52); ctx.restore();
    }
    // far hills, parallax
    ctx.save();
    ctx.fillStyle = 'rgba(18,17,16,0.05)';
    ctx.beginPath(); ctx.moveTo(0, cam.groundY);
    for (let px = 0; px <= cam.w; px += 20) { const wx = (px - cam.w * 0.38) / cam.scale + cam.x * 0.3; ctx.lineTo(px, cam.groundY - 60 - 40 * Math.sin(wx * 0.6) - 20 * Math.sin(wx * 1.7)); }
    ctx.lineTo(cam.w, cam.groundY); ctx.fill(); ctx.restore();
    // ground line with hatching
    const g0 = cam.Y(0);
    inkLine(ctx, [[0, g0], [cam.w, g0]], 3, C.ink, 3);
    ctx.strokeStyle = 'rgba(18,17,16,0.25)'; ctx.lineWidth = 1.2;
    const start = Math.floor(cam.x - 6);
    for (let m = start * 4; m < (start + 20) * 4; m++) { const x = cam.X(m / 4); ctx.beginPath(); ctx.moveTo(x, g0 + 4); ctx.lineTo(x - 10, g0 + 16); ctx.stroke(); }
    // distance ticks
    ctx.fillStyle = 'rgba(18,17,16,0.45)'; ctx.font = '12px "JetBrains Mono", monospace';
    for (let m = Math.max(0, start); m < start + 20; m++) { const x = cam.X(m); ctx.fillRect(x, g0 + 2, 1.5, 8); if (m % 2 === 0) ctx.fillText(m + ' m', x + 4, g0 + 30); }
    const A = new Set(attacks || []), k = K();
    if (A.has('ice')) {
      const x0 = cam.X(4), x1 = cam.X(7.5);
      ctx.fillStyle = 'rgba(160,200,215,0.45)'; ctx.fillRect(x0, g0 - 4, x1 - x0, 8);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) { const x = x0 + (i + 0.3) * (x1 - x0) / 6; ctx.beginPath(); ctx.moveTo(x, g0 - 2); ctx.lineTo(x + 18, g0 - 2); ctx.stroke(); }
      label(ctx, 'ICE', (x0 + x1) / 2, g0 + 48);
    }
    if (A.has('ledge')) {
      const x0 = cam.X(k.ledgeX), x1 = cam.X(k.ledgeX + k.ledgeW), y1 = cam.Y(k.ledgeH);
      ctx.fillStyle = C.paperDark; ctx.fillRect(x0, y1, x1 - x0, g0 - y1);
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y1, x1 - x0, g0 - y1); ctx.clip();
      ctx.strokeStyle = 'rgba(18,17,16,0.35)'; ctx.lineWidth = 1.3;
      for (let x = x0 - 60; x < x1; x += 9) { ctx.beginPath(); ctx.moveTo(x, g0); ctx.lineTo(x + 40, y1); ctx.stroke(); }
      ctx.restore();
      inkLine(ctx, [[x0, g0], [x0, y1], [x1, y1], [x1, g0]], 3, C.ink, 9);
    }
    if (A.has('gale')) {
      const fx = cam.X(16.2), fy = cam.Y(0.6), f = root.StubbornSim.galeAt(t);
      ctx.save(); ctx.translate(fx, fy);
      inkLine(ctx, [[0, 0], [0, cam.Y(0) - fy]], 4, C.ink, 21);
      ctx.rotate(t * 14);
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = C.brass; ctx.beginPath(); ctx.ellipse(0, -22, 9, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = 'rgba(18,17,16,0.3)'; ctx.lineWidth = 2;
      for (let i = 0; i < 9; i++) { const y = cam.Y(0.2 + (i % 5) * 0.25), x = cam.w - ((t * 400 * f / 2.2 + i * 137) % (cam.w + 200)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 40 + f * 10, y); ctx.stroke(); }
    }
    // flag
    const fx = cam.X(root.StubbornSim.FLAG_X), fy = cam.Y(0);
    inkLine(ctx, [[fx, fy], [fx, fy - 150]], 3.5, C.ink, 31);
    ctx.fillStyle = C.clay; ctx.beginPath(); ctx.moveTo(fx, fy - 150);
    const wave = Math.sin(t * 6) * 6; ctx.quadraticCurveTo(fx + 30, fy - 140 + wave, fx + 62, fy - 132); ctx.lineTo(fx, fy - 112); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.5; ctx.stroke();
  }

  function label(ctx, text, x, y) { ctx.fillStyle = C.ink; ctx.font = 'bold 13px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.fillText(text, x, y); ctx.textAlign = 'left'; }

  // Draw the creature from one recorded frame. ghost = faint onion-skin copy.
  function drawCreature(ctx, cam, f, opt) {
    opt = opt || {}; const k = K(); const s = cam.scale;
    const ghost = !!opt.ghost; const a = ghost ? (opt.alpha || 0.18) : 1;
    ctx.save(); ctx.globalAlpha = a;
    const ink = ghost ? C.ink : C.ink;
    // wheel
    const wx = cam.X(f.wx), wy = cam.Y(f.wy), R = k.wheelR * s;
    ctx.save(); ctx.translate(wx, wy); ctx.rotate(-f.wa);
    ctx.fillStyle = ghost ? 'rgba(0,0,0,0)' : '#2a2622'; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ghost ? ink : C.brass; ctx.lineWidth = ghost ? 2 : 6; ctx.beginPath(); ctx.arc(0, 0, R - 3, 0, Math.PI * 2); ctx.stroke();
    if (!ghost) { ctx.strokeStyle = C.brassDark; ctx.lineWidth = 3; for (let i = 0; i < 5; i++) { ctx.rotate(Math.PI * 2 / 5); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, R - 6); ctx.stroke(); } ctx.fillStyle = C.brass; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = ink; ctx.lineWidth = ghost ? 1.5 : 3; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // arm (drawn behind the body)
    const ax = cam.X(f.ax), ay = cam.Y(f.ay), L = k.armL * s;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(-f.aa);
    ctx.strokeStyle = ghost ? ink : C.brassDark; ctx.lineWidth = ghost ? 2 : 7; ctx.beginPath(); ctx.moveTo(0, L / 2); ctx.lineTo(0, -L / 2); ctx.stroke();
    ctx.fillStyle = ghost ? 'rgba(0,0,0,0)' : C.brass; ctx.beginPath(); ctx.arc(0, -L / 2, 0.08 * s + 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = ghost ? 1.5 : 3; ctx.stroke();
    if (!ghost) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(-4, -L / 2 - 4, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // body: clay dome with one glass eye
    const bx = cam.X(f.bx), by = cam.Y(f.by), W = k.bodyW * s, H = k.bodyH * s;
    ctx.save(); ctx.translate(bx, by); ctx.rotate(-f.ba);
    ctx.beginPath();
    ctx.moveTo(-W / 2, H / 2); ctx.lineTo(-W / 2, -H / 2 + W / 2); ctx.arc(0, -H / 2 + W / 2, W / 2, Math.PI, 0); ctx.lineTo(W / 2, H / 2); ctx.closePath();
    if (!ghost) {
      const g = ctx.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, C.clayDark); g.addColorStop(0.45, C.clay); g.addColorStop(1, '#a9472a');
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.strokeStyle = ink; ctx.lineWidth = ghost ? 1.6 : 3.5; ctx.stroke();
    if (!ghost) {
      // fingerprints in the clay
      ctx.strokeStyle = 'rgba(18,17,16,0.18)'; ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-W * 0.18, H * 0.18, 6 + i * 4, 0.3, 2.2); ctx.stroke(); }
      // brass band
      ctx.fillStyle = C.brass; ctx.fillRect(-W / 2, H * 0.22, W, 7); ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.strokeRect(-W / 2, H * 0.22, W, 7);
    }
    // the eye: big glass lens facing forward (+x)
    const er = W * 0.27, ex = W * 0.12, ey = -H * 0.12;
    if (!ghost) {
      ctx.fillStyle = C.brass; ctx.beginPath(); ctx.arc(ex, ey, er + 5, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 2.5; ctx.stroke();
      const gl = ctx.createRadialGradient(ex - er * 0.3, ey - er * 0.3, 2, ex, ey, er);
      gl.addColorStop(0, '#f4efe4'); gl.addColorStop(0.6, '#bdb6a6'); gl.addColorStop(1, '#3a3631');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
      const blink = opt.blink || 0; // 0 open .. 1 shut
      const look = opt.look || 0;
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(ex + er * 0.25 + look * er * 0.3, ey, er * 0.42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(ex + er * 0.05, ey - er * 0.25, er * 0.16, 0, Math.PI * 2); ctx.fill();
      if (blink > 0) { ctx.fillStyle = C.clay; ctx.beginPath(); ctx.rect(ex - er - 6, ey - er - 6, 2 * er + 12, (2 * er + 12) * blink); ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ex - er - 4, ey - er - 6 + (2 * er + 12) * blink); ctx.lineTo(ex + er + 4, ey - er - 6 + (2 * er + 12) * blink); ctx.stroke(); }
    } else { ctx.strokeStyle = ink; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    // anvil
    if (f.nx !== undefined) {
      ctx.save(); ctx.translate(cam.X(f.nx), cam.Y(f.ny)); ctx.rotate(-f.na);
      const aw = 0.24 * s, ah = 0.16 * s;
      ctx.beginPath(); ctx.moveTo(-aw / 2, ah / 2); ctx.lineTo(-aw / 3, 0); ctx.lineTo(-aw / 2 - 10, -ah / 2); ctx.lineTo(aw / 2 + 14, -ah / 2); ctx.quadraticCurveTo(aw / 2, -ah / 6, aw / 3, 0); ctx.lineTo(aw / 2, ah / 2); ctx.closePath();
      ctx.fillStyle = ghost ? 'rgba(0,0,0,0)' : '#3b3733'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = ghost ? 1.5 : 3; ctx.stroke();
      if (!ghost) { ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(-aw / 2 - 6, -ah / 2 + 2, aw + 12, 3); }
      ctx.restore();
    }
    ctx.restore();
  }

  // Puff of air under the creature.
  function drawPuff(ctx, cam, x, y, age) {
    if (age > 0.6) return;
    ctx.save(); ctx.globalAlpha = 1 - age / 0.6;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.15 + i * 0.14), r = 10 + age * 90;
      const px = cam.X(x) + Math.cos(a) * r * 0.9 - r * 0.4, py = cam.Y(y) + 10 + Math.sin(a) * r * 0.35;
      ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(px, py, 9 + age * 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  // "Bonk" stars when it faceplants.
  function drawBonk(ctx, cam, x, y, age) {
    if (age > 1.2) return;
    ctx.save(); ctx.translate(cam.X(x), cam.Y(y) - 30);
    for (let i = 0; i < 3; i++) {
      const a = age * 5 + i * 2.1; const px = Math.cos(a) * 34, py = Math.sin(a) * 10;
      star(ctx, px, py, 8, C.brass);
    }
    ctx.restore();
  }
  function star(ctx, x, y, r, col) {
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.stroke();
  }

  root.StubbornArt = { C, Camera, drawBackground, drawCreature, drawPuff, drawBonk, inkLine, star };
})(typeof self !== 'undefined' ? self : this);
