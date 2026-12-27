const fs=require('fs');require('../image.js');const I=globalThis.Img,d=process.argv[2],n=process.argv[3],w=2160,h=3840,t=JSON.parse(fs.readFileSync(d+'/truth_e.json','utf8'))[n];
const sm=new Uint8Array(fs.readFileSync(`${d}/es${n}.rgba`));const B=new Uint8Array(fs.readFileSync(`${d}/e${n}.rgba`));I.detect(sm,202,360);let T=performance.now();const q0=I.detect(sm,202,360),q=q0&&I.refine(B,w,h,q0),a=performance.now()-T|0;
const e=q&&q.map((p,i)=>Math.round(Math.hypot(p[0]*w-t.quad[i][0],p[1]*h-t.quad[i][1])));
const g=I.warp(B,w,h,I.pad(q||[[0,0],[1,0],[1,1],[0,1]],.002),4200);T=performance.now();const o=I.cleanBorder(I.enhance(g));
console.log(n,t.table,t.ink,'Eckfehler px',e&&e.join(),'Erkennung ms',a,'Kontrast ms',performance.now()-T|0,'Falz',I.gutter(g).sure);fs.writeFileSync(`${d}/eo${n}_${o.w}x${o.h}.gray`,o.d);
