# STUBBORN

**It learns from every way you break it.**

STUBBORN is a small clay-and-brass robot that balances on one wheel. You sabotage it: put a ledge in its road, lock its arm, weld an anvil to its face. Each time, Fireworks Nexus (model `auto`) writes dozens of new versions of its control code, the browser tries every version with many number settings in real physics, and the best one has to beat your new trick **and every trick you used before**. Each line it gains is marked with the round that taught it, like `// round 1 · your step ledge`. Switch a line off and the old trick beats it again.

Built for the Fireworks Ultra-fast Buildathon (Indie track).

## Run it

```bash
npm install
FIREWORKS_API_KEY=fw_your_key node server/server.js     # Nexus Auto writes the code
# or, with no key:
node server/server.js                                   # OFFLINE mode, clearly labelled
```

Open http://localhost:5177. Keys 1 to 5 pick a sabotage tool. Click any rule in the code panel to switch it off.

The key is read from the environment on each call. It is never written to disk, sent to the browser, or logged.

## What happens in a round

1. **You sabotage it.** The old code meets the new trick, usually face first.
2. **Control: numbers only.** With the same trial budget, the optimiser only re-tunes the old program's numbers. The panel shows honestly whether that was enough (sometimes it is).
3. **Evolution.** Each generation asks Nexus Auto for 48 new programs (6 calls in parallel, 8 variants each). Every program is tried with 12 random number settings, then hill-climbed. Every setting is run in every world so far (home, round 1, round 2, ...), each twice: a still start and a small shove, so lucky settings don't win.
4. **Lineage Surgeon.** If two generations stall, or a fix breaks an old world, the next request is a two-turn agent: first it reads the crash logs and last round's winning code and writes a diagnosis, then it writes fixes that follow it. Programs that fail to compile go back for one cheap repair call.
5. **Prune and scar.** The winner drops any rule it doesn't need, and each new line is scarred with the round that taught it.

All model calls go through Fireworks Nexus with `model: "auto"`. Nexus picks the model for each call; the app shows the model name that the API reply gives, plus tokens and time, and appends every call to `logs/nexus-calls.jsonl`. Finished rounds go to `logs/rounds.jsonl`. Every number in the demo video comes from those two files.

## Safety of model-written code

Programs are a fixed template with one-line rules in the middle. Before anything runs:
- loops, functions, arrows, `eval`, `import`, `fetch`, `this`, `constructor` and similar words are refused;
- quotes and backslashes are refused, so code can't build property names from strings;
- code runs inside Web Workers with only the sensor object, the numbers and `Math`.

## Physics

[planck.js](https://github.com/piqnt/planck.js) (Box2D). One wheel with a motor, a clay body, a brass arm with a heavy ball on a motorised joint, and an air-puff valve that pushes straight up with a 1.2 s cooldown. Sabotage tools:

| Tool | What it does |
|---|---|
| Step Ledge | a 0.32 m step in the road, higher than the wheel. Its face is smooth, so it has to hop |
| Lock Arm | the arm is frozen sticking forward |
| Weld Anvil | a 1.1 kg anvil welded to its face |
| Ice Patch | 3.5 m of floor with almost no grip |
| Gale Fan | a pulsing headwind |

Tested headless with `node tools/headless.js ledge lockarm anvil` (OFFLINE mutations): over several seeds, numbers-only fails the ledge and the anvil rounds every time, and code evolution beats all three.

## Files

- `web/sim.js` physics world, sensors, the trial runner and the code checks
- `web/genes.js` program template, parameter bookkeeping, OFFLINE rule library
- `web/evolve.js` the evolution engine: numbers-only control, generations, Lineage Surgeon, pruning, scars
- `web/worker.js` physics worker; `web/app.js` screen; `web/art.js` drawing; `web/sound.js` foley
- `server/server.js` local server; `server/nexus.js` Nexus Auto calls, parsing, repair and logging
- `tools/headless.js` the same engine in Node on all CPU cores

## OFFLINE mode

Without a key, a fixed library of hand-written rule lines stands in for the model. It exists so the app can be tried end to end, and the screen says OFFLINE in red whenever it is in use. The demo video uses Nexus mode only.

## Making the demo video

1. Animated scenes: `cd video && python3 render.py title problem endcard` (writes video/out/*.mp4).
2. Record a real session: start the server (with your key for Nexus mode), then `python3 tools/capture.py /tmp/cap`. It plays all three rounds and the kill switch, and writes session.webm plus timeline.json.
3. Put your recorded lines in video/voice as L01, L03, L04 ... L17 (wav, m4a or mp3; the numbers match the shot plan).
4. Cut: `cd video && python3 cut.py /tmp/cap` for a draft (or point it at a folder of clips named round1, round2, round3 and win, one per round, instead of a session plus timeline; set CROP=w:h:x:y if the clips are not 1920x1080), or add `--final` to drop the DRAFT label. A missing line shows as a yellow YOUR LINE box in the spot where it goes; a recorded line is mixed in with an English subtitle. Say the lines at any speed: the silence around each recording is trimmed, and if a line runs long the shot slows down or holds its last frame and the next line waits, so nothing overlaps or gets cut off. draft.json lists where each line landed.

The draft in video/out/draft.mp4 uses OFFLINE footage as a placeholder. The real video must use a Nexus-mode run.
