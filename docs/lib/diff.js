// Compares the contracts of two versions of Rattle source and reports, in English,
// what a change added to or took away from what is proved.
import { explainSource } from './index.js';

const norm = s => s.replace(/\s+/g, ' ').trim();
const key = it => `${it.kind}|${norm(it.code)}`;

export function diffSources(before, after, opts = {}) {
  const A = explainSource(before, { ...opts, all: true });
  const B = explainSource(after, { ...opts, all: true });
  const byName = list => { const m = new Map(); for (const f of list) { const k = f.name; m.set(k, m.has(k) ? null : f); } return m; };
  const a = byName(A), b = byName(B);
  const changes = [];
  for (const [name, fb] of b) {
    const fa = a.get(name);
    if (fa === null || fb === null) continue; // ambiguous overloads: skip rather than guess
    if (!fa) {
      if (fb.items.length || fb.badges.length) changes.push({ name, kind: 'new', after: fb, notes: [] });
      continue;
    }
    const ka = new Map(fa.items.map(i => [key(i), i]));
    const kb = new Map(fb.items.map(i => [key(i), i]));
    const notes = [];
    for (const [k, i] of ka) if (!kb.has(k)) notes.push({ change: i.group === 'assumes' ? 'dropped-assumption' : 'dropped-promise', item: i });
    for (const [k, i] of kb) if (!ka.has(k)) notes.push({ change: i.group === 'assumes' ? 'new-assumption' : 'new-promise', item: i });
    const ba = new Set(fa.badges.map(x => x.id)), bb = new Set(fb.badges.map(x => x.id));
    for (const x of fa.badges) if (!bb.has(x.id) && x.id !== 'test') notes.push({ change: x.id === 'partial' || x.id === 'unconfined' ? 'lost-risk' : 'lost-badge', badge: x });
    for (const x of fb.badges) if (!ba.has(x.id) && x.id !== 'test') notes.push({ change: x.id === 'partial' || x.id === 'unconfined' || x.id === 'raw' ? 'new-risk' : 'new-badge', badge: x });
    if (notes.length) changes.push({ name, kind: 'changed', before: fa, after: fb, notes });
  }
  for (const [name, fa] of a) if (fa && !b.has(name) && (fa.items.length || fa.badges.length)) changes.push({ name, kind: 'removed', before: fa, notes: [] });
  for (const c of changes) {
    c.weakens = c.kind === 'removed' && c.before.items.some(i => i.group === 'promises')
      || c.notes.some(n => ['dropped-promise', 'new-assumption', 'lost-badge', 'new-risk'].includes(n.change)
        || (n.item && n.item.group === 'limits' && n.change === 'new-promise'));
  }
  return changes;
}

const VERB = {
  'dropped-promise': ['−', 'No longer proves'],
  'new-assumption': ['−', 'Now assumes'],
  'lost-badge': ['−', 'Lost'],
  'new-risk': ['−', 'Now'],
  'new-promise': ['+', 'Now proves'],
  'dropped-assumption': ['+', 'No longer assumes'],
  'new-badge': ['+', 'Gained'],
  'lost-risk': ['+', 'No longer'],
};

export function renderDiff(changes, { format = 'text', color = false } = {}) {
  const c = (s, k) => (color ? `\x1b[${k}m${s}\x1b[0m` : s);
  const md = format === 'md';
  const tick = s => (md ? s : s.replace(/`([^`]+)`/g, (_, x) => c(x, 36)));
  const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
  const out = [];
  const weak = changes.filter(x => x.weakens);
  if (!changes.length) return md ? '**Proofread:** no change to what is proved.' : 'No change to what is proved.';
  out.push(md
    ? `**Proofread:** ${changes.length} function${changes.length === 1 ? '' : 's'} changed what ${changes.length === 1 ? 'it proves' : 'they prove'}${weak.length ? `, and **${weak.length} got weaker** ⚠️` : ''}.`
    : c(`${changes.length} function${changes.length === 1 ? '' : 's'} changed what they prove` + (weak.length ? `, ${weak.length} got weaker` : ''), 1));
  out.push('');
  const order = [...weak, ...changes.filter(x => !x.weakens)];
  for (const ch of order) {
    const head = ch.kind === 'new' ? 'new function' : ch.kind === 'removed' ? 'removed' : ch.weakens ? 'weaker' : 'stronger or reworded';
    out.push(md ? `#### \`${ch.name}\` · ${ch.weakens ? '⚠️ ' : ''}${head}` : c(ch.name, 1) + '  ' + c(head, ch.weakens ? 31 : 32));
    if (ch.kind === 'new') for (const i of ch.after.items) out.push((md ? '- ' : '   + ') + tick(`${i.group === 'assumes' ? 'Assumes' : 'Proves'}: ${lower(i.text || i.code)}`));
    if (ch.kind === 'removed') out.push((md ? '- ' : '   − ') + `Took away ${ch.before.items.length} proved statement${ch.before.items.length === 1 ? '' : 's'}`);
    for (const n of ch.notes) {
      const [sign, verb] = VERB[n.change];
      const body = n.item ? lower(n.item.text || n.item.code) : n.change === 'lost-risk' || n.change === 'new-risk' ? lower(n.badge.text) : `"${n.badge.text}"`;
      const [first, ...rest] = `${verb}${n.item && n.item.label ? ` (${n.item.label})` : ''}: ${body}`.split('\n');
      out.push(md ? `- ${sign === '−' ? '🔻' : '🔺'} ${first}` : '   ' + c(sign, sign === '−' ? 31 : 32) + ' ' + tick(first));
      for (const r of rest) out.push(md ? `  - ${r.replace(/^• /, '')}` : '       ' + tick(r.replace(/^• /, '– ')));
    }
    out.push('');
  }
  return out.join('\n');
}
