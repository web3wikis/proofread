// Turns parsed AnTT propositions into plain English.
// Inline code is wrapped in backticks; case lists use lines that start with "• ".

const code = s => '`' + s + '`';
const TIME = { old: 'before the call', new: 'after the call', now: '' };

export function toCode(n) {
  switch (n.k) {
    case 'var': return n.v;
    case 'num': return n.v;
    case 'str': return n.v;
    case 'paren': return '(' + toCode(n.e) + ')';
    case 'app': return [n.f, ...n.args].map(a => (a.k === 'app' || a.k === 'bin' || a.k === 'lam') ? '(' + toCode(a) + ')' : toCode(a)).join(' ');
    case 'bin': return toCode(n.l) + ' ' + n.sym + ' ' + toCode(n.r);
    case 'list': return '[' + n.items.map(toCode).join(', ') + ']';
    case 'tuple': return '(' + n.items.map(toCode).join(', ') + ')';
    case 'field': return toCode(n.e) + '.' + n.name;
    case 'lam': return 'λ ' + n.names.join(' ') + '. ' + toCode(n.body);
    case 'record': return 'record {…}';
    default: return '…';
  }
}

function stripModule(v) {
  return v.replace(/^(specs|types|std|native|contracts)\./, '');
}

function words(name) {
  return name.replace(/[«»]/g, '').replace(/[-_]/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().trim();
}

export function sayVar(v) {
  if (v === 'result' || v === 'result.now') return 'the result';
  if (v === '⊤') return 'true';
  if (v === '⊥') return 'false';
  if (v === 'tt' || v === '()') return 'nothing';
  if (v === '[]') return 'the empty list';
  if (v === 'this-call.lock_limit') return 'the lock limit of the call';
  const segs = v.split('.');
  if (segs[0] === 'specs' || segs[0] === 'types') return code(stripModule(v));
  const t = segs.findIndex((s, i) => i > 0 && (s === 'old' || s === 'new' || s === 'now'));
  if (t > 0) {
    const when = TIME[segs[t]];
    const rest = segs.slice(0, t).concat(segs.slice(t + 1));
    const base = rest[0] === 'result' && rest.length === 1 ? 'the result' : code(rest.join('.'));
    return when ? `${base} ${when}` : base;
  }
  return code(v);
}

function headName(n) {
  if (n.k === 'var') return n.v;
  if (n.k === 'paren' && n.e.k === 'var') return n.e.v;
  return null;
}

const isResult = n => n.k === 'var' && (n.v === 'result' || n.v === 'result.now');
const unparen = n => (n.k === 'paren' ? unparen(n.e) : n);

function timeParts(v) {
  const segs = v.split('.');
  const t = segs.findIndex((s, i) => i > 0 && (s === 'old' || s === 'new'));
  if (t < 0) return null;
  return { base: segs.slice(0, t).concat(segs.slice(t + 1)).join('.'), time: segs[t] };
}

function conj(items, word) {
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} ${word} ${items[1]}`;
  return items.slice(0, -1).join(', ') + `, ${word} ` + items[items.length - 1];
}

function flatten(n, op) {
  n = unparen(n);
  if (n.k === 'bin' && n.op === op) return [...flatten(n.l, op), ...flatten(n.r, op)];
  return [n];
}

// Predicates whose body is a lambda: IfSome x (λ v. P)
function withBinder(arg, fallbackName) {
  arg = unparen(arg);
  if (arg.k === 'lam') return { name: arg.names[0] || fallbackName, body: say(arg.body) };
  const nm = fallbackName;
  // partial application: (HasVariable cx) applied to the bound value
  const app = arg.k === 'app' ? { k: 'app', f: arg.f, args: [...arg.args, { k: 'var', v: nm }] } : { k: 'app', f: arg, args: [{ k: 'var', v: nm }] };
  return { name: nm, body: say(app) };
}

const OPTIONAL = {
  IfSome: ['is some value', 'then'],
  IfOk: ['succeeds with', 'then'],
  IfErr: ['fails with', 'then'],
  IsSomeAnd: ['is some value', 'and'],
  IsOkAnd: ['succeeds with', 'and'],
};

const qty = n => (n === 'the result' ? '`result`' : n);

const GLOSSARY = {
  length: ([a]) => `the length of ${a}`,
  take: ([n, xs]) => (n === '1' ? `the first item of ${xs}` : `the first ${qty(n)} items of ${xs}`),
  drop: ([n, xs]) => (n === '1' ? `${xs} without its first item` : `${xs} without its first ${qty(n)} items`),
  not: ([a]) => `not ${a}`,
  max: ([a, b]) => `the larger of ${a} and ${b}`,
  min: ([a, b]) => `the smaller of ${a} and ${b}`,
  larger: ([a, b]) => `the larger of ${a} and ${b}`,
  smaller: ([a, b]) => `the smaller of ${a} and ${b}`,
  cond: ([c, a, b]) => `${a} if ${c}, otherwise ${b}`,
  reverse: ([a]) => `${a} reversed`,
  sum: ([a]) => `the sum of ${a}`,
  pos: ([a]) => a,
  word: ([a]) => `${a} as a 64-bit word`,
  bits: ([a]) => `${a} as bits`,
  set: ([xs, i, v]) => `${xs} with the item at ${i} replaced by ${v}`,
  map: ([f, xs]) => `${xs} with ${f} applied to each item`,
  Prints: ([file, text]) => `running ${file} prints exactly ${text}`,
  OnlyGrows: ([a, b]) => `${b} only adds to ${a}`,
  Grows: ([a, b]) => `${b} only adds to ${a}`,
};

function sayApp(n) {
  const name = headName(n.f);
  const bare = name ? stripModule(name) : null;
  const args = n.args;
  if (bare && OPTIONAL[bare] && args.length >= 2) {
    const [what, link] = OPTIONAL[bare];
    const subj = say(args[0]);
    const { name: v, body } = withBinder(args[1], 'it');
    return `if ${subj} ${what} ${code(v)}, ${link} ${body}`;
  }
  if (bare === 'All' && args.length >= 2) {
    const { name: v, body } = withBinder(args[0], 'item');
    return `for every ${code(v)} in ${say(args[1])}, ${body}`;
  }
  if ((bare === 'Any' || bare === 'Exists' || bare === 'Some_of') && args.length >= 2) {
    const { name: v, body } = withBinder(args[0], 'item');
    return `some ${code(v)} in ${say(args[1])} has ${body}`;
  }
  if (bare === 'Some' && args.length === 1) { const a = say(args[0]); return a === 'the result' ? 'Some `result`' : `Some ${a}`; }
  if (name === '¬' && args.length === 1) return `not (${say(args[0])})`;
  if ((bare === 'Ok' || bare === 'Err') && args.length === 1) return `${bare} ${say(args[0])}`;
  const rendered = args.map(say);
  if (bare && GLOSSARY[bare] && GLOSSARY[bare].length !== undefined) {
    try { const s = GLOSSARY[bare](rendered); if (!s.includes('undefined')) return s; } catch { /* fall through */ }
  }
  if (name && /^twin\./.test(name)) {
    return rendered.length === 1 ? `the reference ${code(name.slice(5))} of ${rendered[0]}` : `the reference ${code(name.slice(5))}(${rendered.join(', ')})`;
  }
  const last = bare ? bare.split('.').pop() : null;
  if (last && /^[A-Z]/.test(last)) {
    const w = words(last).split(' ');
    if (args.length === 1 && w[0] === 'is' && w.length > 1) return `${rendered[0]} is ${w.slice(1).join(' ')}`;
    if (args.length === 1 && (w[0] === 'has' || w[0] === 'can' || w[0] === 'may' || w[0] === 'owns' || w[0] === 'keeps')) return `${rendered[0]} ${w.join(' ')}`;
    if (args.length === 2 && (w[0] === 'has' || w[0] === 'can' || w[0] === 'owns' || w[0] === 'keeps') && w.length > 1) return `${rendered[0]} ${w.join(' ')} ${rendered[1]}`;
  }
  const label = name ? code(stripModule(name)) : '(' + say(n.f) + ')';
  return `${label}(${rendered.join(', ')})`;
}

function sayEq(l, r, top) {
  l = unparen(l); r = unparen(r);
  if (l.k === 'var' && r.k === 'var') {
    const a = timeParts(l.v), b = timeParts(r.v);
    if (a && b && a.base === b.base && a.time === 'new' && b.time === 'old') return `${code(a.base)} is left unchanged`;
  }
  if (l.k === 'var' && r.k === 'bin' && r.op === 'concat' && unparen(r.l).k === 'var') {
    const a = timeParts(l.v), b = timeParts(unparen(r.l).v);
    if (a && b && a.base === b.base && a.time === 'new' && b.time === 'old') return `${code(a.base)} ends up as it was, with ${say(r.r)} added at the end`;
  }
  if (r.k === 'var' && (r.v === 'true' || r.v === 'false')) return `${say(l)} is ${r.v}`;
  if ((r.k === 'var' && r.v === '[]') || (r.k === 'list' && !r.items.length)) return `${say(l)} is empty`;
  if (isResult(l)) {
    if (top && r.k === 'app' && headName(r.f) === 'Some' && r.args.length === 1) return `it always succeeds and returns ${say(r.args[0])}`;
    if (r.k === 'var' && r.v === 'None') return top ? 'it returns `None`' : 'the result is `None`';
    return top ? `it returns ${say(r)}` : `the result is ${say(r)}`;
  }
  const call = l.k === 'app';
  if (r.k === 'var' && r.v === 'None') return call ? `${say(l)} gives back \`None\`` : `${say(l)} is \`None\``;
  if (r.k === 'app' && headName(r.f) === 'Some' && r.args.length === 1) {
    return call ? `${say(l)} gives back ${say(r.args[0])}` : `${say(l)} is Some ${say(r.args[0])}`;
  }
  return `${say(l)} equals ${say(r)}`;
}

export function say(n, top = false) {
  if (!n) return '';
  switch (n.k) {
    case 'var': return sayVar(n.v);
    case 'num': return n.v;
    case 'str': return code(n.v);
    case 'paren': return say(n.e, top);
    case 'app': return sayApp(n);
    case 'list': return n.items.length ? '[' + n.items.map(i => say(i)).join(', ') + ']' : 'the empty list';
    case 'tuple': return '(' + n.items.map(i => say(i)).join(', ') + ')';
    case 'field': return code(toCode(n));
    case 'record': {
      const fs = n.fields.map(f => `${code(f.name)} = ${say(f.val)}`);
      return n.base ? `${say(n.base)} with ${conj(fs, 'and')}` : `a record with ${conj(fs, 'and')}`;
    }
    case 'lam': return `a function of ${n.names.map(code).join(', ')} giving ${say(n.body)}`;
    case 'forall': return `for every ${conj(n.names.map(code), 'and')}, ${say(n.body)}`;
    case 'exists': return `there is some ${conj(n.names.map(code), 'and')} such that ${say(n.body)}`;
    case 'binder': return conj(n.names.map(code), 'and');
    case 'if': return `${say(n.a)} if ${say(n.c)}, otherwise ${say(n.b)}`;
    case 'let': return `with ${code(n.name)} standing for ${say(n.val)}, ${say(n.body)}`;
    case 'elim': {
      const subj = say(n.subject);
      const arms = n.arms.map(a => `• when it is ${code(toCode(a.pat))}: ${say(a.body)}`);
      return `depending on ${subj}:\n` + arms.join('\n');
    }
    case 'bin': {
      const { op } = n;
      if (op === 'eq') return sayEq(n.l, n.r, top);
      if (op === 'ne') return `${say(n.l)} does not equal ${say(n.r)}`;
      if (op === 'lt') return `${say(n.l)} is less than ${say(n.r)}`;
      if (op === 'le') return `${say(n.l)} is at most ${say(n.r)}`;
      if (op === 'gt') return `${say(n.l)} is more than ${say(n.r)}`;
      if (op === 'ge') return `${say(n.l)} is at least ${say(n.r)}`;
      if (op === 'in') return `${say(n.l)} is one of ${say(n.r)}`;
      if (op === 'notin') return `${say(n.l)} is not one of ${say(n.r)}`;
      if (op === 'and') return conj(flatten(n, 'and').map(x => say(x)), 'and');
      if (op === 'star') return conj(flatten(n, 'star').map(x => say(x)), 'and, separately,');
      if (op === 'or') return 'either ' + flatten(n, 'or').map(x => say(x)).join(', or ');
      if (op === 'implies') {
        const r = unparen(n.r);
        if (r.k === 'var' && r.v === '⊥') return `${say(n.l)} never happens`;
        return `if ${say(n.l)}, then ${say(n.r)}`;
      }
      if (op === 'iff') return `${say(n.l)} exactly when ${say(n.r)}`;
      if (op === 'concat') return `${say(n.l)} followed by ${say(n.r)}`;
      if (op === 'cons') return `${say(n.l)} followed by ${say(n.r)}`;
      if (op === 'leaving') return `${say(n.l)} (leaving ${say(n.r)})`;
      if (op === 'pow') return `${say(n.l)} to the power of ${say(n.r)}`;
      if (op === 'mod') return `${say(n.l)} mod ${say(n.r)}`;
      if (op === 'compose') return `${say(n.l)} after ${say(n.r)}`;
      return `${say(n.l)} ${n.sym.replace('ℤ', '')} ${say(n.r)}`;
    }
    default: return code('…');
  }
}

export function cap(s) {
  const i = s.search(/\S/);
  if (i < 0 || !/[a-z]/.test(s[i])) return s;
  return s.slice(0, i) + s[i].toUpperCase() + s.slice(i + 1);
}

export function finish(s) {
  s = cap(s.trim());
  if (s.includes('\n')) return s;
  return /[.:!?]$/.test(s) ? s : s + '.';
}
