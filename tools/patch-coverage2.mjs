// Makes the per-room coverage percentage count only what the plan paints.
//
//   node tools/patch-coverage2.mjs <app.js in> <app.js out>
//
// The coverage number used to be angle-only: a room point counted as covered
// if it fell inside a camera's lens angle at any distance, so a camera in one
// room gave the room next door a high percentage through the wall. It now
// counts a point only when it is inside the room, inside the camera's drawn
// reach, and the straight line from the camera to it crosses no wall. The
// angles, the cones and the sampling grid are unchanged.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error('usage: node tools/patch-coverage2.mjs <app.js in> <app.js out>');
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

const oldNu =
  'function nu(e,t,n){let r={minX:Math.min(...e.points.map(u=>u.x)),maxX:Math.max(...e.points.map(u=>u.x)),minY:Math.min(...e.points.map(u=>u.y)),maxY:Math.max(...e.points.map(u=>u.y))},o=24,i=t.map(u=>{let d=Gt(qt(u));return{x:u.x,y:u.y/n,dir:u.dir,half:Hn(Zt(u),d)/2}}),l=0,s=0;for(let u=0;u<o;u+=1)for(let d=0;d<o;d+=1){let h={x:r.minX+(d+.5)/o*(r.maxX-r.minX),y:r.minY+(u+.5)/o*(r.maxY-r.minY)};if(!tu(h,e.points))continue;l+=1;let f={x:h.x,y:h.y/n};i.some(g=>{let x=f.x-g.x,k=f.y-g.y;if(Math.hypot(x,k)<1e-6)return!0;let _=Math.atan2(k,x)*180/Math.PI+90;return D0(_,g.dir)<=g.half})&&(s+=1)}return{covered:s,total:l,percent:l?Math.round(s/l*100):0}}';

const newNu = [
  'function SFWallCross(ax,ay,bx,by,cx,cy,dx,dy){',
  '  var d1=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax),d2=(bx-ax)*(dy-ay)-(by-ay)*(dx-ax),',
  '      d3=(dx-cx)*(ay-cy)-(dy-cy)*(ax-cx),d4=(dx-cx)*(by-cy)-(dy-cy)*(bx-cx);',
  '  return ((d1>1e-12&&d2<-1e-12)||(d1<-1e-12&&d2>1e-12))&&((d3>1e-12&&d4<-1e-12)||(d3<-1e-12&&d4>1e-12))',
  '}',
  'function SFWallBlocked(ax,ay,bx,by,rooms,n){',
  '  for(var r=0;r<rooms.length;r+=1){',
  '    var P=(rooms[r]&&rooms[r].points)||[];',
  '    for(var i=0;i<P.length;i+=1){',
  '      var p=P[i],q=P[(i+1)%P.length];',
  '      if(p&&q&&SFWallCross(ax,ay,bx,by,p.x,p.y/n,q.x,q.y/n))return true',
  '    }',
  '  }',
  '  return false',
  '}',
  'function nu(e,t,n,R){',
  '  let W=R||[e],',
  '      r={minX:Math.min(...e.points.map(u=>u.x)),maxX:Math.max(...e.points.map(u=>u.x)),minY:Math.min(...e.points.map(u=>u.y)),maxY:Math.max(...e.points.map(u=>u.y))},',
  '      o=24,',
  '      i=t.map(u=>{let d=Gt(qt(u));return{x:u.x,y:u.y/n,dir:u.dir,half:Hn(Zt(u),d)/2,reach:_0(u,W,n)}}),',
  '      l=0,s=0;',
  '  for(let u=0;u<o;u+=1)for(let d=0;d<o;d+=1){',
  '    let h={x:r.minX+(d+.5)/o*(r.maxX-r.minX),y:r.minY+(u+.5)/o*(r.maxY-r.minY)};',
  '    if(!tu(h,e.points))continue;',
  '    l+=1;',
  '    let f={x:h.x,y:h.y/n};',
  '    i.some(g=>{',
  '      let x=f.x-g.x,k=f.y-g.y,dd=Math.hypot(x,k);',
  '      if(dd<1e-6)return true;',
  '      if(!(g.reach>0)||dd>g.reach)return false;',
  '      let _=Math.atan2(k,x)*180/Math.PI+90;',
  '      return D0(_,g.dir)<=g.half&&!SFWallBlocked(g.x,g.y,f.x,f.y,W,n)',
  '    })&&(s+=1)',
  '  }',
  '  return {covered:s,total:l,percent:l?Math.round(s/l*100):0}',
  '}',
].join('');

replaceOnce(oldNu, newNu, 'coverage geometry');

// both callers hand the plan's rooms to the wall test
replaceOnce('let g=nu(f,u.cameras,d)', 'let g=nu(f,u.cameras,d,h||[])', 'report caller');
replaceOnce('st=nu(M,e.cameras,Er(n))', 'st=nu(M,e.cameras,Er(n),X)', 'room row caller');

checkSyntax(out, 'patched bundle');
fs.writeFileSync(outPath, out);
console.log(`wrote ${outPath}`);
