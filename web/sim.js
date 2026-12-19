// STUBBORN physics world: a one-wheel creature (Pebble-Strider) on a short course.
// Runs the same in the browser (main thread, Web Workers) and in Node (tests).
(function (root) {
  const pl = root.planck || (typeof require !== 'undefined' ? require('planck') : null);
  const V = pl.Vec2;

  const DT = 1 / 60;
  const FLAG_X = 14;
  const MAX_T = 14; // seconds per trial

  // Course and creature constants (metres, kg, seconds)
  const K = {
    wheelR: 0.22, bodyW: 0.46, bodyH: 0.52, armL: 0.62,
    wheelMaxTorque: 9, armMaxTorque: 24, armMaxSpeed: 7,
    puffImpulse: 7, puffCooldown: 1.2, wheelMaxSpeed: 30,
    ledgeX: 9.0, ledgeW: 2.2, ledgeH: 0.32, lockArmAt: -0.9,
  };

  // Attacks: each is a change to the world. All are solvable.
  const ATTACKS = {
    anvil: { label: 'Weld Anvil', note: 'a 1.1 kg anvil welded to its face' },
    lockarm: { label: 'Lock Arm', note: 'its arm is frozen sticking forward' },
    ledge: { label: 'Step Ledge', note: 'a ledge in the road' },
    ice: { label: 'Ice Patch', note: 'a slippery stretch of floor' },
    gale: { label: 'Gale Fan', note: 'a pulsing headwind' },
  };

  function makeWorld(attacks) {
    const A = new Set(attacks || []);
    const world = new pl.World({ gravity: V(0, -9.8) });

    // Ground
    const ground = world.createBody();
    ground.createFixture(pl.Edge(V(-6, 0), V(40, 0)), { friction: 1.0 });
    if (A.has('ledge')) {
      // The ledge's front face is smooth (no climbing the wall by grip alone); its top is grippy.
      const l = world.createBody();
      const x0 = K.ledgeX, x1 = K.ledgeX + K.ledgeW, h = K.ledgeH;
      l.createFixture(pl.Edge(V(x0, 0), V(x0, h)), { friction: 0.02 });
      l.createFixture(pl.Edge(V(x0, h), V(x1, h)), { friction: 1.0 });
      l.createFixture(pl.Edge(V(x1, h), V(x1, 0)), { friction: 0.5 });
      l.setUserData({ kind: 'ledge' });
    }
    let iceFix = null;
    if (A.has('ice')) {
      const ice = world.createBody();
      iceFix = ice.createFixture(pl.Edge(V(4, 0.001), V(7.5, 0.001)), { friction: 0.02 });
    }

    const axleY = K.wheelR;
    const wheel = world.createDynamicBody({ position: V(0, axleY), angularDamping: 0.05 });
    wheel.createFixture(pl.Circle(K.wheelR), { density: 2.2, friction: 1.4, restitution: 0.05 });

    const bodyCY = axleY + K.bodyH / 2 + 0.02;
    const body = world.createDynamicBody({ position: V(0, bodyCY), angularDamping: 0.1 });
    body.createFixture(pl.Box(K.bodyW / 2, K.bodyH / 2), { density: 4.0, friction: 0.6, filterGroupIndex: -1 });
    wheel.getFixtureList().setFilterData({ groupIndex: -1, categoryBits: 1, maskBits: 0xffff });

    const wheelJ = world.createJoint(pl.RevoluteJoint({
      enableMotor: true, maxMotorTorque: K.wheelMaxTorque, motorSpeed: 0,
    }, body, wheel, V(0, axleY)));

    // Arm: pivots at the top of the body, brass ball at the end
    const pivot = V(0, bodyCY + K.bodyH / 2 - 0.04);
    const arm = world.createDynamicBody({ position: V(0, pivot.y + K.armL / 2), angularDamping: 0.2 });
    arm.createFixture(pl.Box(0.035, K.armL / 2), { density: 1.0, filterGroupIndex: -1 });
    arm.createFixture(pl.Circle(V(0, K.armL / 2), 0.08), { density: 9.0, friction: 0.8, filterGroupIndex: -1 });
    const armJ = world.createJoint(pl.RevoluteJoint({
      enableMotor: true, maxMotorTorque: K.armMaxTorque, motorSpeed: 0,
      enableLimit: true, lowerAngle: -2.4, upperAngle: 2.4,
    }, body, arm, pivot));
    if (A.has('lockarm')) {
      armJ.setLimits(K.lockArmAt, K.lockArmAt); armJ.enableMotor(false);
      arm.setTransform(arm.getPosition(), 0); // joint limit pulls it to the locked angle
    }

    let anvil = null;
    if (A.has('anvil')) {
      anvil = world.createDynamicBody({ position: V(K.bodyW / 2 + 0.12, bodyCY + 0.1) });
      anvil.createFixture(pl.Box(0.12, 0.08), { density: 28, friction: 0.5, filterGroupIndex: -1 });
      world.createJoint(pl.WeldJoint({}, body, anvil, V(K.bodyW / 2, bodyCY + 0.1)));
    }

    return { world, wheel, body, arm, wheelJ, armJ, anvil, A, iceFix };
  }

  // Sensors the control code can read. All numbers, all finite.
  function sense(w, t, puffReady) {
    const b = w.body, wh = w.wheel;
    const ang = b.getAngle(); // + = leaning back (counter-clockwise)
    const p = b.getPosition();
    const v = wh.getLinearVelocity();
    let ledgeDist = 99, ledgeH = 0;
    if (w.A.has('ledge')) { ledgeDist = K.ledgeX - p.x; ledgeH = ledgeDist > -K.ledgeW ? K.ledgeH : 0; }
    return {
      t, x: p.x, y: p.y, vx: v.x, vy: v.y,
      tilt: -ang,                    // + = leaning forward (toward the flag)
      tiltRate: -b.getAngularVelocity(),
      wheelSpeed: -wh.getAngularVelocity() * K.wheelR, // + = rolling forward
      arm: w.armJ.getJointAngle(),   // 0 = straight up, + = swung back
      armRate: w.armJ.getJointSpeed(),
      puffReady: puffReady ? 1 : 0,
      ledgeDist, ledgeH,
      wind: w.A.has('gale') ? galeAt(t) : 0,
      flagDist: FLAG_X - p.x,
    };
  }

  function galeAt(t) { return 2.2 * (0.6 + 0.4 * Math.sin(t * 2.1)); }

  // Compile control code. The code is the body of a function (s, p) that returns
  // { wheel, arm, puff }. Loops, eval and the like are refused before compiling.
  const BANNED = /\b(for|while|do|function|class|eval|Function|import|require|fetch|XMLHttpRequest|globalThis|window|self|this|constructor|prototype|__proto__|setTimeout|setInterval|Worker|postMessage)\b|=>/;
  function compile(code) {
    if (typeof code !== 'string' || code.length > 4000) throw new Error('code too long');
    if (BANNED.test(code)) throw new Error('banned word: ' + code.match(BANNED)[0]);
    if (/['"`\\]/.test(code)) throw new Error('strings are not allowed in control code');
    // eslint-disable-next-line no-new-func
    const f = new Function('s', 'p', 'M', '"use strict";\n' + code);
    return f;
  }

  const clampN = (x, a, b) => (Number.isFinite(x) ? Math.max(a, Math.min(b, x)) : 0);

  // Run one trial. Returns score and an outcome summary (and frames if asked).
  function run(code, params, attacks, opts) {
    opts = opts || {};
    const ctl = typeof code === 'function' ? code : compile(code);
    const w = makeWorld(attacks);
    if (opts.spin0) w.body.setAngularVelocity(opts.spin0); // small nudge so fragile tunings fail
    const frames = opts.record ? [] : null;
    let t = 0, lastPuff = -99, fell = false, fellAt = null, reached = false, reachedAt = null;
    let maxX = 0, energy = 0, spikes = 0, err = null, puffs = 0;
    const steps = Math.round((opts.maxT || MAX_T) / DT);
    const M = Math; // only Math is handed to the code
    for (let i = 0; i < steps; i++) {
      const ready = t - lastPuff >= K.puffCooldown;
      const s = sense(w, t, ready);
      let out;
      try { out = ctl(s, params || [], M) || {}; } catch (e) { err = String(e.message || e); break; }
      const wheelCmd = clampN(out.wheel, -1, 1);   // -1..1 = full reverse..full forward
      const armCmd = clampN(out.arm, -2.3, 2.3);   // target arm angle, radians
      // Wheel: motor speed relative to the body
      w.wheelJ.setMotorSpeed(-wheelCmd * K.wheelMaxSpeed);
      if (!w.A.has('lockarm')) {
        const e = armCmd - s.arm;
        w.armJ.setMotorSpeed(clampN(e * 10, -K.armMaxSpeed, K.armMaxSpeed));
      }
      let puffed = false;
      if (out.puff && ready && !fell) {
        // The valve is gimballed, so the puff always pushes straight up.
        const m = w.body.getMass() + w.wheel.getMass() + w.arm.getMass() + (w.anvil ? w.anvil.getMass() : 0);
        const share = K.puffImpulse * m / 2.6; // same hop height whatever it carries
        w.body.applyLinearImpulse(V(0, share * 0.75), w.body.getWorldCenter(), true);
        w.wheel.applyLinearImpulse(V(0, share * 0.25), w.wheel.getWorldCenter(), true);
        lastPuff = t; puffed = true; puffs++;
      }
      if (w.A.has('gale')) {
        const f = galeAt(t);
        w.body.applyForceToCenter(V(-f, 0), true);
      }
      const vBefore = w.body.getLinearVelocity().clone();
      w.world.step(DT, 8, 3);
      const vAfter = w.body.getLinearVelocity();
      if (Math.abs(vAfter.y - vBefore.y) > 4 && !puffed) spikes++;
      energy += Math.abs(wheelCmd) * DT;
      t += DT;
      const p = w.body.getPosition();
      maxX = Math.max(maxX, p.x);
      if (frames && i % (opts.every || 2) === 0) frames.push(snap(w, t, puffed));
      if (!fell && Math.abs(w.body.getAngle()) > 1.15) { fell = true; fellAt = t; if (!opts.keepGoing) break; }
      if (!reached && p.x >= FLAG_X) { reached = true; reachedAt = t; if (!opts.keepGoing) break; }
      if (!Number.isFinite(p.x) || Math.abs(p.x) > 100) { err = 'physics blew up'; break; }
      if (opts.keepGoing && ((fell && t > fellAt + 1.6) || (reached && t > reachedAt + 0.7))) break;
    }
    // Score: progress toward the flag, a big bonus for arriving upright, faster is better.
    let score = Math.min(maxX, FLAG_X) * 10;
    if (reached) score += 200 + (MAX_T - reachedAt) * 10;
    if (fell) score -= 40;
    if (spikes > 3) score = Math.min(score, 0); // vibration / physics exploits score nothing
    if (err) score = -100;
    const why = err ? 'code error: ' + err
      : reached ? `reached the flag at ${reachedAt.toFixed(1)} s`
        : fell ? `tipped over at ${fellAt.toFixed(1)} s, x=${maxX.toFixed(1)} m`
          : `ran out of time at x=${maxX.toFixed(1)} m`;
    return { score, reached, reachedAt, fell, fellAt, maxX, puffs, spikes, err, why, frames };
  }

  function snap(w, t, puffed) {
    const b = w.body.getPosition(), wh = w.wheel.getPosition(), a = w.arm.getPosition();
    const o = {
      t, bx: b.x, by: b.y, ba: w.body.getAngle(), wx: wh.x, wy: wh.y, wa: w.wheel.getAngle(),
      ax: a.x, ay: a.y, aa: w.arm.getAngle(), puff: puffed ? 1 : 0,
    };
    if (w.anvil) { const n = w.anvil.getPosition(); o.nx = n.x; o.ny = n.y; o.na = w.anvil.getAngle(); }
    return o;
  }

  const api = { run, compile, makeWorld, sense, K, DT, FLAG_X, MAX_T, ATTACKS, galeAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.StubbornSim = api;
})(typeof self !== 'undefined' ? self : this);
