// Quotation: cameras are priced lines and every line carries an editable quantity.
//
//   node tools/patch-quote.mjs <app.js in> <app.js out>
//
// 1. A camera on the plan that matches a device in the price list becomes its
//    own line with quantity and price (matching is now more forgiving: device
//    picked on the camera first, then the type and megapixels in the name, then
//    either one alone).
// 2. A camera with no price is never dropped: it gets its own line in the table,
//    marked "بدون سعر" with a zero total, so it cannot be missed.
// 3. Every line has an editable quantity beside its price; the line total and
//    the grand total follow it. Quantities are stored per site (site.quote.qty)
//    so two sites can quote the same item in different amounts.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-quote.mjs <app.js in> <app.js out>');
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

const A = (s) =>
  [...s]
    .map((c) => (c.charCodeAt(0) < 128 ? c : '\\u' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')))
    .join('');

// 1) a camera matches a price-list device by the device picked on the camera,
//    or by a device whose name carries both its type and its megapixels
const oldMatch =
  'function Qg(e,t){var i;if(t.deviceId){let l=e.devices.find(s=>s.id===t.deviceId);if(l)return l}let n=String((i=t.mp)!=null?i:4),r=Xt(t.type),o=e.devices.find(l=>l.name.includes(r)&&l.name.includes(n));return o!=null?o:null}';
const newMatch = oldMatch;
replaceOnce(oldMatch, newMatch, 'camera matching');

// 2) the quote rows with quantity overrides
const quoteFn = [
  'function SFQuote(e,t){',
  '  var b=hf(e,t),q=(e&&e.quote&&e.quote.qty)||{},rows=[];',
  '  function add(key,label,qty,unit,noPrice){',
  '    var o=q[key],n=(typeof o==="number"&&isFinite(o)&&o>=0)?o:qty;',
  '    rows.push({key:key,label:label,qty:n,unit:unit,total:Math.round(n*unit),noPrice:!!noPrice})',
  '  }',
  '  b.lines.forEach(function(l){add(l.key,l.label,l.qty,l.unit,!(l.unit>0))});',
  '  var g={},ord=[];',
  '  gt(e).forEach(function(E){',
  '    var c=E.camera;if(Qg(t,c))return;',
  '    var k=Xt(c.type)+" "+(c.mp||4);',
  '    if(!g[k]){g[k]={key:"nocam-"+k,n:0,label:"' + A('كاميرا') + ' "+k};ord.push(k)}',
  '    g[k].n+=1',
  '  });',
  '  ord.forEach(function(k){add(g[k].key,g[k].label,g[k].n,0,true)});',
  '  b.extras.forEach(function(l){add(l.key,l.label,l.qty,l.unit,!(l.unit>0))});',
  '  if(b.nvr)add("nvr","' + A('جهاز تسجيل DVR') + '",1,b.nvr.price,false);',
  '  if(b.drive)add("drive","' + A('هارد') + ' "+b.drive.tb+" ' + A('تيرا') + '",b.drive.count,b.drive.unit,false);',
  '  if(b.cable)add("cable","' + A('كابل (متر)') + '",b.cable.metres,b.cable.unit,false);',
  '  add("labour","' + A('تركيب كاميرا') + '",b.labour.count,b.labour.unit,false);',
  '  var total=rows.reduce(function(a,r){return a+r.total},0);',
  '  return {rows:rows,total:total,unpriced:b.unpriced,unpricedDrive:b.unpricedDrive,nvr:b.nvr,drive:b.drive,cable:b.cable,labour:b.labour}',
  '}',
].join('');

replaceOnce('function A0({site:e,prices:t}){', quoteFn + 'function A0({site:e,prices:t,onQuote:oq}){', 'quote rows');

// 3) the document reads the new rows
replaceOnce('let n=hf(e,t),r=Ct(e),o=gt(e).length,i=(s,u,d,h,f)=>', 'let n=SFQuote(e,t),r=Ct(e),o=gt(e).length,i=(s)=>', 'document source');

const oldRow = `(0,a.jsxs)("tr",{children:[(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0635\\u0646\\u0641",children:u}),(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0643\\u0645\\u064A\\u0629",children:(0,a.jsx)("bdi",{children:d})}),(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0633\\u0639\\u0631",children:(0,a.jsx)("bdi",{children:pl(h)})}),(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0625\\u062C\\u0645\\u0627\\u0644\\u064A",children:(0,a.jsx)("bdi",{children:pl(f)})})]},s)`;
const newRow =
  '(0,a.jsxs)("tr",{className:s.noPrice?"quote-row-missing":void 0,children:[' +
  '(0,a.jsx)("td",{"data-label":"' + A('الصنف') + '",children:s.label}),' +
  '(0,a.jsx)("td",{"data-label":"' + A('الكمية') + '",children:(0,a.jsx)("input",{className:"qty-input",type:"text",inputMode:"decimal",autoComplete:"off",dir:"ltr",value:String(s.qty),onChange:ev=>{let v=Number(String(ev.target.value).replace(",","."));oq&&oq({...(e.quote||{}),qty:{...((e.quote&&e.quote.qty)||{}),[s.key]:Number.isFinite(v)&&v>=0?v:0}})}})}),' +
  '(0,a.jsx)("td",{"data-label":"' + A('السعر') + '",children:(0,a.jsx)("bdi",{children:s.noPrice?"' + A('بدون سعر') + '":pl(s.unit)})}),' +
  '(0,a.jsx)("td",{"data-label":"' + A('الإجمالي') + '",children:(0,a.jsx)("bdi",{children:pl(s.total)})})' +
  ']},s.key)';
replaceOnce(oldRow, newRow, 'row with quantity field');

// 4) the body lists every row, priced or not
const oldBody =
  '(0,a.jsxs)("tbody",{children:[n.lines.map(s=>i(s.key,s.label,String(s.qty),s.unit,s.total)),n.extras.map(s=>i(s.key,s.label,String(s.qty),s.unit,s.total)),n.nvr&&i("nvr","\\u062C\\u0647\\u0627\\u0632 \\u062A\\u0633\\u062C\\u064A\\u0644 DVR","1",n.nvr.price,n.nvr.price),n.drive&&i("drive",`\\u0647\\u0627\\u0631\\u062F ${n.drive.tb} \\u062A\\u064A\\u0631\\u0627`,String(n.drive.count),n.drive.unit,n.drive.total),n.cable&&i("cable",`\\u0643\\u0627\\u0628\\u0644 ${n.cable.metres} \\u0645\\u062A\\u0631`,`${n.cable.metres} \\u0645\\u062A\\u0631`,n.cable.unit,n.cable.total),i("labour",`\\u062A\\u0631\\u0643\\u064A\\u0628 ${n.labour.count} \\u0643\\u0627\\u0645\\u064A\\u0631\\u0627`,`${n.labour.count}`,n.labour.unit,n.labour.total)]})';
replaceOnce(oldBody, '(0,a.jsx)("tbody",{children:n.rows.map(s=>i(s))})', 'quote table body');

// 5) the note now points at the lines in the table instead of a silent exclusion
const oldNote =
  '["\\u0641\\u064A\\u0647 ",(0,a.jsx)("bdi",{children:n.unpriced})," \\u0643\\u0627\\u0645\\u064A\\u0631\\u0627 \\u0645\\u0646 \\u063A\\u064A\\u0631 \\u0633\\u0639\\u0631 \\u0641\\u064A \\u0642\\u0627\\u0626\\u0645\\u062A\\u0643\\u060C \\u0641\\u0645\\u0634 \\u062F\\u0627\\u062E\\u0644\\u0629 \\u0641\\u064A \\u0627\\u0644\\u0625\\u062C\\u0645\\u0627\\u0644\\u064A. \\u0627\\u062E\\u062A\\u0627\\u0631 \\u062C\\u0647\\u0627\\u0632\\u0647\\u0627 \\u0645\\u0646 \\u062A\\u0628\\u0648\\u064A\\u0628 \\u0627\\u0644\\u0623\\u062C\\u0647\\u0632\\u0629\\u060C \\u0623\\u0648 \\u0636\\u064A\\u0641 \\u0633\\u0639\\u0631\\u0647\\u0627 \\u0641\\u064A \\u0627\\u0644\\u0642\\u0627\\u064A\\u0645\\u0629 \\u062A\\u062D\\u062A."]';
const newNote =
  '["' + A('في السطور المكتوب عليها «بدون سعر» كاميرا لسه ملهاش سعر في القائمة، فهي داخلة الجدول بكمية وصفر جنيه. حط سعرها في قائمة الأسعار (أجهزة) بنفس النوع والميجابكسل، أو اختار جهازها من تبويب الأجهزة، وهتنزل بسعرها في الإجمالي.') + '"]';
replaceOnce(oldNote, newNote, 'unpriced note');

// 6) wire the setter through the site editor
replaceOnce('prices:F,onPrices:K}){', 'prices:F,onPrices:K,onQuote:oq}){', 'editor prop');
replaceOnce('onCable:w=>m(y.id,P=>({...P,cable:w})),', 'onCable:w=>m(y.id,P=>({...P,cable:w})),onQuote:w=>m(y.id,P=>({...P,quote:w})),', 'quote setter');
replaceOnce('(0,a.jsx)(A0,{site:e,prices:F})', '(0,a.jsx)(A0,{site:e,prices:F,onQuote:oq})', 'quote render');

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
