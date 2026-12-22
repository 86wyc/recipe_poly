#!/usr/bin/env node
// Render docs/diagrams/*.mmd: mmdc -> PDF (master), then pdftoppm -> PNG at 300 dpi.
// If pdftoppm is missing, falls back to mmdc's own PNG export (2400px, white bg).
// Output: docs/diagrams/out/ (gitignored — regenerate with `npm run diagrams`).
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'docs/diagrams';
const OUT = join(SRC, 'out');
const CFG = join(SRC, 'mermaid-config.json');

mkdirSync(OUT, { recursive: true });
const hasPdftoppm = spawnSync('pdftoppm', ['-v'], { stdio: 'ignore' }).status === 0;
if (!hasPdftoppm) console.warn('WARNING: pdftoppm not found — falling back to mmdc PNG export');

const files = readdirSync(SRC).filter((f) => f.endsWith('.mmd')).sort();
if (files.length === 0) { console.error('no .mmd files in', SRC); process.exit(1); }

for (const f of files) {
  const base = f.replace(/\.mmd$/, '');
  const inFile = join(SRC, f);
  const pdf = join(OUT, `${base}.pdf`);
  const png = join(OUT, `${base}.png`);
  console.log(`mmdc ${f} -> ${pdf}`);
  execFileSync('mmdc', ['-i', inFile, '-o', pdf, '-c', CFG, '-b', 'white'], { stdio: 'inherit' });
  if (hasPdftoppm) {
    console.log(`pdftoppm ${pdf} -> ${png}`);
    execFileSync('pdftoppm', ['-png', '-r', '300', '-singlefile', pdf, join(OUT, base)], { stdio: 'inherit' });
  } else {
    execFileSync('mmdc', ['-i', inFile, '-o', png, '-c', CFG, '-b', 'white', '-w', '2400', '-s', '3'], { stdio: 'inherit' });
  }
}
console.log('done:', files.length, 'diagrams ->', OUT);
