// Proofread: read what a Rattle contract proves, in plain English.
import { parse } from './antt.js';
import { extract, crateMarks } from './extract.js';
import { say, finish, cap, toCode } from './english.js';

export { parse, extract, say };

const unparen = n => (n && n.k === 'paren' ? unparen(n.e) : n);

function splitAnd(n) {
  n = unparen(n);
  if (n.k === 'bin' && n.op === 'and') return [...splitAnd(n.l), ...splitAnd(n.r)];
  return [n];
}

function names(n, out = new Set()) {
  if (!n || typeof n !== 'object') return out;
  if (n.k === 'var') {
    const v = n.v.replace(/^(specs|types)\./, '');
    if (/^[A-Z]/.test(v) || n.v.startsWith('specs.')) out.add(v.split('.').pop());
  }
  for (const k of Object.keys(n)) {
    const x = n[k];
    if (Array.isArray(x)) x.forEach(y => names(y, out));
    else if (x && typeof x === 'object') names(x, out);
  }
  return out;
}

const isVar = (n, v) => { n = unparen(n); return n && n.k === 'var' && n.v === v; };

function sentence(kind, ast) {
  if (kind === 'requires') return finish(say(ast));
  if (kind === 'ensures') return finish(say(ast, true));
  if (kind === 'panics_only_if') return isVar(ast, '⊥') ? 'It never panics.' : finish(`it may panic only if ${say(ast)}`);
  if (kind === 'total_if') return isVar(ast, '⊤') ? 'It always finishes.' : finish(`it is sure to finish when ${say(ast)}`);
  if (kind === 'always') return finish(`after every system call it makes, ${say(ast)}`);
  if (kind === 'requires*') return finish(`it takes ownership of raw memory where ${say(ast)}`);
  if (kind === 'ensures*') return finish(`it hands back raw memory where ${say(ast)}`);
  return finish(say(ast));
}

const GROUP = {
  requires: 'assumes', 'requires*': 'assumes',
  ensures: 'promises', 'ensures*': 'promises', always: 'promises',
  panics_only_if: 'limits', total_if: 'limits',
};

export function explainClause(kind, text, label = null) {
  let ast;
  try { ast = parse(text); } catch (e) {
    return [{ group: GROUP[kind] || 'promises', kind, label, text: null, code: text, error: e.message }];
  }
  const parts = (kind === 'requires' || kind === 'ensures') ? splitAnd(ast) : [ast];
  const top = unparen(ast);
  if (parts.length === 1 && top.k === 'elim' && (kind === 'requires' || kind === 'ensures')) {
    const subj = say(top.subject);
    return top.arms.map((arm, i) => ({
      group: GROUP[kind],
      kind,
      label: i === 0 ? label : null,
      text: finish(`when ${subj} is \`${toCode(arm.pat)}\`, ${say(arm.body)}`),
      code: `${toCode(arm.pat)} ↦ ${toCode(arm.body)}`,
      terms: [...names(arm.body)],
    }));
  }
  return parts.map((p, i) => ({
    group: GROUP[kind] || 'promises',
    kind,
    label: i === 0 ? label : null,
    text: sentence(kind, p),
    code: parts.length > 1 ? toCode(p) : text.replace(/\s+/g, ' '),
    terms: [...names(p)],
  }));
}

export function explainSource(src, opts = {}) {
  const marks = crateMarks(src);
  for (const m of opts.crateMarks || []) marks.add(m);
  const glossary = opts.glossary || {};
  const out = [];
  for (const fn of extract(src)) {
    const hasContract = fn.clauses.length > 0;
    const a = new Set(fn.attrs);
    const kinds = new Set(fn.clauses.map(c => c.kind));
    if (!hasContract && !a.has('total') && !a.has('never_panics') && !opts.all) continue;
    const items = fn.clauses.flatMap(c => explainClause(c.kind, c.text, c.label).map(x => ({ ...x, line: c.line })));
    const badges = [];
    const total = (a.has('total') || (marks.has('total') && !a.has('partial'))) && !kinds.has('total_if') && !a.has('test');
    const neverPanics = !total && (a.has('never_panics') || marks.has('never_panics') || ((a.has('total') || marks.has('total')) && !a.has('partial') && !a.has('test'))) && !kinds.has('panics_only_if');
    if (total) badges.push({ id: 'total', text: 'Always finishes, never panics' });
    else if (neverPanics) badges.push({ id: 'never_panics', text: 'Never panics' });
    if (a.has('partial')) badges.push({ id: 'partial', text: 'May run forever or panic' });
    if (a.has('unconfined')) badges.push({ id: 'unconfined', text: 'May do any I/O' });
    if (a.has('test')) badges.push({ id: 'test', text: 'Test' });
    if (kinds.has('requires*') || kinds.has('ensures*')) badges.push({ id: 'raw', text: 'Handles raw memory' });
    const terms = [...new Set(items.flatMap(i => i.terms || []))];
    const notes = terms.filter(t => glossary[t]).map(t => ({ term: t, doc: glossary[t] }));
    const promises = items.filter(i => i.group === 'promises').length;
    const assumes = items.filter(i => i.group === 'assumes').length;
    out.push({
      name: fn.name,
      line: fn.line,
      signature: fn.signature,
      docs: fn.docs,
      badges,
      items,
      notes,
      summary: summarize(fn.name, promises, assumes, badges),
    });
  }
  return out;
}

function plural(n, w) { return `${n} ${w}${n === 1 ? '' : 's'}`; }

function summarize(name, promises, assumes, badges) {
  const bits = [];
  if (promises) bits.push(plural(promises, 'proved promise'));
  if (assumes) bits.push(plural(assumes, 'assumption'));
  const b = badges.find(x => x.id === 'total' || x.id === 'never_panics');
  if (b) bits.push(b.text.toLowerCase());
  return cap(bits.join(', ') || 'no contract');
}

// Reads `-- comment` lines that sit right above a definition in .antt spec files.
export function indexSpecs(files) {
  const g = {};
  const seen = new Set(), clash = new Set();
  for (const { text } of files) {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = /^\s*(?:abbrev\s+)?(?:pub\s+)?(?:abbrev\s+)?(?:data\s+|record\s+)?(?:pub\s+)?([A-Za-z][A-Za-z0-9_'-]*)\s*:(?!:)/.exec(lines[i]);
      if (!m || !/^\s*(abbrev|pub|data|record)/.test(lines[i])) continue;
      const doc = [];
      for (let k = i - 1; k >= 0; k--) {
        const t = lines[k].trim();
        if (t.startsWith('--') && !/^--\s*-{2,}/.test(t) && !/SPDX|Copyright/.test(t)) { doc.unshift(t.replace(/^--\s?/, '')); continue; }
        break;
      }
      if (!doc.length) continue;
      const d = doc.join(' ').trim();
      if (seen.has(m[1]) && g[m[1]] !== d) clash.add(m[1]);
      seen.add(m[1]);
      g[m[1]] = d;
    }
  }
  for (const k of clash) delete g[k]; // a name with two meanings is left unexplained rather than guessed
  return g;
}

// Plain-text rendering for terminals and markdown.
export function render(fns, { format = 'text', color = false } = {}) {
  const c = (s, k) => (color ? `\x1b[${k}m${s}\x1b[0m` : s);
  const tick = s => (format === 'md' ? s : s.replace(/`([^`]+)`/g, (_, x) => c(x, 36)));
  const lines = [];
  for (const f of fns) {
    if (format === 'md') {
      lines.push(`### \`${f.name}\``, '', `> ${f.summary}`, '');
    } else {
      lines.push(c(f.name, '1') + c(`  · ${f.summary}`, 2));
    }
    for (const g of ['assumes', 'promises', 'limits']) {
      const its = f.items.filter(i => i.group === g);
      if (!its.length) continue;
      const head = g === 'assumes' ? 'Assumes (callers must prove this)' : g === 'promises' ? 'Proves' : 'Limits';
      if (format === 'md') lines.push(`**${head}**`, ''); else lines.push('  ' + c(head, 33));
      for (const it of its) {
        const label = it.label ? (format === 'md' ? `*${it.label}*: ` : c(it.label + ': ', 2)) : '';
        const body = it.text || (format === 'md' ? `could not read \`${it.code.slice(0, 120)}\`` : 'could not read: ' + it.code.slice(0, 120));
        const bl = body.split('\n');
        lines.push((format === 'md' ? '- ' : '   • ') + label + tick(bl[0]));
        for (const x of bl.slice(1)) lines.push((format === 'md' ? '  ' : '      ') + tick(x.replace(/^• /, '– ')));
      }
      if (format === 'md') lines.push('');
    }
    if (format === 'md' && f.badges.some(b => b.id !== 'test')) lines.push('', f.badges.filter(b => b.id !== 'test').map(b => `\`✓ ${b.text}\``).join(' '));
    else for (const b of f.badges.filter(b => b.id !== 'test')) lines.push('  ' + c('✓ ' + b.text, 32));
    if (f.notes.length) {
      lines.push(format === 'md' ? '' : '');
      for (const n of f.notes.slice(0, 6)) lines.push(format === 'md' ? `> **${n.term}**: ${n.doc}` : c(`  ${n.term}: ${n.doc}`, 2));
    }
    lines.push('');
  }
  return lines.join('\n');
}
