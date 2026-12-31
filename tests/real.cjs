// 用範例 PDF（內嵌中文字型、多頁，和正式版同類）走正式建置
const pw=require('playwright'),fs=require('fs'),[,,dir,out,eng='chromium']=process.argv;
(async()=>{const b=await pw[eng].launch();const errs=[];
for(const w of [390,320]){const c=await b.newContext({viewport:{width:w,height:w==320?568:760},deviceScaleFactor:2,serviceWorkers:'block'});const p=await c.newPage();p.on('console',m=>/error|warn/.test(m.type())&&errs.push(m.text().slice(0,200)));p.on('pageerror',e=>errs.push(''+e));
await c.route('https://accounts.google.com/**',r=>r.abort());
const fl=fs.readdirSync(dir).filter(f=>f.endsWith('.pdf')).sort();
await c.route('https://script.google.com/**',async r=>{const q=r.request().postDataJSON(),s={場次ID:'S1',活動類型:'祈福燈',年度:116,場次名稱:'116年測試',狀態:'開放報名',項目:fl.map((f,i)=>({項目代碼:'K'+i,項目名稱:'種類'+i,單價:1,排序:i,啟用:true}))};
const data={me:{Email:'a@example.com',姓名:'測',角色:'管理員',sessionToken:'s1.y',sessionExp:null},bootstrap:{場次:[s],宮址:{}},sync:{會員:[],家庭:[],報名:[],ids:{會員:[],家庭:[],報名:[]},serverTime:'2026-12-30 00:00:00'},listRosters:fl.map((f,i)=>({名冊ID:'R'+i,場次ID:'S1',種類代碼:'K'+i,檔名:f,人數:9,產生時間:'2026-12-31 10:00:00'}))}[q.action]||(q.action=='downloadRoster'?(i=>({檔名:fl[i],mime:'application/pdf',base64:fs.readFileSync(dir+'/'+fl[i]).toString('base64')}))(+(q.data||q).名冊ID.slice(1)):{});
await r.fulfill({json:{ok:true,data},headers:{'access-control-allow-origin':'*'}})});
await p.goto('http://localhost:4174/');await p.evaluate(()=>localStorage.setItem('wangmugong-app:auth',JSON.stringify({kind:'google',sessionToken:'s1.y',email:'a@example.com'})));await p.reload();await p.waitForSelector('.tabs');await p.goto('http://localhost:4174/#/rosters');await p.waitForSelector('text=種類0');await p.screenshot({path:`${out}/${eng}-${w}-list.png`});
for(let i=0;i<fl.length;i++){const t=Date.now();await p.getByRole('button',{name:'預覽'}).nth(i).click();await p.waitForSelector('.pv-page canvas',{timeout:20000});console.log(eng,w,fl[i],Date.now()-t+'ms',await p.locator('.pv-tools span').innerText());await p.waitForTimeout(300);await p.screenshot({path:`${out}/${eng}-${w}-${i}.png`});
await p.locator('.pv-body').evaluate(e=>e.scrollTo(0,e.scrollHeight));await p.waitForTimeout(500);console.log(await p.locator('.pv-tools span').innerText(),'canvases',await p.locator('.pv-page canvas').count());
for(let k=0;k<3;k++)await p.getByRole('button',{name:'放大'}).click();await p.waitForTimeout(700);if(!i)await p.screenshot({path:`${out}/${eng}-${w}-zoom.png`});
await p.goBack();await p.waitForSelector('.pv',{state:'detached'});}
await c.close()}
console.log('errs',errs);await b.close()})().catch(e=>{console.error(e);process.exit(1)})
