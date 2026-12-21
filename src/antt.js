// Tokenizer and parser for the AnTT propositions inside Rattle contract clauses.
// Zero dependencies. Runs in Node and in the browser.

const INFIX = [
  // [symbol, precedence, associativity, kind]
  ['↔', 1, 'right', 'iff'],
  ['→', 1, 'right', 'implies'],
  ['⊎', 2, 'right', 'or'],
  ['||', 2, 'right', 'or'],
  ['×', 3, 'right', 'and'],
  ['⋆', 3, 'right', 'star'],
  ['&&', 3, 'right', 'and'],
  ['≡', 4, 'none', 'eq'],
  ['==', 4, 'none', 'eq'],
  ['!=', 4, 'none', 'ne'],
  ['≢', 4, 'none', 'ne'],
  ['≠', 4, 'none', 'ne'],
  ['≤ℤ', 4, 'none', 'le'], ['≥ℤ', 4, 'none', 'ge'], ['<ℤ', 4, 'none', 'lt'], ['>ℤ', 4, 'none', 'gt'],
  ['≤', 4, 'none', 'le'],
  ['≥', 4, 'none', 'ge'],
  ['<', 4, 'none', 'lt'],
  ['>', 4, 'none', 'gt'],
  ['∈', 4, 'none', 'in'],
  ['∉', 4, 'none', 'notin'],
  ['leaving', 4, 'none', 'leaving'],
  ['++', 5, 'right', 'concat'],
  ['∷', 5, 'right', 'cons'],
  ['+ℤ', 6, 'left', 'add'], ['-ℤ', 6, 'left', 'sub'],
  ['+', 6, 'left', 'add'],
  ['-', 6, 'left', 'sub'],
  ['*ℤ', 7, 'left', 'mul'],
  ['*', 7, 'left', 'mul'],
  ['/', 7, 'left', 'div'],
  ['÷', 7, 'left', 'div'],
  ['%', 7, 'left', 'mod'],
  ['∘', 8, 'right', 'compose'],
  ['^', 9, 'right', 'pow'],
];
const OPS = INFIX.map(o => o[0]).filter(s => !/^[a-z]/.test(s)).sort((a, b) => b.length - a.length);
const PUNCT = ['(', ')', '[', ']', '{', '}', ',', ';', '|', '↦', ':', '=', '.'];
const KEYWORDS = new Set(['λ', 'elim', 'record', 'leaving', 'if', 'then', 'else', 'let', 'in']);

const isIdStart = c => /[A-Za-z_\u00C0-\u024F\u0370-\u03FF\u2100-\u214F⊤⊥«]/.test(c) && c !== 'λ' && c !== '×' && c !== '÷';
const isIdChar = c => /[A-Za-z0-9_'\u00C0-\u024F\u0370-\u03FF\u2100-\u214F\u2080-\u209F!?«»]/.test(c) && c !== 'λ' && c !== '×' && c !== '÷';

export function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && src[i + 1] === '-') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++; }
      toks.push({ t: 'str', v: src.slice(i, j + 1) }); i = j + 1; continue;
    }
    if (c === 'b' && src[i + 1] === "'") {
      const k = src.indexOf("'", i + 2);
      toks.push({ t: 'str', v: src.slice(i, k + 1) }); i = k + 1; continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^(0x[0-9A-Fa-f_]+|[0-9][0-9_]*(\.[0-9]+)?)/.exec(src.slice(i));
      toks.push({ t: 'num', v: m[0] }); i += m[0].length; continue;
    }
    if (c === 'λ') { toks.push({ t: 'kw', v: 'λ' }); i++; continue; }
    if (c === '∀' || c === '∃') { toks.push({ t: 'kw', v: c }); i++; continue; }
    if (isIdStart(c)) {
      let j = i;
      if (c === '«') { const k = src.indexOf('»', j); j = k < 0 ? n : k + 1; } else j = i + 1;
      for (;;) {
        if (src[j] === '«') { const k = src.indexOf('»', j); j = k < 0 ? n : k + 1; continue; }
        if (j < n && isIdChar(src[j])) { j++; continue; }
        // a hyphen joins two word parts: F-Fn.post, this-call
        if (src[j] === '-' && j + 1 < n && /[A-Za-z0-9_«]/.test(src[j + 1]) && src[j + 1] !== '-') { j++; continue; }
        // a dot joins path segments: self.new.cx, result.0
        if (src[j] === '.' && j + 1 < n && /[A-Za-z0-9_«]/.test(src[j + 1])) { j++; continue; }
        break;
      }
      const v = src.slice(i, j);
      toks.push({ t: KEYWORDS.has(v) ? 'kw' : 'id', v });
      i = j; continue;
    }
    // a path continuing after a closing paren: (parts self.part).1
    if (c === '.' && toks.length && (toks[toks.length - 1].v === ')' || toks[toks.length - 1].t === 'field') && /[A-Za-z0-9_]/.test(src[i + 1] || '')) {
      const m = /^\.([A-Za-z0-9_'-]+)/.exec(src.slice(i));
      toks.push({ t: 'field', v: m[1] }); i += m[0].length; continue;
    }
    const op = OPS.find(o => src.startsWith(o, i));
    if (op) { toks.push({ t: 'op', v: op }); i += op.length; continue; }
    if (PUNCT.includes(c)) { toks.push({ t: 'p', v: c }); i++; continue; }
    // anything else becomes an opaque symbol, so unusual notation degrades gracefully
    toks.push({ t: 'sym', v: c }); i++;
  }
  return toks;
}

const opInfo = v => INFIX.find(o => o[0] === v);

export class ParseError extends Error {}

export function parse(src) {
  // propositional truncation ∥ P ∥₁ reads the same as P for our purposes
  src = src.replace(/∥₁/g, ')').replace(/∥/g, '(');
  const toks = tokenize(src);
  let p = 0;
  const peek = (k = 0) => toks[p + k];
  const next = () => toks[p++];
  const at = (t, v) => { const x = peek(); return x && (t == null || x.t === t) && (v == null || x.v === v); };
  const expect = (t, v) => { if (!at(t, v)) throw new ParseError(`expected ${v || t} but found ${peek() ? peek().v : 'the end'}`); return next(); };

  function atomStart() {
    const x = peek();
    if (!x) return false;
    if (x.t === 'id' || x.t === 'num' || x.t === 'str' || x.t === 'sym') return true;
    if (x.t === 'p' && (x.v === '(' || x.v === '[' || x.v === '{')) return true;
    if (x.t === 'kw' && (x.v === 'λ' || x.v === 'record' || x.v === 'elim' || x.v === '∀' || x.v === '∃' || x.v === 'if')) return true;
    return false;
  }

  function expr(minPrec = 0) {
    let left = application();
    for (;;) {
      const x = peek();
      if (!x) break;
      let info = null;
      if (x.t === 'op' || (x.t === 'kw' && x.v === 'leaving')) info = opInfo(x.v);
      if (!info) break;
      const [, prec, assoc, kind] = info;
      if (prec < minPrec) break;
      next();
      const right = expr(assoc === 'right' ? prec : prec + 1);
      if (left.k === 'binder' && (kind === 'implies' || kind === 'and')) {
        left = { k: kind === 'implies' ? 'forall' : 'exists', names: left.names, type: left.type, body: right };
      } else {
        left = { k: 'bin', op: kind, sym: x.v, l: left, r: right };
      }
      if (assoc === 'none') {
        const y = peek();
        const yi = y && (y.t === 'op' || y.v === 'leaving') ? opInfo(y.v) : null;
        if (yi && yi[1] === prec) {
          // chained comparison such as a ≤ b < c: treat as a ≤ b and b < c
          next();
          const r2 = expr(prec + 1);
          left = { k: 'bin', op: 'and', sym: '×', l: left, r: { k: 'bin', op: yi[3], sym: y.v, l: left.r, r: r2 } };
        }
      }
    }
    return left;
  }

  function application() {
    if (at('kw', 'λ')) return lambda();
    if (at('kw', '∀') || at('kw', '∃')) return quantifier();
    if (at('kw', 'if')) {
      next(); const c = expr(); expect('kw', 'then'); const a = expr(); expect('kw', 'else'); const b = expr();
      return { k: 'if', c, a, b };
    }
    if (at('kw', 'elim')) return elim();
    if (at('kw', 'let')) {
      next(); const name = expect('id').v;
      while (at('id')) next();
      if (at('p', ':')) { next(); application(); }
      expect('p', '='); const val = expr(); expect('kw', 'in'); const body = expr();
      return { k: 'let', name, val, body };
    }
    if (at('op', '-') && peek(1) && peek(1).t === 'num') { next(); const v = next().v; return { k: 'num', v: '-' + v }; }
    const head = atom();
    const args = [];
    while (atomStart()) {
      if (at('kw', 'λ')) { args.push(lambda()); break; }
      if (at('kw', 'elim')) { args.push(elim()); break; }
      const a = atom();
      if (a.k === 'implicit') continue; // {l} level arguments carry no meaning for readers
      args.push(a);
    }
    if (!args.length) return head;
    if (head.k === 'app') return { k: 'app', f: head.f, args: head.args.concat(args) };
    return { k: 'app', f: head, args };
  }

  function lambda() {
    expect('kw', 'λ');
    const names = [];
    while (at('id') || at('p', '(') || at('p', '{')) {
      if (at('id')) { names.push(next().v); continue; }
      // (x : T) or {x : T} binders
      const close = peek().v === '(' ? ')' : '}';
      next();
      while (at('id')) names.push(next().v);
      if (at('p', ':')) { next(); expr(); }
      expect('p', close);
    }
    if (at('p', '.')) next();
    const body = expr();
    return { k: 'lam', names, body };
  }

  function quantifier() {
    const q = next().v;
    const names = [];
    let type = null;
    while (at('id') || at('p', '(')) {
      if (at('id')) { names.push(next().v); continue; }
      next(); while (at('id')) names.push(next().v);
      if (at('p', ':')) { next(); type = expr(); }
      expect('p', ')');
    }
    if (at('p', ':')) { next(); type = application(); }
    if (at('p', ',') || at('p', '.')) next();
    const body = expr();
    return { k: q === '∀' ? 'forall' : 'exists', names, type, body };
  }

  function elim() {
    expect('kw', 'elim');
    const subject = atomOrApp();
    expect('p', '[');
    const arms = [];
    while (peek() && !at('p', ']')) {
      if (at('p', '|')) next();
      if (at('p', ']')) break;
      const pat = expr(5);
      expect('p', '↦');
      const body = expr();
      arms.push({ pat, body });
    }
    expect('p', ']');
    return { k: 'elim', subject, arms };
  }

  function atomOrApp() {
    const head = atom();
    const args = [];
    while (atomStart() && !at('p', '[')) { const a = atom(); if (a.k !== 'implicit') args.push(a); }
    return args.length ? { k: 'app', f: head, args } : head;
  }

  function atom() {
    const x = next();
    if (!x) throw new ParseError('unexpected end');
    let node;
    if (x.t === 'id') node = { k: 'var', v: x.v };
    else if (x.t === 'num') node = { k: 'num', v: x.v };
    else if (x.t === 'str') node = { k: 'str', v: x.v };
    else if (x.t === 'sym') node = { k: 'var', v: x.v };
    else if (x.t === 'kw' && x.v === 'record') {
      let base = null;
      if (!at('p', '{')) base = atom();
      expect('p', '{');
      const fields = [];
      while (peek() && !at('p', '}')) {
        const name = expect('id').v; expect('p', '='); const val = expr();
        fields.push({ name, val });
        if (at('p', ';') || at('p', ',')) next();
      }
      expect('p', '}');
      node = { k: 'record', base, fields };
    } else if (x.t === 'p' && x.v === '{') {
      // implicit argument such as {l}; skip its content
      let depth = 1;
      while (depth && peek()) { const y = next(); if (y.v === '{') depth++; if (y.v === '}') depth--; }
      return { k: 'implicit' };
    } else if (x.t === 'p' && x.v === '[') {
      const items = [];
      while (peek() && !at('p', ']')) { items.push(expr()); if (at('p', ',') || at('p', ';')) next(); }
      expect('p', ']');
      node = { k: 'list', items };
    } else if (x.t === 'p' && x.v === '(') {
      // binder (x y : T), tuple (a, b), or grouping
      if (at('id')) {
        let j = 0; while (peek(j) && peek(j).t === 'id') j++;
        if (peek(j) && peek(j).v === ':') {
          const names = []; while (at('id')) names.push(next().v);
          next(); const type = expr(); expect('p', ')');
          return { k: 'binder', names, type };
        }
      }
      if (at('p', ')')) { next(); node = { k: 'var', v: '()' }; }
      else {
        const first = expr();
        if (at('p', ',')) {
          const items = [first];
          while (at('p', ',')) { next(); items.push(expr()); }
          expect('p', ')');
          node = { k: 'tuple', items };
        } else { expect('p', ')'); node = { k: 'paren', e: first }; }
      }
    } else throw new ParseError(`unexpected ${x.v}`);
    while (at('field')) node = { k: 'field', e: node, name: next().v };
    return node;
  }

  const tree = expr();
  if (p < toks.length) throw new ParseError(`unexpected ${toks[p].v}`);
  return tree;
}
