// Several screenshots from ONE page load (much faster than one shot.mjs run per view). 800x450, UI hidden, time frozen.
// Usage: node scripts/views.mjs <absOutDir> "x,y,z,tx,tz[,ty][@hour]" ...   -> v0.png, v1.png ... + draw calls, build and district reports
// Camera control keeps the eye above its minimum height; the printed cam is where it really stood.
import { createServer } from 'vite'; import { chromium } from 'playwright-core'; import fs from 'node:fs';
const [out,...views]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const server=await createServer({server:{port:0,host:'127.0.0.1',hmr:false,watch:null},logLevel:'error'});await server.listen();
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
const p=await b.newPage({viewport:{width:800,height:450}});const err=[];p.on('console',m=>{if(m.type()=='error'||m.type()=='warning')err.push(m.text().slice(0,300))});p.on('pageerror',e=>err.push('PAGE '+e.message));
await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/?shot&cam=${views[0].split('@')[0]}&t=10`,{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__ready===true,null,{timeout:120000});await p.evaluate(()=>{window.__city.timeSpeed=0;document.getElementById('ui-root').style.display='none'});
let i=0;for(const v of views){const [c,h]=v.split('@');const [x,y,z,tx,tz,ty]=c.split(',').map(Number);
await p.evaluate(([x,y,z,tx,ty,tz,h])=>{const c=window.__city;c.camera.position.set(x,y,z);c.controls.target.set(tx,ty,tz);c.setTime(h);c.controls.update();c.lod.update()},[x,y,z,tx,ty||0,tz,+(h||10)]);
await p.waitForTimeout(2200);await p.screenshot({path:`${out}/v${i}.png`});
console.log(i,v,JSON.stringify(await p.evaluate(()=>{const c=window.__city,r=c.renderer.info.render,q=c.camera.position;return{calls:r.calls,tris:r.triangles,cam:[q.x|0,q.y|0,q.z|0]}})));i++}
console.log('not ok:',JSON.stringify(await p.evaluate(()=>window.__buildReport.filter(r=>r[1]!=='ok'))),'\ndistricts:',JSON.stringify(await p.evaluate(()=>window.__city.districtReport||null)),'\nconsole:',err.join('\n'));await b.close();await server.close();process.exit(err.some(e=>e.startsWith('PAGE'))?1:0);
