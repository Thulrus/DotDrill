// Writes the printable targets to public/targets as SVG and, when Inkscape is installed, PDF.
// Run: npm run targets
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { TARGETS } from '../src/targets';
import { printableSvg } from '../src/targets/svg';

const out = 'public/targets';
mkdirSync(out, { recursive: true });
let inkscape = true;
for (const t of TARGETS) {
  const svg = `${out}/${t.id}.svg`;
  writeFileSync(svg, printableSvg(t));
  console.log('wrote', svg);
  if (!inkscape) continue;
  try {
    execFileSync('inkscape', [svg, '--export-type=pdf', `--export-filename=${out}/${t.id}.pdf`, '--export-text-to-path'], { stdio: 'ignore' });
    console.log('wrote', `${out}/${t.id}.pdf`);
  } catch {
    inkscape = false;
    console.log('Inkscape not found: skipping PDFs');
  }
}
