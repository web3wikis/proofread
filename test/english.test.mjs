import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainClause, explainSource } from '../src/index.js';
import { diffSources } from '../src/diff.js';

const one = (kind, text) => explainClause(kind, text).map(i => i.text).join(' | ');

test('result equality reads as a return value', () => {
  assert.equal(one('ensures', 'result ≡ twin.decode stream.now'), 'It returns the reference `decode` of `stream`.');
});

test('old and new values', () => {
  assert.equal(one('ensures', 'self.new ≡ self.old ++ [ value ]'), '`self` ends up as it was, with [`value`] added at the end.');
  assert.equal(one('ensures', 'self.new.cx ≡ self.old.cx'), '`self.cx` is left unchanged.');
});

test('bounds and lengths', () => {
  assert.equal(one('requires', 'index < length self.now'), '`index` is less than the length of `self`.');
});

test('conjunctions split into separate statements', () => {
  const items = explainClause('ensures', '(n ≤ length out.new) × (twin.decode s.now ≡ Some (take n out.new))');
  assert.equal(items.length, 2);
  assert.match(items[1].text, /gives back the first `n` items of `out` after the call/);
});

test('case analysis splits into one statement per case', () => {
  const items = explainClause('ensures', 'elim result [ | Ok n ↦ n ≤ length out.new | Err Error.Invalid ↦ twin.decode stream.now ≡ None ]');
  assert.equal(items.length, 2);
  assert.match(items[0].text, /^When the result is `Ok n`/);
});

test('never panics and always finishes', () => {
  assert.equal(one('panics_only_if', '⊥'), 'It never panics.');
  assert.equal(one('total_if', '⊤'), 'It always finishes.');
});

test('unreadable text degrades to the raw clause', () => {
  const [it] = explainClause('ensures', 'a ≡ ( b');
  assert.equal(it.text, null);
  assert.equal(it.code, 'a ≡ ( b');
});

test('crate marks give the total badge', () => {
  const [f] = explainSource('#![total]\npub fn max(x: u8, y: u8) -> u8\n    ensures { result ≡ specs.larger x y }\n{ if x < y { y } else { x } }');
  assert.equal(f.name, 'max');
  assert.equal(f.items[0].text, 'It returns the larger of `x` and `y`.');
  assert.ok(f.badges.some(b => b.id === 'total'));
});

test('diff flags a weaker contract', () => {
  const a = 'pub fn f(x: u8) -> u8\n  requires { x < 10 }\n  ensures { result ≡ x }\n{ x }';
  const b = 'pub fn f(x: u8) -> u8\n  requires { x < 5 }\n{ x }';
  const [c] = diffSources(a, b);
  assert.equal(c.weakens, true);
  assert.deepEqual(c.notes.map(n => n.change).sort(), ['dropped-assumption', 'dropped-promise', 'new-assumption']);
});

test('diff calls a stronger contract stronger', () => {
  const a = 'pub fn f(x: u8) -> u8\n  ensures { result ≤ 10 }\n{ x }';
  const b = 'pub fn f(x: u8) -> u8\n  ensures { result ≤ 10 }\n  ensures { result ≡ x }\n{ x }';
  const [c] = diffSources(a, b);
  assert.equal(c.weakens, false);
});
