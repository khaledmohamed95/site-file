// Adds doors to rooms, drawn like a CAD floor plan's door symbol (thin ink
// lines: jamb caps, a slim leaf rectangle and a solid quarter swing arc), with
// a drag handle on each door so it slides along the room's walls.
//
//   node tools/patch-doors.mjs <app.js in> <app.js out>
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-doors.mjs <app.js in> <app.js out>');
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

// Shared geometry: door opening on one wall of a room, in the plan's
// 1000-unit space (1 unit = 0.1% of the plan's width; y is pre-scaled by the
// plan's aspect so arcs come out round on screen).
const GEO = [
  'function SFDoorGeo(S,D,A){',
  '  let P=S.points||[];if(!P.length||!D)return null;',
  '  let n=P.length,a=P[D.edge%n],b=P[(D.edge+1)%n];if(!a||!b)return null;',
  '  let C=T0(P);',
  '  let xs=P.map(p=>p.x),bw=Math.max(...xs)-Math.min(...xs);',
  '  let mpu=S.dims&&S.dims.w>0&&bw>0?S.dims.w/(bw*1e3):0;',
  '  let ax=a.x*1e3,ay=a.y*1e3/A,bx=b.x*1e3,by=b.y*1e3/A;',
  '  let dx=bx-ax,dy=by-ay,L=Math.hypot(dx,dy);',
  '  if(L<1e-6)return null;',
  '  let ux=dx/L,uy=dy/L,t=Math.min(1,Math.max(0,D.t)),frac=D.w>0?D.w:(mpu>0?Math.min(.4,.9/(mpu*L)):.14);',
  '  let w=Math.min(L*.45,Math.max(L*.02,frac*L)),h=w/2,cx=ax+ux*t*L,cy=ay+uy*t*L;',
  '  let p1=[cx-ux*h,cy-uy*h],p2=[cx+ux*h,cy+uy*h];',
  '  if(D.hinge){let tp=p1;p1=p2;p2=tp}',
  '  let nx=-uy,ny=ux,Cx=C.x*1e3,Cy=C.y*1e3/A;',
  '  if(nx*(Cx-cx)+ny*(Cy-cy)<0){nx=-nx;ny=-ny}',
  '  if(D.flip){nx=-nx;ny=-ny}',
  '  return {p1:p1,p2:p2,n:[nx,ny],u:[ux,uy],w:w,c:[cx,cy],A:A}',
  '}',
  'var SFDoorRoom=null,SFDoorDrag=null;',
  'function SFDoors(S,A){',
  '  let out=[],pt=p=>`${p[0].toFixed(1)},${(p[1]*A).toFixed(1)}`;',
  '  (S.doors||[]).forEach((D,i)=>{',
  '    let g=SFDoorGeo(S,D,A);if(!g)return;',
  '    let p1=g.p1,p2=g.p2,nx=g.n[0],ny=g.n[1],ux=g.u[0],uy=g.u[1],w=g.w,cap=Math.min(4.5,Math.max(2,w*.12)),th=Math.min(2.2,Math.max(1,w*.06));',
  '    let key=`d-${S.id}-${i}`;',
  '    out.push((0,Y.jsx)("line",{className:"door-gap",x1:p1[0],y1:p1[1]*A,x2:p2[0],y2:p2[1]*A,vectorEffect:"non-scaling-stroke"},`${key}-gap`));',
  '    out.push((0,Y.jsx)("line",{className:"door-jamb",x1:p1[0]+nx*cap,y1:(p1[1]+ny*cap)*A,x2:p1[0]-nx*cap,y2:(p1[1]-ny*cap)*A,vectorEffect:"non-scaling-stroke"},`${key}-j1`));',
  '    out.push((0,Y.jsx)("line",{className:"door-jamb",x1:p2[0]+nx*cap,y1:(p2[1]+ny*cap)*A,x2:p2[0]-nx*cap,y2:(p2[1]-ny*cap)*A,vectorEffect:"non-scaling-stroke"},`${key}-j2`));',
  '    let tip=[p1[0]+nx*w,p1[1]+ny*w];',
  '    let q1=[p1[0]+ux*th,p1[1]+uy*th],q2=[p1[0]-ux*th,p1[1]-uy*th],q3=[q2[0]+nx*w,q2[1]+ny*w],q4=[q1[0]+nx*w,q1[1]+ny*w];',
  '    out.push((0,Y.jsx)("polygon",{className:"door-leaf",points:[q1,q4,q3,q2].map(pt).join(" "),vectorEffect:"non-scaling-stroke"},`${key}-leaf`));',
  '    let a0=Math.atan2(p2[1]-p1[1],p2[0]-p1[0]),a1=Math.atan2(tip[1]-p1[1],tip[0]-p1[0]),da=a1-a0;',
  '    while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;',
  '    let pts=[];for(let k=0;k<=24;k+=1){let ang=a0+da*k/24;pts.push(pt([p1[0]+Math.cos(ang)*w,p1[1]+Math.sin(ang)*w]))}',
  '    out.push((0,Y.jsx)("polyline",{className:"door-swing",points:pts.join(" "),vectorEffect:"non-scaling-stroke"},`${key}-swing`));',
  '  });',
  '  return out}',
  'function SFDoorGrip(S,D,A){',
  '  let g=SFDoorGeo(S,D,A);if(!g)return null;',
  '  return {x:g.c[0]/1e3,y:(g.c[1]*A)/1e3}',
  '}',
  'function SFDoorInfo(M,D){',
  '  let P=M.points||[],n=P.length,a=P[D.edge%n],b=P[(D.edge+1)%n];',
  '  if(!a||!b)return {ok:false,Lm:0};',
  '  let xs=P.map(p=>p.x),ys=P.map(p=>p.y),bw=Math.max(...xs)-Math.min(...xs),bh=Math.max(...ys)-Math.min(...ys);',
  '  let dm=M.dims||{},ok=dm.w>0&&dm.h>0&&bw>0&&bh>0,Lm=0;',
  '  if(ok)Lm=Math.hypot((b.x-a.x)*dm.w/bw,(b.y-a.y)*dm.h/bh);',
  '  return {ok:ok&&Lm>0.2,Lm:Lm}',
  '}',
  'function SFDoorWidthLabel(M){',
  '  let D=(M.doors||[])[0];if(!D)return "";',
  '  let info=SFDoorInfo(M,D);',
  '  if(info.ok)return `${Math.round((D.w>0?D.w*info.Lm:.9)*100)} \\u0633\\u0645`;',
  '  return `${Math.round((D.w>0?D.w:.14)*100)}%`',
  '}',
  'function SFDoorHingeLabels(M){',
  '  let P=M.points||[],D=(M.doors||[])[0],n=P.length,R=["\\u064A\\u0645\\u064A\\u0646","\\u0634\\u0645\\u0627\\u0644"];',
  '  if(!D)return R;',
  '  let a=P[D.edge%n],b=P[(D.edge+1)%n];if(!a||!b)return R;',
  '  let dx=b.x-a.x,dy=b.y-a.y;',
  '  if(Math.abs(dx)>=Math.abs(dy))return dx>0?["\\u0634\\u0645\\u0627\\u0644","\\u064A\\u0645\\u064A\\u0646"]:["\\u064A\\u0645\\u064A\\u0646","\\u0634\\u0645\\u0627\\u0644"];',
  '  return dy>0?["\\u0641\\u0648\\u0642","\\u062A\\u062D\\u062A"]:["\\u062A\\u062D\\u062A","\\u0641\\u0648\\u0642"]',
  '}',
  'function SFDoorStep(k,X,M,dir){',
  '  let D=(M.doors||[])[0];if(!D)return;',
  '  let info=SFDoorInfo(M,D),nw;',
  '  if(info.ok){let cur=D.w>0?D.w*info.Lm:.9,m=Math.min(2.4,Math.max(.4,Math.round((cur+dir*.1)*10)/10));nw=Math.min(.45,Math.max(.02,m/info.Lm))}',
  '  else{let cur=D.w>0?D.w:.14;nw=Math.min(.45,Math.max(.04,Math.round((cur+dir*.02)*100)/100))}',
  '  k(X.map(r=>r.id!==M.id?r:{...r,doors:(r.doors||[]).map(d=>({...d,w:nw}))}))',
  '}',
  'function SFDoorSet(k,X,M,key,val){',
  '  k(X.map(r=>r.id!==M.id?r:{...r,doors:(r.doors||[]).map(d=>({...d,[key]:val}))}))',
  '}',
].join('');

replaceOnce('function ou({cameras:e', GEO + 'function ou({cameras:e', 'door helper');

// 2) the door layer on the plan, plus a drag grip per door
const draftEnd =
  'className:"room-draft",points:d.map(S=>`${S.x*100},${S.y*100}`).join(" ")})]})';

const LAYER = [
  ',(s!=null?s:[]).some(Rm=>Rm.doors&&Rm.doors.length>0)&&(0,Y.jsx)("svg",{className:"door-layer",viewBox:"0 0 1000 1000",preserveAspectRatio:"none","aria-hidden":"true",children:(s!=null?s:[]).flatMap(Rm=>SFDoors(Rm,Ie))})',
  ',(s!=null?s:[]).flatMap(Rm=>(Rm.doors||[]).map((D,i)=>{',
  '  let g=SFDoorGrip(Rm,D,Ie);if(!g)return null;',
  '  return (0,Y.jsx)("span",{className:"door-grip",style:{left:`${g.x*100}%`,top:`${g.y*100}%`},role:"button",tabIndex:0,"aria-label":"\u0627\u0633\u062D\u0628 \u0627\u0644\u0628\u0627\u0628 \u0644\u062A\u063A\u064A\u064A\u0631 \u0645\u0643\u0627\u0646\u0647 \u0639\u0644\u0649 \u0627\u0644\u062D\u064A\u0637\u0629",',
  '    onPointerDown:e=>{if(e.pointerType==="mouse"&&e.button!==0)return;e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);SFDoorDrag={room:Rm.id,i:i}},',
  '    onPointerMove:e=>{if(!SFDoorDrag||SFDoorDrag.room!==Rm.id||SFDoorDrag.i!==i)return;e.stopPropagation();let q=Q(e.clientX,e.clientY);if(!q)return;let P=Rm.points||[],best=null;for(let n2=0;n2<P.length;n2+=1){let a2=P[n2],b2=P[(n2+1)%P.length],dx2=b2.x-a2.x,dy2=b2.y-a2.y,L2=dx2*dx2+dy2*dy2||1,t2=Math.min(1,Math.max(0,((q.x-a2.x)*dx2+(q.y-a2.y)*dy2)/L2)),px2=a2.x+dx2*t2,py2=a2.y+dy2*t2,d2=Math.hypot(q.x-px2,q.y-py2);if(!best||d2<best.d)best={edge:n2,t:t2,d:d2}}if(!best)return;k(best.edge,q)},',
  '    onPointerUp:e=>{e.stopPropagation();SFDoorDrag=null;e.currentTarget.hasPointerCapture(e.pointerId)&&e.currentTarget.releasePointerCapture(e.pointerId)},',
  '    onPointerCancel:()=>{SFDoorDrag=null}},`door-grip-${Rm.id}-${i}`)',
  '}))',
].join('');

replaceOnce(draftEnd, draftEnd + LAYER, 'door layer + grip');

// 3) a tap on the wall places the door while a room is waiting for one
const cornerAdd =
  'onCornerAdd:(M,q)=>{let te=X.find(He=>He.id===Ie);if(!te)return;let st=[...te.points];';
replaceOnce(
  cornerAdd,
  'onCornerAdd:(M,q)=>{let dr=SFDoorDrag&&SFDoorDrag.room?SFDoorDrag.room:SFDoorRoom,di=SFDoorDrag&&SFDoorDrag.room?SFDoorDrag.i:-1,te=dr?X.find(He=>He.id===dr):X.find(He=>He.id===Ie);if(!te)return;if(dr){let n=te.points.length,a=te.points[M%n],b=te.points[(M+1)%n];if(!a||!b)return;let dx=b.x-a.x,dy=b.y-a.y,L2=dx*dx+dy*dy||1,t=Math.min(1,Math.max(0,((q.x-a.x)*dx+(q.y-a.y)*dy)/L2)),arr;if(di>=0){arr=(te.doors||[]).map((D,j)=>j===di?{...D,edge:M,t:t}:D).filter((D,j)=>j===di||D.edge!==M)}else{arr=(te.doors||[]).filter(D=>D.edge!==M);arr.push({edge:M,t:t,w:0});SFDoorRoom=null}k(X.map(He=>He.id===te.id?{...He,doors:arr}:He));return}let st=[...te.points];',
  'wall tap',
);

// 4) a door button on each room row, and a way to clear the doors
const deleteBtn =
  '(0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>{Ie===M.id&&S(null),k(X.filter(He=>He.id!==M.id))},children:"\\u062D\\u0630\\u0641"})';
const doorBtn =
  '(0,a.jsx)(T,{compact:!0,selected:SFDoorRoom===M.id,onClick:()=>{let He=SFDoorRoom===M.id?null:M.id;(SFDoorRoom=He,S(M.id),L(null),P(!1),me(!1))},children:SFDoorRoom===M.id?"\\u062F\\u0648\\u0633 \\u0639\\u0644\\u0649 \\u0627\\u0644\\u062D\\u064A\\u0637\\u0629":"\\u062D\\u062F\\u0651\\u062F \\u0627\\u0644\\u0628\\u0627\\u0628"}),M.doors&&M.doors.length?(0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>k(X.map(He=>He.id===M.id?{...He,doors:[]}:He)),children:"\\u0645\\u0633\\u062D \\u0627\\u0644\\u0628\\u0627\\u0628"}):null,M.doors&&M.doors.length?(0,a.jsxs)("div",{className:"door-tools",children:[(0,a.jsxs)("div",{className:"inline marker-size",children:[(0,a.jsx)("span",{className:"door-tools-label",children:"\\u0639\\u0631\\u0636 \\u0627\\u0644\\u0628\\u0627\\u0628"}),(0,a.jsx)(T,{compact:!0,ariaLabel:"\\u062A\\u0635\\u063A\\u064A\\u0631 \\u0627\\u0644\\u0628\\u0627\\u0628",onClick:()=>SFDoorStep(k,X,M,-1),children:"\\u2212"}),(0,a.jsx)("output",{className:"direction-value",children:SFDoorWidthLabel(M)}),(0,a.jsx)(T,{compact:!0,ariaLabel:"\\u062A\\u0643\\u0628\\u064A\\u0631 \\u0627\\u0644\\u0628\\u0627\\u0628",onClick:()=>SFDoorStep(k,X,M,1),children:"+"})]}),(0,a.jsxs)("div",{className:"inline marker-size",children:[(0,a.jsx)("span",{className:"door-tools-label",children:"\\u0627\\u0644\\u0645\\u0641\\u0635\\u0644\\u0629"}),(0,a.jsx)(T,{compact:!0,selected:!M.doors.some(D2=>D2.hinge),onClick:()=>SFDoorSet(k,X,M,"hinge",0),children:SFDoorHingeLabels(M)[0]}),(0,a.jsx)(T,{compact:!0,selected:M.doors.some(D2=>D2.hinge),onClick:()=>SFDoorSet(k,X,M,"hinge",1),children:SFDoorHingeLabels(M)[1]})]}),(0,a.jsxs)("div",{className:"inline marker-size",children:[(0,a.jsx)("span",{className:"door-tools-label",children:"\\u0627\\u0644\\u0641\\u062A\\u062D"}),(0,a.jsx)(T,{compact:!0,selected:!M.doors.some(D2=>D2.flip),onClick:()=>SFDoorSet(k,X,M,"flip",0),children:"\\u0644\\u062C\\u0648\\u0647 \\u0627\\u0644\\u063A\\u0631\\u0641\\u0629"}),(0,a.jsx)(T,{compact:!0,selected:M.doors.some(D2=>D2.flip),onClick:()=>SFDoorSet(k,X,M,"flip",1),children:"\\u0644\\u0628\\u0631\\u0647"})]})]}):null,';
replaceOnce(deleteBtn, doorBtn + deleteBtn, 'door button');

// 5) doors survive a backup round trip
replaceOnce(
  'label:Me(n.label)}',
  'label:Me(n.label),doors:Array.isArray(n.doors)?n.doors.filter(D=>D&&Number.isFinite(D.edge)&&Number.isFinite(D.t)).slice(0,12).map(D=>({edge:Math.max(0,Math.round(D.edge)),t:Math.min(1,Math.max(0,D.t)),w:Number.isFinite(D.w)?D.w:0,hinge:D.hinge?1:0,flip:D.flip?1:0})):void 0}',
  'backup',
);

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
