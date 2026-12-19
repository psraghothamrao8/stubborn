// Nexus Auto mutator. Asks Fireworks Nexus (model "auto") for new control-code variants.
// The key is read from the environment (FIREWORKS_API_KEY) on every call and never stored or logged.
// Every call is logged to logs/nexus-calls.jsonl with the model Nexus says served it, tokens and time.
const fs = require('fs');
const path = require('path');
const S = require('../web/sim.js');
const G = require('../web/genes.js');

const ENDPOINT = process.env.NEXUS_ENDPOINT || 'https://api.fireworks.ai/inference/v1/chat/completions';
const MODEL = process.env.NEXUS_MODEL || 'auto';
const SURGEON_MODEL = process.env.NEXUS_SURGEON_MODEL || MODEL; // "auto" unless you choose a model
const PER_CALL = +(process.env.NEXUS_VARIANTS_PER_CALL || 8);
const PARALLEL = +(process.env.NEXUS_PARALLEL || 6);
const LOG = path.join(__dirname, '..', 'logs', 'nexus-calls.jsonl');

const hasKey = () => !!process.env.FIREWORKS_API_KEY;

const SYSTEM = `You write control code for STUBBORN, a palm-sized robot that balances on ONE wheel.
It has a heavy brass arm on top (a counterweight it can swing) and an air-puff valve that pushes it straight up (a hop) with a 1.2 s cooldown.
A human keeps sabotaging it. Your code must reach the flag at x=14 m upright in every world listed, old sabotage included.

The program always has this exact shape. You only write the RULE lines in the middle:
${G.HEAD.join('\n')}
<RULE lines go here>
${G.TAIL.join('\n')}

Sensors (read-only object s): s.t time s; s.x, s.y position m; s.vx, s.vy velocity m/s; s.tilt lean rad (+ = forward); s.tiltRate rad/s;
s.wheelSpeed m/s (+ = forward); s.arm arm angle rad (0 = up, + = swung back); s.armRate; s.puffReady 1 or 0;
s.ledgeDist m to the step ledge (99 if none; negative once past its start; the ledge is 2.2 m long and 0.26 m high);
s.wind headwind force (0 if none); s.flagDist m to the flag.
Variables a rule may change: target (cruise speed m/s), trim (lean offset rad), arm (target arm angle rad, -2.3..2.3), puff (1 = fire now if ready).
p[0]..p[3] are tuned numbers used by the fixed lines. Earlier rules use p[4] and up. M is Math (M.abs, M.min, M.max, M.sin, M.sign).

Rules for the code:
- Each rule is ONE line, a statement like "if (cond) name = expr;" or "name = expr;". No let/const/var, no return, no loops, no functions, no arrows, no strings or quotes.
- Any rule must be removable on its own without breaking the program.
- A NEW tunable number is written P1, P2, P3 ... and you give each a range. The optimiser tunes those numbers for you, so prefer a new idea over hand-picked constants.
- Keep useful parent rules. Change the structure, not just constants.

Reply with JSON only: {"variants":[{"rules":["..."],"ranges":{"P1":[lo,hi]},"note":"one short line: the idea"}]}`;

function brief(req) {
  const lines = [];
  const A = S.ATTACKS;
  const desc = (k) => (A[k] ? A[k].label + ' (' + A[k].note + ')' : k);
  lines.push(`Round ${req.round}: the human just used ${desc(req.tool)}. Generation ${req.gen}.`);
  lines.push('Worlds the code must survive (all at once):');
  req.worlds.forEach((w) => lines.push(`- ${w.name}: sabotage = ${w.attacks.length ? w.attacks.map(desc).join(' + ') : 'none'}`));
  req.parents.forEach((p, i) => {
    lines.push(`\nParent ${i + 1} rules (its tuned numbers: ${p.params.map((v, k) => 'p[' + k + ']=' + v.toFixed(2)).join(', ')}):`);
    lines.push(p.rules.length ? p.rules.join('\n') : '(no rules yet)');
    lines.push('Results: ' + p.failures.map((f) => `${f.world}: ${f.ok ? 'passed' : 'FAILED, ' + f.why}`).join('; '));
  });
  return lines.join('\n');
}

function logCall(entry) {
  try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, JSON.stringify(entry) + '\n'); } catch (e) { /* logging must never break a run */ }
}

async function chat(messages, { mode, model, req, purpose }) {
  const t0 = Date.now();
  const body = { model, messages, temperature: mode === 'surgeon' ? 0.6 : 0.9, max_tokens: mode === 'surgeon' ? 6000 : 3000 };
  let res, data, error = null;
  try {
    res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.FIREWORKS_API_KEY }, body: JSON.stringify(body) });
    data = await res.json();
    if (!res.ok) error = (data && data.error && (data.error.message || data.error)) || ('HTTP ' + res.status);
  } catch (e) { error = String(e.message || e); }
  const call = {
    at: new Date().toISOString(), purpose, mode, round: req.round, gen: req.gen,
    requested: model, model: (data && data.model) || null,
    tokensIn: (data && data.usage && data.usage.prompt_tokens) || 0,
    tokensOut: (data && data.usage && data.usage.completion_tokens) || 0,
    ms: Date.now() - t0, error: error ? String(error).slice(0, 200) : null,
  };
  logCall(call);
  const text = !error && data.choices && data.choices[0] && data.choices[0].message ? (data.choices[0].message.content || '') : '';
  return { call, text };
}

function parseJSON(text) {
  const t = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
}

// Turn a model variant into {rules, ranges, params}, or explain why it is unusable.
function adopt(v, parent) {
  if (!v || !Array.isArray(v.rules)) return { bad: 'no rules array' };
  const ranges = parent.ranges.slice(); const params = parent.params.slice();
  const names = {};
  const rules = [];
  for (let line of v.rules) {
    if (typeof line !== 'string') return { bad: 'rule is not text' };
    line = line.replace(/\s*\/\/.*$/, '').trim();
    if (!line) continue;
    if (/\n/.test(line) || /\b(let|const|var|return)\b/.test(line)) return { bad: 'rule must be one line without let/const/var/return: ' + line };
    line = line.replace(/\bP(\d+)\b/g, (_, k) => {
      if (!(k in names)) {
        const r = (v.ranges && (v.ranges['P' + k] || v.ranges[k])) || [-1, 1];
        const lo = +r[0], hi = +r[1];
        const ok = Number.isFinite(lo) && Number.isFinite(hi) && hi > lo;
        names[k] = ranges.length; ranges.push(ok ? [lo, hi] : [-1, 1]); params.push(ok ? (lo + hi) / 2 : 0);
      }
      return 'p[' + names[k] + ']';
    });
    const m = line.match(/p\[(\d+)\]/g) || [];
    if (m.some((x) => +x.slice(2, -1) >= ranges.length)) return { bad: 'uses a number p[i] that does not exist: ' + line };
    rules.push(line);
  }
  const t = G.tidy(rules, ranges, params);
  const code = G.build(t.rules);
  try { S.compile(code); const r = S.run(code, t.params, [], { maxT: 0.2 }); if (r.err) return { bad: r.err }; }
  catch (e) { return { bad: String(e.message || e) }; }
  return { variant: { rules: t.rules, ranges: t.ranges, params: t.params, note: String(v.note || '').slice(0, 120), by: 'Nexus' } };
}

async function mutate(req) {
  if (!hasKey()) {
    let v = G.offlineMutate(req.parents, req.n, req.seed);
    if (req.mode === 'surgeon') v = v.map((x, i) => (G.offlineMutate([x], 1, req.seed + i)[0] || x));
    return { offline: true, variants: v, calls: [{ model: 'OFFLINE (no model)', ms: 0, tokensIn: 0, tokensOut: 0, variants: v.length }] };
  }
  const calls = []; let variants = []; const broken = [];
  const parent = req.parents[0];
  const user = brief(req);

  let messages = [{ role: 'system', content: SYSTEM }];
  if (req.mode === 'surgeon') {
    // Lineage Surgeon: two turns. First a diagnosis from the crash logs and the last diff, then the fixes.
    const diag = user + `\n\nThe search has stalled or a fix broke an old world. Last round's winning rules were:\n${(req.previousChampion || []).join('\n') || '(none)'}\nBefore writing code: in at most 8 short lines, say WHY each failing world fails, using the physics, and what structural change would fix it without breaking the others. No code yet.`;
    messages.push({ role: 'user', content: diag });
    const d = await chat(messages, { mode: 'surgeon', model: SURGEON_MODEL, req, purpose: 'surgeon-diagnosis' });
    calls.push(Object.assign({ variants: 0, note: d.text.slice(0, 600) }, d.call));
    messages.push({ role: 'assistant', content: d.text || '(no diagnosis)' });
    messages.push({ role: 'user', content: `Now write ${PER_CALL} variants that follow your diagnosis. JSON only.` });
  } else {
    messages.push({ role: 'user', content: user + `\n\nWrite ${PER_CALL} different variants. Make them genuinely different strategies. JSON only.` });
  }

  const n = req.mode === 'surgeon' ? Math.max(2, Math.ceil(PARALLEL / 2)) : PARALLEL;
  const results = await Promise.all(Array.from({ length: n }, (_, i) =>
    chat(messages, { mode: req.mode, model: req.mode === 'surgeon' ? SURGEON_MODEL : MODEL, req, purpose: req.mode === 'surgeon' ? 'surgeon-variants' : 'variants' })));
  for (const r of results) {
    const j = parseJSON(r.text); let good = 0;
    for (const v of (j && j.variants) || []) { const a = adopt(v, parent); if (a.variant) { variants.push(a.variant); good++; } else broken.push({ v, bad: a.bad }); }
    calls.push(Object.assign({ variants: good, broken: ((j && j.variants) || []).length - good }, r.call));
  }

  // Cheap repair turn for broken code (syntax or banned words), if any.
  if (broken.length) {
    const list = broken.slice(0, 8).map((b, i) => `#${i + 1} error: ${b.bad}\nrules: ${JSON.stringify(b.v && b.v.rules)}\nranges: ${JSON.stringify(b.v && b.v.ranges)}`).join('\n\n');
    const rep = await chat([{ role: 'system', content: SYSTEM }, { role: 'user', content: `These variants were rejected. Fix each one and keep its idea.\n\n${list}\n\nJSON only.` }], { mode: 'fast', model: MODEL, req, purpose: 'repair' });
    const j = parseJSON(rep.text); let good = 0;
    for (const v of (j && j.variants) || []) { const a = adopt(v, parent); if (a.variant) { a.variant.note = 'repaired: ' + a.variant.note; variants.push(a.variant); good++; } }
    calls.push(Object.assign({ variants: good, repaired: good }, rep.call));
  }

  // Drop duplicates.
  const seen = new Set();
  variants = variants.filter((v) => { const k = v.rules.join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
  return { offline: false, variants, calls };
}

module.exports = { mutate, hasKey, SYSTEM, brief, adopt, MODEL };
