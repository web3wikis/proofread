import { explainSource, explainClause } from './lib/index.js';
import { diffSources } from './lib/diff.js';
import { EXAMPLES, DIFF_EXAMPLE } from './examples.js';

const $ = s => document.querySelector(s);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inline = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
let glossary = {};

// ---------- text helpers
function sayHTML(text) {
  const [first, ...rest] = text.split('\n');
  let h = inline(first);
  if (rest.length) h += '<ul>' + rest.map(r => `<li>${inline(r.replace(/^• /, ''))}</li>`).join('') + '</ul>';
  return h;
}
const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

// ---------- hero
const STAGE = [
  { kind: 'ensures', label: 'decodes', src: 'twin.decode (take result out.new) ≡ Some data.now', from: 'zlib · compress' },
  { kind: 'requires', label: null, src: 'index < length self.now', from: 'Vec · at' },
  { kind: 'ensures', label: null, src: 'self.new ≡ self.old ++ [ value ]', from: 'Vec · push' },
  { kind: 'ensures', label: null, src: 'Prints result (twin.interpret expr)', from: 'verified compiler · compile' },
  { kind: 'ensures', label: 'if_empty', src: 'result ≡ None → (self.old ≡ []) × (self.new ≡ [])', from: 'Vec · pop' },
];
async function hero() {
  const say = $('#stage-say');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (let i = 0; ; i = (i + 1) % STAGE.length) {
    const s = STAGE[i];
    const [it] = explainClause(s.kind, s.src, s.label);
    $('#stage-kind').textContent = s.kind;
    $('#stage-label').textContent = s.label ? s.label + ' ' : '';
    $('#stage-src').textContent = s.src;
    $('#stage-from').textContent = s.from;
    const plain = it.text.replace(/`/g, '');
    if (reduce) { say.innerHTML = sayHTML(it.text); await sleep(4500); continue; }
    for (let k = 0; k <= plain.length; k += 2) {
      say.innerHTML = esc(plain.slice(0, k)) + '<span class="cur"></span>';
      await sleep(22);
    }
    say.innerHTML = sayHTML(it.text);
    await sleep(3400);
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- explain
function card(fn) {
  const node = $('#fn-card').content.firstElementChild.cloneNode(true);
  node.querySelector('.fname').textContent = fn.name;
  node.querySelector('.fsum').textContent = fn.summary;
  const groups = node.querySelector('.groups');
  const NAMES = { assumes: 'Assumes · callers must prove', promises: 'Proves', limits: 'When it finishes or panics' };
  for (const g of ['assumes', 'promises', 'limits']) {
    const its = fn.items.filter(i => i.group === g);
    if (!its.length) continue;
    const sec = document.createElement('div');
    sec.className = 'group ' + g;
    sec.innerHTML = `<h4>${NAMES[g]}</h4><ul></ul>`;
    for (const it of its) {
      const li = document.createElement('li');
      li.className = 'item' + (it.text ? '' : ' bad');
      const lab = it.label ? `<span class="lab">${esc(it.label)}</span>` : '';
      li.innerHTML = `<div class="say">${lab}${it.text ? sayHTML(it.text) : 'Proofread could not read this one yet.'}<button class="link toggle">AnTT</button></div><div class="src">${esc(it.code)}</div>`;
      if (!it.text) li.classList.add('open');
      li.querySelector('.toggle').onclick = () => li.classList.toggle('open');
      sec.querySelector('ul').append(li);
    }
    groups.append(sec);
  }
  const badges = node.querySelector('.badges');
  for (const b of fn.badges) {
    if (b.id === 'test') continue;
    const li = document.createElement('li');
    li.textContent = (['partial', 'unconfined', 'raw'].includes(b.id) ? '' : '✓ ') + b.text;
    if (['partial', 'unconfined', 'raw'].includes(b.id)) li.className = 'risk';
    badges.append(li);
  }
  const notes = fn.notes.length ? fn.notes : fn.items.flatMap(i => i.terms || []).filter(t => glossary[t]).map(t => ({ term: t, doc: glossary[t] }));
  const seen = new Set();
  const dl = node.querySelector('dl');
  for (const n of notes) {
    if (seen.has(n.term)) continue; seen.add(n.term);
    dl.insertAdjacentHTML('beforeend', `<dt>${esc(n.term)}</dt><dd>${inline(n.doc)}</dd>`);
  }
  if (!seen.size) node.querySelector('.notes').remove();
  node.querySelector('.save').onclick = () => saveImage(fn);
  return node;
}

function explain() {
  const out = $('#out');
  out.innerHTML = '';
  let fns = [];
  try { fns = explainSource($('#src').value, { glossary }); } catch (e) { out.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (!fns.length) { out.innerHTML = '<p class="empty">No contracts here yet. A contract is a requires or ensures clause after a fn signature.</p>'; return; }
  for (const f of fns) out.append(card(f));
}

function pickExample(id, push = true) {
  const ex = EXAMPLES.find(e => e.id === id) || EXAMPLES[0];
  $('#src').value = ex.src;
  $('#ex-note').textContent = ex.note;
  for (const c of document.querySelectorAll('.chip')) c.setAttribute('aria-pressed', c.dataset.id === ex.id);
  if (push) history.replaceState(null, '', '#ex=' + ex.id);
  explain();
}

// ---------- diff
function diff() {
  const out = $('#diff-out');
  out.innerHTML = '';
  const before = $('#before').value, after = $('#after').value;
  if (!before.trim() && !after.trim()) return;
  const changes = diffSources(before, after, { glossary });
  const weak = changes.filter(c => c.weakens);
  const v = document.createElement('p');
  v.className = 'verdict ' + (weak.length ? 'bad' : 'good');
  v.textContent = !changes.length ? 'No change to what is proved.' : weak.length
    ? `${weak.length} of ${changes.length} function${changes.length === 1 ? '' : 's'} now prove${weak.length === 1 ? 's' : ''} less. The proofs would still pass.`
    : `${changes.length} function${changes.length === 1 ? '' : 's'} changed, and none got weaker.`;
  out.append(v);
  const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
  const VERB = {
    'dropped-promise': ['minus', 'No longer proves'], 'new-assumption': ['minus', 'Now assumes'],
    'lost-badge': ['minus', 'Lost'], 'new-risk': ['minus', 'Now'],
    'new-promise': ['plus', 'Now proves'], 'dropped-assumption': ['plus', 'No longer assumes'],
    'new-badge': ['plus', 'Gained'], 'lost-risk': ['plus', 'No longer'],
  };
  for (const ch of [...weak, ...changes.filter(c => !c.weakens)]) {
    const d = document.createElement('div');
    d.className = 'dcard' + (ch.weakens ? ' weak' : '');
    const tag = ch.kind === 'new' ? 'new' : ch.kind === 'removed' ? 'removed' : ch.weakens ? 'weaker' : 'stronger or reworded';
    d.innerHTML = `<h3>${esc(ch.name)}<span>${tag}</span></h3>`;
    const lines = ch.kind === 'new' ? ch.after.items.map(i => ['plus', `${i.group === 'assumes' ? 'Assumes' : 'Proves'}: ${lower(i.text || i.code)}`])
      : ch.kind === 'removed' ? [['minus', `Removed, with ${ch.before.items.length} proved statement${ch.before.items.length === 1 ? '' : 's'}`]]
      : ch.notes.map(n => {
          const [cls, verb] = VERB[n.change];
          const body = n.item ? lower(n.item.text || n.item.code) : (n.change === 'lost-risk' || n.change === 'new-risk') ? lower(n.badge.text) : `“${n.badge.text}”`;
          return [cls, `${verb}${n.item && n.item.label ? ` (${n.item.label})` : ''}: ${body}`];
        });
    for (const [cls, t] of lines) d.insertAdjacentHTML('beforeend', `<div class="dline ${cls}">${sayHTML(t)}</div>`);
    out.append(d);
  }
}

// ---------- image
function saveImage(fn) {
  const W = 1200, P = 64, cv = document.createElement('canvas'), x = cv.getContext('2d');
  const scale = 2; cv.width = W * scale;
  const serif = '"Iowan Old Style", Charter, Georgia, serif', mono = '"JetBrains Mono", ui-monospace, Menlo, monospace';
  const lines = [];
  const wrap = (text, font, size, color, indent = 0) => {
    x.font = `${size}px ${font}`;
    const words = text.replace(/`/g, '').split(/\s+/);
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (x.measureText(t).width > W - 2 * P - indent && line) { lines.push({ t: line, font, size, color, indent }); line = w; } else line = t;
    }
    if (line) lines.push({ t: line, font, size, color, indent });
  };
  const measure = () => {
    lines.length = 0;
    wrap(fn.name, mono, 40, '#1b1a17');
    wrap(fn.summary, 'Inter, sans-serif', 22, '#6b655b');
    lines.push({ gap: 18 });
    for (const g of ['assumes', 'promises', 'limits']) {
      const its = fn.items.filter(i => i.group === g && i.text);
      if (!its.length) continue;
      wrap(g === 'assumes' ? 'ASSUMES' : g === 'promises' ? 'PROVES' : 'LIMITS', 'Inter, sans-serif', 17, g === 'promises' ? '#2f7d4f' : '#8a6a1c');
      for (const it of its) for (const part of it.text.split('\n')) { wrap((part.startsWith('• ') ? '' : '· ') + part.replace(/^• /, '· '), serif, 27, '#1b1a17', 20); }
      lines.push({ gap: 12 });
    }
  };
  x.font = '10px serif';
  measure();
  const H = P * 2 + 70 + lines.reduce((h, l) => h + (l.gap || l.size * 1.45), 0);
  cv.height = H * scale;
  x.scale(scale, scale);
  x.fillStyle = '#f6f1e7'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#d23b25'; x.fillRect(0, 0, 10, H);
  measure();
  let y = P;
  for (const l of lines) {
    if (l.gap) { y += l.gap; continue; }
    y += l.size * 1.2;
    x.font = `${l.size}px ${l.font}`; x.fillStyle = l.color;
    x.fillText(l.t, P + l.indent, y);
    y += l.size * 0.25;
  }
  x.font = '600 20px ' + serif; x.fillStyle = '#d23b25';
  x.fillText('⁁ Proofread', P, H - P / 2 - 6);
  x.font = '18px Inter, sans-serif'; x.fillStyle = '#6b655b';
  x.fillText('Rattle contracts in plain English · github.com/web3wikis/proofread', P + 150, H - P / 2 - 6);
  cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${fn.name}-proofread.png`; a.click(); });
}

// ---------- boot
async function boot() {
  try { glossary = await (await fetch('glossary.json')).json(); } catch { glossary = {}; }
  const chips = $('#chips');
  for (const ex of EXAMPLES) {
    const b = document.createElement('button');
    b.className = 'chip'; b.dataset.id = ex.id; b.textContent = ex.title;
    b.onclick = () => pickExample(ex.id);
    chips.append(b);
  }
  let t;
  $('#src').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { explain(); for (const c of document.querySelectorAll('.chip')) c.setAttribute('aria-pressed', false); $('#ex-note').textContent = ''; }, 150); });
  let td;
  for (const id of ['#before', '#after']) $(id).addEventListener('input', () => { clearTimeout(td); td = setTimeout(diff, 150); });
  $('#load-diff').onclick = () => { $('#before').value = DIFF_EXAMPLE.before; $('#after').value = DIFF_EXAMPLE.after; diff(); };
  $('#share').onclick = async () => {
    const url = location.href.split('#')[0] + '#src=' + b64e($('#src').value);
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); $('#share').textContent = 'Link copied'; } catch { $('#share').textContent = 'Link in address bar'; }
    setTimeout(() => ($('#share').textContent = 'Copy link'), 1800);
  };
  for (const a of document.querySelectorAll('[data-example]')) a.addEventListener('click', () => pickExample(a.dataset.example));
  const h = location.hash;
  if (h.startsWith('#src=')) { try { $('#src').value = b64d(h.slice(5)); explain(); } catch { pickExample('zlib', false); } }
  else if (h.startsWith('#ex=')) pickExample(h.slice(4), false);
  else pickExample('zlib', false);
  $('#before').value = DIFF_EXAMPLE.before; $('#after').value = DIFF_EXAMPLE.after; diff();
  hero();
}
boot();
