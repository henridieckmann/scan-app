const inside=(q,x,y)=>{let r=false;for(let i=0,j=3;i<4;j=i++){const a=q[i],b=q[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])r=!r}return r};
exports.iou=(a,b)=>{let i=0,u=0;for(let y=.5;y<160;y++)for(let x=.5;x<90;x++){const p=inside(a,x/90,y/160),q=inside(b,x/90,y/160);if(p&&q)i++;if(p||q)u++}return u?i/u:0};
