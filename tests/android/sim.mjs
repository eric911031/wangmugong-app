// Android 模擬器：Chrome 加到主畫面後，從圖示打開線上示範版（虛構資料）逐項測。登入頁只看到 Google 畫面為止，不輸入帳號。
import { remote } from 'webdriverio';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.argv[2] || 'out'; fs.mkdirSync(OUT, { recursive: true });
const sh = c => execSync(c, { encoding: 'utf8' }).trim(), adb = c => sh(`adb shell ${c}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LIVE = 'https://eric911031.github.io/wangmugong-app/', DEMO = LIVE + 'demo/', CH = 'com.android.chrome';
console.log('Android', adb('getprop ro.build.version.release'), adb(`dumpsys package ${CH} | grep -m1 versionName`));
adb(`"echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"`); adb(`am set-debug-app --persistent ${CH}`);
adb('settings put global hide_error_dialogs 1'); await sleep(30000); // 剛開機很慢，等系統安靜下來
const ap = spawn('appium', ['--log-level', 'error', '--relaxed-security'], { stdio: ['ignore', fs.openSync(OUT + '/appium.log', 'w'), 'inherit'] });
await sleep(8000);
const d = await remote({ port: 4723, logLevel: 'error', connectionRetryTimeout: 300000, capabilities: { platformName: 'Android', 'appium:automationName': 'UiAutomator2', 'appium:noReset': true, 'appium:newCommandTimeout': 600, 'appium:autoGrantPermissions': true, 'appium:uiautomator2ServerLaunchTimeout': 120000, 'appium:adbExecTimeout': 120000 } });
let k = 0;
const shot = async n => { k++; try { await d.saveScreenshot(`${OUT}/${String(k).padStart(2, '0')}-${n}.png`); } catch {} try { fs.writeFileSync(`${OUT}/${String(k).padStart(2, '0')}-${n}.xml`, await d.getPageSource()); } catch {} };
const eq = (...l) => '//*[' + l.map(t => `@text="${t}" or @content-desc="${t}"`).join(' or ') + ']', like = (...l) => '//*[' + l.map(t => `contains(@text,"${t}") or contains(@content-desc,"${t}")`).join(' or ') + ']';
async function seek(x, ms = 10000) { const t = Date.now(); do { const l = await d.$$(x); const n = await l.length; if (n) return l[n - 1]; await sleep(300); } while (Date.now() - t < ms); return null; }
async function has(t, ms) { const e = await seek(like(t), ms); if (!e) throw new Error('看不到：' + t); return e; }
async function tap(...l) { const e = await seek(eq(...l)) || await seek(like(...l), 1500); if (!e) throw new Error('找不到按鈕：' + l.join('／')); await e.click(); await sleep(700); }
const drag = (y1, y2, x1 = 540, x2 = 540) => { adb(`input swipe ${x1} ${y1} ${x2} ${y2} 400`); return sleep(700); };
async function tapScroll(...l) { for (let i = 0; i < 8; i++) { const e = await seek(eq(...l), 1000); if (e) { await e.click(); return sleep(700); } await drag(1500, 800); } throw new Error('捲動後仍找不到：' + l.join('／')); }
const open = async u => { adb(`am start -a android.intent.action.VIEW -d '${u}' ${CH}`); await sleep(7000); for (const t of ['Wait', 'Use without an account', 'No thanks', 'Got it', 'Not now']) { const e = await seek(eq(t), 700); if (e) { await e.click(); await sleep(1500); } } };
const home = async () => { adb('input keyevent HOME'); await sleep(1500); };
async function addHome(u, name) {
  await open(u); await shot('chrome-' + name);
  await tap('Customize and control Google Chrome', 'More options'); await sleep(800); await shot('menu');
  const e = await seek(like('Add to Home screen', 'Install app', 'Add to home screen')); if (!e) throw new Error('選單沒有加到主畫面'); await e.click(); await sleep(2500); await shot('add');
  for (const t of ['Install', 'Add', 'Install', 'Add to home screen', 'Add automatically', 'Add']) { const b = await seek(eq(t), 1500); if (b) { console.log('   按', t); await b.click(); await sleep(2500); await shot('add-' + t); } }
  await sleep(12000); await home(); await shot('icon-' + name);
}
async function launch(name) {
  await home(); let e = await seek(eq(name), 1500);
  for (let i = 0; !e && i < 3; i++) { await drag(1200, 1200, 950, 150); e = await seek(eq(name), 1200); }
  if (!e) { await home(); await drag(1900, 500); e = await seek(eq(name), 2000); for (let i = 0; !e && i < 3; i++) { await drag(1700, 700); e = await seek(eq(name), 1000); } }
  if (!e) { await shot('no-icon'); throw new Error('主畫面和程式清單都沒有圖示 ' + name); } await e.click(); await sleep(5000);
}
const quit = async () => { await home(); adb(`am force-stop ${CH}`); for (const p of adb('pm list packages').split('\n').filter(x => /webapk/.test(x))) adb(`am force-stop ${p.replace('package:', '').trim()}`); await sleep(1000); };
// 模擬器讀到的畫面文字有時沒更新，彈出視窗改用 Chrome 除錯連線讀內容；點擊仍是真的觸控
async function cdp(method, params) {
  sh('adb forward tcp:9222 localabstract:chrome_devtools_remote');
  const l = (await (await fetch('http://127.0.0.1:9222/json')).json()).filter(t => t.type === 'page' && t.url.includes('/wangmugong-app/'));
  let last;
  for (const t of l) {
    const r = await new Promise((ok, no) => { const w = new WebSocket(t.webSocketDebuggerUrl); w.onopen = () => { w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.visibilityState' } })); }; w.onerror = no; setTimeout(() => no(new Error('除錯連線逾時')), 8000);
      w.onmessage = m => { const x = JSON.parse(m.data); if (x.id === 1) { if (x.result.result.value !== 'visible') { w.close(); ok(null); } else w.send(JSON.stringify({ id: 2, method, params })); } if (x.id === 2) { w.close(); ok({ v: x.result }); } }; });
    if (r) last = r;
  }
  if (!last) throw new Error('除錯連線找不到 App 畫面'); return last.v;
}
const ev = async x => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true })).result.value;
async function text(t, ms = 10000) { const e = Date.now() + ms; let b = ''; while (Date.now() < e) { b = await ev('document.body.innerText'); if (b.includes(t)) return; await sleep(400); } throw new Error('看不到：' + t); }
let top0 = 0;
async function touch(find) { // 網頁座標換成螢幕座標後真的點下去
  const r = await ev(`(() => { const e = ${find}; if (!e) return null; const b = e.getBoundingClientRect(), v = visualViewport; return { x: b.x + b.width / 2, y: b.y + b.height / 2 - v.offsetTop, h: v.height, w: innerWidth, H: screen.height, k: innerHeight }; })()`);
  if (!r) throw new Error('網頁裡找不到 ' + find);
  if (r.y > r.h) throw new Error('按鈕被鍵盤蓋住：' + find);
  const f = 1080 / r.w; top0 ||= Math.round(2400 - 63 - r.k * f); // 網頁下緣＝手勢列上緣
  adb(`input tap ${Math.round(r.x * f)} ${Math.round(r.y * f + top0)}`); await sleep(900);
}
async function newFamily(n) {
  await touch(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('新增家庭'))`); await text('家庭名稱'); await touch(`document.querySelector('.modal input')`); await sleep(1500);
  if (await ev('document.activeElement.tagName') !== 'INPUT') throw new Error('點欄位後沒有取得輸入焦點');
  console.log('   鍵盤打開：', /mInputShown=true/.test(adb('dumpsys input_method | grep mInputShown')), '可見高度', await ev('visualViewport.height + "/" + screen.height'));
  await cdp('Input.insertText', { text: n }); await sleep(600); await shot('keyboard');
  await touch(`[...document.querySelectorAll('.modal button')].find(b => b.innerText === '儲存')`); await text('成員 0 人'); await sleep(800);
  if (await ev(`!!document.querySelector('.dialog')`)) throw new Error('存好後誤跳提醒'); await shot('family-saved');
}
const res = [];
async function T(n, f) { try { await f(); console.log('PASS', n); res.push(['PASS', n]); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n')[0]); res.push(['FAIL', n]); await shot('FAIL'); } }
const N = '王母宮示範';
await T('加到主畫面，從圖示打開，沒有網址列', async () => { await addHome(DEMO, N); await launch(N); await shot('standalone'); await has('進入示範版'); console.log('   安裝成 App：', /webapk/.test(adb('pm list packages'))); if ((await d.$$('//*[contains(@resource-id,"url_bar")]').length)) throw new Error('有網址列'); });
await T('登入後看到會員清單；關掉重開不用再登入', async () => { await tap('進入示範版'); await has('尤大寶', 15000); await quit(); await launch(N); await has('尤大寶', 15000); await shot('members'); });
await T('新增家庭：鍵盤輸入中文，存好後不誤跳提醒', async () => { await newFamily('測試家'); });
await T('名冊：產生、下載、分享選單、存到手機', async () => { await quit(); await launch(N); await tap('更多'); await tap('名冊'); await tap('產生全部名冊'); await has('沒有列入', 15000); await (await d.$$(eq('下載')))[0].click(); await sleep(700); await has('名冊已準備好'); await shot('roster-ready'); await tap('列印、傳送或儲存'); await sleep(3000); await shot('roster-share'); adb('input keyevent BACK'); await sleep(1500); await tap('存到這支手機'); await sleep(5000); await shot('roster-save'); const l = adb('ls /sdcard/Download'); console.log('   下載資料夾：', l); if (!/\.pdf/.test(l)) throw new Error('下載資料夾沒有 PDF'); });
await T('電話旁的撥號按鈕會開到電話程式，不會直接撥出', async () => { await quit(); await launch(N); await tap('尤大寶'); await has('打電話'); await shot('member'); await tap('打電話'); await sleep(3000); await shot('dial'); const f = adb("dumpsys window | grep mCurrentFocus"); console.log('   目前畫面', f); if (!/dialer/i.test(f)) throw new Error('沒有開到電話程式'); });
await T('飛航模式：關掉重開看得到資料、能新增、收款停用；恢復後自動上傳', async () => {
  await quit(); adb('cmd connectivity airplane-mode enable'); await sleep(4000);
  try { await launch(N); await has('尤大寶', 15000); await has('離線'); await shot('offline'); await newFamily('測試補送家'); await text('離線 1'); await shot('offline-queued'); await quit(); await launch(N); await text('離線 1', 15000); await tap('測試補送家').catch(() => {}); await shot('offline-reopen'); }
  finally { adb('cmd connectivity airplane-mode disable'); await sleep(15000); }
  await shot('online-again'); const b = await ev("document.querySelector('.hdr').innerText"); console.log('   恢復後標題列', b.replace(/\\n/g, ' ')); await cdp('Runtime.evaluate', { expression: "location.hash = '#/queue'" }); await sleep(1500); console.log('   待上傳頁', (await ev("document.querySelector('main').innerText")).slice(0, 80)); if (/離線|待上傳 \d/.test(b)) throw new Error('恢復網路後沒有自動上傳');
});
await T('測試版登入：主畫面 App 的 Google 按鈕與備用方式會開到 Google', async () => {
  await quit(); await addHome(LIVE, '王母宮報名'); await launch('王母宮報名'); await sleep(4000); await shot('live'); const g = await seek('//android.widget.Button[contains(@text,"Google")]', 5000); console.log('   Google 按鈕', g && await g.getText()); if (g) await g.click(); else adb('input tap 540 1134'); await sleep(8000); await shot('live-popup'); await quit(); await launch('王母宮報名'); await tap('上面的按鈕沒反應，換一種方式登入'); await sleep(8000); await shot('live-redirect');
  if (!await seek(like('Sign in', 'Email or phone', '登入'), 3000) || await seek(like('redirect_uri_mismatch', 'Error 400', 'Access blocked'), 500)) throw new Error('Google 登入畫面不正常');
});
console.log(res.map(r => r.join(' ')).join('\n')); await d.deleteSession().catch(() => {}); ap.kill(); process.exit(0);
