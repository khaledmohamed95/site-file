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
  'var SFSideRoom=null,SFSideSel=null,SFSideFocus=null,SFSideDraft={},SFSideErr=null;',
  `var SFSideLong="\u0623\u0637\u0648\u0644 \u0636\u0644\u0639 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0623\u0642\u0644 \u0645\u0646 \u0645\u062C\u0645\u0648\u0639 \u0627\u0644\u0623\u0636\u0644\u0627\u0639 \u0627\u0644\u062A\u0627\u0646\u064A\u0629",SFSideClose="\u0627\u0644\u0623\u0637\u0648\u0627\u0644 \u062F\u064A \u0645\u0634 \u0628\u062A\u0642\u0641\u0644 \u0627\u0644\u0634\u0643\u0644\u060C \u062C\u0631\u0651\u0628 \u0631\u0642\u0645 \u062A\u0627\u0646\u064A";`,

  'function SFSideVal(M,i){',
  '  var d=SFSideDraft[M.id];if(d&&d[i]!==void 0)return d[i];',
  '  var s=M.sides?M.sides[i]:0;return s>0?String(s):""',
  '}',
  'function SFSideNum(M,i){',
  '  var v=String(SFSideVal(M,i)).split("").map(function(c){var k=c.charCodeAt(0);if(k>=0x660&&k<=0x669)return String(k-0x660);if(k>=0x6F0&&k<=0x6F9)return String(k-0x6F0);if(k===0x66B||k===0x60C)return ".";return c}).join("");',
  '  var n=Number(v);return v!==""&&Number.isFinite(n)&&n>0?n:0',
  '}',
  'function SFSideLen(P,i){var a=P[i%P.length],b=P[(i+1)%P.length];return a&&b?Math.hypot(b.x-a.x,b.y-a.y):0}',
  'function SFDimsScale(M){',
  '  var P=M.points||[],d=M.dims||{};',
  '  if(!(d.w>0&&d.h>0)||!P.length)return 0;',
  '  var xs=P.map(function(p){return p.x}),ys=P.map(function(p){return p.y});',
  '  var bw=Math.max.apply(null,xs)-Math.min.apply(null,xs),bh=Math.max.apply(null,ys)-Math.min.apply(null,ys),ks=[];',
  '  if(bw>0)ks.push(d.w/bw);if(bh>0)ks.push(d.h/bh);',
  '  if(!ks.length)return 0;',
  '  ks.sort(function(a,b){return a-b});',
  '  return ks[Math.floor(ks.length/2)]',
  '}',
  'function SFSidesToDims(P,sides,fb){',
  '  var ks=[],i;',
  '  for(i=0;i<sides.length;i+=1){var n=SFSideLen(P,i);if(sides[i]>0&&n>0)ks.push(sides[i]/n)}',
  '  if(!ks.length)return fb;',
  '  ks.sort(function(a,b){return a-b});',
  '  var k=ks[Math.floor(ks.length/2)];',
  '  var xs=P.map(function(p){return p.x}),ys=P.map(function(p){return p.y});',
  '  var bw=Math.max.apply(null,xs)-Math.min.apply(null,xs),bh=Math.max.apply(null,ys)-Math.min.apply(null,ys);',
  '  if(!(k>0&&bw>0&&bh>0))return fb;',
  '  return {w:Math.round(k*bw*100)/100,h:Math.round(k*bh*100)/100}',
  '}',
  'function SFScaleOf(M){',
  '  var P=M.points||[],ks=[],i;',
  '  if(M.sides)for(i=0;i<P.length;i+=1){var v=M.sides[i]||0,n=SFSideLen(P,i);if(v>0&&n>0)ks.push(v/n)}',
  '  if(!ks.length)return SFDimsScale(M);',
  '  ks.sort(function(a,b){return a-b});',
  '  return ks[Math.floor(ks.length/2)]',
  '}',
  'function SFSideSolve(P0,ts){',
  '  var n=P0.length,P=P0.map(function(p){return {x:p.x,y:p.y}}),it,j,q;',
  '  for(it=0;it<400;it+=1){',
  '    for(j=0;j<n;j+=1){',
  '      var a=P[j],b=P[(j+1)%n],dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);',
  '      if(!(l>1e-12))continue;',
  '      var c=(l-ts[j])/(2*l);',
  '      a.x+=dx*c;a.y+=dy*c;b.x-=dx*c;b.y-=dy*c',
  '    }',
  '    for(q=0;q<n;q+=1){P[q].x+=(P0[q].x-P[q].x)*0.01;P[q].y+=(P0[q].y-P[q].y)*0.01}',
  '  }',
  '  for(it=0;it<80;it+=1)for(j=0;j<n;j+=1){',
  '    var a2=P[j],b2=P[(j+1)%n],dx2=b2.x-a2.x,dy2=b2.y-a2.y,l2=Math.hypot(dx2,dy2);',
  '    if(!(l2>1e-12))continue;',
  '    var c2=(l2-ts[j])/(2*l2);',
  '    a2.x+=dx2*c2;a2.y+=dy2*c2;b2.x-=dx2*c2;b2.y-=dy2*c2',
  '  }',
  '  return P',
  '}',
  'function SFRectSolve(M,ts){',
  '  var P=M.points||[];if(P.length!==4)return null;',
  '  var a=P[0],b=P[1],c=P[2];',
  '  var ux=b.x-a.x,uy=b.y-a.y,ul=Math.hypot(ux,uy);if(!(ul>1e-12))return null;',
  '  ux/=ul;uy/=ul;',
  '  var vx=-uy,vy=ux,wx=c.x-b.x,wy=c.y-b.y;',
  '  if(vx*wx+vy*wy<0){vx=-vx;vy=-vy}',
  '  var w=ts[0],h=ts[1],cx=0,cy=0,j;',
  '  for(j=0;j<4;j+=1){cx+=P[j].x/4;cy+=P[j].y/4}',
  '  var ox=cx-(ux*w+vx*h)/2,oy=cy-(uy*w+vy*h)/2;',
  '  return [{x:ox,y:oy},{x:ox+ux*w,y:oy+uy*w},{x:ox+ux*w+vx*h,y:oy+uy*w+vy*h},{x:ox+vx*h,y:oy+vy*h}]',
  '}',
  'function SFSideFit(P){',
  '  var mnx=Math.min.apply(null,P.map(function(p){return p.x})),mxx=Math.max.apply(null,P.map(function(p){return p.x})),',
  '      mny=Math.min.apply(null,P.map(function(p){return p.y})),mxy=Math.max.apply(null,P.map(function(p){return p.y})),',
  '      sx=0,sy=0;',
  '  if(mnx<0.02)sx=0.02-mnx;else if(mxx>0.98)sx=0.98-mxx;',
  '  if(mny<0.02)sy=0.02-mny;else if(mxy>0.98)sy=0.98-mxy;',
  '  return (sx||sy)?P.map(function(p){return {x:p.x+sx,y:p.y+sy}}):P',
  '}',
  'function SFResizeWall(M,i,v){',
  '  var kk=SFScaleOf(M);if(!(kk>0&&v>0))return null;',
  '  var P0=(M.points||[]).map(function(p){return {x:p.x,y:p.y}}),n=P0.length;',
  '  if(n<3)return null;',
  '  var ts=[],j,sum=0,mx=0;',
  '  for(j=0;j<n;j+=1){',
  '    var sv=M.sides?M.sides[j]:0,tv=j===i?v/kk:(sv>0?sv/kk:SFSideLen(P0,j));',
  '    if(!(tv>0))tv=SFSideLen(P0,j);',
  '    ts.push(tv);sum+=tv;if(tv>mx)mx=tv',
  '  }',
  '  if(!(mx<sum-mx-1e-9))return {error:SFSideLong};',
  '  var tol=Math.max(1e-4,0.005/kk),P=null;',
  '  if(n===4&&Math.abs(ts[0]-ts[2])<=tol&&Math.abs(ts[1]-ts[3])<=tol)P=SFRectSolve(M,ts);',
  '  if(!P)P=SFSideSolve(P0,ts);',
  '  for(j=0;j<n;j+=1){if(Math.abs(SFSideLen(P,j)-ts[j])>Math.max(1e-3,ts[j]*0.004))return {error:SFSideClose}}',
  '  P=SFSideFit(P);',
  '  var sides=[];for(j=0;j<n;j+=1)sides.push(Math.round(ts[j]*kk*100)/100);',
  '  return {points:P,sides:sides,dims:SFSidesToDims(P,sides,M.dims)}',
  '}',
  'function SFSideStore(k,X,M,sides){',
  '  var dims=SFSidesToDims(M.points||[],sides,M.dims);',
  '  k(X.map(function(R){if(R.id!==M.id)return R;var o=Object.assign({},R,{sides:sides});if(dims&&dims.w>0&&dims.h>0)o.dims=dims;return o}))',
  '}',
  'function SFSideType(M,i,raw){',
  '  SFSideErr=null;',
  '  var d=SFSideDraft[M.id]||(SFSideDraft[M.id]={});d[i]=raw',
  '}',
  'function SFInPoly(q,P,f){',
  '  var cx=0,cy=0,i,Q=[];',
  '  for(i=0;i<P.length;i+=1){cx+=P[i].x/P.length;cy+=P[i].y/P.length}',
  '  for(i=0;i<P.length;i+=1)Q.push({x:cx+(P[i].x-cx)*f,y:cy+(P[i].y-cy)*f});',
  '  return tu(q,Q)',
  '}',
  'function SFCamFit(P,c){',
  '  var cx=0,cy=0,i;',
  '  for(i=0;i<P.length;i+=1){cx+=P[i].x/P.length;cy+=P[i].y/P.length}',
  '  var q={x:c.x,y:c.y};',
  '  for(i=0;i<14;i+=1){',
  '    if(SFInPoly(q,P,0.94))return q;',
  '    q={x:q.x+(cx-q.x)*0.3,y:q.y+(cy-q.y)*0.3}',
  '  }',
  '  return q',
  '}',
  'function SFMoveCams(cams,patch,oldP,newP){',
  '  if(!cams||!cams.length||!oldP.length||!newP.length||!patch)return;',
  '  var o0={x:Math.min.apply(null,oldP.map(function(p){return p.x})),y:Math.min.apply(null,oldP.map(function(p){return p.y}))},',
  '      o1={x:Math.max.apply(null,oldP.map(function(p){return p.x})),y:Math.max.apply(null,oldP.map(function(p){return p.y}))},',
  '      n0={x:Math.min.apply(null,newP.map(function(p){return p.x})),y:Math.min.apply(null,newP.map(function(p){return p.y}))},',
  '      n1={x:Math.max.apply(null,newP.map(function(p){return p.x})),y:Math.max.apply(null,newP.map(function(p){return p.y}))},',
  '      ow=o1.x-o0.x,oh=o1.y-o0.y,nw=n1.x-n0.x,nh=n1.y-n0.y;',
  '  if(!(ow>0&&oh>0))return;',
  '  cams.forEach(function(c){',
  '    if(!tu({x:c.x,y:c.y},oldP))return;',
  '    var fx=(c.x-o0.x)/ow,fy=(c.y-o0.y)/oh,',
  '        q=SFCamFit(newP,{x:n0.x+fx*nw,y:n0.y+fy*nh});',
  '    if(Math.abs(q.x-c.x)>1e-6||Math.abs(q.y-c.y)>1e-6)patch(c.id,{x:q.x,y:q.y})',
  '  })',
  '}',
  'function SFSideApply(k,X,M,i,cams,patch){',
  '  var v=SFSideNum(M,i);',
  '  SFSideErr=null;',
  '  if(v>0){',
  '    var r=SFResizeWall(M,i,v);',
  '    if(r&&r.error){SFSideErr=r.error;k(X.map(function(R){return Object.assign({},R)}));return}',
  '    if(r){',
  '      if(r.points)SFMoveCams(cams,patch,M.points||[],r.points);',
  '      var d=SFSideDraft[M.id]||(SFSideDraft[M.id]={});delete d[i];',
  '      k(X.map(function(R){if(R.id!==M.id)return R;var o=Object.assign({},R,{points:r.points,sides:r.sides});if(r.dims&&r.dims.w>0&&r.dims.h>0)o.dims=r.dims;return o}));',
  '      return',
  '    }',
  '  }',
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
  '  return (0,Y.jsx)("line",{className:"side-pick",x1:a.x*1e3,y1:a.y*1e3,x2:b.x*1e3,y2:b.y*1e3,vectorEffect:"non-scaling-stroke"})',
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
  'onCornerAdd:(M,q)=>{if(SFSideRoom){let sm=X.find(R=>R.id===SFSideRoom);if(sm){SFSideSel=M%sm.points.length;SFSideFocus=null;SFSideErr=null;k(X.map(R=>({...R})));return}}let dr=SFDoorDrag&&SFDoorDrag.room?SFDoorDrag.room:SFDoorRoom,',
  'side pick on wall tap',
);

// 3a) the corner-editing button leaves measuring mode, so the two never mix
replaceOnce(
  'onClick:()=>{let He=Ie===M.id?null:M.id;S(He),L(null),P(!1),me(!1)}',
  'onClick:()=>{let He=Ie===M.id?null:M.id;SFSideRoom=null;SFSideSel=null;SFSideFocus=null;S(He),L(null),P(!1),me(!1),k(X.map(R=>({...R})))}',
  'corner mode clears measuring',
);

// 3) the button on the room row that starts measuring
const doorBtn =
  '(0,a.jsx)(T,{compact:!0,selected:SFDoorRoom===M.id,onClick:()=>{let He=SFDoorRoom===M.id?null:M.id;(SFDoorRoom=He,S(M.id),L(null),P(!1),me(!1))}';
replaceOnce(
  doorBtn,
  '(0,a.jsx)(T,{variant:"ghost",compact:!0,selected:SFSideRoom===M.id,onClick:()=>{SFSideRoom=SFSideRoom===M.id?null:M.id;SFSideSel=null;SFSideFocus=null;(SFSideRoom&&(S(M.id),L(null),P(!1),me(!1)),k(X.map(R=>({...R}))))},children:"\\u0627\\u0644\\u0645\\u0642\\u0627\\u0633\\u0627\\u062a"}),' + doorBtn,
  'measure button',
);

// 4) the panel for the selected wall
const cornerTools = '}),Ie&&(0,a.jsxs)("div",{className:"corner-tools no-print"';
const SIDE_PANEL = [
  '  (0,a.jsx)("p",{className:"hint",children:"\\u0627\\u062e\\u062a\\u0627\\u0631 \\u0627\\u0644\\u0636\\u0644\\u0639 \\u0645\\u0646 \\u0627\\u0644\\u0645\\u062e\\u0637\\u0637\\u060c \\u0627\\u0643\\u062a\\u0628 \\u0645\\u0642\\u0627\\u0633\\u0647 \\u0628\\u0627\\u0644\\u0645\\u062a\\u0631 \\u0648\\u0627\\u0636\\u063a\\u0637 \\u062d\\u0641\\u0638: \\u0627\\u0644\\u062d\\u064a\\u0637\\u0629 \\u0628\\u062a\\u0637\\u0648\\u0644 \\u0623\\u0648 \\u062a\\u0642\\u0635\\u0631 \\u0645\\u0646 \\u0627\\u0644\\u0646\\u0635\\u060c \\u0648\\u0627\\u0644\\u0645\\u0642\\u0627\\u0633 \\u0628\\u064a\\u062a\\u0643\\u062a\\u0628 \\u0639\\u0644\\u0649 \\u0627\\u0644\\u062d\\u064a\\u0637\\u0629."}),',
  '  SFSideErr&&(0,a.jsx)("p",{className:"hint side-err",children:SFSideErr}),',
  '  (0,a.jsxs)("div",{className:"inline",children:[',
  '    (0,a.jsx)("span",{className:"door-tools-label",children:`\\u0627\\u0644\\u0636\\u0644\\u0639 ${SFSideSel+1}`}),',
  '    (0,a.jsx)("input",{ref:el=>{if(el&&SFSideFocus!==SFSideSel){SFSideFocus=SFSideSel;el.focus();el.select&&el.select()}},type:"text",inputMode:"decimal",autoComplete:"off",dir:"ltr",placeholder:"\\u0645\\u062B\\u0627\\u0644: 4.5",value:SFSideVal(X.find(R=>R.id===SFSideRoom)||{},SFSideSel),onChange:ev=>{let sm=X.find(R=>R.id===SFSideRoom);sm&&(SFSideType(sm,SFSideSel,ev.target.value),k(X.map(R=>({...R}))))},onKeyDown:ev=>{if(ev.key==="Enter"){ev.preventDefault();let sm=X.find(R=>R.id===SFSideRoom);SFSideFocus=null;sm&&SFSideApply(k,X,sm,SFSideSel,e.cameras,l)}}}),',
  '    (0,a.jsx)(T,{variant:"primary",compact:!0,onClick:()=>{let sm=X.find(R=>R.id===SFSideRoom);SFSideFocus=null;sm&&SFSideApply(k,X,sm,SFSideSel,e.cameras,l)},children:"\\u062d\\u0641\\u0638"}),',
  '    (0,a.jsx)(T,{compact:!0,onClick:()=>{let sm=X.find(R=>R.id===SFSideRoom);sm&&SFSideClear(k,X,sm,SFSideSel)},children:"\\u0645\\u0633\\u062d"}),',
  '    (0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>{SFSideRoom=null;SFSideSel=null;SFSideFocus=null;k(X.map(R=>({...R})))},children:"\\u062a\\u0645"})',
  '  ]})',
].join('');
replaceOnce(
  cornerTools,
  '}),SFSideRoom&&SFSideSel!=null&&(0,a.jsxs)("div",{className:"corner-tools no-print",children:[' +
    SIDE_PANEL +
    ']}),Ie&&(0,a.jsxs)("div",{className:"corner-tools no-print"',
  'side panel',
);

// 4b) moving a corner keeps the recorded lengths true to the drawing
replaceOnce(
  'onCornerMove:(M,q,te)=>{let st=X.find(Pn=>Pn.id===Ie);if(!st)return;let He=st.points.map((Pn,rm)=>rm===M?{x:q,y:te}:Pn);k(X.map(Pn=>Pn.id===st.id?{...Pn,points:He}:Pn))}',
  'onCornerMove:(M,q,te)=>{let st=X.find(Pn=>Pn.id===Ie);if(!st)return;let He=st.points.map((Pn,rm)=>rm===M?{x:q,y:te}:Pn),kk=SFScaleOf(st),sd=void 0,dm=void 0;if(kk>0&&st.sides){sd=[];for(let sj=0;sj<He.length;sj+=1)sd.push(Math.round(SFSideLen(He,sj)*kk*100)/100);dm=SFSidesToDims(He,sd,st.dims)}k(X.map(Pn=>Pn.id===st.id?{...Pn,points:He,sides:sd,dims:dm?dm:Pn.dims}:Pn))}',
  'corner drag refreshes sides',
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
