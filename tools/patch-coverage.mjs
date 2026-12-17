// Applies the smaller-coverage-cone change to the built bundle.
//
//   node tools/patch-coverage.mjs <app.js in> <app.js out>
//
// The TypeScript sources of this app are not kept in the repo, so app.js in
// site-file-app.zip carries hand patches. This script reproduces them from a
// clean bundle:
//
// 1. The camera cone is drawn to a fixed short reach (16% of the plan width)
//    instead of running to the far corner of the room or the plan, which made
//    one wide lens cover most of an uploaded PDF plan. Direction, lens angle
//    and the clip to the room are unchanged, and the coverage percentage per
//    room is still computed from the true lens angle.
// 2. The hint under the angle readout is reworded to match what is drawn.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-coverage.mjs <app.js in> <app.js out>');
  process.exit(2);
}

let out = fs.readFileSync(inPath, 'utf8');

function checkSyntax(code, label) {
  const tmp = `${outPath}.check.js`;
  fs.writeFileSync(tmp, code);
  try {
    execFileSync('node', ['--check', tmp], { stdio: 'pipe' });
  } catch (e) {
    const msg = (e.stderr || '').toString();
    const m = /SyntaxError[^\n]*/.exec(msg);
    throw new Error(`${label}: ${m ? m[0] : 'syntax error'}`);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function replaceOnce(anchor, replacement, label) {
  const count = out.split(anchor).length - 1;
  if (count === 0) {
    console.log(`${label}: already applied`);
    return;
  }
  if (count !== 1) throw new Error(`${label}: anchor found ${count} times`);
  out = out.replace(anchor, replacement);
  console.log(`${label}: applied`);
}

// 1) the cone reaches a fixed short distance instead of the far corner
replaceOnce('return Math.max(.08,l)', 'return Math.max(.06,Math.min(l,.24))', 'cone reach');

// 2) the hint under the angle readout matches what is drawn
const escape = (s) =>
  [...s]
    .map((c) => (c.charCodeAt(0) < 128 ? c : '\\u' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')))
    .join('');

const oldHint =
  'الزاوية محسوبة من العدسة والحساس زي الكتالوج، مش شكل مرسوم. والقطاع على المخطط هو اللي بتشوفه الكاميرا، وبيقف عند حوائط الغرفة، وبيلف مع اتجاهها.';
const newHint =
  'الزاوية محسوبة من العدسة والحساس زي الكتالوج، مش شكل مرسوم. والقطاع على المخطط بيوريك اتجاه الكاميرا وزاوية عدستها، وطوله ثابت على المخطط عشان الرسم يبان تحته، ونسبة التغطية محسوبة على الزاوية الحقيقية.';

const oldEscaped = escape(oldHint);
const newEscaped = escape(newHint);
const lower = out.toLowerCase();
const hintAt = lower.indexOf(oldEscaped.toLowerCase());
if (hintAt !== -1) {
  out = out.slice(0, hintAt) + newEscaped + out.slice(hintAt + oldEscaped.length);
  console.log('hint text: replaced');
} else if (lower.includes(newEscaped.toLowerCase())) {
  console.log('hint text: already applied');
} else {
  console.log('hint text: not found (reworded upstream), left as is');
}

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
