// Delete key on a computer removes whatever the pointer is on in the plan:
// a camera marker, a door, a room, or a room corner. The per-item delete
// buttons stay as they are.
//
//   node tools/patch-keys.mjs <app.js in> <app.js out>
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-keys.mjs <app.js in> <app.js out>');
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

// 1) one document-level key listener; the site screen registers what it deletes
const MODULE = [
  'var SFPtr={x:-1,y:-1},SFCmd=null,SFKeyBound=!1;',
  'function SFInPoly(P,x,y){let c=!1;for(let i=0,j=P.length-1;i<P.length;j=i++){let a=P[i],b=P[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)c=!c}return c}',
  'function SFBindKeys(){',
  '  if(SFKeyBound)return;SFKeyBound=!0;',
  '  window.addEventListener("pointermove",e=>{SFPtr.x=e.clientX;SFPtr.y=e.clientY},{passive:!0});',
  '  document.addEventListener("keydown",e=>{',
  '    if(e.key!=="Delete"&&e.key!=="Backspace")return;',
  '    if(e.metaKey||e.ctrlKey||e.altKey)return;',
  '    let t=e.target;',
  '    if(t&&(t.tagName==="INPUT"||t.tagName==="TEXTAREA"||t.tagName==="SELECT"||t.isContentEditable))return;',
  '    try{if(SFCmd&&SFCmd(e))e.preventDefault()}catch(x){}',
  '  })',
  '}',
  'SFBindKeys();',
].join('');

replaceOnce('function ou({cameras:e', MODULE + 'function ou({cameras:e', 'key listener');

// 2) the plan marks what is what, so the key can tell them apart
replaceOnce(
  'className:`marker${L?" is-selected":""}${i?" is-static":""}`,style:',
  'className:`marker${L?" is-selected":""}${i?" is-static":""}`,"data-sfcam":S.id,style:',
  'camera tag',
);
replaceOnce(
  'className:`room-handle${_===z?" is-selected":""}`,style:',
  'className:`room-handle${_===z?" is-selected":""}`,"data-sfroom":c.id,"data-sfcorner":z,style:',
  'corner tag',
);
replaceOnce(
  'className:"door-grip",style:',
  'className:"door-grip","data-sfroom":Rm.id,"data-sfdoor":i,style:',
  'door tag',
);

// 3) the site screen decides what the key deletes, from the live state
const CMD = [
  'SFCmd=()=>{',
  '  let layer=document.querySelector(".plan-layer");if(!layer)return!1;',
  '  let el=document.elementFromPoint(SFPtr.x,SFPtr.y),hit=el&&el.closest?el.closest("[data-sfdoor],[data-sfcam],[data-sfcorner]"):null;',
  '  let r=layer.getBoundingClientRect(),pt=null;',
  '  if(r.width&&r.height){let x=(SFPtr.x-r.left)/r.width,y=(SFPtr.y-r.top)/r.height;if(x>=0&&x<=1&&y>=0&&y<=1)pt={x:x,y:y}}',
  '  if(hit&&hit.hasAttribute("data-sfdoor")){',
  '    let rid=hit.getAttribute("data-sfroom"),di=Number(hit.getAttribute("data-sfdoor"));',
  '    k(X.map(R=>R.id!==rid?R:{...R,doors:(R.doors||[]).filter((D,j)=>j!==di)}));return!0',
  '  }',
  '  if(hit&&hit.hasAttribute("data-sfcam")){',
  '    let id=hit.getAttribute("data-sfcam");',
  '    s(id);A===id&&J(null);return!0',
  '  }',
  '  if(hit&&hit.hasAttribute("data-sfcorner")){',
  '    let rid=hit.getAttribute("data-sfroom"),ci=Number(hit.getAttribute("data-sfcorner")),rm=X.find(R=>R.id===rid);',
  '    if(!rm||rm.points.length<=3)return!1;',
  '    k(X.map(R=>R.id!==rid?R:{...R,points:R.points.filter((P,j)=>j!==ci)}));L(null);return!0',
  '  }',
  '  if(pt){',
  '    let found=null;X.forEach(R=>{if(SFInPoly(R.points,pt.x,pt.y))found=R});',
  '    if(found){k(X.filter(R=>R.id!==found.id));Ie===found.id&&S(null);return!0}',
  '  }',
  '  if(z!==null&&Ie){',
  '    let rm=X.find(R=>R.id===Ie);',
  '    if(rm&&rm.points.length>3){k(X.map(R=>R.id!==Ie?R:{...R,points:R.points.filter((P,j)=>j!==z)}));L(null);return!0}',
  '  }',
  '  if(A){s(A);J(null);return!0}',
  '  return!1};',
].join('');

replaceOnce('return(0,a.jsxs)(a.Fragment,{children:[(0,a.jsx)(Do,{title:e.name,', CMD + 'return(0,a.jsxs)(a.Fragment,{children:[(0,a.jsx)(Do,{title:e.name,', 'delete command');

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
