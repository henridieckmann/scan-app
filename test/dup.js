const fs=require('fs');require('../image.js');const I=globalThis.Img,d=process.argv[2];
const sig=(n,p,dx)=>{const q=I.detect(new Uint8Array(fs.readFileSync(`${d}/s${n}.rgba`)),360,202).map(([x,y],i)=>[x+dx*(i%2?1:-1),y+dx*(i>1?1:-1)]);
 const e=I.enhance(I.warp(new Uint8Array(fs.readFileSync(`${d}/b${n}.rgba`)),3840,2160,I.pad(q,p),4200));return I.signature(I.crop(e,0,e.w>>1));};
const a=sig(0,.012,0),b=sig(0,.018,.004),c=sig(1,.012,0),e=sig(2,.012,0);
console.log('gleiche Seite',I.similarity(a,b).toFixed(2),'andere',I.similarity(a,c).toFixed(2),I.similarity(a,e).toFixed(2),I.similarity(c,e).toFixed(2));
