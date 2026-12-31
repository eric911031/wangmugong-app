const {webkit}=require('playwright');(async()=>{const b=await webkit.launch(),c=await b.newContext({viewport:{width:390,height:664},deviceScaleFactor:1.5,serviceWorkers:'block'}),p=await c.newPage();p.on('console',m=>console.log('C',m.text().slice(0,300)));p.on('pageerror',e=>console.log('E',e.message));
await p.goto('http://localhost:4173/');await p.click('text=進入示範版');await p.waitForSelector('.list');await p.goto('http://localhost:4173/#/rosters');await p.getByRole('button',{name:'產生全部名冊'}).click();
await p.getByRole('button',{name:'預覽'}).first().click();await p.waitForSelector('.pv-page canvas');await p.waitForTimeout(1500);
const ink=()=>p.evaluate(()=>{const c=document.querySelector('.pv-page canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0,g=0;for(let i=0;i<d.length;i+=4){if(d[i]<140)n++;if(d[i]<200)g++}return [c.width,c.height,n/(d.length/4),g/(d.length/4)]});
console.log('INK',await ink());
const r=await p.evaluate(async()=>{const x=await window.__mock.call('downloadRoster',{名冊ID:'S116-LAMP:LAMP_GUANGMING'});return x.base64.length});console.log('PDF',r);
const s=await p.screenshot({type:'jpeg',quality:50});console.log('@@IMG'+s.toString('base64')+'@@END');await b.close()})().catch(e=>{console.log(e);})
