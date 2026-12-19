"""Short cut (~1:45): each shot is cut to the line that describes it, waits are fast-forwarded with a badge,
and two cards say who needs this and why it beats what exists.
  python3 cut2.py FOOTAGE_DIR  -> out/final.mp4 + out/final.json
FOOTAGE_DIR holds the four laptop clips (round1/round2/round3/win). Voice lines come from video/voice/."""
import json, os, subprocess, sys, tempfile, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import audio, cut
OUT = os.path.join(HERE, 'out'); FPS, W, H = 30, 1920, 1080
FONT, FONTB = cut.FONT, cut.FONTB
SERIFB = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
ZOOM = '1312:738:20:60'
PAPER, INK, RUST, TEAL = (234, 227, 213), (18, 17, 16), (200, 90, 50), (40, 150, 140)
ENC = ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p']

TEXT = dict(cut.LINES)
TEXT['L07a'] = "Every round, Fireworks Nexus writes forty-eight new versions of its brain."
TEXT['L16'] = "My favorite feature about Fireworks Nexus is Auto. I never picked a model."

def run(c): subprocess.run(c, check=True)

def clips(cap):
    f = lambda keys: cut.find_clip(cap, keys)
    return f(['round1', 'ledge']), f(['round2', 'lock']), f(['round3', 'anvil']), f(['win'])

def plan(cap):
    r1, r2, r3, win = clips(cap)
    ff = lambda txt: dict(badge=txt)
    # piece: (kind, ...); lines: (lid, offset into the piece); sfx: (name, offset)
    return [
        # Cold open, works muted: the strongest moment (the Surgeon's fix landing), claim, uniqueness, use, all in 8 s
        dict(f=r3, a=97.5, b=105.5, zoom=1, texts=[
            ('THIS ROBOT WRITES ITS OWN CODE', 0.0, 8.0, 92, 200, 'big'),
            ('Break it, and it rewrites itself. No retraining.', 0.8, 4.6, 52, 330, 'sub'),
            ('No product on the market does this today', 4.6, 8.0, 58, 330, 'hi'),
            ('For robots, game characters and any control code', 5.4, 8.0, 44, 420, 'sub')]),
        # The problem, then the answer, under one line
        dict(f=r1, a=3.8, b=9.0, zoom=1, lines=[('L04', 0.3)], top='Change its world, and it falls'),
        dict(f=win, a=2.0, b=8.0, speed=1.5, zoom=1, top='So it writes new code to fix itself'),
        dict(card='usecase', dur=6.0, sfx=[('stamp_light', 0.2), ('clink', 1.4), ('clink', 2.6), ('clink', 3.8)]),
        # Round 1: step ledge
        dict(f=r1, a=0.5, b=9.0, speed=1.7, zoom=1, lines=[('L05', 0.0)], top='Round 1: a ledge taller than its wheel'),
        dict(f=r1, a=9.0, b=57.5, speed=9.7, lines=[('L07a', 0.0)], sfx=[('whoosh', 0.0)], **ff('10x faster  ·  Nexus writes 48 programs  ·  physics tests every one')),
        dict(f=r1, a=57.5, b=65.5, zoom=1, lines=[('L08', 2.0)], texts=[('NEW CODE, WRITTEN BY ITSELF: it learned to jump', 2.6, 8.0, 54, 215, 'hi')]),
        # Round 2: lock arm
        dict(f=r2, a=3.0, b=8.5, zoom=1, lines=[('L09', 0.1)], top='Round 2: its arm is locked'),
        dict(f=r2, a=41.0, b=47.5, zoom=1, lines=[('L10', 0.3)], texts=[('Fixed again, by re-tuning its own numbers', 2.0, 6.5, 54, 215, 'hi')]),
        # Round 3: weld anvil, stuck, the Lineage Surgeon
        dict(f=r3, a=3.0, b=8.5, zoom=1, lines=[('L11', 0.2)], top='Round 3: an anvil welded to its face'),
        dict(f=r3, a=8.5, b=92.0, speed=20.9, sfx=[('whoosh', 0.0), ('sad', 2.6)], **ff('20x faster  ·  generations 1 to 5: every new program still falls')),
        dict(f=r3, a=92.0, b=100.0, inset=1, lines=[('L12', 0.5)], top='Stuck? The Lineage Surgeon reads the crash logs', topy=100),
        dict(f=r3, a=100.0, b=105.5, zoom=1, texts=[('3 NEW LINES OF CODE, WRITTEN BY ITSELF', 1.0, 5.5, 60, 215, 'hi')]),
        dict(f=win, a=2.0, b=14.5, speed=1.85, zoom=1, lines=[('L13', 0.1)], sfx=[('clink', 1.2), ('clink', 2.6), ('clink', 4.0)],
             top='And it still passes EVERY old trick'),
        # Why it beats what exists, Nexus, end
        dict(card='compare', dur=7.0, sfx=[('stamp_light', 0.2)]),
        dict(card='nexus', dur=7.0, lines=[('L16', 0.6)]),
        dict(anim='endcard.mp4', dur=5.0, lines=[('L17', 1.0)]),
    ]

CARDS = {
    'usecase': ('Where this matters', [
        ('Warehouse and delivery robots', 'a new load, a worn part or a new floor'),
        ('Game characters and bots', 'levels and players nobody tested for'),
        ('Any control code', 'a new fix must never break an old one'),
    ], None),
    'compare': ('No product on the market does this today', [
        ('Retrain an AI policy', 'hours of GPU time (about 4 h for Nvidia\u2019s Spot walking example), and you get a black box'),
        ('Ask an AI to write the code once', 'nobody tests it against old failures, so old fixes break'),
        ('STUBBORN', 'new code in 38 to 97 s per round in our run, readable lines, every old failure re-tested'),
    ], 'A 2D browser prototype: the loop is the idea.'),
    'nexus': ('Every call asks Fireworks Nexus for model: "auto"', [
        ('Served this run', 'glm-5p3 and deepseek-v4p1-flash, open models only'),
        ('59 Nexus calls', '88 model-written programs, 48,148 physics trials'),
    ], None),
}

def font(p, s): return ImageFont.truetype(p, s)

def card_frames(name, tmp):
    """One PNG per reveal step: title, then each row added."""
    title, rows, foot = CARDS[name]; outs = []
    for k in range(len(rows) + 1):
        im = Image.new('RGB', (W, H), PAPER); d = ImageDraw.Draw(im)
        ft = font(SERIFB, 88 if len(title) < 30 else 66)
        tw = d.textlength(title, font=ft); d.text(((W - tw) / 2, 120), title, font=ft, fill=INK)
        d.rectangle([(W / 2 - 70, 250), (W / 2 + 70, 257)], fill=RUST)
        y = 320
        for i, (head, body) in enumerate(rows[:k]):
            hl = name == 'compare' and head == 'STUBBORN'
            fh, fb = font(FONTB, 58), font(FONT, 46)
            d.ellipse([(200, y + 18), (232, y + 50)], fill=TEAL if hl else RUST)
            d.text((260, y), head, font=fh, fill=TEAL if hl else INK)
            words, line, ly = body.split(), '', y + 74
            for w_ in words:
                if d.textlength((line + ' ' + w_).strip(), font=fb) > 1460: d.text((260, ly), line, font=fb, fill=(70, 64, 58)); ly += 56; line = w_
                else: line = (line + ' ' + w_).strip()
            d.text((260, ly), line, font=fb, fill=(70, 64, 58)); y = ly + 92
        if foot and k == len(rows):
            ff = font(FONT, 36); fw = d.textlength(foot, font=ff); d.text(((W - fw) / 2, H - 110), foot, font=ff, fill=(120, 110, 100))
        p = os.path.join(tmp, f'card_{name}_{k}.png'); im.save(p); outs.append(p)
    return outs

def esc(t): return t.replace('\\', '\\\\').replace(':', '\\:').replace("'", "\u2019").replace('%', '\\%')

def render_piece(i, s, tmp):
    out = os.path.join(tmp, f'p{i:02d}.mp4')
    if 'card' in s:
        frames = card_frames(s['card'], tmp); n = len(frames)
        steps = [0.5] + [1.2] * (n - 2) + [s['dur'] - 0.5 - 1.2 * (n - 2)]
        lst = os.path.join(tmp, f'c{i}.txt')
        open(lst, 'w').write(''.join(f"file '{f}'\nduration {d:.2f}\n" for f, d in zip(frames, steps)) + f"file '{frames[-1]}'\n")
        run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-vf', f'fps={FPS},format=yuv420p', '-t', f"{s['dur']:.2f}"] + ENC + [out])
        return out, s['dur']
    if 'anim' in s:
        run(['ffmpeg', '-y', '-v', 'error', '-i', os.path.join(OUT, s['anim']), '-an', '-vf', f'fps={FPS}', '-t', f"{s['dur']:.2f}"] + ENC + [out])
        return out, s['dur']
    sp = s.get('speed', 1.0); D = s['b'] - s['a']; dur = D / sp
    vf = [f'setpts=(PTS-STARTPTS)/{sp:.4f}', f'fps={FPS}']
    if s.get('zoom'): vf += ['crop=' + ZOOM]
    vf += [f'scale={W}:{H}:flags=lanczos']
    if s.get('badge'):
        vf += [f"drawtext=fontfile={FONTB}:text='\u25b6\u25b6 {esc(s['badge'])}':fontsize=40:fontcolor=white:box=1:boxcolor=0x1E8C82@0.92:boxborderw=18:x=(w-tw)/2:y=70"]
    texts = list(s.get('texts', []))
    if s.get('top'): texts.append((s['top'], 0.0, 99, 58, s.get('topy', 215), 'top'))
    for txt, t0, t1, fs_, y, st in texts:
        col, box = {'big': ('white', '0xC85A32@0.96'), 'hi': ('white', '0x1E8C82@0.95'), 'sub': ('0x121110', '0xEAE3D5@0.92'), 'top': ('0x121110', '0xEAE3D5@0.93')}[st]
        vf += [f"drawtext=fontfile={FONTB}:text='{esc(txt)}':fontsize={fs_}:fontcolor={col}:box=1:boxcolor={box}:boxborderw=20:x=(w-tw)/2:y={y}:enable='between(t,{t0},{t1})'"]
    if s.get('inset'):  # enlarge the log panel so "Lineage Surgeon called" and "numbers alone: still fails" are readable
        fc = (f"[0:v]setpts=(PTS-STARTPTS)/{sp:.4f},fps={FPS},split[a][b];[b]crop=900:190:370:868,scale=1620:-1,"
              f"drawbox=x=0:y=0:w=iw:h=ih:color=0x2EC4B6:t=6[ins];[a][ins]overlay=x=150:y=210,"
              + ','.join(vf[2:]) + '[v]')
        run(['ffmpeg', '-y', '-v', 'error', '-ss', f"{s['a']:.2f}", '-t', f'{D:.2f}', '-i', s['f'], '-filter_complex', fc, '-map', '[v]', '-an', '-t', f'{dur:.2f}'] + ENC + [out])
    else:
        run(['ffmpeg', '-y', '-v', 'error', '-ss', f"{s['a']:.2f}", '-t', f'{D:.2f}', '-i', s['f'], '-an', '-vf', ','.join(vf), '-t', f'{dur:.2f}'] + ENC + [out])
    return out, dur

def voice(lid, tmp):
    src = 'L07' if lid == 'L07a' else lid
    v = cut.prep_voice(src, tmp)
    if lid == 'L07a':  # first sentence only, ends after "brain."
        n = int(6.75 * audio.SR); v = v[:n].copy(); f = int(0.08 * audio.SR); v[-f:] *= np.linspace(1, 0, f)
    return v

def main():
    cap = sys.argv[1]; tmp = tempfile.mkdtemp(prefix='cut2_'); P = plan(cap)
    parts, t, cues, events = [], 0.0, [], []
    for i, s in enumerate(P):
        out, dur = render_piece(i, s, tmp); real = cut.probe_dur(out); parts.append(out)
        for lid, off in s.get('lines', []): cues.append((lid, t + off))
        for nm, off in s.get('sfx', []): events.append((nm, t + off))
        if 'anim' in s: events.append(('__endcard', t))
        print(f'piece {i}: {real:.2f} s', flush=True); t += real
    total = t
    # audio: music bed, ducked under each line, plus sound effects
    sr = audio.SR; buf = np.zeros(int(sr * (total + 0.5)))
    m = audio.music(total + 0.5, level=0.11); buf[:len(m)] += m[:len(buf)]
    V = {lid: voice(lid, tmp) for lid, _ in cues}
    duck = np.ones(len(buf))
    for lid, at in cues:
        i0 = int(at * sr); i1 = i0 + len(V[lid]); duck[max(0, i0 - sr // 4):min(len(buf), i1 + sr // 3)] = 0.18
    buf *= duck
    spans = [(at - 0.4, at + len(V[lid]) / sr + 0.4) for lid, at in cues]
    for nm, at in events:  # sound effects only where nobody is speaking, never under or between words
        if nm == '__endcard': continue
        x = audio.SFX[nm](); end = at + len(x) / sr
        if any(at < b and end > a for a, b in spans): continue
        audio.add(buf, 0.45 * x, at)
    for lid, at in cues:
        v = V[lid]; i0 = int(at * sr); j = min(len(buf), i0 + len(v)); buf[i0:j] += v[:j - i0]
    buf = buf[:int(total * sr)]; buf *= 0.89 / max(0.89, np.abs(buf).max())  # no clipping
    wav = os.path.join(tmp, 'mix.wav')
    with wave.open(wav, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((np.stack([buf, buf], 1) * 32767).astype(np.int16).tobytes())
    # subtitles over the joined video
    lst = os.path.join(tmp, 'list.txt'); open(lst, 'w').write(''.join(f"file '{p}'\n" for p in parts))
    joined = os.path.join(tmp, 'joined.mp4'); run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', joined])
    subs = []
    for k, (lid, at) in enumerate(cues):
        ln = len(V[lid]) / sr; tf = os.path.join(tmp, f'sub{k}.txt'); open(tf, 'w').write('\n'.join(cut.wrap_rows(TEXT[lid], 62)))
        subs.append(f"drawtext=fontfile={FONT}:textfile={tf}:fontsize=44:fontcolor=white:line_spacing=8:box=1:boxcolor=black@0.62:boxborderw=14:x=(w-tw)/2:y=h-th-40:enable='between(t,{at:.2f},{at + ln + 0.25:.2f})'")
    out = os.path.join(OUT, 'final.mp4')
    run(['ffmpeg', '-y', '-v', 'error', '-i', joined, '-i', wav, '-map', '0:v', '-map', '1:a', '-vf', ','.join(subs)] + ENC + ['-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out])
    json.dump(dict(video='final.mp4', duration=round(total, 2), lines=[dict(id=l, at=round(a, 2), len=round(len(V[l]) / sr, 2), text=TEXT[l]) for l, a in cues]),
              open(os.path.join(OUT, 'final.json'), 'w'), indent=1)
    print('wrote', out, f'{cut.probe_dur(out):.1f} s')

if __name__ == '__main__':
    main()
