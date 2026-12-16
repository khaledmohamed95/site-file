// Room side measurements: press «مقاسات الأضلاع» on a room, tap one of its
// walls, type that wall's length; the number is drawn on that wall and the
// room's box measurements are derived from the sides. Sides persist through a
// backup export/import.
//
//   node tools/patch-room-sides.mjs <app.js in> <app.js out>
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-room-sides.mjs <app.js in> <app.js out>');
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

// 1) state + geometry helpers
const HELPERS = [
  'var SFSideRoom=null,SFSideSel=null,SFSideDraft={};',
  'function SFSideVal(M,i){',
  '  var d=SFSideDraft[M.id];if(d&&d[i]!==void 0)return d[i];',
  '  var s=M.sides?M.sides[i]:0;return s>0?String(s):""',
  '}',
  'function SFSideNum(M,i){var v=SFSideVal(M,i),n=Number(String(v).replace(",","."));return v!==""&&Number.isFinite(n)&&n>0?n:0}',
  'function SFSideLen(P,i){var a=P[i%P.length],b=P[(i+1)%P.length];return a&&b?Math.hypot(b.x-a.x,b.y-a.y):0}',
  'function SFSidesToDims(P,sides){',
  '  var ks=[],i;',
  '  for(i=0;i<sides.length;i+=1){var n=SFSideLen(P,i);if(sides[i]>0&&n>0)ks.push(sides[i]/n)}',
  '  if(ks.length<2)return void 0;',
  '  ks.sort(function(a,b){return a-b});',
  '  var k=ks[Math.floor(ks.length/2)];',
  '  var xs=P.map(function(p){return p.x}),ys=P.map(function(p){return p.y});',
  '  var bw=Math.max.apply(null,xs)-Math.min.apply(null,xs),bh=Math.max.apply(null,ys)-Math.min.apply(null,ys);',
  '  if(!(k>0&&bw>0&&bh>0))return void 0;',
  '  return {w:Math.round(k*bw*100)/100,h:Math.round(k*bh*100)/100}',
  '}',
  'function SFSideStore(k,X,M,sides){',
  '  var dims=SFSidesToDims(M.points||[],sides);',
  '  k(X.map(function(R){return R.id!==M.id?R:Object.assign({},R,{sides:sides,dims:dims})}))',
  '}',
  'function SFSideSet(k,X,M,i,raw){',
  '  var d=SFSideDraft[M.id]||(SFSideDraft[M.id]={});d[i]=raw;',
  '  var P=M.points||[],sides=[];',
  '  for(var j=0;j<P.length;j+=1)sides.push(SFSideNum(M,j));',
  '  SFSideStore(k,X,M,sides)',
  '}',
  'function SFSideClear(k,X,M,i){',
  '  var d=SFSideDraft[M.id]||(SFSideDraft[M.id]={});d[i]="";',
  '  var P=M.points||[],sides=[];',
  '  for(var j=0;j<P.length;j+=1)sides.push(j===i?0:SFSideNum(M,j));',
  '  SFSideStore(k,X,M,sides)',
  '}',
  'function SFSidePick(rooms,A){',
  '  if(!SFSideRoom||SFSideSel==null)return null;',
  '  var M=(rooms||[]).find(function(R){return R.id===SFSideRoom});if(!M)return null;',
  '  var P=M.points||[],i=SFSideSel%P.length,a=P[i],b=P[(i+1)%P.length];if(!a||!b)return null;',
  '  return (0,Y.jsx)("line",{className:"side-pick",x1:a.x*1e3,y1:a.y*A*1e3,x2:b.x*1e3,y2:b.y*A*1e3,vectorEffect:"non-scaling-stroke"})',
  '}',
  'function SFSideLabels(rooms){',
  '  var out=[];',
  '  (rooms||[]).forEach(function(M){',
  '    var P=M.points||[];',
  '    P.forEach(function(p,i){',
  '      var v=M.sides?M.sides[i]:0;if(!(v>0))return;',
  '      var q=P[(i+1)%P.length];if(!q)return;',
  '      out.push((0,Y.jsx)("span",{className:"room-side",style:{left:((p.x+q.x)/2)*100+"%",top:((p.y+q.y)/2)*100+"%"},children:v+" \\u0645"},`side-${M.id}-${i}`))',
  '    })',
  '  });',
  '  return out',
  '}',
].join('');

replaceOnce('function ou({cameras:e', HELPERS + 'function ou({cameras:e', 'side helpers');

// 2) a tap on a wall while measuring selects that wall (no corner is added)
const cornerAdd =
  'onCornerAdd:(M,q)=>{let dr=SFDoorDrag&&SFDoorDrag.room?SFDoorDrag.room:SFDoorRoom,';
replaceOnce(
  cornerAdd,
  'onCornerAdd:(M,q)=>{if(SFSideRoom){let sm=X.find(R=>R.id===SFSideRoom);if(sm){SFSideSel=M%sm.points.length;k(X.map(R=>({...R})));return}}let dr=SFDoorDrag&&SFDoorDrag.room?SFDoorDrag.room:SFDoorRoom,',
  'side pick on wall tap',
);

// 3a) the corner-editing button leaves measuring mode, so the two never mix
replaceOnce(
  'onClick:()=>{let He=Ie===M.id?null:M.id;S(He),L(null),P(!1),me(!1)}',
  'onClick:()=>{let He=Ie===M.id?null:M.id;SFSideRoom=null;SFSideSel=null;S(He),L(null),P(!1),me(!1),k(X.map(R=>({...R})))}',
  'corner mode clears measuring',
);

// 3) the button on the room row that starts measuring
const doorBtn =
  '(0,a.jsx)(T,{compact:!0,selected:SFDoorRoom===M.id,onClick:()=>{let He=SFDoorRoom===M.id?null:M.id;(SFDoorRoom=He,S(M.id),L(null),P(!1),me(!1))}';
replaceOnce(
  doorBtn,
  '(0,a.jsx)(T,{variant:"ghost",compact:!0,selected:SFSideRoom===M.id,onClick:()=>{SFSideRoom=SFSideRoom===M.id?null:M.id;SFSideSel=null;(SFSideRoom&&(S(M.id),L(null),P(!1),me(!1)),k(X.map(R=>({...R}))))},children:"\\u0627\\u0644\\u0645\\u0642\\u0627\\u0633\\u0627\\u062a"}),' + doorBtn,
  'measure button',
);

// 4) the panel for the selected wall
const cornerTools = '}),Ie&&(0,a.jsxs)("div",{className:"corner-tools no-print"';
const SIDE_PANEL = [
  '  (0,a.jsx)("p",{className:"hint",children:"\\u0627\\u062e\\u062a\\u0627\\u0631 \\u0627\\u0644\\u0636\\u0644\\u0639 \\u0645\\u0646 \\u0627\\u0644\\u0645\\u062e\\u0637\\u0637 \\u0648\\u0627\\u0643\\u062a\\u0628 \\u0645\\u0642\\u0627\\u0633\\u0647 \\u0628\\u0627\\u0644\\u0645\\u062a\\u0631. \\u0627\\u0644\\u0645\\u0642\\u0627\\u0633 \\u0628\\u064a\\u062a\\u0643\\u062a\\u0628 \\u0639\\u0644\\u0649 \\u0627\\u0644\\u062d\\u064a\\u0637\\u0629 \\u0641\\u064a \\u0627\\u0644\\u0645\\u062e\\u0637\\u0637."}),',
  '  (0,a.jsxs)("div",{className:"inline",children:[',
  '    (0,a.jsx)("span",{className:"door-tools-label",children:`\\u0627\\u0644\\u0636\\u0644\\u0639 ${SFSideSel+1}`}),',
  '    (0,a.jsx)("input",{type:"number",inputMode:"decimal",dir:"ltr",step:"0.1",min:"0",value:SFSideVal(X.find(R=>R.id===SFSideRoom)||{},SFSideSel),onChange:ev=>{let sm=X.find(R=>R.id===SFSideRoom);sm&&SFSideSet(k,X,sm,SFSideSel,ev.target.value)}}),',
  '    (0,a.jsx)(T,{compact:!0,onClick:()=>{let sm=X.find(R=>R.id===SFSideRoom);sm&&SFSideClear(k,X,sm,SFSideSel)},children:"\\u0645\\u0633\\u062d"}),',
  '    (0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>{SFSideRoom=null;SFSideSel=null;k(X.map(R=>({...R})))},children:"\\u062a\\u0645"})',
  '  ]})',
].join('');
replaceOnce(
  cornerTools,
  '}),SFSideRoom&&SFSideSel!=null&&(0,a.jsxs)("div",{className:"corner-tools no-print",children:[' +
    SIDE_PANEL +
    ']}),Ie&&(0,a.jsxs)("div",{className:"corner-tools no-print"',
  'side panel',
);

// 5) the picked wall and the lengths, drawn on the plan
const doorLayer = 'children:(s!=null?s:[]).flatMap(Rm=>SFDoors(Rm,Ie))})';
replaceOnce(
  doorLayer,
  doorLayer +
    ',(0,Y.jsx)("svg",{className:"side-layer",viewBox:"0 0 1000 1000",preserveAspectRatio:"none","aria-hidden":"true",children:SFSidePick(s,Ie)}),(s!=null?s:[]).length>0&&SFSideLabels(s)',
  'side layer',
);

// 6) sides follow a corner that is added or deleted
replaceOnce(
  'let st=[...te.points];st.splice(M+1,0,q),k(X.map(He=>He.id===te.id?{...He,points:st}:He)),L(M+1)',
  'let st=[...te.points];st.splice(M+1,0,q);let sd=te.sides?[...te.sides]:[];te.sides&&sd.splice(M+1,0,0),k(X.map(He=>He.id===te.id?{...He,points:st,sides:te.sides?sd:void 0}:He)),L(M+1)',
  'corner add keeps sides',
);
replaceOnce(
  'let q=M.points.filter((te,st)=>st!==z);k(X.map(te=>te.id===M.id?{...te,points:q}:te)),L(null)',
  'let q=M.points.filter((te,st)=>st!==z);k(X.map(te=>te.id===M.id?{...te,points:q,sides:te.sides?te.sides.filter((sv,si)=>si!==z):void 0}:te)),L(null)',
  'corner delete keeps sides',
);
replaceOnce(
  'k(X.map(R=>R.id!==rid?R:{...R,points:R.points.filter((P,j)=>j!==ci)}));L(null);return!0',
  'k(X.map(R=>R.id!==rid?R:{...R,points:R.points.filter((P,j)=>j!==ci),sides:R.sides?R.sides.filter((sv,si)=>si!==ci):void 0}));L(null);return!0',
  'delete-key corner keeps sides',
);

// 7) sides survive a backup round trip
replaceOnce(
  'label:Me(n.label),doors:',
  'label:Me(n.label),dims:n.dims&&Number(n.dims.w)>0&&Number(n.dims.h)>0?{w:Number(n.dims.w),h:Number(n.dims.h)}:void 0,sides:Array.isArray(n.sides)?n.sides.slice(0,24).map(v=>Number(v)>0?Number(v):0):void 0,doors:',
  'import sides',
);

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
