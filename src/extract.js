// Finds Rattle functions and their contract clauses in a .rt source file.

const CLAUSE = /^(requires\*?|ensures\*?|panics_only_if|total_if|always)\b/;
const FN_ATTRS = ['total', 'never_panics', 'partial', 'unconfined', 'test', 'trusted'];

function skipSpace(src, i) {
  for (;;) {
    while (i < src.length && /\s/.test(src[i])) i++;
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) { const k = src.indexOf('*/', i + 2); i = k < 0 ? src.length : k + 2; continue; }
    return i;
  }
}

function matchBrace(src, i) {
  // src[i] === '{'; returns index just after the matching '}'
  let d = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) return j + 1; }
    else if (c === '"') { j++; while (j < src.length && src[j] !== '"') { if (src[j] === '\\') j++; j++; } }
  }
  return src.length;
}

function lineOf(src, i) {
  let n = 1;
  for (let j = 0; j < i; j++) if (src.charCodeAt(j) === 10) n++;
  return n;
}

export function crateMarks(src) {
  const marks = new Set();
  for (const m of src.matchAll(/#!\[(total|never_panics)\b/g)) marks.add(m[1]);
  return marks;
}

export function extract(src) {
  const fns = [];
  const re = /\bfn\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index;
    // attributes and doc comments just above
    const before = src.slice(Math.max(0, start - 1500), start);
    const lines = before.split('\n');
    lines.pop();
    const attrs = new Set();
    const docs = [];
    const head = (before.split('\n').pop() || '');
    for (const a of FN_ATTRS) if (new RegExp(`#\\[${a}\\b`).test(head)) attrs.add(a);
    for (let k = lines.length - 1; k >= 0; k--) {
      const t = lines[k].trim();
      if (t.startsWith('#[')) { for (const a of FN_ATTRS) if (new RegExp(`^#\\[${a}\\b`).test(t)) attrs.add(a); continue; }
      if (t.startsWith('///')) { docs.unshift(t.replace(/^\/\/\/\s?/, '')); continue; }
      break;
    }
    // the signature runs until a clause keyword, a body or a semicolon at depth zero
    let i = re.lastIndex, depth = 0;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '(' || c === '[' || c === '<') depth++;
      else if (c === ')' || c === ']' || (c === '>' && src[i - 1] !== '-' && src[i - 1] !== '=')) depth = Math.max(0, depth - 1);
      else if (depth === 0) {
        if (c === '{' || c === ';') break;
        if (/\s/.test(src[i - 1]) && CLAUSE.test(src.slice(i, i + 16))) break;
      }
    }
    const signature = src.slice(start, i).replace(/\s+/g, ' ').trim();
    const clauses = [];
    for (;;) {
      i = skipSpace(src, i);
      const cm = CLAUSE.exec(src.slice(i, i + 20));
      if (!cm) break;
      let kind = cm[1];
      i += kind.length;
      i = skipSpace(src, i);
      let label = null;
      const lm = /^([a-z_][a-z0-9_]*)\s*\{/.exec(src.slice(i, i + 64));
      if (lm) { label = lm[1]; i += lm[1].length; i = skipSpace(src, i); }
      if (src[i] !== '{') break;
      const end = matchBrace(src, i);
      clauses.push({ kind, label, text: src.slice(i + 1, end - 1).trim(), line: lineOf(src, i) });
      i = end;
    }
    i = skipSpace(src, i);
    const hasBody = src[i] === '{';
    const sigm = /fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*(<[^(]*>)?\s*\(([\s\S]*)\)\s*(->\s*([\s\S]+?))?(\s+where\b[\s\S]*)?$/.exec(signature);
    const params = [];
    if (sigm) {
      let d = 0, cur = '';
      for (const ch of sigm[3]) {
        if ('(<['.includes(ch)) d++;
        if (')>]'.includes(ch)) d--;
        if (ch === ',' && d === 0) { params.push(cur.trim()); cur = ''; } else cur += ch;
      }
      if (cur.trim()) params.push(cur.trim());
    }
    fns.push({
      name: m[1],
      signature,
      params: params.map(p => {
        if (/^&?\s*(mut\s+)?self$/.test(p)) return { name: 'self', type: p };
        const k = p.indexOf(':');
        return k < 0 ? { name: p, type: '' } : { name: p.slice(0, k).replace(/^mut\s+/, '').trim(), type: p.slice(k + 1).trim() };
      }),
      returns: sigm && sigm[5] ? sigm[5].trim() : null,
      attrs: [...attrs],
      docs: docs.join(' '),
      clauses,
      hasBody,
      line: lineOf(src, start),
    });
  }
  return fns;
}
