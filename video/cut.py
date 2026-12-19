"""Assemble the demo video from the animated scenes, a captured app session and the recorded voice lines.
  python3 cut.py CAPTURE_DIR [--final]
CAPTURE_DIR holds session.webm and timeline.json from tools/capture.py.
Voice lines go in video/voice/L01.wav ... L17.wav (any format ffmpeg reads; .m4a/.mp3 fine).
A missing line shows as a yellow 'YOUR LINE' box, so the draft shows exactly what to record and where.
With a voice file present, its English subtitle is burned in instead. Output: video/out/draft.mp4 (or final.mp4)."""
import json, os, subprocess, sys, tempfile, wave, glob
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import audio
OUT = os.path.join(HERE, 'out'); VOICE = os.path.join(HERE, 'voice')
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FONTB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FPS, W, H = 30, 1920, 1080

# Lines from the shot-by-shot plan in the STUBBORN doc. at = seconds into the shot.
LINES = {
    'L01': "Cute. Now let's ruin its day.",
    'L03': "Robots and game characters are tuned for one world. Change the world and they fall over. Patch it, and the old fix breaks.",
    'L04': "So I built a robot that rewrites its own code every time I break it, and has to keep beating every old trick too.",
    'L05': "Round one. A ledge taller than its wheel. Physically impossible.",
    'L07': "Every round, Fireworks Nexus writes forty-eight new versions of its brain. My browser tries each one hundreds of ways in real physics. Just re-tuning its old numbers? Still fails. Still falls.",
    'L08': "It learned to jump. I never told it it could jump.",
    'L09': "Fine. I'm locking its arm. Physically impossible now.",
    'L10': "It didn't even need new code. It just re-tuned itself. Rude.",
    'L11': "Arre. Okay. An anvil. On its face. Physically impossible.",
    'L12': "When it gets stuck, Nexus switches to what I call the Lineage Surgeon. It reads the crash logs, works out why it keeps falling, then writes the fix.",
    'L13': "And it still beats the ledge and the locked arm. It remembers every way I hurt it.",
    'L14': "Finally.",
    'L15': "Every call says model auto. Nexus picks the model, and the log shows which one answered, the tokens and the time. Open models only.",
    'L16': os.environ.get('L16_TEXT') or "My favorite feature about Fireworks Nexus is Auto. I never picked a model. It sent the small fixes to fast models and the hard ones to a stronger one. Which is more than I managed.",
    'L17': "It wins. I give up.",
}

def ev(tl, name, rnd=None):
    for e in tl:
        if e['name'] == name and (rnd is None or e.get('round') == rnd): return e['t']
    raise KeyError(name, rnd)

def shots(tl):
    c1, e1 = ev(tl, 'click', 1), ev(tl, 'round-end', 1)
    h2, e2 = ev(tl, 'hover', 2), ev(tl, 'round-end', 2)
    h3, e3 = ev(tl, 'hover', 3), ev(tl, 'round-end', 3)
    end = ev(tl, 'end')
    try: k0 = ev(tl, 'kill-off') - 1.0
    except KeyError: k0 = e3 + 6
    S = [
        dict(src='cap', a=c1 - 6, b=c1 + 2.5, target=8.5, zoom=True, lines=[('L01', 2.2)]),
        dict(src='anim', file='title.mp4'),
        dict(src='anim', file='problem.mp4', lines=[('L03', 0.6), ('L04', 18.0)]),
        dict(src='cap', a=c1 + 2.5, b=e1 + 7, target=34, lines=[('L05', 0.3), ('L07', 7.0), ('L08', -7.5)]),
        dict(src='cap', a=h2 - 0.5, b=e2 + 7, target=16, lines=[('L09', 0.3), ('L10', -7.5)]),
        dict(src='cap', a=h3 - 0.5, b=e3 + 7, target=34, lines=[('L11', 0.3), ('L12', 9.0), ('L13', -8.0)]),
        dict(src='cap', a=k0, b=k0 + 16, target=16, lines=[('L14', 3.0)]),
        dict(src='card', dur=16, title='Walkthrough (record on your laptop)', body='Show: model: "auto" in server/nexus.js · the Nexus calls log in the app · your Nexus dashboard with account details blurred', lines=[('L15', 0.8)]),
        dict(src='cap', a=end - 12, b=end, target=12, zoom=True, lines=[('L16', 0.5)]),
        dict(src='anim', file='endcard.mp4', lines=[('L17', 1.0)]),
    ]
    return S

def voice_file(lid):
    fs = sorted(glob.glob(os.path.join(VOICE, lid + '.*')))
    return fs[0] if fs else None

def run(cmd): subprocess.run(cmd, check=True)

def probe_dur(f):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.strip())

def prep_voice(lid, tmp):
    """Trim the silence before and after a recorded line, level it, and return mono samples (or None)."""
    vf = voice_file(lid)
    if not vf: return None
    out = os.path.join(tmp, lid + '.raw')
    trim = 'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08'
    run(['ffmpeg', '-y', '-v', 'error', '-i', vf, '-ac', '1', '-ar', str(audio.SR),
         '-af', f'highpass=f=80,afftdn=nf=-30,{trim},areverse,{trim},areverse,afade=t=in:d=0.03,areverse,afade=t=in:d=0.05,areverse,loudnorm=I=-16:TP=-1.5', '-f', 's16le', out])
    v = np.fromfile(out, np.int16).astype(np.float32) / 32767
    return v if len(v) > audio.SR * 0.2 else None

def placeholder_len(lid): return max(3.0, 0.42 * len(LINES[lid].split()) + 1.2)

def layout(lines, nominal, voices):
    """Place each line at its planned spot, but never before the previous line has finished.
    Returns [(lid, start, length, has_voice)] and the duration the shot needs so no line is cut off."""
    placed, prev_end = [], 0.0
    for lid, at in sorted(((l, a if a >= 0 else max(0.0, nominal + a)) for l, a in lines), key=lambda x: x[1]):
        v = voices.get(lid)
        length = len(v) / audio.SR if v is not None else placeholder_len(lid)
        start = max(at, prev_end + (0.35 if placed else 0))
        placed.append((lid, start, length, v is not None)); prev_end = start + length
    need = max(nominal, prev_end + 0.7) if any(p[3] for p in placed) else nominal
    return placed, need

def wrap_rows(txt, n=70):
    rows, cur = [], ''
    for w_ in txt.split():
        if len(cur) + len(w_) + 1 > n: rows.append(cur); cur = w_
        else: cur = (cur + ' ' + w_).strip()
    return rows + [cur]

def text_filters(placed, dur, tmp, idx, mark, top=False):
    Y = '170' if top else 'h-th-70'
    fs = []
    for lid, st, ln, has in placed:
        tf = os.path.join(tmp, f'{idx}_{lid}.txt'); rows = wrap_rows(LINES[lid])
        if has:
            open(tf, 'w').write('\n'.join(rows))
            fs.append(f"drawtext=fontfile={FONT}:textfile={tf}:fontsize=40:fontcolor=white:line_spacing=8:box=1:boxcolor=black@0.55:boxborderw=14:x=(w-tw)/2:y={Y}:enable='between(t,{st:.2f},{min(dur, st + ln + 0.3):.2f})'")
        else:
            open(tf, 'w').write(f'YOUR LINE {lid}:\n' + '\n'.join(rows))
            fs.append(f"drawtext=fontfile={FONTB}:textfile={tf}:fontsize=36:fontcolor=black:line_spacing=8:box=1:boxcolor=0xF2C94C@0.92:boxborderw=16:x=(w-tw)/2:y={Y}:enable='between(t,{st:.2f},{min(dur, st + ln):.2f})'")
    if mark:
        tf = os.path.join(tmp, f'{idx}_mark.txt'); open(tf, 'w').write(mark)
        fs.append(f"drawtext=fontfile={FONTB}:textfile={tf}:fontsize=26:fontcolor=0xC85A32:x=w-tw-30:y=26")
    return fs

def audio_track(dur, placed, voices, path, base=None):
    sr = audio.SR
    buf = np.zeros(int(sr * dur))
    if base is not None:
        n = min(len(buf), len(base)); buf[:n] += base[:n]
        if len(base) < len(buf):  # the shot was stretched for a long line: keep a quiet bed under the rest
            m = audio.music(dur, level=0.08); k = len(base); buf[k:] += m[k:len(buf)]
    else:
        m = audio.music(dur, level=0.10); buf[:len(m)] += m[:len(buf)]
    for lid, st, ln, has in placed:
        if not has: continue
        v = voices[lid]; i = int(st * sr); j = min(len(buf), i + len(v))
        a, b = max(0, i - sr // 5), min(len(buf), j + sr // 3)
        buf[a:b] *= 0.35
        buf[i:j] += v[:j - i]
    buf = np.clip(buf, -1, 1)
    st_ = (np.stack([buf, buf], 1) * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes(st_.tobytes())

def read_wav_mono(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(audio.SR), '-f', 's16le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32767

VIDEXT = ('.mp4', '.webm', '.mkv', '.mov')

def find_clip(cap, keys):
    fs = sorted(f for f in os.listdir(cap) if f.lower().endswith(VIDEXT))
    for k in keys:
        for f in fs:
            if k in f.lower(): return os.path.join(cap, f)
    return None

def clip_shots(cap):
    r1 = find_clip(cap, ['round1', 'round-1', 'round_1', 'r1', 'ledge'])
    r2 = find_clip(cap, ['round2', 'round-2', 'round_2', 'r2', 'lock'])
    r3 = find_clip(cap, ['round3', 'round-3', 'round_3', 'r3', 'anvil'])
    win = find_clip(cap, ['win', 'kill', 'final', 'end'])
    if not (r1 and r2 and r3): raise SystemExit('need clips for round 1, 2 and 3 in ' + cap)
    d1, d2, d3 = probe_dur(r1), probe_dur(r2), probe_dur(r3)
    S = [
        dict(src='cap', f=r1, a=0, b=min(8.5, d1), target=8.5, zoom=True, lines=[('L01', 2.2)]),
        dict(src='anim', file='title.mp4'),
        dict(src='anim', file='problem.mp4', lines=[('L03', 0.6), ('L04', 18.0)]),
        dict(src='cap', f=r1, a=min(8.5, d1 - 10), b=d1, target=34, lines=[('L05', 0.3), ('L07', 7.0), ('L08', -7.5)]),
        dict(src='cap', f=r2, a=0, b=d2, target=16, lines=[('L09', 0.3), ('L10', -7.5)]),
        dict(src='cap', f=r3, a=0, b=d3, target=34, lines=[('L11', 0.3), ('L12', 9.0), ('L13', -8.0)]),
    ]
    if win:
        dw = probe_dur(win)
        S.append(dict(src='cap', f=win, a=0, b=dw, target=16, lines=[]))  # no kill switch in the winning run, so L14 'Finally.' is dropped
    card = os.environ.get('CARD')  # JSON {"title":..., "body":...} built from the run's real logs
    if card:
        c = json.loads(card)
        S.append(dict(src='card', dur=16, title=c['title'], body=c['body'], lines=[('L15', 0.8)]))
    else:
        S.append(dict(src='card', dur=16, title='Walkthrough (record on your laptop)', body='Show: model: "auto" in server/nexus.js · the Nexus calls log in the app · your Nexus dashboard with account details blurred', lines=[('L15', 0.8)]))
    last = r3 if os.environ.get('END_ON_R3') else (win or r3); dl = probe_dur(last)
    S.append(dict(src='cap', f=last, a=max(0, dl - 12), b=dl, target=12, zoom=True, lines=[('L16', 0.5)]))
    S.append(dict(src='anim', file='endcard.mp4', lines=[('L17', 1.0)]))
    return S

def main():
    cap = sys.argv[1]; final = '--final' in sys.argv
    zoomcrop = os.environ.get('CROP', '1312:738:20:60')  # stage area of a 1920x1080 capture; set CROP=w:h:x:y for other sizes
    tlf = os.path.join(cap, 'timeline.json')
    if os.path.exists(tlf):
        tl = json.load(open(tlf)); sess = os.path.join(cap, 'session.webm'); plan = shots(tl)
    else:
        sess = None; plan = clip_shots(cap)
    tmp = tempfile.mkdtemp(prefix='cut_')
    mark = '' if final else os.environ.get('MARK') or ('DRAFT · OFFLINE PLACEHOLDER FOOTAGE' if sess else 'DRAFT')
    voices = {lid: prep_voice(lid, tmp) for lid in LINES}
    voices = {k: v for k, v in voices.items() if v is not None}
    enc = ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k']
    parts, cues, t_out = [], [], 0.0
    for i, s in enumerate(plan):
        seg = os.path.join(tmp, f'{i:02d}.mp4'); wav = os.path.join(tmp, f'{i:02d}.wav')
        lines = s.get('lines', [])
        if s['src'] == 'cap':
            D = s['b'] - s['a']; speed = min(4.0, max(1.0, D / s['target'])); nominal = D / speed
            placed, dur = layout(lines, nominal, voices)
            if dur > nominal: speed = max(1.0, D / dur)  # slow the footage down first ...
            pad = max(0.0, dur - D / speed)              # ... then hold the last frame if it is still too short
            fs = [f'setpts=(PTS-STARTPTS)/{speed:.4f}', f'fps={FPS}'] + (['crop=' + zoomcrop] if s.get('zoom') else []) + [f'scale={W}:{H}:flags=lanczos']
            if pad > 0.01: fs.append(f'tpad=stop_mode=clone:stop_duration={pad:.2f}')
            fs += text_filters(placed, dur, tmp, i, mark, top=bool(s.get('zoom')))
            audio_track(dur, placed, voices, wav)
            run(['ffmpeg', '-y', '-v', 'error', '-ss', f"{max(0, s['a']):.2f}", '-t', f'{D:.2f}', '-i', s.get('f', sess), '-i', wav, '-map', '0:v', '-map', '1:a',
                 '-vf', ','.join(fs), '-t', f'{dur:.2f}'] + enc + [seg])
        elif s['src'] == 'anim':
            f = os.path.join(OUT, s['file']); nominal = probe_dur(f)
            placed, dur = layout(lines, nominal, voices)
            base = read_wav_mono(f); audio_track(dur, placed, voices, wav, base=base)
            fs = [f'fps={FPS}'] + ([f'tpad=stop_mode=clone:stop_duration={dur - nominal:.2f}'] if dur - nominal > 0.01 else []) + text_filters(placed, dur, tmp, i, '')
            run(['ffmpeg', '-y', '-v', 'error', '-i', f, '-i', wav, '-map', '0:v', '-map', '1:a', '-vf', ','.join(fs), '-t', f'{dur:.2f}'] + enc + [seg])
        else:  # card
            placed, dur = layout(lines, s['dur'], voices)
            t1 = os.path.join(tmp, f'{i}_t.txt'); t2 = os.path.join(tmp, f'{i}_b.txt')
            open(t1, 'w').write(s['title']); open(t2, 'w').write(s['body'].replace(' · ', '\n'))
            fs = [f"drawtext=fontfile={FONTB}:textfile={t1}:fontsize=54:fontcolor=0x121110:x=(w-tw)/2:y=360",
                  f"drawtext=fontfile={FONT}:textfile={t2}:fontsize=34:fontcolor=0x121110:line_spacing=14:x=(w-tw)/2:y=470"] + text_filters(placed, dur, tmp, i, '')
            audio_track(dur, placed, voices, wav)
            run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', f'color=c=0xEAE3D5:s={W}x{H}:r={FPS}:d={dur:.2f}', '-i', wav, '-map', '0:v', '-map', '1:a',
                 '-vf', ','.join(fs), '-t', f'{dur:.2f}'] + enc + [seg])
        real = probe_dur(seg)
        for lid, st, ln, has in placed: cues.append(dict(id=lid, at=round(t_out + st, 2), len=round(ln, 2), recorded=has, text=LINES[lid]))
        t_out += real; parts.append(seg); print(f'shot {i}: {s["src"]} {real:.1f} s', flush=True)
    lst = os.path.join(tmp, 'list.txt'); open(lst, 'w').write(''.join(f"file '{p}'\n" for p in parts))
    out = os.path.join(OUT, 'final.mp4' if final else 'draft.mp4')
    run(['ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', out])
    json.dump(dict(video=os.path.basename(out), duration=round(t_out, 2), lines=cues), open(os.path.splitext(out)[0] + '.json', 'w'), indent=1)
    print('wrote', out, f'{probe_dur(out):.1f} s')

if __name__ == '__main__':
    main()
