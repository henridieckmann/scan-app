// Gewichte der Randerkennung auf den Übungsfotos (kt*.rgba) zufällig verbessern. node test/tune_book.js <ordner> <startwert> <sekunden>
const fs=require('fs');require('../image.js');const {iou}=require('./iou.js'),I=globalThis.Img,P=I.P,d=process.argv[2],T=JSON.parse(fs.readFileSync(d+'/truth_kt.json','utf8')).map((t,i)=>({g:t.quad.map(p=>[p[0]/1080,p[1]/1920]),i})).filter((t,i)=>i%5!==process.argv[3]%5).map(t=>({...t,s:I.prepare(new Uint8Array(fs.readFileSync(`${d}/kt${t.i}.rgba`)),202,360)}));
const real=[['r0',[[.138,.277],[.74,.318],[.715,.93],[.06,.9]]],['r1',[[.08,0],[1,.02],[.876,1],[0,1]]]];if(fs.existsSync(d+'/r0s.rgba'))for(const [n,g] of real){const s=I.prepare(new Uint8Array(fs.readFileSync(`${d}/${n}s.rgba`)),202,360);for(let k=0;k<6;k++)T.push({g,s});}
if(fs.existsSync(d+'/truth_e.json'))JSON.parse(fs.readFileSync(d+'/truth_e.json','utf8')).forEach((t,i)=>{const s=I.prepare(new Uint8Array(fs.readFileSync(`${d}/es${i}.rgba`)),202,360),g=t.quad.map(p=>[p[0]/2160,p[1]/3840]);T.push({g,s},{g,s},{g,s});});
let x=+process.argv[3]*7919;const rnd=()=>(x=(x*16807)%2147483647)/2147483647,end=Date.now()+process.argv[4]*1000;
const run=()=>{let s=0;for(const t of T){const q=I.judge(t.s,202,360,{single:true}),v=q?iou(q,t.g):0;s+=v>.95?1:v>.9?.8:v>.8?.35:0}return s/T.length};
const R={jump:[6,40],neg:[0,1],rim:[.15,.75],mar:[0,1],min:[0,1],area:[0,1],asp:[0,1],dark:[.3,.8],ink:[0,.9],out:[0,1],pow:[.4,1]};let best=run(),B={...P},n=1;const start=best;
while(Date.now()<end){const c={...B};for(const k in R)if(rnd()<.35)c[k]=Math.max(R[k][0],Math.min(R[k][1],c[k]+(rnd()-.5)*(R[k][1]-R[k][0])*.5));Object.assign(P,c);const v=run();n++;if(v>best){best=v;B=c}}
console.log(JSON.stringify({start,best,n,B}));
