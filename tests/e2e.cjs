// 手機尺寸流程測試（示範資料，不連任何後端）。
// 先執行：npm run build:demo && npx vite preview --strictPort --outDir dist-demo --port 4173
//        VITE_API_URL=https://script.google.com/macros/s/TEST/exec VITE_GOOGLE_CLIENT_ID=1-a.apps.googleusercontent.com npm run build && npx vite preview --strictPort --port 4174
// 再執行：node tests/e2e.cjs [截圖資料夾] [只跑名稱含這段文字的測試]
let pw; try { pw = require('playwright'); } catch { pw = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium, devices } = pw;
const fs = require('fs'), path = require('path'), assert = require('assert');
const OUT = process.argv[2] || '', ONLY = process.argv[3] || '';
const U = 'http://localhost:4173/', P = 'http://localhost:4174/', NS = 'wangmugong-app-demo', PNS = 'wangmugong-app';
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const tests = [];
const test = (n, f, o = {}) => tests.push({ n, f, o });

const api = p => ({
  p,
  go: async h => { await p.goto(U + '#' + h); await p.waitForTimeout(150); },
  shot: async n => { if (OUT) await p.screenshot({ path: path.join(OUT, n + '.png') }); },
  txt: () => p.locator('body').innerText(),
  has: async (t, ms = 5000) => p.getByText(t).first().waitFor({ timeout: ms }),
  btn: (t, exact = false) => p.getByRole('button', { name: t, exact }).last().click(),
  dlg: t => p.locator('.dialog').getByRole('button', { name: t, exact: /^116/.test(t) }).click(),
  other: (a, d) => p.evaluate(([a, d]) => window.__mock.call(a, d), [a, d]),
  db: f => p.evaluate(`(() => { const db = window.__mock.db; return (${f})(db); })()`),
  pend: async n => {
    let c;
    for (let i = 0; i < 40; i++) {
      c = await p.evaluate(ns => new Promise(r => { const q = indexedDB.open(ns); q.onsuccess = () => { const g = q.result.transaction('queue').objectStore('queue').count(); g.onsuccess = () => { q.result.close(); r(g.result); }; }; }), NS);
      if (c === n) return p.waitForTimeout(250);
      await p.waitForTimeout(200);
    }
    throw new Error(`待上傳應為 ${n} 筆，實際 ${c} 筆`);
  }
});
async function login(p) {
  await p.goto(U); await p.click('text=進入示範版'); await p.waitForSelector('.tabs');
  await p.waitForFunction(() => document.querySelector('.list'));
}
const M = i => 'demo-m' + i;

test('會員：新增、只填國曆會換算農曆、同名提醒、家人建議', async t => {
  await t.go('/member-new?family=demo-f20');
  assert.match(await t.p.locator('textarea').inputValue(), /假想路20號/);
  await t.btn('儲存', true); await t.has('請填姓名');
  await t.p.getByLabel('姓名').fill('趙大寶'); await t.has('已經有同名的人');
  await t.btn('女');
  const s = t.p.getByRole('group', { name: '國曆生日' }).locator('input');
  await s.nth(0).fill('80'); await s.nth(1).fill('2'); await s.nth(2).fill('30');
  await t.btn('儲存', true); await t.has('沒有民國 80 年 2 月 30 日');
  await s.nth(1).fill('5'); await s.nth(2).fill('12'); await t.shot('member-form');
  await t.btn('儲存', true); await t.has('已經有 1 位'); await t.shot('member-same'); await t.dlg('照樣新增');
  await t.has('農曆80年三月廿八');
});
test('會員：國曆農曆不符要選一種；西元年擋下', async t => {
  await t.go('/member-new');
  await t.p.getByLabel('姓名').fill('測試甲'); await t.btn('男');
  const s = t.p.getByRole('group', { name: '國曆生日' }).locator('input');
  await s.nth(0).fill('1991'); await s.nth(1).fill('5'); await s.nth(2).fill('12');
  await t.btn('儲存', true); await t.has('不是西元年'); await s.nth(0).fill('80');
  const l = t.p.getByRole('group', { name: '農曆生日' });
  await l.locator('input').first().fill('80'); await l.locator('select').nth(0).selectOption('1'); await l.locator('select').nth(1).selectOption('1');
  await t.btn('儲存', true); await t.has('國曆和農曆不是同一天'); await t.shot('birthday-choice');
  await t.dlg('農曆對'); await t.has('80/02/15'); await t.pend(0);
});
test('會員：修改、離開提醒、刪除限制', async t => {
  await t.go('/members'); await t.go('/member/' + M(61)); await t.p.click('text=修改');
  await t.p.getByRole('textbox', { name: '電話' }).fill('0900-111-222');
  await t.p.locator('.tab').nth(1).click(); await t.has('還沒送出'); await t.dlg('留在這裡');
  assert.equal(await t.p.getByRole('textbox', { name: '電話' }).inputValue(), '0900-111-222');
  await t.btn('儲存', true); await t.has('0900-111-222');
  await t.go('/member/' + M(1)); await t.has('不能刪除');
  await t.go('/member/' + M(62)); await t.btn('刪除會員'); await t.dlg('刪除'); await t.has('已刪除');
  assert.equal(await t.db(`db => db.會員.some(m => m.個人ID === '${M(62)}')`), false);
});
test('會員與報名：電話和住址旁的小按鈕', async t => {
  for (const h of ['/member/' + M(1), '/r/demo-r5']) {
    await t.go(h);
    const [tel, map] = [t.p.getByRole('link', { name: '打電話' }), t.p.getByRole('link', { name: '看地圖' })];
    assert.match(await tel.getAttribute('href'), /^tel:0900\d{6}$/); assert.match(await map.getAttribute('href'), /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=%/);
    assert.equal(await tel.count(), 1); assert.equal(await map.count(), 1);
    const [a, b] = [await tel.boundingBox(), await map.boundingBox()]; assert.ok(a.height >= 47.5 && b.height >= 47.5 && a.y + a.height <= b.y + 1, JSON.stringify([a, b]));
  }
});
test('家庭：新增、重名、刪除空家庭', async t => {
  await t.go('/members'); await t.btn('＋ 新增家庭');
  await t.p.getByLabel('家庭名稱').fill('趙家（示範）'); await t.btn('儲存'); await t.has('已經有這個家庭名稱');
  await t.p.getByLabel('家庭名稱').fill('新家（示範）'); await t.btn('儲存'); await t.has('成員 0 人');
  await t.p.waitForTimeout(500); await t.btn('刪除家庭'); await t.dlg('刪除'); await t.has('已刪除');
});
test('全家報名祈福燈：選人、選項目、核對、一次送出、全家收款、取消收款、刪除', async t => {
  await t.go('/family/demo-f15'); await t.btn('為全家報名'); await t.shot('choose-session'); await t.dlg('116年祈福燈');
  await t.has('3 人'); await t.btn('下一步');
  await t.btn('核對'); await t.has('請選燈');
  await t.p.locator('.card').nth(0).getByText('光明燈').click(); await t.p.locator('.card').nth(0).getByText('王母燈').click();
  await t.p.locator('.card').nth(1).getByRole('button', { name: '選一樣的' }).click();
  await t.p.locator('.card').nth(2).getByText('八寶燈').click();
  await t.shot('enroll-2'); await t.btn('核對'); await t.has('NT$4,600'); await t.shot('enroll-3');
  const before = await t.db('db => db.報名.length');
  await t.p.locator('.tab').first().click(); await t.has('不會建立任何報名'); await t.shot('leave-guard'); await t.dlg('留在這裡');
  assert.equal(await t.db('db => db.報名.length'), before);
  await t.p.getByRole('button', { name: '送出 3 人' }).evaluate(b => { b.click(); b.click(); b.click(); });
  await t.has('全家一起收款');
  assert.equal(await t.db('db => db.報名.length'), before + 3);
  await t.btn('全家一起收款'); await t.has('確定收款？共 3 人'); await t.shot('pay-confirm');
  await t.p.locator('.dialog .btn.primary').evaluate(b => { b.click(); b.click(); });
  await t.has('全部已繳費'); await t.shot('payfam');
  await t.p.locator('.list .row').first().click(); await t.btn('取消收款');
  await t.p.locator('.modal-foot button').click(); await t.has('請選或填寫原因');
  await t.btn('收錯人', true); await t.shot('cancel'); await t.p.locator('.modal-foot button').click(); await t.dlg('取消這筆收款');
  await t.has('已改回未繳費'); await t.btn('刪除報名'); await t.has('刪除這筆報名？'); await t.shot('delete-confirm'); await t.dlg('刪除');
  await t.has('已刪除'); assert.equal(await t.db('db => db.報名.length'), before + 2);
});
test('燈斗：斗簽不會替家人報名', async t => {
  await t.go('/enroll/S116-DOU?member=' + M(43)); await t.btn('下一步');
  await t.p.getByText('王母平安斗').click(); await t.p.getByText('韓二寶').click(); await t.shot('dou');
  await t.btn('核對'); await t.has('斗簽：韓二寶'); await t.btn('送出 1 人'); await t.has('未繳 1 人');
  assert.equal(await t.db(`db => db.報名.filter(r => r.場次ID === 'S116-DOU' && r.家庭ID === 'demo-f15').length`), 1);
});
test('補運：斗府必填、金紙計價、進度單筆與全家、篩選保留', async t => {
  await t.go('/enroll/S116-BUYUN?family=demo-f16'); await t.btn('下一步'); await t.btn('核對'); await t.has('請選斗府');
  await t.p.locator('.card').first().getByRole('button', { name: '南斗' }).click();
  await t.p.getByLabel('加一份').first().click(); await t.p.getByLabel('加一份').first().click();
  await t.p.locator('.card').nth(1).getByRole('button', { name: '選一樣的' }).click();
  await t.p.locator('.card').nth(2).getByRole('button', { name: '北斗' }).click(); await t.p.getByLabel('金紙份數', { exact: true }).nth(2).fill('10');
  await t.shot('buyun-2'); await t.btn('核對'); await t.has('NT$13,000'); await t.btn('送出 3 人'); await t.has('全家工作進度');
  await t.p.locator('.check', { hasText: '疏文封條' }).click(); await t.has('3／3 人完成'); await t.pend(0);
  assert.equal(await t.db(`db => db.報名.filter(r => r.家庭ID === 'demo-f16' && r.疏文封條).length`), 3);
  await t.go('/pay'); await t.p.locator('select').selectOption('S116-BUYUN');
  await t.btn('未繳', true); await t.p.click('summary'); await t.p.getByRole('group', { name: '紙人草人' }).getByRole('button', { name: '未完成' }).click();
  await t.p.getByRole('group', { name: '疏文封條' }).getByRole('button', { name: '已完成' }).click(); await t.shot('pay-filter');
  const n = await t.p.locator('.list .row').count(); assert.ok(n > 1);
  await t.p.evaluate(() => scrollTo(0, 500)); await t.p.waitForTimeout(150);
  const y = await t.p.evaluate(() => scrollY); await t.p.locator('.list .row').nth(2).evaluate(e => e.click()); await t.has('全家工作進度');
  await t.p.goBack(); await t.p.waitForTimeout(300);
  assert.equal(await t.p.locator('.list .row').count(), n); assert.ok(Math.abs(await t.p.evaluate(() => scrollY) - y) < 5);
});
test('修改報名：已繳費鎖項目；改價後舊單價不變', async t => {
  await t.go('/sessions'); await t.go('/session-edit/S116-LAMP'); await t.p.locator('.card').first().getByLabel('價格（元）').fill('500'); await t.btn('儲存', true);
  await t.has('只影響之後的新報名'); await t.shot('price-confirm'); await t.dlg('調整價格'); await t.has('光明燈 NT$500');
  const id = await t.db(`db => db.報名.find(r => r.場次ID === 'S116-LAMP' && r.繳費狀態 === '未繳費' && r.項目.includes('LAMP_GUANGMING')).報名ID`);
  const old = await t.db(`db => db.報名.find(r => r.報名ID === '${id}').應繳金額`);
  await t.go('/r/' + id); await t.btn('修改報名'); await t.has('沿用報名時的價格'); await t.shot('edit-reg');
  const box = t.p.locator('.modal .check', { hasText: '華佗燈' }), was = await box.locator('input').isChecked(); await box.click();
  await t.p.locator('.modal-foot button').click(); await t.p.locator('.modal').waitFor({ state: 'detached' }); await t.pend(0);
  assert.equal(await t.db(`db => db.報名.find(r => r.報名ID === '${id}').應繳金額`), old + (was ? -600 : 600));
  const paid = await t.db(`db => db.報名.find(r => r.場次ID === 'S116-BUYUN' && r.繳費狀態 === '已繳費').報名ID`);
  await t.go('/r/' + paid); await t.btn('修改斗府、備註'); assert.ok(await t.p.getByLabel('加一份').isDisabled());
  assert.equal(await t.p.getByRole('button', { name: '刪除報名' }).count(), 0);
});
test('重複報名：別人先報名，移除後其他人照送', async t => {
  await t.go('/enroll/S116-LAMP?family=demo-f17'); await t.btn('下一步');
  await t.p.locator('.card').first().getByText('光明燈').click(); for (const i of [1, 2]) await t.p.locator('.card').nth(i).getByRole('button', { name: '選一樣的' }).click();
  await t.btn('核對');
  await t.other('createRegistrations', { 批次ID: 'o', 場次ID: 'S116-LAMP', 報名: [{ 報名ID: 'o1', 個人ID: M(50), 項目: ['LAMP_GUANGMING'] }], 預期合計: 300, 預期單價: { LAMP_GUANGMING: 300 } });
  await t.btn('送出 3 人'); await t.has('已經有人幫忙報名了'); await t.shot('duplicate');
  await t.btn('送出 2 人'); await t.has('未繳 3 人'); await t.pend(0);
});
test('單價變動：要重新核對才送出', async t => {
  await t.go('/enroll/S116-LAMP?member=' + M(50)); await t.btn('下一步'); await t.p.getByText('光明燈').click(); await t.btn('核對'); await t.has('NT$300');
  const s = await t.db(`db => db.場次.find(s => s.場次ID === 'S116-LAMP')`); s.項目[0].單價 = 450; await t.other('saveSession', s);
  await t.btn('送出 1 人'); await t.has('價格剛剛調整過'); await t.has('NT$450'); await t.shot('price-changed'); await t.btn('送出 1 人'); await t.has('未繳 1 人');
});
test('收款：回應遺失再按不重複；別人先收款要提示', async t => {
  const r = await t.db(`db => db.報名.find(r => r.場次ID === 'S116-LAMP' && r.繳費狀態 === '未繳費')`);
  await t.go('/r/' + r.報名ID); await t.p.evaluate(() => { window.__mock.lose = 'confirmPayment'; });
  await t.btn('收款 NT$'); await t.dlg('已收到'); await t.has('不確定有沒有完成'); await t.has('✓ 已繳');
  const r2 = await t.db(`db => db.報名.find(r => r.場次ID === 'S116-LAMP' && r.繳費狀態 === '未繳費')`);
  await t.go('/r/' + r2.報名ID); await t.btn('收款 NT$');
  await t.p.evaluate(id => { const r = window.__mock.db.報名.find(x => x.報名ID === id); r.繳費狀態 = '已繳費'; r.收款時間 = '2026-12-30 10:00:00'; r.收款登記帳號 = 'helper@example.com'; r.更新時間 = '2030-01-01 00:00:00'; }, r2.報名ID);
  await t.dlg('已收到'); await t.has('已經繳費，請重新核對'); await t.has('helper@example.com');
});
test('離線：看資料、新會員＋報名＋進度排隊、收款停用、恢復後依序補送', async (t, ctx) => {
  await t.p.evaluate(() => navigator.serviceWorker.ready); await t.p.waitForTimeout(800);
  await ctx.setOffline(true); await t.p.reload(); await t.p.waitForSelector('.list');
  await t.btn('＋ 新增家庭'); await t.p.getByLabel('家庭名稱').fill('離線家（示範）'); await t.btn('儲存'); await t.has('成員 0 人');
  await t.p.click('text=＋ 新增成員'); await t.p.getByLabel('姓名').fill('離線甲'); await t.btn('男');
  const s = t.p.getByRole('group', { name: '國曆生日' }).locator('input'); await s.nth(0).fill('70'); await s.nth(1).fill('1'); await s.nth(2).fill('2');
  await t.btn('儲存', true); await t.has('上傳後換算'); await t.shot('offline-member');
  await t.btn('報名活動'); await t.dlg('116年進錢補運'); await t.btn('下一步'); await t.btn('東斗'); await t.btn('核對'); await t.btn('送出 1 人');
  await t.has('上傳後才能收款'); assert.ok(await t.p.getByRole('button', { name: '收款', exact: true }).isDisabled()); await t.shot('offline-pay');
  await t.p.locator('.check', { hasText: '衣服' }).click(); await t.pend(4);
  await t.p.locator('.list .row').first().click(); await t.btn('修改報名'); await t.p.getByLabel('加一份').click(); await t.p.locator('.modal-foot button').click(); await t.pend(5);
  await t.go('/queue'); await t.shot('offline-queue'); await t.go('/r/demo-r1'); assert.ok(await t.p.getByRole('button', { name: '取消收款' }).isDisabled());
  await t.go('/member/' + M(63)); assert.ok(await t.p.getByRole('button', { name: '刪除會員' }).isDisabled());
  await ctx.setOffline(false); await t.pend(0);
  const r = await t.db(`db => db.報名.find(r => r.姓名 === '離線甲')`); assert.equal(r.應繳金額, 2500); assert.equal(r.衣服, true); assert.ok(r.農曆生日);
});
test('離線補送遇到重複與衝突：由使用者處理，不會蓋掉別人', async (t, ctx) => {
  await ctx.setOffline(true);
  await t.go('/enroll/S116-LAMP?family=demo-f18'); await t.btn('下一步'); await t.p.locator('.card').first().getByText('光明燈').click(); for (const i of [1, 2]) await t.p.locator('.card').nth(i).getByRole('button', { name: '選一樣的' }).click();
  await t.btn('核對'); await t.btn('送出 3 人'); await t.pend(1);
  await t.go('/member-edit/' + M(63)); await t.p.getByRole('textbox', { name: '電話' }).fill('0900-999-999'); await t.btn('儲存', true); await t.pend(2);
  await t.other('createRegistrations', { 批次ID: 'o', 場次ID: 'S116-LAMP', 報名: [{ 報名ID: 'o1', 個人ID: M(52), 項目: ['LAMP_WANGMU'] }], 預期合計: 1000, 預期單價: { LAMP_WANGMU: 1000 } });
  const m = await t.db(`db => db.會員.find(m => m.個人ID === '${M(63)}')`); await t.other('saveMember', { ...m, 聯絡電話: '0900-888-888' });
  await ctx.setOffline(false); await t.has('有 2 筆資料需要你處理'); await t.go('/queue'); await t.has('別人先改過'); await t.p.waitForTimeout(300); await t.shot('queue-problems');
  await t.btn('只送其他 2 人'); await t.pend(1);
  assert.equal(await t.db(`db => db.報名.filter(r => r.場次ID === 'S116-LAMP' && r.家庭ID === 'demo-f18').length`), 3);
  await t.btn('用我的'); await t.dlg('用我的'); await t.pend(0);
  assert.equal(await t.db(`db => db.會員.find(m => m.個人ID === '${M(63)}').聯絡電話`), '0900-999-999');
});
test('登出：待上傳先提醒，登出後手機沒有信眾資料', async (t, ctx) => {
  await ctx.setOffline(true); await t.go('/member-edit/' + M(63)); await t.p.getByRole('textbox', { name: '電話' }).fill('0900-777-777'); await t.btn('儲存', true); await t.pend(1);
  await t.go('/more'); await t.btn('登出'); await t.has('還有 1 筆沒有上傳'); await t.shot('logout'); await t.dlg('取消'); await ctx.setOffline(false); await t.pend(0);
  await t.go('/members'); await t.p.getByPlaceholder('找姓名').fill('趙'); await t.go('/more'); await t.btn('登出'); await t.dlg('登出'); await t.has('進入示範版');
  const left = await t.p.evaluate(ns => new Promise(r => { const q = indexedDB.open(ns); q.onsuccess = () => { const s = q.result.transaction(['kv', 'queue']), o = {}; for (const n of ['kv', 'queue']) { const g = s.objectStore(n).getAll(); g.onsuccess = () => { o[n] = g.result; }; } s.oncomplete = () => r({ ...o, ss: sessionStorage.length, ls: Object.keys(localStorage) }); }; }), NS);
  assert.deepEqual([left.kv.length, left.queue.length, left.ss], [0, 0, 0]); assert.deepEqual(left.ls.filter(k => !/mockdb|backend|paySession/.test(k)), []);
});
test('場次：同年度同活動，同名不能存，不同名先確認', async t => {
  const n = () => t.p.locator('main .list .row').count();
  await t.go('/sessions'); const n0 = await n();
  await t.go('/session-edit/new'); await t.p.getByRole('group', { name: '活動類型' }).waitFor(); await t.p.getByLabel('年度（民國）').fill('116'); await t.btn('儲存', true); await t.has('已經有「116年祈福燈」');
  await t.p.getByLabel('場次名稱').fill('116年祈福燈第二場'); await t.btn('儲存', true); await t.has('116 年已經有這個活動'); await t.dlg('取消');
  await t.btn('儲存', true); await t.dlg('確定新增'); await t.has('已儲存'); assert.equal(await n(), n0 + 1);
  await t.go('/session-edit/S116-LAMP'); await t.p.getByRole('button', { name: '已結束' }).click(); await t.btn('儲存', true); await t.has('已儲存');
  await t.go('/session-edit/S116-LAMP'); await t.p.getByLabel('場次名稱').fill('116年祈福燈第二場'); await t.btn('儲存', true); await t.has('已經有「116年祈福燈第二場」');
});
test('名冊、場次複製、使用者', async t => {
  await t.go('/rosters'); await t.btn('產生全部名冊'); await t.has('沒有列入：未繳費'); await t.shot('rosters');
  await t.btn('下載', true); await t.has('名冊已準備好');
  const [d] = await Promise.all([t.p.waitForEvent('download'), t.p.click('text=存到這支手機')]); assert.match(d.suggestedFilename(), /^116.*\.pdf$/); await t.btn('關閉', true);
  await t.go('/session-edit/new'); await t.has('已帶入'); await t.p.getByLabel('年度（民國）').fill('117'); assert.equal(await t.p.getByLabel('場次名稱').inputValue(), '117年祈福燈');
  await t.btn('進錢補運'); assert.equal(await t.p.getByLabel('場次名稱').inputValue(), '117年進錢補運'); await t.btn('儲存', true); await t.has('已儲存'); await t.go('/sessions'); await t.has('117年進錢補運');
  await t.go('/users'); await t.btn('＋ 新增使用者'); await t.p.getByLabel('Google 帳號').fill('New@example.com'); await t.p.getByLabel('姓名').fill('示範新人'); await t.p.locator('.modal-foot button').click(); await t.has('new@example.com');
});
for (const [n, ios, want] of [['iPhone 主畫面', true, '打開來看'], ['Android 主畫面', false, '存到這支手機']]) test(`名冊檔案按鈕：${n}顯示「${want}」`, async t => {
  await t.p.addInitScript(ios => { navigator.canShare = () => true; Object.defineProperty(navigator, 'standalone', { value: ios }); if (!ios) Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 15)' }); }, ios);
  await t.p.reload(); await t.p.waitForSelector('.list'); await t.go('/rosters'); await t.btn('產生全部名冊'); await t.has('名冊已產生'); await t.p.getByRole('button', { name: '下載' }).first().click(); await t.has('列印、傳送或儲存');
  assert.equal(await t.p.locator('.modal a.btn').innerText(), want);
});
test('名冊預覽：三種名冊、翻頁、放大、返回鍵關閉、存檔', async (t, ctx) => {
  const ink = () => t.p.evaluate(() => { const c = document.querySelector('.pv-page canvas'); if (!c?.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return n / (d.length / 4); });
  const seen = async m => { const x = await ink(); assert.ok(x > .01, m + ' 預覽是空白 ' + x); };
  const outside = []; t.p.on('request', r => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  for (const [sid, name, n] of [['S116-LAMP', '光明燈', 5], ['S116-DOU', '王母平安斗', 2], ['S116-BUYUN', '名單', 1]]) {
    await t.go('/rosters'); await t.p.getByLabel('場次').selectOption(sid); await t.btn(n > 1 ? '產生全部名冊' : '產生名冊'); await t.p.getByRole('button', { name: '預覽' }).nth(n - 1).waitFor();
    const want = await t.p.locator('section.card p').first().innerText();
    await t.p.getByRole('button', { name: '預覽' }).first().click(); await t.has('第 1／1 頁', 15000); await t.has(name);
    await t.p.waitForSelector('.pv-page canvas'); await seen(sid); await t.shot('pv-' + sid);
    const rows = await t.db(`db => db.名冊.find(x => x.場次ID === '${sid}').html`), paid = await t.db(`db => db.報名.filter(r => r.場次ID === '${sid}' && r.繳費狀態 === '已繳費' && (${n === 1} || r.項目.includes(db.場次.find(s => s.場次ID === '${sid}').項目[0].項目代碼))).map(r => r.姓名)`);
    assert.equal(parseInt(want), paid.length); assert.ok(paid.length && paid.every(x => rows.includes(x)), sid + ' 名單不符');
    const w = await t.p.locator('.pv-page').first().evaluate(e => e.offsetWidth); await t.btn('放大', true); await t.p.waitForTimeout(500); assert.ok(await t.p.locator('.pv-page').first().evaluate(e => e.offsetWidth) > w * 1.4); await seen(sid + ' 放大後'); if (n === 5) await t.shot('pv-zoom');
    const [d] = await Promise.all([t.p.waitForEvent('download'), t.p.getByRole('link', { name: '存檔' }).click()]); assert.match(d.suggestedFilename(), /^116年.*\.pdf$/); if (OUT) await d.saveAs(path.join(OUT, sid + '.pdf'));
    await t.p.goBack(); await t.p.waitForSelector('.pv', { state: 'detached' }); await t.has('只列已繳費的人');
  }
  assert.deepEqual(outside, []);
  await t.p.getByRole('button', { name: '預覽' }).first().click(); await t.has('第 1／1 頁'); await t.p.reload(); await t.has('第 1／1 頁', 15000); await t.btn('‹ 返回'); await t.p.waitForSelector('.pv', { state: 'detached' }); // 重新整理後還在
  await ctx.route('**/pdf.worker*', r => r.abort()); await t.p.reload(); await t.p.getByRole('button', { name: '預覽' }).first().click(); await t.has('無法在這裡預覽', 15000); await t.p.getByRole('link', { name: '存檔' }).waitFor();
});
const fillNew = async (t, name, y) => { if (name) await t.p.getByLabel('姓名').fill(name); await t.btn('男'); const s = t.p.getByRole('group', { name: '國曆生日' }).locator('input'); await s.nth(0).fill(y); await s.nth(1).fill('1'); await s.nth(2).fill('2'); };
test('報名時新增會員：找不到就帶入姓名、建立新家庭、再加同一家的人、一起送出', async t => {
  await t.go('/session/S116-LAMP'); await t.p.getByRole('link', { name: '新增報名' }).click(); await t.p.locator('.check', { hasText: '甲示範' }).click();
  await t.p.getByPlaceholder('找姓名').fill('報名新人'); await t.has('如果還不是會員'); await t.shot('enroll-none'); await t.btn('＋ 新增會員'); assert.equal(await t.p.getByLabel('姓名').inputValue(), '報名新人');
  await t.btn('儲存並加入報名'); await t.has('請選性別'); await fillNew(t, '', '70'); await t.shot('enroll-new');
  await t.btn('選擇家庭'); await t.btn('＋ 新增家庭'); await t.p.getByLabel('家庭名稱').fill('新人家（示範）'); await t.p.locator('.modal-foot button').click(); await t.has('新人家（示範）');
  await t.btn('儲存並加入報名'); await t.has('已選：甲示範、報名新人'); assert.equal(await t.p.locator('.dialog').count(), 0); await t.shot('enroll-added');
  await t.btn('再新增「新人家（示範）」的人'); await t.has('新人家（示範）'); await fillNew(t, '甲示範', '71'); await t.btn('儲存並加入報名'); await t.has('已經有 1 位'); await t.dlg('照樣新增'); // 同名提醒沿用
  await t.has('3 人'); await t.btn('下一步'); for (const i of [0, 1, 2]) await t.p.locator('.card').nth(i).getByText('光明燈').click(); await t.btn('核對'); await t.has('NT$900'); await t.btn('送出 3 人'); await t.has('已報名 3 人');
  const r = await t.db("db => db.報名.filter(r => r.姓名 === '報名新人' || (r.姓名 === '甲示範' && r.家庭ID)).map(r => [r.場次ID, r.家庭ID, r.農曆生日])"); assert.equal(r.length, 2); assert.ok(r.every(x => x[0] === 'S116-LAMP' && x[1] === r[0][1] && x[2]));
});
test('報名時新增會員：返回不丟掉已選的人，沒存會提醒，存好不誤跳；全家報名帶入家庭', async t => {
  await t.go('/enroll/S116-LAMP?family=demo-f19'); const n0 = await t.p.locator('.bar .sum').innerText(); await t.btn('＋ 新增這一家的人'); await t.has('家（示範）');
  await t.p.goBack(); await t.has('下一步'); assert.equal(await t.p.locator('.bar .sum').innerText(), n0); // 沒填就返回：不提醒
  await t.btn('＋ 新增這一家的人'); await fillNew(t, '家人丁', '72'); await t.p.goBack(); await t.has('還沒送出'); await t.dlg('留在這裡'); assert.equal(await t.p.getByLabel('姓名').inputValue(), '家人丁');
  await t.btn('儲存並加入報名'); await t.has((+n0.match(/\d+/)[0] + 1) + ' 人'); await t.p.waitForTimeout(400); assert.equal(await t.p.locator('.dialog').count(), 0); await t.has('家人丁');
  await t.p.waitForTimeout(1100); await t.p.locator('.tab').first().click(); await t.has('還沒送出'); await t.dlg('離開'); await t.has('家人丁'); // 會員已經存好，只有報名沒送
  await t.p.getByPlaceholder('找姓名').fill('家人丁'); await t.p.locator('.list a.row', { hasText: '家人丁' }).click(); await t.has('還沒有報名');
});
test('報名時新增會員：離線也能做，恢復後先送家庭和會員再送報名', async (t, ctx) => {
  await t.p.evaluate(() => navigator.serviceWorker.ready); await t.p.waitForTimeout(800); await ctx.setOffline(true); await t.p.reload(); await t.p.waitForSelector('.list');
  await t.p.locator('.tab').nth(1).click(); await t.p.locator('.row', { hasText: '116年進錢補運' }).click(); await t.p.getByRole('link', { name: '新增報名' }).click(); await t.btn('＋ 新增會員'); await fillNew(t, '離線乙', '73');
  await t.btn('選擇家庭'); await t.btn('＋ 新增家庭'); await t.p.getByLabel('家庭名稱').fill('離線乙家（示範）'); await t.p.locator('.modal-foot button').click(); await t.btn('儲存並加入報名'); await t.has('已選：離線乙');
  await t.btn('下一步'); await t.btn('東斗'); await t.btn('核對'); await t.btn('送出 1 人'); await t.pend(3); await ctx.setOffline(false); await t.pend(0);
  const r = await t.db("db => { const r = db.報名.find(r => r.姓名 === '離線乙'); return [r.場次ID, db.家庭.find(f => f.家庭ID === r.家庭ID)?.家庭名稱, r.農曆生日]; }"); assert.deepEqual(r.slice(0, 2), ['S116-BUYUN', '離線乙家（示範）']); assert.ok(r[2]);
});
test('報名頁：以家庭顯示、列出成員和合計，可切換個人；補運篩選可組合，返回保留', async t => {
  await t.go('/session/S116-BUYUN'); const rows = t.p.locator('main .list .row');
  const want = await t.db("db => { const l = db.報名.filter(r => r.場次ID === 'S116-BUYUN'), f = new Set(l.map(r => r.家庭ID || r.個人ID)); return [f.size, l.length, l.filter(r => r.家庭ID === 'demo-f7').map(r => r.姓名).join('、'), l.filter(r => r.家庭ID === 'demo-f7').reduce((a, r) => a + r.應繳金額, 0), l.filter(r => r.繳費狀態 === '已繳費' && r.疏文封條 && !r.衣服).length]; }");
  assert.equal(await rows.count(), want[0]); const row = await rows.filter({ hasText: want[2] }).innerText(); assert.ok(row.includes('NT$' + want[3].toLocaleString('en-US')) && row.includes('✓ 已繳'), row); await t.shot('session-family');
  await t.btn('個人名單'); assert.equal(await rows.count(), want[1]);
  await t.btn('已繳 '); await t.p.click('summary'); const g = (k, v) => t.p.getByRole('group', { name: k }).getByRole('button', { name: v }).click();
  await g('疏文封條', '已完成'); await g('衣服', '未完成'); assert.ok(want[4] > 0); assert.equal(await rows.count(), want[4]);
  await t.btn('家庭名單'); const n = await rows.count(); await t.shot('session-filter'); await rows.first().click(); await t.has('全家工作進度'); await t.p.goBack(); await t.p.waitForTimeout(300); assert.equal(await rows.count(), n);
});
test('家庭畫面：加報家人、刪除某人的報名、繳清仍顯示合計、補運顯示時辰', async t => {
  const regs = () => t.db("db => db.報名.filter(r => r.場次ID === 'S116-BUYUN' && r.家庭ID === 'demo-f5').length");
  await t.go('/session/S116-BUYUN'); const n = await regs(); await t.p.locator('main .list .row', { hasText: '周家' }).click(); await t.has('全家工作進度'); await t.shot('payfam-edit');
  await t.p.getByRole('link', { name: '加報家人' }).click(); await t.has('已報名'); assert.equal(await t.p.locator('.bar .sum').innerText(), '0 人');
  await t.btn('＋ 新增這一家的人'); await fillNew(t, '周阿嬤', '30'); await t.p.getByLabel('出生時辰').selectOption('酉時'); await t.btn('儲存並加入報名'); await t.has('1 人'); await t.btn('下一步'); await t.btn('西斗'); await t.btn('核對'); await t.btn('送出 1 人');
  await t.has('全家工作進度'); await t.has('周阿嬤'); await t.has('・酉時'); assert.equal(await regs(), n + 1); await t.shot('payfam-added');
  await t.p.locator('main .list .row', { hasText: '周阿嬤' }).click(); await t.has('報名時的個人資料'); assert.equal(await t.p.locator('dt:text-is("時辰") + dd').innerText(), '酉時'); await t.p.goBack();
  await t.btn('刪除報名'); await t.has('要刪除誰的報名'); await t.has('已繳費，要先取消收款'); await t.shot('payfam-del'); await t.p.locator('.modal .row', { hasText: '周阿嬤' }).getByRole('button').click(); await t.dlg('刪除'); await t.has('已刪除 周阿嬤'); assert.equal(await regs(), n);
  if (await t.p.getByRole('button', { name: /收款$/ }).count()) { await t.p.getByRole('button', { name: /收款$/ }).click(); await t.dlg('已收到'); }
  await t.has('全部已繳費'); const sum = await t.db("db => db.報名.filter(r => r.場次ID === 'S116-BUYUN' && r.家庭ID === 'demo-f5').reduce((a, r) => a + r.應繳金額, 0)"); await t.has('NT$' + sum.toLocaleString('en-US')); await t.shot('payfam-paid');
  await t.p.goBack(); await t.p.waitForTimeout(400); assert.equal(await t.p.locator('.hdr-title').innerText(), '116年進錢補運'); // 加報完返回一次就回到報名頁
  await t.go('/session/S116-LAMP'); const solo = await t.db("db => db.報名.length"); await t.go('/enroll/S116-LAMP?member=' + M(61)); await t.btn('下一步'); await t.p.getByText('光明燈').click(); await t.btn('核對'); await t.btn('送出 1 人'); await t.has('未繳 1 人'); assert.equal(await t.p.getByRole('link', { name: '加報家人' }).count(), 0);
  await t.btn('刪除報名'); await t.p.locator('.modal .row').getByRole('button').click(); await t.dlg('刪除'); await t.has('已刪除'); assert.equal(await t.db("db => db.報名.length"), solo); assert.equal(await t.p.locator('.hdr-title').innerText(), '116年祈福燈');
});
test('會員：儲存並新增下一位，帶入家庭和住址，不誤跳提醒', async t => {
  await t.go('/member-new'); await fillNew(t, '連續甲', '60'); await t.btn('選擇家庭'); await t.btn('＋ 新增家庭'); await t.p.getByLabel('家庭名稱').fill('連續家（示範）'); await t.p.locator('.modal-foot button').click(); await t.p.waitForSelector('.modal', { state: 'detached' });
  await t.p.locator('textarea').fill('虛構縣示範鎮連續路1號'); await t.shot('member-next'); await t.btn('儲存並新增下一位'); await t.has('已新增 連續甲');
  for (const [n, y] of [['連續乙', '61'], ['連續丙', '62']]) { assert.equal(await t.p.getByLabel('姓名').inputValue(), ''); assert.equal(await t.p.locator('textarea').inputValue(), '虛構縣示範鎮連續路1號'); await t.has('連續家（示範）'); await fillNew(t, n, y); await t.btn('儲存並新增下一位'); await t.has('已新增 ' + n); }
  assert.equal(await t.p.locator('.dialog').count(), 0); await t.p.waitForTimeout(1100); await t.btn('‹ 返回'); await t.p.waitForTimeout(300); assert.equal(await t.p.locator('.dialog').count(), 0);
  assert.equal(await t.db("db => { const f = db.家庭.find(x => x.家庭名稱 === '連續家（示範）').家庭ID; return db.會員.filter(m => m.家庭ID === f && m.住址.includes('連續路')).length; }"), 3);
  await t.go('/enroll/S116-LAMP'); await t.btn('＋ 新增會員'); await fillNew(t, '連續丁', '63'); await t.btn('儲存並新增下一位'); await t.has('已新增 連續丁'); await fillNew(t, '連續戊', '64'); await t.btn('儲存並加入報名'); await t.has('連續丁、連續戊'); await t.has('2 人');
});
test('收款帳號：附上登記的姓名，改名後跟著變，查不到只顯示帳號，離線也看得到', async (t, ctx) => {
  const id = await t.db("db => db.報名.find(r => r.繳費狀態 === '已繳費').報名ID"), by = () => t.p.locator('dt:text-is("收款帳號") + dd').innerText();
  await t.go('/r/' + id); await t.has('（示範管理員）'); assert.equal((await by()).replace(/\s/g, ''), 'demo@example.com（示範管理員）'); assert.ok(!(await t.txt()).includes('經手')); await t.shot('payer');
  await t.go('/users'); await t.p.getByRole('button', { name: '改姓名' }).first().click(); await t.p.getByLabel('姓名').last().fill('示範改名'); await t.p.locator('.modal-foot button').click(); await t.has('示範改名');
  await t.go('/r/' + id); await t.has('（示範改名）'); assert.equal((await by()).replace(/\s/g, ''), 'demo@example.com（示範改名）');
  await t.p.evaluate(() => navigator.serviceWorker.ready); await t.p.waitForTimeout(800); await ctx.setOffline(true); await t.p.reload(); await t.has('（示範改名）'); assert.equal((await by()).replace(/\s/g, ''), 'demo@example.com（示範改名）'); await ctx.setOffline(false);
  await t.go('/more'); await t.btn('更新資料'); await t.p.waitForFunction(() => window.__mock);
  await t.p.evaluate(id => { const r = window.__mock.db.報名.find(x => x.報名ID === id); r.收款登記帳號 = 'gone@example.com'; r.更新時間 = '2030-01-01 00:00:00'; return window.__mock.call('admin.list', {}); }, id);
  await t.go('/more'); await t.btn('更新資料'); await t.p.waitForTimeout(1000); await t.go('/r/' + id); await t.has('gone@example.com'); assert.equal(await by(), 'gone@example.com');
});
test('報名頁的名冊按鈕：直接帶到該場次，返回回到原頁；已結束的場次也有', async t => {
  for (const [sid, name] of [['S116-BUYUN', '116年進錢補運'], ['S116-DOU', '116年祈福燈斗'], ['DEMO-115', '115年祈福燈']]) {
    await t.go('/session/' + sid); await t.p.getByRole('link', { name: '生成名冊', exact: true }).click(); await t.has('只列已繳費的人');
    assert.equal(await t.p.getByLabel('場次').inputValue(), sid); await t.btn('‹ 返回'); await t.p.getByPlaceholder('找姓名或家庭').waitFor(); assert.equal(await t.p.locator('.hdr-title').innerText(), name); if (sid !== 'S116-DOU') await t.shot('reg-' + sid);
  }
});
test('更新日誌：從「更多」打開，最上面是目前版本', async t => {
  const v = require('../package.json').version; await t.go('/more'); await t.p.getByRole('link', { name: '更新日誌' }).click();
  await t.has('目前版本'); assert.ok((await t.p.locator('section.card h2').first().innerText()).includes(v)); await t.btn('‹ 返回'); await t.has('加到手機主畫面'); await t.has('版本 ' + v + '（示範版）');
});
test('重新整理後待上傳與資料還在；示範資料不送正式後端', async (t, ctx) => {
  await ctx.setOffline(true); await t.go('/member-edit/' + M(63)); await t.p.getByRole('textbox', { name: '電話' }).fill('0900-666-666'); await t.btn('儲存', true); await t.pend(1);
  await t.p.evaluate(ns => localStorage.setItem(ns + ':cfg.apiUrl', 'https://script.google.com/macros/s/OTHER/exec'), NS);
  await t.p.evaluate(ns => localStorage.setItem(ns + ':cfg.mock', '0'), NS);
  const calls = []; await ctx.route('https://script.google.com/**', async r => { const b = r.request().postDataJSON(); calls.push(b.action); const data = { me: { Email: 'demo@example.com', 姓名: 'x', 角色: '管理員', sessionToken: 's1.x', sessionExp: null }, bootstrap: { 場次: [], 宮址: {} }, sync: { 會員: [], 家庭: [], 報名: [], ids: {}, serverTime: '2026-12-30 00:00:00' } }[b.action]; await r.fulfill({ json: { ok: true, data }, headers: { 'access-control-allow-origin': '*' } }); });
  await ctx.setOffline(false); await t.p.goto(U + '#/'); await t.p.reload(); await t.p.waitForSelector('.login');
  await t.p.evaluate(ns => localStorage.setItem(ns + ':auth', JSON.stringify({ kind: 'google', idToken: 'x', sessionToken: 's1.x', email: 'demo@example.com' })), NS); await t.p.reload(); await t.p.waitForSelector('.tabs');
  await t.has('有 1 筆資料需要你處理'); await t.go('/queue'); await t.has('虛構資料，不會送到正式系統'); await t.p.waitForTimeout(500);
  assert.ok(!calls.includes('saveMember'), calls.join()); assert.ok(!(await t.txt()).includes('趙大寶'));
});
test('正式版：沒有示範入口、CSP 沒有擋到自己、被強制登出', async (t, ctx) => {
  const errs = []; t.p.on('console', m => /Content Security Policy/.test(m.text()) && errs.push(m.text()));
  let kick = false; await ctx.route('https://accounts.google.com/**', r => r.abort());
  await ctx.route('https://script.google.com/**', async r => { const b = r.request().postDataJSON(); const data = { me: { Email: 'a@example.com', 姓名: '測', 角色: '管理員', sessionToken: 's1.y', sessionExp: null }, bootstrap: { 場次: [], 宮址: {} }, sync: { 會員: [], 家庭: [], 報名: [], ids: { 會員: [], 家庭: [], 報名: [] }, serverTime: '2026-12-30 00:00:00' } }[b.action]; await r.fulfill({ json: kick ? { ok: false, error: { code: 'UNAUTHENTICATED', message: '請重新登入' } } : { ok: true, data }, headers: { 'access-control-allow-origin': '*' } }); });
  await t.p.goto(P); await t.has('請用登記過的 Google 帳號登入'); assert.ok(!(await t.txt()).includes('示範')); await t.shot('login-prod');
  await t.p.evaluate(ns => localStorage.setItem(ns + ':auth', JSON.stringify({ kind: 'google', sessionToken: 's1.y', email: 'a@example.com' })), PNS); await t.p.reload(); await t.p.waitForSelector('.tabs'); await t.has('還沒有會員'); assert.equal(await t.p.locator('.stage').count(), 0);
  kick = true; await t.p.reload(); await t.has('Google 帳號登入'); assert.deepEqual(errs, []);
}, { raw: true });
test('正式版：App 開著時帳號被停用，更新和送出都會登出並清掉快取，待上傳保留', async (t, ctx) => {
  await ctx.route('https://accounts.google.com/**', r => r.abort());
  let off = false, role = false; const calls = [], m = { 個人ID: 'x1', 家庭ID: '', 姓名: '測試甲', 性別: '男', 聯絡電話: '', 住址: '', 國曆生日: '60/01/02', 農曆生日: '', 更新時間: '2026-12-30 00:00:00' };
  await ctx.route('https://script.google.com/**', async r => {
    const b = r.request().postDataJSON(); calls.push(b.action);
    const data = { me: { Email: 'a@example.com', 姓名: '測', 角色: '管理員', sessionToken: 's1.y', sessionExp: null }, bootstrap: { 場次: [], 宮址: {} }, sync: { 會員: [m], 家庭: [], 報名: [], ids: { 會員: ['x1'], 家庭: [], 報名: [] }, serverTime: '2026-12-30 00:00:00' } }[b.action];
    await r.fulfill({ json: off || (role && !data) ? { ok: false, error: { code: 'FORBIDDEN', message: '不能執行' } } : { ok: true, data }, headers: { 'access-control-allow-origin': '*' } });
  });
  const n = st => t.p.evaluate(([ns, st]) => new Promise(r => { const q = indexedDB.open(ns); q.onsuccess = () => { const g = q.result.transaction(st).objectStore(st).count(); g.onsuccess = () => { q.result.close(); r(g.result); }; }; }), [PNS, st]);
  const enter = async () => { off = role = false; await t.p.goto(P); await t.p.evaluate(ns => localStorage.setItem(ns + ':auth', JSON.stringify({ kind: 'google', sessionToken: 's1.y', email: 'a@example.com' })), PNS); await t.p.goto(P + '#/members'); await t.p.reload(); await t.has('測試甲'); await t.p.waitForTimeout(400); assert.ok(await n('kv') > 0); };
  const out = async q => { await t.has('沒有使用權限'); await t.p.waitForTimeout(300); assert.equal(await n('kv'), 0); assert.equal(await n('queue'), q); assert.equal(await t.p.evaluate(ns => localStorage.getItem(ns + ':auth'), PNS), null); };
  const edit = async () => { await t.p.goto(P + '#/member-edit/x1'); await t.p.getByRole('textbox', { name: '電話' }).fill('0900-000-777'); await t.btn('儲存', true); };
  await enter(); await t.p.goto(P + '#/more'); off = true; await t.btn('更新資料'); await out(0);
  await enter(); await t.p.goto(P + '#/users'); await t.p.waitForTimeout(300); off = true; await t.p.reload(); await out(0);
  await enter(); off = true; await edit(); await out(1);
  await enter(); role = true; await edit(); await t.has('不能執行'); assert.ok(await n('kv') > 0); // 只是角色不能做：不登出
}, { raw: true });
test('連續儲存 25 次都不會誤跳「還沒送出」；沒存就返回仍會提醒', async t => {
  for (let i = 0; i < 25; i++) {
    await t.go('/member/' + M(2)); await t.p.getByRole('link', { name: '修改' }).click(); await t.p.getByRole('textbox', { name: '電話' }).fill('0900-100-' + (100 + i)); await t.btn('儲存', true);
    await t.p.waitForFunction(() => location.hash.startsWith('#/member/') || document.querySelector('.dialog')); assert.equal(await t.p.locator('.dialog').count(), 0, '第 ' + (i + 1) + ' 次');
    await t.has('0900-100-' + (100 + i));
  }
  await t.p.getByRole('link', { name: '修改' }).click(); await t.p.getByRole('textbox', { name: '電話' }).fill('0900-100-999'); await t.btn('‹ 返回'); await t.has('還沒送出');
});
for (const w of [390, 320]) test(`${w}px 不破版、按鈕夠大、字夠大`, async t => {
  await t.p.setViewportSize({ width: w, height: 700 });
  const bad = [];
  for (const h of ['/members', '/member/demo-m1', '/member-edit/demo-m2', '/member-new', '/family/demo-f3', '/reg', '/session/S116-BUYUN', '/enroll/S116-LAMP?family=demo-f15', '/enroll/S116-LAMP', '/enroll/S116-LAMP?new=1', '/pay', '/payfam/S116-BUYUN/f:demo-f5', '/r/demo-r5', '/r/demo-r2', '/more', '/rosters', '/sessions', '/session-edit/S116-DOU', '/session-edit/new', '/users', '/queue', '/help', '/changelog', '/settings']) {
    await t.go(h); await t.p.waitForTimeout(250); await t.shot(`w${w}-${h.replace(/\W+/g, '_')}`);
    bad.push(...await t.p.evaluate(h => {
      const o = [], W = innerWidth; if (document.documentElement.scrollWidth > W) o.push(h + ' 橫向捲動');
      for (const e of document.querySelectorAll('button,a.btn,a.mini,a.row,a.tab,input,select,textarea,.check')) { const r = e.getBoundingClientRect(); if (r.width && e.type !== 'checkbox' && r.height < 47.5) o.push(`${h} 太矮 ${Math.round(r.height)} ${e.textContent.slice(0, 12) || e.type}`); if (r.right > W + 1) o.push(`${h} 超出 ${e.textContent.slice(0, 12)}`); }
      for (const e of document.querySelectorAll('.app *')) if ([...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 15) o.push(`${h} 字太小 ${e.textContent.slice(0, 12)}`);
      return o;
    }, h));
  }
  assert.deepEqual(bad, []);
});

(async () => {
  const b = await chromium.launch(); let fail = 0;
  for (const { n, f, o } of tests.filter(t => ONLY.split(',').some(x => t.n.includes(x)))) {
    const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1.5, acceptDownloads: true }), p = await ctx.newPage(), errs = [];
    p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message));
    try { if (!o.raw) await login(p); await f(api(p), ctx); assert.deepEqual(errs, []); console.log('PASS', n); }
    catch (e) { fail++; console.log('FAIL', n, '\n   ', String(e.message).split('\n').slice(0, 6).join('\n    '), errs.join(' | ')); if (OUT) await p.screenshot({ path: path.join(OUT, 'FAIL-' + tests.findIndex(t => t.n === n) + '.png') }).catch(() => {}); }
    await ctx.close();
  }
  await b.close(); console.log(fail ? `${fail} 項失敗` : '全部通過'); process.exit(fail ? 1 : 0);
})();
