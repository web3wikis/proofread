// Copies the library into docs/ for GitHub Pages, and (optionally) rebuilds the
// bundled glossary from a Rattle checkout: node tools/build-site.mjs [path/to/rattle]
import { readFileSync, writeFileSync, readdirSync, statSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { indexSpecs } from '../src/index.js';

mkdirSync('docs/lib', { recursive: true });
for (const f of readdirSync('src')) if (f.endsWith('.js')) copyFileSync(join('src', f), join('docs/lib', f));

const rattle = process.argv[2];
if (rattle) {
  const files = [];
  (function walk(p) {
    for (const e of readdirSync(p)) {
      const q = join(p, e);
      if (statSync(q).isDirectory()) walk(q);
      else if (q.endsWith('.antt') && q.includes('/specs/')) files.push({ text: readFileSync(q, 'utf8') });
    }
  })(join(rattle, 'rattle', 'library'));
  const g = indexSpecs(files);
  for (const k of Object.keys(g)) if (g[k].length > 280) g[k] = g[k].slice(0, 277) + '…';
  writeFileSync('docs/glossary.json', JSON.stringify(g));
  console.log('glossary terms:', Object.keys(g).length);
}
console.log('site ready in docs/');
