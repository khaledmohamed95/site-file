// Applies the coverage-fade change to the built bundle.
//
//   node tools/patch-coverage.mjs <app.js in> <app.js out>
//
// The TypeScript sources of this app are not kept in the repo, so app.js in
// site-file-app.zip carries one hand patch. This script reproduces it from a
// clean bundle: the camera's field-of-view sector is painted with a radial
// gradient that fades from the camera outward, instead of one flat wash that
// covered a whole PDF plan. The wedge angle, its clipping to the room and the
// coverage percentage are untouched, and the dashed outline still shows the
// exact footprint, so the drawing stays honest about what the camera sees.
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
    console.log(`${label}: already applied, nothing to do`);
    return;
  }
  if (count !== 1) throw new Error(`${label}: anchor found ${count} times`);
  out = out.replace(anchor, replacement);
  console.log(`${label}: applied`);
}

// 1) the sector builder also reports the radius it drew to
replaceOnce(
  'return{id:e.id,label:e.label,dir:e.dir,hfov:i,vfov:l,path:c,points:f}',
  'return{id:e.id,label:e.label,dir:e.dir,hfov:i,vfov:l,path:c,points:f,r:u}',
  'sector radius',
);

// 2) one radial gradient per camera, plus a stronger one for the selected camera.
//    The gradient radius is 60% of the drawn sector, so the wash has faded to
//    almost nothing well before the sector's outer edge.
const stop = (offset, opacity) =>
  `(0,Y.jsx)("stop",{offset:"${offset}",stopColor:"#2d5f54",stopOpacity:"${opacity}"})`;
const grad = (idSuffix, stops) =>
  `e.map(S=>{let C=Gf(S,s!=null?s:[],Ie),F=C.points[0],R=Math.max(C.r*1e3*.6,1);return(0,Y.jsxs)("radialGradient",{id:\`fov-fade-${idSuffix}\${S.id}\`,gradientUnits:"userSpaceOnUse",cx:F.x*1e3,cy:F.y*Ie*1e3,r:R,children:[${stops}]},\`fov-fade-${idSuffix}\${S.id}\`)})`;

replaceOnce(
  '("defs",{children:(s!=null?s:[]).map(S=>(0,Y.jsx)("clipPath",{id:`room-clip-${S.id}`,children:(0,Y.jsx)("polygon",{points:S.points.map(z=>`${z.x*1e3},${z.y*1e3}`).join(" ")})},`clip-${S.id}`))})',
  '("defs",{children:[(s!=null?s:[]).map(S=>(0,Y.jsx)("clipPath",{id:`room-clip-${S.id}`,children:(0,Y.jsx)("polygon",{points:S.points.map(z=>`${z.x*1e3},${z.y*1e3}`).join(" ")})},`clip-${S.id}`)),' +
    grad('', `${stop('0', '.14')},${stop('.5', '.05')},${stop('1', '.012')}`) +
    ',' +
    grad('on-', `${stop('0', '.2')},${stop('.5', '.07')},${stop('1', '.015')}`) +
    ']})',
  'sector gradients',
);

// 3) the sector is painted with that gradient
replaceOnce(
  'H=(0,Y.jsx)("path",{className:`fov-cone${S.id===n?" is-selected":""}`,d:z.path,vectorEffect:"non-scaling-stroke"},`cone-${S.id}`)',
  'H=(0,Y.jsx)("path",{className:`fov-cone${S.id===n?" is-selected":""}`,d:z.path,style:{fill:`url(#fov-fade-${S.id===n?"on-":""}${S.id})`},vectorEffect:"non-scaling-stroke"},`cone-${S.id}`)',
  'sector fill',
);

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
