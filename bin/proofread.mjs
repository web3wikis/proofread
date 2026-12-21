#!/usr/bin/env node
// proofread: read what a Rattle contract proves, in plain English.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { explainSource, render, indexSpecs } from '../src/index.js';
import { crateMarks } from '../src/extract.js';
import { diffSources, renderDiff } from '../src/diff.js';

const HELP = `proofread: read what a Rattle contract proves, in plain English

Usage
  proofread <file.rt | folder>...         explain every contract
  proofread diff <before> <after>          what a change added to or took away from the proofs
  proofread diff --git <ref> [paths...]    compare the working tree with a git ref (e.g. main)

Options
  --md          Markdown output (for READMEs, PR comments, job summaries)
  --json        JSON output
  --fn <name>   only functions with this name (comma separated)
  --stats       counts only
  --all         include functions with no contract
  --fail-on-weaker   (diff) exit with code 1 if any function now proves less
  --no-color
`;

const argv = process.argv.slice(2);
const flag = f => { const i = argv.indexOf(f); if (i < 0) return false; argv.splice(i, 1); return true; };
const opt = f => { const i = argv.indexOf(f); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v; };
if (!argv.length || flag('--help') || flag('-h')) { process.stdout.write(HELP); process.exit(0); }
const md = flag('--md'), json = flag('--json'), stats = flag('--stats'), all = flag('--all');
const noColor = flag('--no-color') || !process.stdout.isTTY || process.env.NO_COLOR;
const failOnWeaker = flag('--fail-on-weaker');
const only = opt('--fn');
const fmt = md ? 'md' : 'text';

function walk(p, out = []) {
  const st = statSync(p);
  if (st.isFile()) { if (p.endsWith('.rt')) out.push(p); return out; }
  for (const e of readdirSync(p)) {
    if (e === 'node_modules' || e.startsWith('.') || e.startsWith('bazel-')) continue;
    walk(join(p, e), out);
  }
  return out;
}

const crateCache = new Map();
function crateOf(file) {
  let d = dirname(resolve(file));
  for (let k = 0; k < 8; k++) {
    if (crateCache.has(d)) return crateCache.get(d);
    const lib = ['src/lib.rt', 'src/main.rt'].map(x => join(d, x)).find(existsSync);
    if (lib || existsSync(join(d, 'specs'))) {
      const marks = lib ? [...crateMarks(readFileSync(lib, 'utf8'))] : [];
      const specFiles = [];
      const sd = join(d, 'specs');
      if (existsSync(sd)) (function w(p) { for (const e of readdirSync(p)) { const q = join(p, e); if (statSync(q).isDirectory()) w(q); else if (q.endsWith('.antt')) specFiles.push({ text: readFileSync(q, 'utf8') }); } })(sd);
      const c = { marks, glossary: indexSpecs(specFiles) };
      crateCache.set(d, c);
      return c;
    }
    const up = dirname(d); if (up === d) break; d = up;
  }
  return { marks: [], glossary: {} };
}

function explainFile(file, text) {
  const c = crateOf(file);
  let fns = explainSource(text, { crateMarks: c.marks, glossary: c.glossary, all });
  if (only) { const set = new Set(only.split(',')); fns = fns.filter(f => set.has(f.name)); }
  return fns;
}

if (argv[0] === 'diff') {
  argv.shift();
  const base = opt('--git');
  const pairs = [];
  if (base) {
    const roots = argv.length ? argv : ['.'];
    const top = execFileSync('git', ['rev-parse', '--show-toplevel']).toString().trim();
    const changed = execFileSync('git', ['diff', '--name-only', base, '--', ...roots]).toString().split('\n').filter(f => f.endsWith('.rt'));
    for (const f of changed) {
      const abs = join(top, f);
      let before = '';
      try { before = execFileSync('git', ['show', `${base}:${f}`], { cwd: top, maxBuffer: 1 << 26 }).toString(); } catch { /* new file */ }
      const after = existsSync(abs) ? readFileSync(abs, 'utf8') : '';
      pairs.push({ file: f, before, after, abs });
    }
  } else {
    const [a, b] = argv;
    if (!a || !b) { process.stderr.write(HELP); process.exit(2); }
    if (statSync(a).isFile()) pairs.push({ file: b, before: readFileSync(a, 'utf8'), after: readFileSync(b, 'utf8'), abs: b });
    else {
      const fa = new Set(walk(a).map(f => relative(a, f))), fb = new Set(walk(b).map(f => relative(b, f)));
      for (const f of new Set([...fa, ...fb])) pairs.push({ file: f, before: fa.has(f) ? readFileSync(join(a, f), 'utf8') : '', after: fb.has(f) ? readFileSync(join(b, f), 'utf8') : '', abs: join(b, f) });
    }
  }
  let weaker = 0; const parts = []; const data = [];
  for (const p of pairs) {
    const c = crateOf(p.abs);
    const ch = diffSources(p.before, p.after, { crateMarks: c.marks });
    if (!ch.length) continue;
    weaker += ch.filter(x => x.weakens).length;
    data.push({ file: p.file, changes: ch });
    parts.push((md ? `**${p.file}**\n\n` : `\n${p.file}\n`) + renderDiff(ch, { format: fmt, color: !noColor }));
  }
  if (json) process.stdout.write(JSON.stringify(data, null, 2) + '\n');
  else if (!parts.length) process.stdout.write(md ? '**Proofread:** no change to what is proved.\n' : 'No change to what is proved.\n');
  else process.stdout.write((md ? `## Proofread: what this change does to the proofs\n\n${weaker ? `> ⚠️ ${weaker} function${weaker === 1 ? '' : 's'} now prove${weaker === 1 ? 's' : ''} less than before. The proofs can still pass when a contract gets weaker, so read these first.\n\n` : ''}` : '') + parts.join('\n') + '\n');
  process.exit(failOnWeaker && weaker ? 1 : 0);
}

if (argv[0] === 'explain') argv.shift();
const files = argv.flatMap(p => walk(p));
const t0 = Date.now();
let nf = 0, ni = 0, np = 0, na = 0, nt = 0, nu = 0;
const results = [];
for (const f of files) {
  const fns = explainFile(f, readFileSync(f, 'utf8'));
  if (!fns.length) continue;
  nf += fns.length;
  for (const x of fns) {
    ni += x.items.length; nu += x.items.filter(i => !i.text).length;
    np += x.items.filter(i => i.group === 'promises').length; na += x.items.filter(i => i.group === 'assumes').length;
    if (x.badges.some(b => b.id === 'total')) nt++;
  }
  results.push({ file: f, functions: fns });
}
if (json) { process.stdout.write(JSON.stringify(results, null, 2) + '\n'); process.exit(0); }
if (stats) {
  const pct = ni ? (100 * (ni - nu) / ni).toFixed(2) : '100';
  process.stdout.write(`${files.length} files, ${nf} functions with contracts\n${np} proved statements, ${na} assumptions\n${nt} functions proved to always finish without panicking\n${pct}% of statements read into English, in ${((Date.now() - t0) / 1000).toFixed(1)} s\n`);
  process.exit(0);
}
for (const r of results) {
  process.stdout.write(md ? `## ${r.file}\n\n` : (noColor ? r.file : `\x1b[2m${r.file}\x1b[0m`) + '\n\n');
  process.stdout.write(render(r.functions, { format: fmt, color: !noColor }) + '\n');
}
