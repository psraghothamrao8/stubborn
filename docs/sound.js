// Foley made live with WebAudio: no samples, no voices. The creature only beeps.
(function (root) {
  let ac = null, master = null, muted = false;
  function ctx() {
    if (!ac) { ac = new (root.AudioContext || root.webkitAudioContext)(); master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(type, f0, f1, dur, peak, delay) {
    if (muted) return; const a = ctx(); const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.005, dur, peak || 0.3); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, filt, f, peak, delay) {
    if (muted) return; const a = ctx(); const t = a.currentTime + (delay || 0);
    const b = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(); s.buffer = b; const fl = a.createBiquadFilter(); fl.type = filt; fl.frequency.value = f; const g = a.createGain();
    env(g, t, 0.004, dur, peak || 0.3); s.connect(fl).connect(g).connect(master); s.start(t);
  }
  const S = {
    puff() { noise(0.35, 'bandpass', 900, 0.5); noise(0.2, 'lowpass', 300, 0.3); },
    bonk() { tone('sine', 420, 90, 0.35, 0.6); noise(0.08, 'lowpass', 600, 0.4); },
    clank() { tone('square', 1200, 900, 0.12, 0.25); tone('triangle', 2400, 2300, 0.5, 0.18, 0.01); noise(0.1, 'highpass', 3000, 0.25); },
    stamp() { noise(0.12, 'lowpass', 400, 0.7); tone('sine', 120, 60, 0.18, 0.5); },
    beep() { tone('sine', 880, 0, 0.08, 0.25); tone('sine', 1320, 0, 0.1, 0.25, 0.1); },
    smug() { tone('sine', 660, 0, 0.09, 0.22); tone('sine', 990, 0, 0.09, 0.22, 0.1); tone('sine', 1320, 1500, 0.18, 0.22, 0.2); },
    tick() { tone('triangle', 1800, 0, 0.03, 0.08); },
    whoosh() { noise(0.5, 'bandpass', 1500, 0.25); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, 0, 0.22, 0.25, i * 0.09)); },
    sad() { tone('sawtooth', 300, 150, 0.6, 0.12); },
    mute(m) { muted = m; },
  };
  root.StubbornSound = S;
})(typeof self !== 'undefined' ? self : this);
