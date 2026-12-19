"""Render the animated scenes of film.html to frames, then to mp4 with synthesized foley and music.
python3 render.py title problem endcard   (needs a Chromium; set CHROME=path)"""
import asyncio, os, sys, subprocess, shutil
from playwright.async_api import async_playwright
EXE = os.environ.get('CHROME', '/tmp/pb/chrome-headless-shell/linux-131.0.6778.204/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('OUT', os.path.join(HERE, 'out'))
FPS = 30

async def frames(scene):
    d = os.path.join(OUT, 'frames_' + scene); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox', '--allow-file-access-from-files'])
        pg = await b.new_page(viewport={'width': 1920, 'height': 1080})
        await pg.goto('file://' + os.path.join(HERE, 'film.html')); await pg.wait_for_timeout(400)
        dur = await pg.evaluate(f"SCENES['{scene}'][1]")
        n = int(dur * FPS)
        for i in range(n):
            await pg.evaluate(f"renderFrame('{scene}', {i / FPS})")
            await pg.screenshot(path=os.path.join(d, f'{i:05d}.jpg'), type='jpeg', quality=93)
        await b.close()
    return d, dur

def main():
    os.makedirs(OUT, exist_ok=True)
    import audio
    for scene in sys.argv[1:]:
        d, dur = asyncio.run(frames(scene))
        wav = os.path.join(OUT, scene + '.wav'); audio.scene(scene, dur, wav)
        mp4 = os.path.join(OUT, scene + '.mp4')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', os.path.join(d, '%05d.jpg'), '-i', wav,
                        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-shortest', mp4], check=True)
        shutil.rmtree(d)
        print('wrote', mp4)

if __name__ == '__main__':
    main()
