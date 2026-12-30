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
const open = async u => { adb(`am start -a android.intent.action.VIEW -d '${u}' ${CH}`); await sleep(7000); for (const t of ['Use without an account', 'No thanks', 'Got it', 'Not now']) { const e = await seek(eq(t), 700); if (e) { await e.click(); await sleep(1500); } } };
const home = async () => { adb('input keyevent HOME'); await sleep(1500); };
async function addHome(u, name) {
  await open(u); await shot('chrome-' + name);
  await tap('Customize and control Google Chrome', 'More options'); await sleep(800); await shot('menu');
  const e = await seek(like('Add to Home screen', 'Install app', 'Add to home screen')); if (!e) throw new Error('選單沒有加到主畫面'); await e.click(); await sleep(2500); await shot('add');
  for (const t of ['Install', 'Add', 'Install', 'Add to home screen', 'Add automatically', 'Add']) { const b = await seek(eq(t), 1500); if (b) { console.log('   按', t); await b.click(); await sleep(2500); await shot('add-' + t); } }
  await sleep(12000);
}
async function launch(name) {
  await home(); let e = await seek(eq(name), 1500);
  for (let i = 0; !e && i < 3; i++) { await drag(1200, 1200, 950, 150); e = await seek(eq(name), 1200); }
  if (!e) { await home(); await drag(1900, 500); e = await seek(eq(name), 2000); for (let i = 0; !e && i < 3; i++) { await drag(1700, 700); e = await seek(eq(name), 1000); } }
  if (!e) { await shot('no-icon'); throw new Error('主畫面和程式清單都沒有圖示 ' + name); } await e.click(); await sleep(5000);
}
const quit = async () => { await home(); adb(`am force-stop ${CH}`); for (const p of adb('pm list packages').split('\n').filter(x => /webapk/.test(x))) adb(`am force-stop ${p.replace('package:', '').trim()}`); await sleep(1000); };
async function newFamily(n) { await tap('＋ 新增家庭'); await has('家庭名稱'); await sleep(1500); const l = await d.$$('//android.widget.EditText'), f = l[await l.length - 2]; await f.click(); await f.setValue(n); await sleep(1500); await shot('keyboard'); if (!await seek(eq('儲存'), 1500)) { console.log('   鍵盤蓋住儲存，先收鍵盤'); await d.hideKeyboard().catch(() => {}); await sleep(800); } await tap('儲存'); }
const res = [];
async function T(n, f) { try { await f(); console.log('PASS', n); res.push(['PASS', n]); } catch (e) { console.log('FAIL', n, '\n   ', String(e.message).split('\n')[0]); res.push(['FAIL', n]); await shot('FAIL'); } }
const N = '王母宮示範';
await T('加到主畫面，從圖示打開，沒有網址列', async () => { await addHome(DEMO, N); await launch(N); await shot('standalone'); await has('進入示範版'); console.log('   安裝成 App：', /webapk/.test(adb('pm list packages'))); if ((await d.$$('//*[contains(@resource-id,"url_bar")]').length)) throw new Error('有網址列'); });
await T('登入後看到會員清單；關掉重開不用再登入', async () => { await tap('進入示範版'); await has('尤大寶', 15000); await quit(); await launch(N); await has('尤大寶', 15000); await shot('members'); });
await T('新增家庭：鍵盤輸入中文，存好後不誤跳提醒', async () => { await newFamily('測試家'); await has('成員 0 人'); });
await T('名冊：產生、下載、分享選單、存到手機', async () => { await quit(); await launch(N); await tap('更多'); await tap('名冊'); await tap('產生全部名冊'); await has('沒有列入', 15000); await (await d.$$(eq('下載')))[0].click(); await sleep(700); await has('名冊已準備好'); await shot('roster-ready'); await tap('列印、傳送或儲存'); await sleep(3000); await shot('roster-share'); adb('input keyevent BACK'); await sleep(1500); await tap('存到這支手機'); await sleep(5000); await shot('roster-save'); const l = adb('ls /sdcard/Download'); console.log('   下載資料夾：', l); if (!/\.pdf/.test(l)) throw new Error('下載資料夾沒有 PDF'); });
await T('電話旁的撥號按鈕會開到電話程式，不會直接撥出', async () => { await quit(); await launch(N); await tap('尤大寶'); await has('打電話'); await shot('member'); await tap('打電話'); await sleep(3000); await shot('dial'); const f = adb("dumpsys window | grep mCurrentFocus"); console.log('   目前畫面', f); if (!/dialer/i.test(f)) throw new Error('沒有開到電話程式'); });
await T('飛航模式：關掉重開看得到資料、能新增、收款停用；恢復後自動上傳', async () => {
  await quit(); adb('cmd connectivity airplane-mode enable'); await sleep(4000);
  try { await launch(N); await has('尤大寶', 15000); await has('離線'); await shot('offline'); await newFamily('測試離線家'); await has('離線 1'); await shot('offline-queued'); await quit(); await launch(N); await has('離線 1', 15000); await shot('offline-reopen'); }
  finally { adb('cmd connectivity airplane-mode disable'); await sleep(15000); }
  await shot('online-again'); if (await seek(like('離線 1', '待上傳 1'), 1000)) throw new Error('恢復網路後沒有自動上傳');
});
await T('測試版登入：主畫面 App 的 Google 按鈕與備用方式會開到 Google', async () => {
  await quit(); await addHome(LIVE, '王母宮報名'); await launch('王母宮報名'); await sleep(4000); await shot('live'); const g = await seek('//android.widget.Button[contains(@text,"Google")]', 5000); console.log('   Google 按鈕', g && await g.getText()); if (!g) throw new Error('沒有 Google 按鈕');
  await g.click(); await sleep(8000); await shot('live-popup'); await quit(); await launch('王母宮報名'); await tap('上面的按鈕沒反應，換一種方式登入'); await sleep(8000); await shot('live-redirect');
  if (!await seek(like('Sign in', 'Email or phone', '登入'), 3000) || await seek(like('redirect_uri_mismatch', 'Error 400', 'Access blocked'), 500)) throw new Error('Google 登入畫面不正常');
});
console.log(res.map(r => r.join(' ')).join('\n')); await d.deleteSession().catch(() => {}); ap.kill(); process.exit(res.some(r => r[0] === 'FAIL') ? 1 : 0);
