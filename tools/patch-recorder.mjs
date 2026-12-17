// Recorder: DVR or NVR, chosen per site, quoted and printed by kind.
//
//   node tools/patch-recorder.mjs <app.js in> <app.js out>
//
// 1. The recorder on the plan carries its kind (site.recorder.kind, default dvr)
//    and the devices tab shows DVR / NVR chips to switch it.
// 2. The price list has a price for each kind (DVR keeps the old nvrPrice field,
//    NVR gets recNvrPrice), and the quotation line names the kind he picked.
// 3. Wording that assumed DVR (cable tab, marker, buttons) becomes kind neutral,
//    and the storage maths is untouched: it stays driven by channels and the
//    camera count, not by a hardcoded recorder type.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-recorder.mjs <app.js in> <app.js out>');
  process.exit(2);
}

let out = fs.readFileSync(inPath, 'utf8');

const E = (s) =>
  [...s]
    .map((c) => (c.charCodeAt(0) < 128 ? c : '\\u' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')))
    .join('');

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

// 1) the recorder remembers its kind when it is placed
replaceOnce(
  'p({floorId:Ge(e),x:M,y:q})',
  'p({floorId:Ge(e),x:M,y:q,kind:(e.recorder&&e.recorder.kind)||"dvr"})',
  'placement keeps the kind',
);

// 2) DVR / NVR chips on the recorder card in the devices tab
const chips =
  'e.recorder&&(0,a.jsxs)("div",{className:"chips",role:"group","aria-label":"' +
  E('نوع الجهاز') +
  '",children:[' +
  '(0,a.jsx)(T,{compact:!0,selected:(e.recorder.kind||"dvr")!=="nvr",onClick:()=>p({...e.recorder,kind:"dvr"}),children:"DVR"}),' +
  '(0,a.jsx)(T,{compact:!0,selected:e.recorder.kind==="nvr",onClick:()=>p({...e.recorder,kind:"nvr"}),children:"NVR"})' +
  ']}),';
replaceOnce(
  '(0,a.jsx)(T,{compact:!0,variant:e.recorder?void 0:"primary",onClick:au,',
  chips + '(0,a.jsx)(T,{compact:!0,variant:e.recorder?void 0:"primary",onClick:au,',
  'kind chips',
);

// 3) the card label follows the kind
replaceOnce(
  'className:"device-label",children:"' + E('جهاز التسجيل DVR') + '"',
  'className:"device-label",children:["' + E('جهاز التسجيل') + ' ",e.recorder&&e.recorder.kind==="nvr"?"NVR":"DVR"]',
  'card label by kind',
);

// 4) the quotation line names the kind, and prices each kind separately
replaceOnce(
  'k=e.recorder?{price:t.nvrPrice}:null',
  'k=e.recorder?{price:(e.recorder.kind==="nvr"?(t.recNvrPrice||0):t.nvrPrice),kind:e.recorder.kind||"dvr"}:null',
  'recorder price by kind',
);
replaceOnce(
  'add("nvr","' + E('جهاز تسجيل DVR') + '",1,b.nvr.price,false)',
  'add("nvr",(e.recorder&&e.recorder.kind==="nvr"?"' + E('جهاز تسجيل NVR') + '":"' + E('جهاز تسجيل DVR') + '"),1,b.nvr.price,false)',
  'quote line by kind',
);

// 5) a price for each kind in the price list
replaceOnce(
  'placeholder:"3500"})]})',
  'placeholder:"3500"})]}),(0,a.jsxs)("label",{className:"field",children:[(0,a.jsx)("span",{children:"' +
    E('سعر جهاز NVR') +
    '"}),(0,a.jsx)("input",{type:"number",dir:"ltr",inputMode:"numeric",value:e.recNvrPrice||"",onChange:i=>n({recNvrPrice:r(i.target.value)}),placeholder:"4500"})]})',
  'NVR price field',
);

// 6) wording that assumed DVR becomes kind neutral
const neutral = [
  [E('حدّد مكان DVR على المخطط لحساب أطوال الكابل.'), E('حدّد مكان جهاز التسجيل على المخطط لحساب أطوال الكابل.')],
  [E('مكان DVR'), E('مكان جهاز التسجيل')],
  [E('غيّر مكان DVR'), E('غيّر مكانه')],
  [E('حط DVR على المخطط'), E('حط جهاز التسجيل على المخطط')],
  [E('شيل DVR'), E('شيل جهاز التسجيل')],
  [E('اضغط على مكان DVR في المخطط.'), E('اضغط على مكان جهاز التسجيل في المخطط.')],
  ['DVR ' + E('محطوط على '), E('جهاز التسجيل محطوط على ')],
  [E('بين DVR والكاميرا'), E('بين جهاز التسجيل والكاميرا')],
];
neutral.forEach(([from, to], i) => {
  const n = out.split(from).length - 1;
  if (n === 0) {
    console.log(`wording ${i}: not found, left as is`);
    return;
  }
  out = out.split(from).join(to);
  console.log(`wording ${i}: replaced x${n}`);
});

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
