"""One-minute cut, text-led, on the 10-line recording (voice/N01..N11, split from voice2/take2.ogg at word boundaries).
  python3 cut3.py FOOTAGE_DIR  -> out/final_1min.mp4 + out/final_1min.json"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import cut2

cut2.TEXT.update({
    'N01': "This robot writes its own code. Nothing on the market does that today.",
    'N02': "Change its world, and a normal robot just falls over.",
    'N03': "Mine rewrites itself in about a minute, using Fireworks Nexus.",
    'N04': "Round one. A ledge taller than its wheel. It wrote new code and learned to jump.",
    'N05': "Round two. I locked its arm. It re-tuned itself. Rude.",
    'N06': "Round three. An anvil on its face. It got stuck.",
    'N07': "So the Lineage Surgeon reads the crash logs and wrote three new lines of code.",
    'N08': "And it still beats every old trick.",
    'N09': "Warehouse robots, game characters, any control code that has to keep up with the changing world.",
    'N10': "Nexus Auto picked the models. I never did.",
    'N11': "It wins. I give up.",
})

def plan(cap):
    r1, r2, r3, win = cut2.clips(cap)
    return [
        # 0-8 s: the strongest moment, and the whole claim in big text
        dict(f=r3, a=97.5, b=105.5, zoom=1, lines=[('N01', 0.3)], texts=[
            ('THIS ROBOT WRITES ITS OWN CODE', 0.0, 8.0, 92, 200, 'big'),
            ('Break it, and it rewrites itself. No retraining.', 0.8, 4.2, 52, 330, 'sub'),
            ('No product on the market does this today', 4.2, 8.0, 58, 330, 'hi'),
            ('For robots, game characters and any control code', 5.2, 8.0, 44, 420, 'sub')]),
        # the problem: three falls
        dict(f=r1, a=6.8, b=9.0, zoom=1, lines=[('N02', 0.1)], top='Change its world: it falls over'),
        dict(f=r2, a=3.5, b=6.0, zoom=1, top='Change its world: it falls over'),
        dict(f=r3, a=4.0, b=6.0, zoom=1, top='Change its world: it falls over'),
        # the answer: Nexus writing new programs
        dict(f=r1, a=9.0, b=57.5, speed=7.5, lines=[('N03', 0.1)], badge='Fireworks Nexus writes 48 new programs  ·  physics tests every one'),
        # round 1
        dict(f=r1, a=3.8, b=6.8, zoom=1, lines=[('N04', 0.1)], top='Round 1: a ledge taller than its wheel'),
        dict(f=r1, a=58.6, b=62.8, zoom=1, texts=[('NEW CODE, WRITTEN BY ITSELF: it jumps', 0.0, 4.2, 58, 215, 'hi')]),
        # round 2
        dict(f=r2, a=2.6, b=5.0, zoom=1, lines=[('N05', 0.1)], top='Round 2: its arm is locked'),
        dict(f=r2, a=42.2, b=45.4, zoom=1, texts=[('Fixed by re-tuning its own numbers', 0.0, 3.2, 58, 215, 'hi')]),
        # round 3: stuck, the Lineage Surgeon, 3 new lines
        dict(f=r3, a=3.0, b=6.0, zoom=1, lines=[('N06', 0.1)], top='Round 3: an anvil welded to its face'),
        dict(f=r3, a=8.5, b=92.0, speed=40.0, badge='40x faster  ·  5 generations of new code: still falls'),
        dict(f=r3, a=93.0, b=98.0, inset=1, lines=[('N07', 0.2)], top='Stuck? The Lineage Surgeon reads the crash logs', topy=100),
        dict(f=r3, a=100.0, b=104.6, zoom=1, texts=[('3 NEW LINES OF CODE, WRITTEN BY ITSELF', 0.0, 4.6, 60, 215, 'hi')]),
        # no regressions
        dict(f=win, a=2.0, b=14.5, speed=3.2, zoom=1, lines=[('N08', 0.1)], top='And it still passes EVERY old trick'),
        # who needs it, why nothing else does it, Nexus, end
        dict(card='usecase', dur=7.0, lines=[('N09', 0.3)]),
        dict(card='compare', dur=6.0),
        dict(card='nexus', dur=4.6, lines=[('N10', 0.4)]),
        dict(anim='endcard.mp4', dur=3.2, lines=[('N11', 0.3)]),
    ]

if __name__ == '__main__':
    cut2.plan = plan
    import shutil
    cut2.main()
    o = cut2.OUT
    shutil.move(os.path.join(o, 'final.mp4'), os.path.join(o, 'final_1min.mp4'))
    shutil.move(os.path.join(o, 'final.json'), os.path.join(o, 'final_1min.json'))
    print('-> out/final_1min.mp4')
