// Echte Touch-Gesten in unsichtbarem Edge gegen den lokalen Testserver (Port 8766). Aufruf: node test/gesten.js <ordner für bilder>
const PORT=process.env.PORT||'9378';
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path');
const exe=['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(f=>fs.existsSync(f));
const p=spawn(exe,['--headless=new','--remote-debugging-port='+PORT+'','--user-data-dir='+fs.mkdtempSync(path.join(os.tmpdir(),'gesten-')),'--no-first-run','--window-size=393,852','about:blank'],{stdio:'ignore'}),z=t=>new Promise(r=>setTimeout(r,t));
setTimeout(()=>{console.log('ABBRUCH: Zeit um');p.kill();process.exit(2)},55000);
let bad=0;const ok=(n,c,x)=>{if(!c)bad++;console.log(c?'ok  ':'FEHLER',n,x===undefined?'':JSON.stringify(x))};
(async()=>{try{
 let l;for(let i=0;i<40&&!l;i++){await z(250);l=await fetch('http://127.0.0.1:'+PORT+'/json').then(r=>r.json()).catch(()=>null)}
 const ws=new WebSocket(l.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const w={},errs=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.exception?.description);if(w[m.id])w[m.id](m.result||m.error)};
 const c=(method,params={})=>new Promise(r=>{w[++n]=r;ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async x=>{const r=await c('Runtime.evaluate',{expression:`(async()=>{${x}})()`,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception.description);return r.result.value};
 const T=async(type,x,y)=>{const a=await Promise.race([c('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y}]}).then(()=>1),z(400)]);if(!a)console.log('  keine Bestätigung:',type,x|0,y|0)};
 const move=async(a,b,k=10)=>{for(let i=1;i<=k;i++){await T('touchMove',a[0]+(b[0]-a[0])*i/k,a[1]+(b[1]-a[1])*i/k);await z(16)}};
 const at=(t,sel='.row')=>ev(`const e=[...document.querySelectorAll('${sel}')].find(e=>e.innerText.includes(${JSON.stringify(t)}));if(!e)throw new Error('fehlt: ${t}');if(e.closest('#docs'))e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width*.6,r.y+r.height/2]`);
 const tap=async(t,sel)=>{const a=await at(t,sel);await T('touchStart',...a);await z(40);await T('touchEnd');await z(350)};
 const swipe=async(t,d)=>{const a=await at(t);await T('touchStart',...a);await move(a,[a[0]+d,a[1]+4]);await T('touchEnd');await z(350)};
 const drag=async(t,to,stop,sel)=>{const a=await at(t);await T('touchStart',...a);await z(550);const b0=[a[0]+6,a[1]-14];await move(a,b0,3);const b=await at(to,sel);await move(b0,b,14);if(stop)await stop();await T('touchEnd');await z(450)};
 const rows=()=>ev(`return [...$('docs').children].map(b=>(b.querySelector('b')||b).textContent)`),shot=async f=>fs.writeFileSync(path.join(process.argv[2],f+'.png'),Buffer.from((await c('Page.captureScreenshot')).data,'base64'));
 await c('Runtime.enable');await c('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1.5,mobile:true});await c('Emulation.setTouchEmulationEnabled',{enabled:true});await c('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
 await c('Page.navigate',{url:'http://localhost:8766/'});await z(1800);
 await ev(`const c=new OffscreenCanvas(110,150),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,110,150);x.fillStyle='#333';for(let i=0;i<14;i++)x.fillRect(14,14+i*9,82,3);const th=await(await c.convertToBlob({type:'image/jpeg'})).arrayBuffer();
  await S.tx(s=>{s.folders.put({id:'fa',name:'Biologie',created:1});s.folders.put({id:'fb',name:'Roman',created:2});for(let i=1;i<=14;i++){const id='d'+i;s.docs.put({id,name:'Scan '+i,created:i,changed:1e12-i,double:false});s.pages.put({id:'p'+i,doc:id,shot:'s'+i,side:0,ord:10,w:110,h:150,thumb:th,ocr:1,words:0});s.blobs.put(th,'p:p'+i);}});await home();`);
 if(process.env.NUR==='scroll'){for(const ohne of [0,1]){if(ohne)await ev('gStart=()=>false;gMove=()=>false;');for(const start of ['Scan 3','Scan 5']){await ev(`$('docs').scrollTop=0`);await z(150);const a=await at(start);await T('touchStart',...a);for(let i=1;i<=13;i++){await T('touchMove',a[0]+2,a[1]-20*i);await z(16)}await T('touchEnd');await z(500);console.log(ohne?'ohne Gesten':'mit Gesten',start,await ev(`return $('docs').scrollTop`));}}return;}
 if(process.env.NUR==='menu'){const sc=async(n,k)=>{await ev(`$('docs').scrollTop=0`);await z(150);const a=await at(n);await T('touchStart',...a);for(let i=1;i<=k;i++){await T('touchMove',a[0]+2,a[1]-260*i/k);await z(16)}await T('touchEnd');await z(500);return ev(`return $('docs').scrollTop`)};
  console.log('vorher',await sc('Scan 5',13),'in 10 Schritten',await sc('Scan 5',10));
  const h=await at('Scan 5');await T('touchStart',...h);await z(600);await T('touchEnd');await z(500);await tap('Abbrechen','#sheet button');console.log('nach Menü',await sc('Scan 5',10),await sc('Scan 5',10),await sc('Scan 3',10));return;}
 await swipe('Biologie',-150);await shot('wischen');ok('Wischen öffnet Aktionen',await ev(`return !!document.querySelector('.row.open')`));
 await tap('Scan 1');ok('Antippen schließt nur',await ev(`return !document.querySelector('.row.open')&&screen==='home'`));
 await swipe('Biologie',-150);await tap('Umbenennen','.row.open .acts button');await ev(`document.querySelector('#sheet input').value='Bio LK';document.querySelector('#sheet button').click()`);await z(300);ok('Umbenennen',(await rows())[0]==='Bio LK');
 await drag('Scan 2','Roman',()=>shot('ziehen'));let r=await rows();ok('Ziehen in Ordner',!r.includes('Scan 2')&&await ev(`return shelf.docs.find(d=>d.id==='d2').folder`)==='fb',await ev(`return $('toast').innerText`));
 await tap('Rückgängig','#toast button');ok('Rückgängig',(await rows()).includes('Scan 2'));
 await drag('Scan 2','Roman');await tap('Roman');ok('Tippen öffnet Ordner',await ev(`return $('homeName').textContent`)==='Roman',await rows());
 await drag('Scan 2','Hierher','', '#dropOut');ok('Aus Ordner ziehen',await ev(`return !shelf.docs.find(d=>d.id==='d2').folder`));
 await tap('Scans','#homeBack');await swipe('Scan 3',-150);await tap('Archivieren','.row.open .acts button');await swipe('Roman',-150);await tap('Archivieren','.row.open .acts button');r=await rows();ok('Archivieren',!r.includes('Scan 3')&&!r.includes('Roman')&&r.at(-1)==='Archiv (2)');
 await ev(`$('docs').lastElementChild.click()`);await z(200);await shot('archiv');ok('Archiv',(await rows()).join()==='Roman,Scan 3');
 await swipe('Roman',-150);await tap('Zurückholen','.row.open .acts button');await swipe('Scan 3',-150);await tap('Zurückholen','.row.open .acts button');ok('Zurückholen',(await rows()).includes('Scan 3')&&await ev(`return folder===null`));
 await swipe('Scan 4',-150);await tap('Löschen','.row.open .acts button');ok('Löschen fragt nach',/Scan 4.*löschen/s.test(await ev(`return $('sheet').innerText`)));await tap('Endgültig','#sheet button');ok('Gelöscht',!(await rows()).includes('Scan 4'));
 {const a=await at('Scan 5');await T('touchStart',...a);await z(600);await T('touchEnd');await z(500);ok('Halten zeigt Menü',await ev(`return $('sheet').open&&/In Ordner verschieben/.test($('sheet').innerText)`));await tap('Abbrechen','#sheet button');}
 {const a=await at('Scan 6');console.log('     unter dem Finger:',await ev(`const e=document.elementFromPoint(${a});return (e.closest('#toast')?'Meldung':e.closest('.row')?'Zeile':e.id||e.tagName)`));await T('touchStart',...a);await move(a,[a[0]+3,a[1]-260]);await T('touchEnd');await z(500);ok('Scrollen geht weiter',await ev(`return $('docs').scrollTop>100&&screen==='home'&&!$('sheet').open`),await ev(`const d=$('docs');return [d.scrollTop,d.scrollHeight,d.clientHeight,screen,$('sheet').open,G.mode,${a[1]}]`));await ev(`$('docs').scrollTop=0`);await z(100);}
 await ev(`$('homeSel').click();for(const t of ['Scan 7','Scan 8'])[...document.querySelectorAll('.row')].find(r=>r.querySelector('b').textContent===t).lastElementChild.click()`);await drag('Scan 7','Bio LK');ok('Mehrere ziehen',await ev(`return inFolder('fa').length`)===2,await ev(`return [screen,hsel&&[...hsel],G.mode,inFolder('fa').length]`));
 {const a=await at('Bio LK');await T('touchStart',...a);await z(550);await move(a,[a[0],a[1]+80]);await T('touchEnd');await z(300);ok('Ordner nicht in Ordner',await ev(`return shelf.folders.length===2&&!document.getElementById('ghost')`));}
 await tap('Scan 9');ok('Tippen öffnet Scan',await ev(`return screen==='doc'&&doc.name==='Scan 9'`),await ev(`return [screen,hsel&&[...hsel],G.mode]`));await shot('ende');ok('keine Skriptfehler',!errs.length,errs);
}catch(e){bad++;console.log('ABBRUCH',e.message)}finally{p.kill();process.exit(bad?1:0)}})();
