// Camera reach: the cone reaches the room it is drawn in, instead of a fixed
// 24% of the plan width.
//
//   node tools/patch-reach.mjs <app.js in> <app.js out>
//
// The reach helper measures the distance from the camera to the room's farthest
// corner and used to throw it away, clamping the result to 24% of the plan
// width. In a 4.2 x 4.2 room that stopped the cone around 2.6 m, so it never
// reached the far wall or the door, even though the sector is already clipped
// to the room's walls. It now returns that measured distance (with the same
// 6% floor). Lens angles, clipping, drawing and controls are untouched.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-reach.mjs <app.js in> <app.js out>');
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

const anchor = 'return Math.max(.06,Math.min(l,.24))';
const count = out.split(anchor).length - 1;
if (count === 0) {
  console.log('reach follows the room: already applied');
} else if (count !== 1) {
  throw new Error(`reach follows the room: anchor found ${count} times`);
} else {
  out = out.replace(anchor, 'return Math.max(.06,l)');
  console.log('reach follows the room: applied');
}

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
