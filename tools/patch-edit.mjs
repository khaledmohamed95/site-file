// Shape editing: undo/redo with save and cancel, corner taps that select
// instead of adding, and the plan marker naming the recorder he picked.
//
//   node tools/patch-edit.mjs <app.js in> <app.js out>
//
// 1. Tapping a corner no longer adds a corner. A tap that lands near a corner
//    selects that corner (it used to count as a tap on the wall, which added a
//    new corner on top of it). Tapping a corner that is already selected
//    deletes it.
// 2. Editing a room keeps a history: every corner drag, added corner and
//    deleted corner can be stepped back (تراجع) and forward (إعادة), and
//    «إلغاء» puts the room back exactly as it was when editing started.
// 3. The recorder marker on the plan names the kind that is actually placed
//    (DVR or NVR), and a backup keeps the kind instead of resetting it.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-edit.mjs <app.js in> <app.js out>');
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

function replaceAll(anchor, replacement, label) {
  const count = out.split(anchor).length - 1;
  if (count === 0) {
    console.log(`${label}: already applied`);
    return;
  }
  out = out.split(anchor).join(replacement);
  console.log(`${label}: applied x${count}`);
}

// 1) the edit history, in module scope next to the other plan helpers
const HELPERS = [
  'var SFEdit={on:!1,room:null,stack:[],idx:-1},SFEditLast=null;',
  'function SFEditSnap(rooms,cams,id){',
  '  var R=(rooms||[]).find(function(r){return r.id===id});if(!R)return null;',
  '  return{room:{points:(R.points||[]).map(function(p){return{x:p.x,y:p.y}}),',
  '    sides:R.sides?R.sides.slice():void 0,',
  '    dims:R.dims?{w:R.dims.w,h:R.dims.h}:void 0,',
  '    doors:R.doors?R.doors.map(function(d){return{edge:d.edge,t:d.t,w:d.w}}):void 0},',
  '    cams:(cams||[]).map(function(c){return{id:c.id,x:c.x,y:c.y}})}',
  '}',
  'function SFEditSame(a,b){return !!a&&!!b&&JSON.stringify(a)===JSON.stringify(b)}',
  'function SFEditStart(rooms,cams,id){SFEdit.on=!0;SFEdit.room=id;var sn=SFEditSnap(rooms,cams,id);SFEdit.stack=sn?[sn]:[];SFEdit.idx=sn?0:-1;SFEditLast=null}',
  'function SFEditEnsure(rooms,cams,id){if(!SFEdit.on||SFEdit.room!==id)SFEditStart(rooms,cams,id)}',
  'function SFEditStop(){SFEdit.on=!1;SFEdit.room=null;SFEdit.stack=[];SFEdit.idx=-1;SFEditLast=null}',
  'function SFEditPush(rooms,cams,id){',
  '  if(!SFEdit.on||SFEdit.room!==id)return;',
  '  var sn=SFEditSnap(rooms,cams,id);if(!sn)return;',
  '  if(SFEdit.idx>=0&&SFEditSame(SFEdit.stack[SFEdit.idx],sn))return;',
  '  SFEdit.stack.length=SFEdit.idx+1;SFEdit.stack.push(sn);SFEdit.idx=SFEdit.stack.length-1',
  '}',
  'function SFEditApply(k,l,rooms,cams,id,sn){',
  '  if(!sn)return;',
  '  k((rooms||[]).map(function(R){',
  '    if(R.id!==id)return R;',
  '    return Object.assign({},R,{',
  '      points:sn.room.points.map(function(p){return{x:p.x,y:p.y}}),',
  '      sides:sn.room.sides?sn.room.sides.slice():void 0,',
  '      dims:sn.room.dims?{w:sn.room.dims.w,h:sn.room.dims.h}:void 0,',
  '      doors:sn.room.doors?sn.room.doors.map(function(d){return{edge:d.edge,t:d.t,w:d.w}}):void 0})',
  '  }));',
  '  (sn.cams||[]).forEach(function(c){',
  '    var cur=(cams||[]).find(function(x){return x.id===c.id});',
  '    if(cur&&(Math.abs(cur.x-c.x)>1e-6||Math.abs(cur.y-c.y)>1e-6))l(c.id,{x:c.x,y:c.y})',
  '  })',
  '}',
  'function SFEditUndo(k,l,rooms,cams,id){if(!SFEdit.on||SFEdit.idx<=0)return;SFEdit.idx-=1;SFEditApply(k,l,rooms,cams,id,SFEdit.stack[SFEdit.idx])}',
  'function SFEditRedo(k,l,rooms,cams,id){if(!SFEdit.on||SFEdit.idx>=SFEdit.stack.length-1)return;SFEdit.idx+=1;SFEditApply(k,l,rooms,cams,id,SFEdit.stack[SFEdit.idx])}',
  'function SFEditCancel(k,l,rooms,cams,id){if(!SFEdit.on||!SFEdit.stack.length)return;SFEditApply(k,l,rooms,cams,id,SFEdit.stack[0]);SFEditStop()}',
  'function SFEditDropCorner(k,rooms,cams,id,i){',
  '  var R=(rooms||[]).find(function(r){return r.id===id});',
  '  if(!R||!R.points||R.points.length<=3||i<0||i>=R.points.length)return;',
  '  var nx=(rooms||[]).map(function(r){',
  '    if(r.id!==id)return r;',
  '    return Object.assign({},r,{',
  '      points:r.points.filter(function(p,j){return j!==i}),',
  '      sides:r.sides?r.sides.filter(function(v,j){return j!==i}):void 0,',
  '      doors:r.doors?r.doors.map(function(d){return d.edge>i?{edge:d.edge-1,t:d.t,w:d.w}:d}):void 0})',
  '  });',
  '  k(nx);SFEditPush(nx,cams,id)',
  '}',
  'function SFEditSideApply(k,X,R,i,cams,patch){',
  '  var ca=(cams||[]).map(function(c){return{id:c.id,x:c.x,y:c.y}});',
  '  var pw=function(id,p){ca=ca.map(function(c){return c.id===id?Object.assign({},c,p):c});patch(id,p)};',
  '  var kw=function(nx){k(nx);SFEditPush(nx,ca,R.id)};',
  '  SFSideApply(kw,X,R,i,cams,pw)',
  '}',
].join('');
replaceOnce('function ou({cameras:e', HELPERS + 'function ou({cameras:e', 'edit history helpers');

// 2) the recorder marker on the plan names the kind that is placed
replaceOnce(
  '"aria-label":"\\u0645\\u0643\\u0627\\u0646 \\u062C\\u0647\\u0627\\u0632 \\u0627\\u0644\\u062A\\u0633\\u062C\\u064A\\u0644",children:(0,Y.jsx)("span",{children:"NVR"})',
  '"aria-label":m.kind==="nvr"?"' +
    E('مكان جهاز تسجيل NVR') +
    '":"' +
    E('مكان جهاز تسجيل DVR') +
    '",children:(0,Y.jsx)("span",{children:m.kind==="nvr"?"NVR":"DVR"})',
  'marker names the kind',
);

// 3) a backup keeps the recorder kind
replaceOnce(
  'recorder:t.recorder&&typeof t.recorder=="object"?{floorId:Me(t.recorder.floorId),x:ze(t.recorder.x,.5),y:ze(t.recorder.y,.5)}:void 0',
  'recorder:t.recorder&&typeof t.recorder=="object"?{floorId:Me(t.recorder.floorId),x:ze(t.recorder.x,.5),y:ze(t.recorder.y,.5),kind:t.recorder.kind==="nvr"?"nvr":"dvr"}:void 0',
  'backup keeps the kind',
);

// 4) the plan component learns when a corner drag ends
replaceOnce('onCornerAdd:k,selectedCorner:_', 'onCornerAdd:k,onCornerEnd:oe,selectedCorner:_', 'corner end prop');

// 5) a corner tap selects, and a tap on the selected corner deletes
replaceOnce(
  'onPointerDown:L=>{L.stopPropagation(),L.currentTarget.setPointerCapture(L.pointerId),F.current=z,K.current=!1,x==null||x(z)},onPointerMove:L=>{if(F.current!==z)return;L.stopPropagation();let H=Q(L.clientX,L.clientY);H&&(K.current=!0,g==null||g(z,H.x,H.y))},onPointerUp:L=>{L.stopPropagation(),F.current=null,K.current||x==null||x(z)},onPointerCancel:()=>{F.current=null}',
  'onPointerDown:L=>{L.stopPropagation(),L.currentTarget.setPointerCapture(L.pointerId),F.current=z,K.current=!1},onPointerMove:L=>{if(F.current!==z)return;L.stopPropagation();let H=Q(L.clientX,L.clientY);H&&(K.current=!0,g==null||g(z,H.x,H.y))},onPointerUp:L=>{L.stopPropagation(),F.current=null,K.current?(oe==null||oe()):(x==null||x(z))},onPointerCancel:()=>{F.current=null,K.current&&(oe==null||oe())}',
  'corner tap vs drag',
);

// 6) the corner's own hint text
replaceOnce(
  '"aria-label":`\\u0632\\u0627\\u0648\\u064A\\u0629 ${z+1}. \\u0627\\u0633\\u062D\\u0628\\u0647\\u0627 \\u0644\\u062A\\u063A\\u064A\\u064A\\u0631 \\u0627\\u0644\\u0634\\u0643\\u0644\\u060C \\u0648\\u0627\\u0636\\u063A\\u0637 \\u0639\\u0644\\u064A\\u0647\\u0627 \\u0644\\u0627\\u062E\\u062A\\u064A\\u0627\\u0631\\u0647\\u0627`',
  '"aria-label":`' +
    E('زاوية ${z+1}. اسحبها لتغيير الشكل، واضغط عليها لتختارها، واضغط عليها تاني لتحذفها') +
    '`',
  'corner hint',
);

// 7) a tap that lands next to a corner selects it instead of adding a corner
replaceOnce(
  'if(Ft>=0&&at<.07){k(Ft,j),se.current.delete(S.pointerId),me.current=null;return}',
  'if(Ft>=0&&at<.07){let vr=I.current?I.current.getBoundingClientRect():null,vi=-1,vd=1/0;' +
    'for(let vq=0;vq<Se.length;vq+=1){let vx=vr&&vr.width?(Se[vq].x-j.x)*vr.width:Se[vq].x-j.x,vy=vr&&vr.height?(Se[vq].y-j.y)*vr.height:Se[vq].y-j.y,dd=Math.hypot(vx,vy);dd<vd&&(vd=dd,vi=vq)}' +
    'if(vi>=0&&vd<30){_!==vi&&(x==null||x(vi)),se.current.delete(S.pointerId),me.current=null;return}' +
    'k(Ft,j),se.current.delete(S.pointerId),me.current=null;return}',
  'near-corner tap selects',
);

// 8) starting a room edit starts a history, and the row button saves it
replaceOnce(
  'let He=Ie===M.id?null:M.id;SFSideRoom=null;SFSideSel=null;SFSideFocus=null;S(He),L(null),P(!1),me(!1),k(X.map(R=>({...R})))',
  'let He=Ie===M.id?null:M.id;SFSideRoom=null;SFSideSel=null;SFSideFocus=null;He?SFEditStart(X,e.cameras,He):SFEditStop(),S(He),L(null),P(!1),me(!1),k(X.map(R=>({...R})))',
  'row edit starts history',
);
replaceOnce(
  'children:Ie===M.id?"\\u062A\\u0645":"\\u062A\\u0639\\u062F\\u064A\\u0644 \\u0627\\u0644\\u0632\\u0648\\u0627\\u064A\\u0627"',
  'children:Ie===M.id?"' + E('حفظ') + '":"' + E('تعديل الزوايا') + '"',
  'row button label',
);

// 9) measuring, and marking a door, also open a history for that room
replaceOnce(
  '(SFSideRoom&&(S(M.id),L(null),P(!1),me(!1)),k(X.map(R=>({...R}))))',
  '(SFSideRoom&&(S(M.id),SFEditEnsure(X,e.cameras,M.id),L(null),P(!1),me(!1)),k(X.map(R=>({...R}))))',
  'measuring starts history',
);
replaceOnce(
  '(SFDoorRoom=He,S(M.id),L(null),P(!1),me(!1))',
  '(SFDoorRoom=He,S(M.id),SFEditEnsure(X,e.cameras,M.id),L(null),P(!1),me(!1))',
  'door mode starts history',
);

// 10) the history is closed when the room is left
replaceOnce('M.id!==Ge(e)?(N(M.id),S(null),L(null),Ft(null),j(!1))', 'M.id!==Ge(e)?(N(M.id),SFEditStop(),S(null),L(null),Ft(null),j(!1))', 'floor switch ends history');
replaceOnce('au=()=>{j(!0),P(!1),me(!1),S(null),L(null),r("plan")}', 'au=()=>{j(!0),P(!1),me(!1),SFEditStop(),S(null),L(null),r("plan")}', 'recorder marking ends history');
replaceOnce('if(found){k(X.filter(R=>R.id!==found.id));Ie===found.id&&S(null);return!0}', 'if(found){k(X.filter(R=>R.id!==found.id));Ie===found.id&&(SFEditStop(),S(null));return!0}', 'room delete ends history');

// 11) a corner tap: select, or delete the selected one
replaceOnce(
  'onCornerSelect:M=>L(M),',
  'onCornerSelect:M=>{z===M?(SFEditDropCorner(k,X,e.cameras,Ie,M),L(null)):L(M)},onCornerEnd:()=>{if(SFEditLast){let nx=X.map(R=>R.id===Ie?{...R,points:SFEditLast.points,sides:SFEditLast.sides,dims:SFEditLast.dims}:R);SFEditPush(nx,e.cameras,Ie),k(nx)}SFEditLast=null},',
  'corner tap handler',
);

// 12) an added corner is one history step
replaceOnce(
  'let st=[...te.points];st.splice(M+1,0,q);let sd=te.sides?[...te.sides]:[];te.sides&&sd.splice(M+1,0,0),k(X.map(He=>He.id===te.id?{...He,points:st,sides:te.sides?sd:void 0}:He)),L(M+1)',
  'let st=[...te.points];st.splice(M+1,0,q);let sd=te.sides?[...te.sides]:[];te.sides&&sd.splice(M+1,0,0);let nx=X.map(He=>He.id===te.id?{...He,points:st,sides:te.sides?sd:void 0}:He);k(nx),SFEditPush(nx,e.cameras,te.id),L(M+1)',
  'corner add is a step',
);

// 13) a corner drag is one history step, recorded when the finger lifts
replaceOnce(
  'k(X.map(Pn=>Pn.id===st.id?{...Pn,points:He,sides:sd,dims:dm?dm:Pn.dims}:Pn))},cameras:e.cameras',
  'k(X.map(Pn=>Pn.id===st.id?{...Pn,points:He,sides:sd,dims:dm?dm:Pn.dims}:Pn)),SFEditLast={points:He,sides:sd,dims:dm?dm:st.dims}},cameras:e.cameras',
  'corner drag records its result',
);

// 14) the delete-corner button, and the Delete key, are history steps too
replaceOnce(
  'let M=X.find(te=>te.id===Ie);if(!M||z===null||M.points.length<=3)return;let q=M.points.filter((te,st)=>st!==z);k(X.map(te=>te.id===M.id?{...te,points:q,sides:te.sides?te.sides.filter((sv,si)=>si!==z):void 0}:te)),L(null)',
  'if(z===null)return;SFEditDropCorner(k,X,e.cameras,Ie,z),L(null)',
  'delete button is a step',
);
replaceOnce(
  'k(X.map(R=>R.id!==rid?R:{...R,points:R.points.filter((P,j)=>j!==ci),sides:R.sides?R.sides.filter((sv,si)=>si!==ci):void 0}));L(null);return!0',
  'SFEditDropCorner(k,X,e.cameras,rid,ci);L(null);return!0',
  'delete key is a step',
);

// 15) a wall length change is a history step, cameras included
replaceAll('sm&&SFSideApply(k,X,sm,SFSideSel,e.cameras,l)', 'sm&&SFEditSideApply(k,X,sm,SFSideSel,e.cameras,l)', 'wall length is a step');

// 16) the editing panel: undo, redo, save, cancel
replaceOnce(
  '(0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>{S(null),L(null)},children:"\\u062A\\u0645"})',
  '(0,a.jsx)(T,{compact:!0,disabled:!(SFEdit.on&&SFEdit.idx>0),onClick:()=>{SFEditUndo(k,l,X,e.cameras,Ie),L(null)},children:"' +
    E('تراجع') +
    '"}),(0,a.jsx)(T,{compact:!0,disabled:!(SFEdit.on&&SFEdit.idx<SFEdit.stack.length-1),onClick:()=>{SFEditRedo(k,l,X,e.cameras,Ie),L(null)},children:"' +
    E('إعادة') +
    '"}),(0,a.jsx)(T,{variant:"primary",compact:!0,onClick:()=>{SFEditStop(),S(null),L(null),k(X.map(R=>({...R})))},children:"' +
    E('حفظ') +
    '"}),(0,a.jsx)(T,{variant:"ghost",compact:!0,onClick:()=>{SFEditCancel(k,l,X,e.cameras,Ie),S(null),L(null)},children:"' +
    E('إلغاء') +
    '"})',
  'edit panel buttons',
);
replaceOnce(
  '\\u0648\\u0627\\u0636\\u063A\\u0637 \\u0639\\u0644\\u0649 \\u0632\\u0627\\u0648\\u064A\\u0629 \\u062A\\u062E\\u062A\\u0627\\u0631\\u0647\\u0627 \\u0648\\u062A\\u062D\\u0630\\u0641\\u0647\\u0627.',
  E('واضغط على زاوية تختارها، واضغط عليها تاني تحذفها. وكل تعديل ينفع ترجع فيه بتراجع، أو تلغيه كله بإلغاء.'),
  'edit panel hint',
);

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
