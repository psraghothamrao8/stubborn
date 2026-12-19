"""Synthesized foley and a woodblock-and-marimba music bed. No samples, no voices."""
import numpy as np, wave

SR = 48000
rng = np.random.default_rng(3)

def t_(d): return np.arange(int(SR * d)) / SR
def env(n, a=0.003, d=0.2):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / max(d, 1e-4))
def sine(f, d, decay, f1=None):
    t = t_(d)
    if f1: f = f * (f1 / f) ** (t / d)
    ph = 2 * np.pi * np.cumsum(np.broadcast_to(f, t.shape)) / SR
    return np.sin(ph) * env(len(t), 0.002, decay)
def noise(d, decay, lo=200, hi=4000):
    n = int(SR * d); x = rng.standard_normal(n)
    X = np.fft.rfft(x); fr = np.fft.rfftfreq(n, 1 / SR); X[(fr < lo) | (fr > hi)] = 0
    y = np.fft.irfft(X, n); y /= (np.abs(y).max() + 1e-9)
    return y * env(n, 0.002, decay)

def mixa(*xs):
    n = max(len(x) for x in xs); out = np.zeros(n)
    for x in xs: out[:len(x)] += x
    return out
def marimba(f, d=0.6): return mixa(0.8 * sine(f, d, 0.25), 0.25 * sine(f * 4, d, 0.05), 0.1 * sine(f * 10, 0.1, 0.01))
def woodblock(f=1500): return mixa(0.7 * sine(f, 0.08, 0.02), 0.3 * noise(0.04, 0.01, 1000, 5000))

SFX = {
    'thud': lambda: mixa(0.9 * sine(90, 0.5, 0.15, 45), 0.5 * noise(0.3, 0.05, 50, 600)),
    'stamp': lambda: mixa(0.8 * noise(0.2, 0.04, 60, 900), 0.6 * sine(120, 0.3, 0.08, 60)),
    'stamp_light': lambda: mixa(0.45 * noise(0.15, 0.03, 80, 1500), 0.3 * sine(180, 0.2, 0.05, 90)),
    'puff': lambda: mixa(0.7 * noise(0.5, 0.12, 400, 2000), 0.3 * noise(0.3, 0.08, 80, 500)),
    'bonk': lambda: mixa(0.9 * sine(420, 0.5, 0.18, 90), 0.4 * noise(0.1, 0.02, 100, 900)),
    'clink': lambda: mixa(0.5 * sine(2400, 0.6, 0.25), 0.35 * sine(3300, 0.5, 0.15), 0.2 * noise(0.05, 0.01, 3000, 9000)),
    'beep2': lambda: np.concatenate([0.4 * sine(880, 0.09, 0.06), np.zeros(int(SR * 0.03)), 0.4 * sine(1320, 0.12, 0.08)]),
    'smug': lambda: np.concatenate([0.35 * sine(660, 0.09, 0.06), np.zeros(int(SR * 0.02)), 0.35 * sine(990, 0.09, 0.06), np.zeros(int(SR * 0.02)), 0.35 * sine(1320, 0.25, 0.12, 1560)]),
    'whoosh': lambda: 0.5 * noise(0.6, 0.25, 600, 3000) * np.hanning(int(SR * 0.6)),
    'squeak': lambda: 0.25 * sine(2200, 0.25, 0.2, 2900),
    'sad': lambda: sum(0.22 * sine(f, 0.9, 0.5, f * 0.7) * (1 + 0.3 * np.sin(2 * np.pi * 6 * t_(0.9))) for f in (233, 466)),
    'sting': lambda: mixa(*[0.25 * marimba(f, 1.6) for f in (523.25, 659.25, 783.99, 1046.5)]),
    'staple': lambda: mixa(0.6 * noise(0.06, 0.01, 1500, 8000), 0.5 * sine(300, 0.1, 0.03, 200)),
    'tick': lambda: 0.3 * woodblock(2200),
}

def music(dur, level=0.16, bpm=112):
    out = np.zeros(int(SR * (dur + 2)))
    beat = 60 / bpm
    scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33]
    pattern = [0, 2, 4, 2, 3, 4, 5, 4, 2, 4, 6, 4, 3, 2, 1, 2]
    bass = [130.81, 130.81, 174.61, 196.0]
    n = int(dur / (beat / 2))
    for i in range(n):
        tt = i * beat / 2
        if i % 2 == 0: add(out, woodblock(1500 if i % 4 == 0 else 1900), tt, 0.5)
        if i % 3 != 2: add(out, marimba(scale[pattern[i % 16]]), tt, 0.45)
        if i % 8 == 0: add(out, marimba(bass[(i // 8) % 4], 1.2), tt, 0.6)
    out = out[:int(SR * dur)]
    fade = np.ones_like(out); k = int(SR * 0.8); fade[-k:] = np.linspace(1, 0, k); fade[:int(SR * 0.05)] = np.linspace(0, 1, int(SR * 0.05))
    return out * fade * level

def add(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf): return
    j = min(len(buf), i + len(x)); buf[i:j] += x[:j - i] * gain

CUES = {
    'title': [('whoosh', 0.0, 0.6), ('squeak', 1.3, 0.8)] + [('stamp_light', 1.6 + i * 0.12, 0.9) for i in range(8)] + [('sting', 3.0, 0.9), ('puff', 5.0, 0.9), ('smug', 5.2, 1.0)],
    'problem': [('tick', 2.0, 1), ('beep2', 2.1, 0.8), ('whoosh', 5.2, 0.6), ('squeak', 6.0, 0.7), ('squeak', 6.4, 0.7), ('bonk', 7.0, 1.0), ('sad', 7.4, 1.0),
                ('staple', 9.6, 1.0), ('whoosh', 11.5, 0.6), ('bonk', 14.7, 1.0), ('sad', 15.0, 1.0), ('clink', 18.6, 1.0), ('clink', 19.5, 1.0), ('clink', 20.4, 1.0), ('sting', 21.8, 0.7)],
    'endcard': [('whoosh', 0.0, 0.5), ('stamp', 0.8, 1.0), ('squeak', 1.4, 0.6), ('puff', 2.2, 0.9), ('smug', 2.4, 1.0)],
}
# Music drops out for a beat before each punchline, as the video plan says.
SILENCE = {'problem': [(6.6, 7.4), (14.2, 15.0)]}

def scene(name, dur, path):
    buf = music(dur)
    for a, b in SILENCE.get(name, []):
        i, j = int(a * SR), int(b * SR); buf[i:j] *= 0.0
    for s, at, g in CUES.get(name, []): add(buf, SFX[s](), at, g)
    buf = np.tanh(buf * 1.2) * 0.9
    st = np.stack([buf, buf], 1)
    pcm = (st * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
