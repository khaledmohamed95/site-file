// Room measurements: width and length editable on every room row, kept
// through a backup export/import.
//
//   node tools/patch-room-dims.mjs <app.js in> <app.js out>
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-room-dims.mjs <app.js in> <app.js out>');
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

// 1) a typed draft per room so a half-typed number is not lost, plus the commit
const HELPERS = [
  'var SFDimDraft={};',
  'function SFDimVal(M,key){',
  '  var d=SFDimDraft[M.id];if(d&&d[key]!==void 0)return d[key];',
  '  var v=M.dims?M.dims[key]:0;return v>0?String(v):""',
  '}',
  'function SFDimChange(k,X,M,key,raw){',
  '  var d=SFDimDraft[M.id]||(SFDimDraft[M.id]={});d[key]=raw;',
  '  var w=key==="w"?raw:SFDimVal(M,"w"),h=key==="h"?raw:SFDimVal(M,"h");',
  '  var nw=Number(String(w).replace(",",".")),nh=Number(String(h).replace(",","."));',
  '  var ok=String(w).trim()!==""&&String(h).trim()!==""&&Number.isFinite(nw)&&Number.isFinite(nh)&&nw>0&&nh>0;',
  '  k(X.map(function(R){return R.id!==M.id?R:Object.assign({},R,{dims:ok?{w:nw,h:nh}:void 0})}))',
  '}',
].join('');

replaceOnce('function ou({cameras:e', HELPERS + 'function ou({cameras:e', 'dims helpers');

// 2) the two fields on every room row, right after its buttons
const deleteBtn =
  '(0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>{Ie===M.id&&S(null),k(X.filter(He=>He.id!==M.id))},children:"\\u062D\\u0630\\u0641"})';
const DIMS = [
  ',(0,a.jsxs)("div",{className:"room-dims no-print",children:[',
  '  (0,a.jsxs)("label",{className:"room-dim",children:[',
  '    (0,a.jsx)("span",{children:"\\u0627\\u0644\\u0639\\u0631\\u0636 (\\u0645)"}),',
  '    (0,a.jsx)("input",{type:"number",inputMode:"decimal",dir:"ltr",step:"0.1",min:"0",value:SFDimVal(M,"w"),onChange:(ev)=>SFDimChange(k,X,M,"w",ev.target.value)})',
  '  ]}),',
  '  (0,a.jsxs)("label",{className:"room-dim",children:[',
  '    (0,a.jsx)("span",{children:"\\u0627\\u0644\\u0637\\u0648\\u0644 (\\u0645)"}),',
  '    (0,a.jsx)("input",{type:"number",inputMode:"decimal",dir:"ltr",step:"0.1",min:"0",value:SFDimVal(M,"h"),onChange:(ev)=>SFDimChange(k,X,M,"h",ev.target.value)})',
  '  ]})',
  ']})',
].join('');
replaceOnce(deleteBtn, deleteBtn + DIMS, 'room dims fields');

// 3) measurements survive a backup round trip
replaceOnce(
  'label:Me(n.label),doors:',
  'label:Me(n.label),dims:n.dims&&Number(n.dims.w)>0&&Number(n.dims.h)>0?{w:Number(n.dims.w),h:Number(n.dims.h)}:void 0,doors:',
  'import dims',
);

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
