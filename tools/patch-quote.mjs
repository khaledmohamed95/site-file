// Quotation: cameras are priced lines, unpriced ones stay visible with a picker,
// and every line carries an editable quantity.
//
//   node tools/patch-quote.mjs <app.js in> <app.js out>
//
// 1. A camera is matched to a price-list device on the strongest signal
//    available: the device attached to this model on this site, then the device
//    picked on the camera, then a name carrying type and megapixels, then type
//    only, then megapixels only. Two equally good candidates are never decided
//    silently: the line stays unpriced and offers a chooser.
// 2. An unpriced camera gets its own line marked "بدون سعر" with a small picker
//    of the price list, so it can be attached in one tap and remembered for the
//    rest of the site and for every camera of the same model.
// 3. A price-list device that no camera uses is called out under the total, so a
//    price he typed cannot disappear without explanation.
// 4. Every line has an editable quantity beside its price; line total and grand
//    total follow it. Quantities are stored per site (site.quote.qty).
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

// ---- the quote model -------------------------------------------------------
const quoteFn = [
  'function SFModelKey(c){return Xt(c.type)+"|"+(c.mp||4)}',
  'function SFMatch(site,prices,c){',
  '  var ds=prices.devices||[],map=(site&&site.quote&&site.quote.map)||{},mk=SFModelKey(c),i,tp=c.type||"";',
  '  if(map[mk]){for(i=0;i<ds.length;i+=1)if(ds[i].id===map[mk])return {device:ds[i],key:mk}}',
  '  if(c.deviceId){for(i=0;i<ds.length;i+=1)if(ds[i].id===c.deviceId)return {device:ds[i],key:mk}}',
  '  var m=ds.filter(function(x){return x.type&&x.type===tp&&x.type!=="any"});',
  '  if(m.length===1)return {device:m[0],key:mk};',
  '  if(m.length>1)return {ambiguous:m,key:mk};',
  '  var g=ds.filter(function(x){return x.type==="any"});',
  '  if(g.length===1)return {device:g[0],key:mk};',
  '  if(g.length>1)return {ambiguous:g,key:mk};',
  '  return {key:mk,missing:Xt(c.type)}',
  '}',
  'function SFQuote(e,t){',
  '  var b=hf(e,t),q=(e&&e.quote&&e.quote.qty)||{},rows=[],used={},groups={},ord=[];',
  '  function add(key,label,qty,unit,noPrice,modelKey,amb,miss){',
  '    var o=q[key],n=(typeof o==="number"&&isFinite(o)&&o>=0)?o:qty;',
  '    rows.push({key:key,label:label,qty:n,unit:unit,total:Math.round(n*unit),noPrice:!!noPrice,modelKey:modelKey||"",amb:!!amb,missing:miss||""})',
  '  }',
  '  gt(e).forEach(function(E){',
  '    var c=E.camera,m=SFMatch(e,t,c);',
  '    if(m.device){used[m.device.id]=1;var k="dev-"+m.device.id;',
  '      if(groups[k]){groups[k].n+=1;if(m.amb)groups[k].amb=1}else{groups[k]={key:k,label:m.device.name,n:1,unit:m.device.price,amb:m.amb?1:0,mk:m.key};ord.push(k)}',
  '      return}',
  '    var gk="nc-"+m.key;',
  '    if(groups[gk]){groups[gk].n+=1}else{groups[gk]={key:gk,miss:m.missing||"",label:"' + A('كاميرا') + ' "+Xt(c.type)+" "+(c.mp||4),n:1,unit:0,amb:m.ambiguous?1:0,mk:m.key};ord.push(gk)}',
  '  });',
  '  ord.forEach(function(k){var g=groups[k];add(g.key,g.label,g.n,g.unit,!(g.unit>0),g.mk,g.amb,g.miss)});',
  '  b.extras.forEach(function(l){add(l.key,l.label,l.qty,l.unit,!(l.unit>0))});',
  '  if(b.nvr)add("nvr","' + A('جهاز تسجيل DVR') + '",1,b.nvr.price,false);',
  '  if(b.drive)add("drive","' + A('هارد') + ' "+b.drive.tb+" ' + A('تيرا') + '",b.drive.count,b.drive.unit,false);',
  '  if(b.cable)add("cable","' + A('كابل (متر)') + '",b.cable.metres,b.cable.unit,false);',
  '  add("labour","' + A('تركيب كاميرا') + '",b.labour.count,b.labour.unit,false);',
  '  var total=rows.reduce(function(a,r){return a+r.total},0);',
  '  var unused=(t.devices||[]).filter(function(d){return !used[d.id]&&d.type});',
  '  var untyped=(t.devices||[]).filter(function(d){return !d.type});',
  '  return {rows:rows,total:total,unused:unused,untyped:untyped,unpriced:rows.filter(function(r){return r.noPrice}).length,unpricedDrive:b.unpricedDrive,nvr:b.nvr,drive:b.drive,cable:b.cable,labour:b.labour}',
  '}',
].join('');

replaceOnce('function A0({site:e,prices:t}){', quoteFn + 'function A0({site:e,prices:t,onQuote:oq}){', 'quote rows');

// ---- the document ---------------------------------------------------------
replaceOnce('let n=hf(e,t),r=Ct(e),o=gt(e).length,i=(s,u,d,h,f)=>', 'let n=SFQuote(e,t),r=Ct(e),o=gt(e).length,i=(s)=>', 'document source');

const oldRow = `(0,a.jsxs)("tr",{children:[(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0635\\u0646\\u0641",children:u}),(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0643\\u0645\\u064A\\u0629",children:(0,a.jsx)("bdi",{children:d})}),(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0633\\u0639\\u0631",children:(0,a.jsx)("bdi",{children:pl(h)})}),(0,a.jsx)("td",{"data-label":"\\u0627\\u0644\\u0625\\u062C\\u0645\\u0627\\u0644\\u064A",children:(0,a.jsx)("bdi",{children:pl(f)})})]},s)`;

const picker =
  '(0,a.jsxs)("div",{className:"price-pick",children:[' +
  '(0,a.jsx)("bdi",{className:"price-pick-flag",children:"' + A('بدون سعر') + '"}),' +
  '(0,a.jsx)("select",{className:"device-pick",value:(e.quote&&e.quote.map&&e.quote.map[s.modelKey])||"",onChange:ev=>{let id=ev.target.value;oq&&oq({...(e.quote||{}),map:{...((e.quote&&e.quote.map)||{}),[s.modelKey]:id}})},children:[' +
  '(0,a.jsx)("option",{value:"",children:"' + A('اربطه بسطر سعر') + '"}),' +
  '(t.devices||[]).map(d=>(0,a.jsx)("option",{value:d.id,children:d.name+" \\xB7 "+pl(d.price)},d.id))]})]})';

const newRow =
  '(0,a.jsxs)("tr",{className:s.noPrice?"quote-row-missing":void 0,children:[' +
  '(0,a.jsx)("td",{"data-label":"' + A('الصنف') + '",children:s.label}),' +
  '(0,a.jsx)("td",{"data-label":"' + A('الكمية') + '",children:(0,a.jsx)("input",{className:"qty-input",type:"text",inputMode:"decimal",autoComplete:"off",dir:"ltr",value:String(s.qty),onChange:ev=>{let v=Number(String(ev.target.value).replace(",","."));oq&&oq({...(e.quote||{}),qty:{...((e.quote&&e.quote.qty)||{}),[s.key]:Number.isFinite(v)&&v>=0?v:0}})}})}),' +
  '(0,a.jsx)("td",{"data-label":"' + A('السعر') + '",children:s.noPrice?' + picker + ':(0,a.jsx)("bdi",{children:pl(s.unit)})}),' +
  '(0,a.jsx)("td",{"data-label":"' + A('الإجمالي') + '",children:(0,a.jsx)("bdi",{children:pl(s.total)})})' +
  ']},s.key)';
replaceOnce(oldRow, newRow, 'row with quantity field and picker');

const oldBody =
  '(0,a.jsxs)("tbody",{children:[n.lines.map(s=>i(s.key,s.label,String(s.qty),s.unit,s.total)),n.extras.map(s=>i(s.key,s.label,String(s.qty),s.unit,s.total)),n.nvr&&i("nvr","\\u062C\\u0647\\u0627\\u0632 \\u062A\\u0633\\u062C\\u064A\\u0644 DVR","1",n.nvr.price,n.nvr.price),n.drive&&i("drive",`\\u0647\\u0627\\u0631\\u062F ${n.drive.tb} \\u062A\\u064A\\u0631\\u0627`,String(n.drive.count),n.drive.unit,n.drive.total),n.cable&&i("cable",`\\u0643\\u0627\\u0628\\u0644 ${n.cable.metres} \\u0645\\u062A\\u0631`,`${n.cable.metres} \\u0645\\u062A\\u0631`,n.cable.unit,n.cable.total),i("labour",`\\u062A\\u0631\\u0643\\u064A\\u0628 ${n.labour.count} \\u0643\\u0627\\u0645\\u064A\\u0631\\u0627`,`${n.labour.count}`,n.labour.unit,n.labour.total)]})';
replaceOnce(oldBody, '(0,a.jsx)("tbody",{children:n.rows.map(s=>i(s))})', 'quote table body');

// ---- the notes ------------------------------------------------------------
const oldNote =
  '["\\u0641\\u064A\\u0647 ",(0,a.jsx)("bdi",{children:n.unpriced})," \\u0643\\u0627\\u0645\\u064A\\u0631\\u0627 \\u0645\\u0646 \\u063A\\u064A\\u0631 \\u0633\\u0639\\u0631 \\u0641\\u064A \\u0642\\u0627\\u0626\\u0645\\u062A\\u0643\\u060C \\u0641\\u0645\\u0634 \\u062F\\u0627\\u062E\\u0644\\u0629 \\u0641\\u064A \\u0627\\u0644\\u0625\\u062C\\u0645\\u0627\\u0644\\u064A. \\u0627\\u062E\\u062A\\u0627\\u0631 \\u062C\\u0647\\u0627\\u0632\\u0647\\u0627 \\u0645\\u0646 \\u062A\\u0628\\u0648\\u064A\\u0628 \\u0627\\u0644\\u0623\\u062C\\u0647\\u0632\\u0629\\u060C \\u0623\\u0648 \\u0636\\u064A\\u0641 \\u0633\\u0639\\u0631\\u0647\\u0627 \\u0641\\u064A \\u0627\\u0644\\u0642\\u0627\\u064A\\u0645\\u0629 \\u062A\\u062D\\u062A."]';
const newNote =
  '["' + A('السطور المكتوب عليها «بدون سعر» كاميرات لسه مش مربوطة بسطر سعر. اختار سطر السعر من نفس السطر في الجدول، وهيتحفظ لكل كاميرا من نفس الموديل في الموقع ده.') + '"]';
replaceOnce(oldNote, newNote, 'unpriced note');

// a price line nothing uses is called out instead of vanishing
const oldFoot =
  '(0,a.jsxs)("p",{className:"doc-foot",children:["\\u0639\\u0631\\u0636 \\u0627\\u0644\\u0633\\u0639\\u0631 \\u0635\\u0627\\u0644\\u062D ",t.validDays," \\u064A\\u0648\\u0645 \\u0645\\u0646 \\u062A\\u0627\\u0631\\u064A\\u062E\\u0647."]})';
const unusedNote =
  'n.unused.length>0&&(0,a.jsxs)("p",{className:"doc-note",children:["' + A('فيه سطور سعر في القائمة مش مربوطة بأي كاميرا على المخطط، فمش داخلة الإجمالي: ') + '",(0,a.jsx)("bdi",{children:n.unused.map(d=>d.name).join(" \\xB7 ")})]}),';
replaceOnce(oldFoot, unusedNote + oldFoot, 'unused price lines note');

// ---- wire the setter through the site editor ------------------------------
replaceOnce('prices:F,onPrices:K}){', 'prices:F,onPrices:K,onQuote:oq}){', 'editor prop');
replaceOnce('onCable:w=>m(y.id,P=>({...P,cable:w})),', 'onCable:w=>m(y.id,P=>({...P,cable:w})),onQuote:w=>m(y.id,P=>({...P,quote:w})),', 'quote setter');
replaceOnce('(0,a.jsx)(A0,{site:e,prices:F})', '(0,a.jsx)(A0,{site:e,prices:F,onQuote:oq})', 'quote render');


// ---- price list: a type picked from a list, and legacy rows asking for one --
const devAnchor = `e.devices.map(i=>(0,a.jsxs)("div",{className:"price-row",children:[`;
const typeSelect =
  `(0,a.jsx)("select",{className:"type-pick",value:i.type||"",onChange:l=>n({devices:e.devices.map(s=>s.id===i.id?{...s,type:l.target.value}:s)}),children:[` +
  `(0,a.jsx)("option",{value:"",children:"\\u0627\\u062E\\u062A\\u0627\\u0631 \\u0627\\u0644\\u0646\\u0648\\u0639"}),` +
  `...rl.map(t2=>(0,a.jsx)("option",{value:t2.value,children:t2.label},t2.value)),` +
  `(0,a.jsx)("option",{value:"any",children:"\\u0639\\u0627\\u0645 (\\u0623\\u064A \\u0643\\u0627\\u0645\\u064A\\u0631\\u0627)"})]}),`;
replaceOnce(devAnchor, devAnchor + typeSelect, 'device type picker');
replaceOnce('{id:fl("dev"),name:"",price:0}', '{id:fl("dev"),name:"",price:0,type:""}', 'new device starts without a type');

// a type with no price says which type is missing
replaceOnce(
  '(0,a.jsx)("bdi",{className:"price-pick-flag",children:"\\u0628\\u062F\\u0648\\u0646 \\u0633\\u0639\\u0631"})',
  '(0,a.jsxs)("bdi",{className:"price-pick-flag",children:["\\u0628\\u062F\\u0648\\u0646 \\u0633\\u0639\\u0631",s.missing?" \\xB7 ":"",s.missing?`\\u0645\\u0641\\u064A\\u0634 \\u0633\\u0639\\u0631 \\u0644\\u0640 ${s.missing}`:""]})',
  'missing type in the red line',
);


// rows with no type are listed, so a price he already typed is asked about
replaceOnce(
  'n.unused.length>0&&',
  'n.untyped.length>0&&(0,a.jsxs)("p",{className:"doc-note",children:["\\u0633\\u0637\\u0648\\u0631 \\u0633\\u0639\\u0631 \\u0644\\u0633\\u0647 \\u0645\\u0646 \\u063A\\u064A\\u0631 \\u0646\\u0648\\u0639\\u060C \\u0641\\u0645\\u0634 \\u0628\\u062A\\u0646\\u0632\\u0644 \\u0641\\u064A \\u0627\\u0644\\u0639\\u0631\\u0636. \\u0627\\u062E\\u062A\\u0627\\u0631 \\u0646\\u0648\\u0639\\u0647\\u0627 \\u0645\\u0646 \\u0642\\u0627\\u0626\\u0645\\u0629 \\u0627\\u0644\\u0623\\u0633\\u0639\\u0627\\u0631: ",(0,a.jsx)("bdi",{children:n.untyped.map(d=>d.name||"?").join(" \\xB7 ")})]}),n.unused.length>0&&',
  'untyped rows note',
);

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
