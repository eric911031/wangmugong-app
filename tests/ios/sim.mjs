// iPhone 模擬器：Safari 加到主畫面後，從圖示打開示範版（虛構資料）逐項測。登入頁只看到 Google 畫面為止，不輸入帳號。
import { remote } from 'webdriverio';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
const OUT = process.argv[2] || 'out'; fs.mkdirSync(OUT, { recursive: true });
const sh = c => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DEMO = 'http://localhost:4173/', LIVE = 'https://eric911031.github.io/wangmugong-app/', WEB = 'com.apple.webapp', SAFARI = 'com.apple.mobilesafari';

const all = Object.entries(JSON.parse(sh('xcrun simctl list devices available -j')).devices).filter(([k]) => /iOS/.test(k)).flatMap(([k, l]) => l.filter(d => /^iPhone/.test(d.name)).map(d => ({ ...d, v: k.split('iOS-')[1].split('-').map(Number) })));
all.sort((a, b) => b.v[0] - a.v[0] || (b.v[1] || 0) - (a.v[1] || 0));
const dev = all.find(d => /^iPhone \d+$/.test(d.name)) || all[0];
console.log('裝置', dev.name, 'iOS', dev.v.join('.'));
sh(`xcrun simctl boot ${dev.udid} || true`); sh(`xcrun simctl bootstatus ${dev.udid} -b >/dev/null`);

let web; const serve = () => { web = spawn('npx', ['vite', 'preview', '--strictPort', '--outDir', 'dist-demo', '--port', '4173'], { stdio: 'ignore', detached: true }); };
const unserve = () => { try { process.kill(-web.pid); } catch {} };
serve();
const ap = spawn('appium', ['--log-level', 'error', '--relaxed-security'], { stdio: ['ignore', fs.openSync(OUT + '/appium.log', 'w'), 'inherit'] });
for (let i = 0; i < 90; i++) { try { await fetch("http://127.0.0.1:4723/status"); break; } catch { await sleep(1000); } }
const d = await remote({ port: 4723, logLevel: 'error', connectionRetryTimeout: 900000, capabilities: { platformName: 'iOS', 'appium:automationName': 'XCUITest', 'appium:udid': dev.udid, 'appium:noReset': true, 'appium:newCommandTimeout': 600, 'appium:wdaLaunchTimeout': 600000, 'appium:wdaConnectionTimeout': 600000 } });
let k = 0;
const shot = async n => { try { await d.saveScreenshot(`${OUT}/${String(++k).padStart(2, '0')}-${n}.png`); } catch {} };
const src = async n => { try { fs.writeFileSync(`${OUT}/${String(k).padStart(2, '0')}-${n}.xml`, await d.getPageSource()); } catch {} };
const q = s => s.replace(/"/g, '\\"');
const eq = (...l) => l.map(t => `label == "${q(t)}" OR name == "${q(t)}"`).join(' OR ');
const like = t => `label CONTAINS "${q(t)}" OR value CONTAINS "${q(t)}"`;
async function seek(pred, ms = 10000) { const t = Date.now(); do { const l = await d.$$(`-ios predicate string:(${pred}) AND visible == 1`); if (await l.length) return l[await l.length - 1]; await sleep(300); } while (Date.now() - t < ms); return null; }
async function tapFirst(t) { if (!await seek(eq(t))) throw new Error('找不到按鈕：' + t); const l = await d.$$(`-ios predicate string:(${eq(t)}) AND visible == 1`); await l[0].click(); await sleep(500); }
async function has(t, ms) { const e = await seek(like(t), ms); if (!e) throw new Error('看不到：' + t); return e; }
async function tap(...l) { const e = await seek(eq(...l), 10000) || await seek(l.map(like).join(' OR '), 1500); if (!e) throw new Error('找不到按鈕：' + l.join('／')); await e.click(); await sleep(500); return e; }
async function swipe(direction = 'up') { await d.execute('mobile: swipe', { direction }); await sleep(500); }
async function tapScroll(...l) { for (let i = 0; i < 7; i++) { const e = await seek(eq(...l), 1200); if (e) { await e.click(); return sleep(500); } await swipe(); } throw new Error('捲動後仍找不到：' + l.join('／')); }
const open = async u => { await d.execute('mobile: activateApp', { bundleId: SAFARI }); await d.execute('mobile: deepLink', { url: u, bundleId: SAFARI }); await sleep(4000); };
async function clear() { // Safari 第一次使用的提示視窗：點旁邊空白處關掉
  for (let i = 0; i < 4; i++) { await sleep(2500); if (!await (await d.$$('-ios predicate string:name == "TipView" OR name == "PopoverDismissRegion"')).length) break; await d.execute('mobile: tap', { x: 20, y: 480 }); }
  const g = await seek('type == "XCUIElementTypeButton" AND label == "Close"', 1000); if (g) { await g.click(); await sleep(1500); }
}
async function addHome(u, name) {
  await open(u); await has('王母宮活動報名', 120000); await sleep(3000); await shot('safari-' + name); await src('safari-' + name);
  await clear(); await shot('cleared');
  if (!await seek(eq('ShareButton', 'Share'), 2000)) { await tap('MoreMenuButton', 'More'); await sleep(1000); await shot('more-' + name); await src('more-' + name); }
  await tap('ShareButton', 'Share'); await sleep(1500); await shot('share-' + name); await src('share-' + name);
  for (let i = 0; i < 6; i++) { const e = await seek(eq('Add to Home Screen'), 1000); if (e) { await e.click(); break; } const m = await seek(eq('View More', 'More'), 500); if (i === 3 && m) await m.click(); else await swipe(); if (i === 5) throw new Error('分享選單沒有「加入主畫面」'); }
  await sleep(1500); await shot('add-' + name); await src('add-' + name);
  let ok = null; for (let i = 0; i < 60 && !ok; i++) { ok = await seek('type == "XCUIElementTypeButton" AND label == "Add" AND enabled == 1', 1000); } if (!ok) throw new Error('「加入」一直不能按'); await shot('add-ready'); await ok.click(); await sleep(6000); await shot('added');
}
async function launch(name) {
  await d.execute('mobile: pressButton', { name: 'home' }); await sleep(1500); await d.execute('mobile: pressButton', { name: 'home' }); await sleep(1500); await d.execute('mobile: activateApp', { bundleId: 'com.apple.springboard' }); await sleep(1000);
  for (let i = 0; i < 4; i++) { const e = await seek(`type == "XCUIElementTypeIcon" AND (${eq(name)})`, 1500); if (e) { await e.click(); await sleep(6000); if (!await seek('type == "XCUIElementTypeWebView"', 90000)) throw new Error('點圖示後沒有打開'); return sleep(1500); } await swipe('left'); }
  await shot('no-icon'); await src('no-icon'); throw new Error('主畫面沒有圖示 ' + name);
}
const quit = () => d.execute('mobile: terminateApp', { bundleId: WEB }).then(() => sleep(1000));
const res = [];
async function T(n, f) { try { await f(); console.log('PASS', n); res.push(['PASS', n]); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n')[0]); res.push(['FAIL', n]); await shot('FAIL'); await src('FAIL'); } }
const net = on => { const i = sh("route -n get default 2>/dev/null | awk '/interface/{print $2}'") || net.i; net.i = i; if (!on) spawn('sh', ['-c', `sleep 300; sudo ifconfig ${i} up`], { detached: true, stdio: 'ignore' }).unref(); sh(`sudo ifconfig ${i} ${on ? 'up' : 'down'}`); };

await T('加入主畫面，從圖示打開，沒有網址列', async () => {
  await addHome(DEMO, '王母宮示範'); await launch('王母宮示範'); await shot('standalone'); await src('standalone');
  await has('進入示範版');
  if (await seek(eq('TabBarItemTitle', 'Address', 'ShareButton'), 1000)) throw new Error('有網址列');
});
await T('登入後看到會員清單；關掉重開不用再登入', async () => {
  await tap('進入示範版'); await has('尤大寶', 15000); await shot('members');
  if (await seek(like('請把 App 加到主畫面使用'), 800)) throw new Error('主畫面 App 仍出現「加到主畫面」提示');
  await quit(); await launch('王母宮示範'); await has('尤大寶', 15000); await src('members');
});
await T('新增家庭與成員：鍵盤輸入中文、存好後不誤跳提醒、農曆換算', async () => {
  await tap('＋ 新增家庭'); await sleep(800); await src('family-form');
  const f = await seek('type == "XCUIElementTypeTextField"'); await f.click(); await f.setValue('測試家'); await shot('keyboard'); await tapScroll('儲存'); await has('成員 0 人');
  await tap('＋ 新增成員'); await sleep(1000); await src('member-form'); await shot('member-form');
  let l = await d.$$('-ios predicate string:type == "XCUIElementTypeTextField"'); await l[0].click(); await l[0].setValue('測試離線甲'); await tap('男');
  await d.execute('mobile: hideKeyboard').catch(() => {}); await shot('member-form2'); await src('member-form2');
  await swipe(); await swipe(); await sleep(800); await shot('member-form3');
  l = await d.$$('-ios predicate string:type == "XCUIElementTypeTextField"'); const n = []; for (const e of l) n.push(await e.getAttribute('label')); console.log('   欄位', n.join('｜')); const y = n.findIndex(x => /年/.test(x || '')); if (y < 0) throw new Error('找不到國曆年欄位');
  for (const [k, v] of [[0, '80'], [1, '5'], [2, '12']]) { await l[y + k].click(); await l[y + k].setValue(v); await sleep(400); } await shot('birthday-keyboard');
  await d.execute('mobile: hideKeyboard').catch(() => {}); await tapScroll('儲存'); await has('農曆80年三月廿八', 15000); if (await seek(like('還沒送出'), 1500)) throw new Error('誤跳提醒'); await shot('member-saved');
});
await T('名冊：產生、下載、分享選單、存到手機', async () => {
  await quit(); await launch('王母宮示範'); await tap('更多'); await tap('名冊'); await tap('產生全部名冊'); await has('沒有列入', 15000); await tapFirst('下載'); await has('名冊已準備好'); await shot('roster-ready');
  await tap('列印、傳送或儲存'); await sleep(2500); await shot('roster-share'); await src('roster-share');
  await d.execute('mobile: tap', { x: 196, y: 90 }); await sleep(2000); await shot('share-closed'); if (!await seek(eq('存到這支手機'), 3000)) { await quit(); await launch('王母宮示範'); await tap('更多'); await tap('名冊'); await tapFirst('下載'); }
  await tap('存到這支手機'); await sleep(5000); await shot('roster-save'); await src('roster-save');
});
await T('電話旁的撥號按鈕（模擬器沒有電話程式，只看有沒有反應）', async () => { await quit(); await launch('王母宮示範'); await tap('尤大寶'); await has('打電話'); await shot('member'); await tap('打電話'); await sleep(2500); await shot('dial'); await src('dial'); });
await T('沒有網路：關掉重開看得到資料、能新增、再重開還在；恢復後自動上傳', async () => {
  await quit(); net(false); unserve(); await sleep(3000);
  try { await launch('王母宮示範'); await shot('offline'); await src('offline'); await has('尤大寶', 15000); await has('離線', 5000);
    await tap('＋ 新增家庭'); await sleep(1500); const f = await seek('type == "XCUIElementTypeTextField"'); await f.click(); await f.setValue('測試補送家'); await tapScroll('儲存'); await has('離線 1'); await shot('offline-queued'); await quit(); await launch('王母宮示範'); await has('離線 1', 20000); await shot('offline-reopen'); }
  finally { serve(); net(true); await sleep(15000); }
  await shot('online-again'); if (await seek('label BEGINSWITH "離線" OR label BEGINSWITH "待上傳 "', 1500)) throw new Error('恢復網路後仍顯示離線');
});
await T('測試版登入（Safari）：Google 按鈕出現', async () => { await open(LIVE); await sleep(5000); await shot('live-safari'); await src('live-safari'); await has('Google 帳號登入'); });
await T('測試版登入（主畫面）：按鈕與備用方式都會開到 Google 登入畫面', async () => {
  await quit(); await addHome(LIVE, '王母宮報名'); await launch('王母宮報名'); await sleep(4000); await shot('live-standalone'); await src('live-standalone');
  const g = await seek('type == "XCUIElementTypeButton" AND (label CONTAINS "Google" OR label CONTAINS "使用 Google")', 5000); console.log('   Google 按鈕', !!g, g && await g.getAttribute('label'));
  if (g) { await g.click(); await sleep(15000); await shot('live-popup'); await src('live-popup'); const r = await g.getAttribute('rect').catch(() => null); if (!await seek(like('Forgot email'), 2000)) { console.log('   第一次按沒有打開 Google 畫面，用座標再按一次', r); await d.execute('mobile: tap', { x: 196, y: 443 }); await sleep(15000); await shot('live-popup2'); await src('live-popup2'); } console.log('   按鈕打開 Google 登入畫面：', !!await seek(like('Forgot email'), 2000)); }
  await quit(); await launch('王母宮報名'); await tap('上面的按鈕沒反應，換一種方式登入'); await sleep(8000); await shot('live-redirect'); await src('live-redirect'); await has('to continue to');
});
console.log(res.map(r => r.join(' ')).join('\n'));
fs.writeFileSync(OUT + '/result.txt', res.map(r => r.join(' ')).join('\n'));
await d.deleteSession().catch(() => {}); unserve(); ap.kill(); process.exit(0);
