"""Record a full STUBBORN session (3 rounds + kill switch) to video, with a timeline of what happened when.
Start the server first (node server/server.js; with FIREWORKS_API_KEY set for Nexus mode), then:
  python3 tools/capture.py [out_dir]
Writes out_dir/session.webm and out_dir/timeline.json. Real mouse moves and clicks, so the cursor shows in the video."""
import asyncio, json, os, sys, time, shutil, glob
from playwright.async_api import async_playwright
EXE = os.environ.get('CHROME', '/tmp/pb/chrome-headless-shell/linux-131.0.6778.204/chrome-headless-shell-linux64/chrome-headless-shell')
URL = os.environ.get('URL', 'http://127.0.0.1:5177/')
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'video', 'capture')
W, H = 1920, 1080
CURSOR = """(() => { const c = document.createElement('div'); c.id='fakecursor';
 c.style.cssText='position:fixed;left:0;top:0;width:22px;height:22px;z-index:99999;pointer-events:none;transform:translate(-3px,-2px)';
 c.innerHTML='<svg width="22" height="22" viewBox="0 0 22 22"><path d="M2 1 L2 18 L7 13.5 L10.5 21 L13.5 19.6 L10 12.5 L16.5 12.5 Z" fill="#fff" stroke="#111" stroke-width="1.4"/></svg>';
 document.body.appendChild(c); addEventListener('mousemove', e => { c.style.left=e.clientX+'px'; c.style.top=e.clientY+'px'; }, true); })()"""

async def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = os.path.join(OUT, '_vid'); shutil.rmtree(tmp, ignore_errors=True)
    tl = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': W, 'height': H}, record_video_dir=tmp, record_video_size={'width': W, 'height': H})
        pg = await ctx.new_page(); t0 = time.time()
        def mark(name, **kw):
            tl.append(dict(t=round(time.time() - t0, 2), name=name, **kw)); print(json.dumps(tl[-1]), flush=True)
        pg.on('pageerror', lambda e: mark('pageerror', msg=str(e)))
        await pg.goto(URL); await pg.evaluate(CURSOR); await pg.mouse.move(W * 0.5, H * 0.45)
        mark('loaded'); await pg.wait_for_timeout(6000)
        tools = {'ledge': 'Step Ledge', 'lockarm': 'Lock Arm', 'anvil': 'Weld Anvil'}
        for i, (tool, label) in enumerate(tools.items(), 1):
            btn = pg.locator('#tool-' + tool)
            box = await btn.bounding_box()
            await pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2, steps=25)
            mark('hover', round=i, tool=tool); await pg.wait_for_timeout(1800)
            mark('click', round=i, tool=tool)
            await btn.click()
            await pg.wait_for_function("!document.getElementById('tool-ice').disabled", timeout=600000, polling=250)
            mark('round-end', round=i, tool=tool, stat=await pg.inner_text('#round'))
            await pg.wait_for_timeout(7000)
        # kill switch: the line scarred in round 1
        ln = pg.locator('#code .ln.rule', has_text='round 1').first
        if await ln.count():
            box = await ln.bounding_box()
            await pg.mouse.move(box['x'] + 12, box['y'] + box['height'] / 2, steps=25); await pg.wait_for_timeout(800)
            mark('kill-off'); await ln.click(); await pg.wait_for_timeout(9000)
            mark('kill-note', text=await pg.inner_text('#killnote'))
            mark('kill-on'); await ln.click(); await pg.wait_for_timeout(9000)
        else:
            mark('no-round1-scar')
        mark('end'); await ctx.close(); await b.close()
    vids = glob.glob(os.path.join(tmp, '*.webm'))
    shutil.move(vids[0], os.path.join(OUT, 'session.webm')); shutil.rmtree(tmp)
    json.dump(tl, open(os.path.join(OUT, 'timeline.json'), 'w'), indent=1)
    print(json.dumps(tl, indent=1))

asyncio.run(main())
