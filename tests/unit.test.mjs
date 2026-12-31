// 純規則與假後端測試：npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../src/rules.js';
import { LOG, VERSION } from '../src/changelog.js';

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
globalThis.sessionStorage = globalThis.localStorage;

test('計價', () => {
  assert.equal(R.amountOf('祈福燈', { 項目: ['A', 'B'] }, { A: 300, B: 1000 }), 1300);
  assert.equal(R.amountOf('祈福燈', { 項目: ['A', 'C'] }, { A: 300 }), null);
  assert.equal(R.amountOf('祈福燈', { 項目: [] }, { A: 300 }), null);
  assert.equal(R.amountOf('進錢補運', { 金紙份數: 3 }, { BUYUN_BASE: 2000, BUYUN_JINZHI: 500 }), 3500);
  assert.equal(R.amountOf('進錢補運', { 金紙份數: 0 }, { BUYUN_BASE: 2000, BUYUN_JINZHI: 500 }), 2000);
  for (const n of [-1, 1.5, 'x']) assert.equal(R.amountOf('進錢補運', { 金紙份數: n }, { BUYUN_BASE: 2000, BUYUN_JINZHI: 500 }), null);
});
test('修改報名：舊項目用原價，新項目用現價', () => {
  const s = { 活動類型: '祈福燈', 項目: [{ 項目代碼: 'A', 單價: 500, 啟用: true }, { 項目代碼: 'B', 單價: 900, 啟用: true }] }, r = { 單價明細: { A: 300 } };
  assert.deepEqual(R.editPrices(s, r, { 項目: ['A', 'B'] }, false), { A: 300, B: 900 });
  assert.deepEqual(R.editPrices(s, r, { 項目: ['A', 'B'] }, true), { A: 500, B: 900 });
  assert.equal(R.priceChanged(s, r), true);
});
test('生日格式', () => {
  assert.deepEqual(R.parseSolar('80/05/12'), { y: 80, m: 5, d: 12 });
  assert.equal(R.fmtSolar({ y: 80, m: 5, d: 2 }), '80/05/02');
  assert.match(R.checkSolar({ y: 80, m: 2, d: 30 }), /沒有民國/);
  assert.match(R.checkSolar({ y: 1991, m: 2, d: 3 }), /西元/);
  assert.equal(R.checkSolar({ y: 89, m: 2, d: 29 }), '');
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= 30; d++) for (const leap of [false, true]) {
    const o = { y: 80, m, d, leap };
    assert.deepEqual(R.parseLunar(R.fmtLunar(o)), o, R.fmtLunar(o));
  }
  assert.deepEqual(R.parseLunar('109/閏04/01'), { y: 109, m: 4, d: 1, leap: true });
  assert.deepEqual(R.parseLunar('農曆110年四月二十'), { y: 110, m: 4, d: 20, leap: false });
  assert.deepEqual(R.parseLunar('農曆110年四月二十五'), { y: 110, m: 4, d: 25, leap: false });
  assert.equal(R.parseLunar('不知道'), null);
});
test('顯示', () => {
  assert.equal(R.money(1200), 'NT$1,200');
  assert.equal(R.rocTime('2027-01-05 14:30:00'), '116/01/05 14:30');
  assert.equal(R.rocTime('2027-01-05', false), '116/01/05');
});
test('分組：沒有家庭的自成一組；用報名當時的家庭', () => {
  const g = R.groupRegs([{ 家庭ID: 'f', 個人ID: '1', 姓名: '甲', 應繳金額: 100, 繳費狀態: '未繳費' }, { 家庭ID: 'f', 個人ID: '2', 應繳金額: 50, 繳費狀態: '已繳費' }, { 個人ID: '3', 姓名: '丙' }, { 個人ID: '4', 姓名: '丁' }], () => '陳家');
  assert.deepEqual(g.map(x => x.合計), [...g].map(x => x.報名.reduce((a, r) => a + (r.應繳金額 || 0), 0)));
  assert.equal(g.length, 3);
  const f = g.find(x => x.家庭ID === 'f');
  assert.equal(f.已繳, 1); assert.equal(f.未繳合計, 100);
});

test('假後端照合約回應', async () => {
  const m = await import('../src/mock.js'); m.handle.delay = 0;
  const call = (a, d = {}) => m.handle(a, d, 't');
  const code = async (p, c) => { const e = await p.then(() => null, e => e); assert.equal(e?.code, c, e?.message); return e; };
  await code(m.handle('sync', { 分類: ['會員'] }, null), 'UNAUTHENTICATED');
  const all = await call('sync', { 分類: ['會員', '家庭', '報名'] });
  assert.equal(all.會員.length, 63); assert.equal(all.家庭.length, 20);
  assert.ok(all.會員.every(x => R.parseLunar(x.農曆生日)));
  for (const s of ['S116-LAMP', 'S116-DOU', 'S116-BUYUN']) for (const p of ['已繳費', '未繳費']) assert.ok(all.報名.some(r => r.場次ID === s && r.繳費狀態 === p));
  // 生日換算來回一致（含閏月）
  for (const o of [{ y: 109, m: 5, d: 23 }, { y: 80, m: 5, d: 12 }, { y: 45, m: 1, d: 3 }]) assert.deepEqual(m.toSolar(m.toLunar(o)), o);
  assert.deepEqual(m.toLunar({ y: 109, m: 5, d: 23 }), { y: 109, m: 4, d: 1, leap: true });
  // 會員
  const base = { 個人ID: 'x1', 姓名: '測試甲', 性別: '男', 家庭ID: 'demo-f20' };
  await code(call('saveMember', base), 'VALIDATION');
  const mis = await code(call('saveMember', { ...base, 國曆生日: '80/05/12', 農曆生日: '農曆80年一月初一'.replace('一月', '正月') }), 'VALIDATION');
  assert.ok(mis.建議[0].農曆生日 && mis.建議[1].國曆生日);
  const a = await call('saveMember', { ...base, 國曆生日: '80/05/12' });
  assert.ok(a.農曆生日);
  assert.equal((await call('saveMember', { ...base, 國曆生日: '80/05/12' })).更新時間, a.更新時間); // 重送
  await code(call('saveMember', { ...base, 姓名: '別人', 國曆生日: '80/05/12' }), 'CONFLICT');
  await code(call('saveMember', { ...base, 更新時間: '舊' }), 'CONFLICT');
  // 報名
  const mk = (over = {}) => ({ 批次ID: 'b1', 場次ID: 'S116-LAMP', 報名: [{ 報名ID: 'n1', 個人ID: 'x1', 項目: ['LAMP_BABAO'] }], 預期合計: 2000, 預期單價: { LAMP_BABAO: 2000 }, ...over });
  assert.equal((await code(call('createRegistrations', mk({ 預期單價: { LAMP_BABAO: 1 } })), 'CONFLICT')).目前單價.LAMP_BABAO, 2000);
  await code(call('createRegistrations', mk({ 場次ID: 'DEMO-115' })), 'INVALID_STATE');
  const { 報名: [r] } = await call('createRegistrations', mk());
  assert.equal(r.應繳金額, 2000);
  assert.equal((await call('createRegistrations', mk())).報名[0].更新時間, r.更新時間);
  const d = await code(call('createRegistrations', mk({ 報名: [{ 報名ID: 'n2', 個人ID: 'x1', 項目: ['LAMP_BABAO'] }] })), 'DUPLICATE');
  assert.deepEqual(d.重複, [{ 個人ID: 'x1', 報名ID: 'n1' }]);
  await code(call('deleteMember', { 個人ID: 'x1', 更新時間: a.更新時間 }), 'INVALID_STATE');
  // 收款
  await code(call('confirmPayment', { 場次ID: 'S116-LAMP', 報名: [{ 報名ID: 'n1', 更新時間: r.更新時間 }], 預期合計: 1 }), 'CONFLICT');
  const pay = { 場次ID: 'S116-LAMP', 報名: [{ 報名ID: 'n1', 更新時間: r.更新時間 }], 預期合計: 2000 };
  const { 報名: [p] } = await call('confirmPayment', pay);
  assert.equal((await call('confirmPayment', pay)).報名[0].收款時間, p.收款時間);
  await code(call('deleteRegistration', { 報名ID: 'n1', 更新時間: p.更新時間 }), 'INVALID_STATE');
  await code(call('updateRegistration', { 報名ID: 'n1', 欄位: { 項目: ['LAMP_WANGMU'] }, 更新時間: p.更新時間 }), 'INVALID_STATE');
  await call('updateRegistration', { 報名ID: 'n1', 欄位: { 備註: '可改' }, 更新時間: p.更新時間 });
  await code(call('cancelPayment', { 報名ID: 'n1', 原因: '', 更新時間: 'x' }), 'VALIDATION');
  const c = await call('cancelPayment', { 報名ID: 'n1', 原因: '測試', 更新時間: (await call('sync', { 分類: ['報名'] })).報名.find(x => x.報名ID === 'n1').更新時間 });
  assert.equal(c.收款時間, '');
  await call('deleteRegistration', { 報名ID: 'n1', 更新時間: c.更新時間 });
});

test('電話連結：分機、兩支號碼、不是電話', () => {
  assert.equal(R.telUrl('0900-000-055'), 'tel:0900000055');
  assert.equal(R.telUrl('(03) 000-0000#12'), 'tel:030000000,12');
  assert.equal(R.telUrl('0900-000-055、0900-000-056'), 'tel:0900000055');
  assert.equal(R.telUrl('同上'), '');
});

test('版本：日誌最上面一筆＝package.json，由新到舊，日誌沒有帳號或網址', () => {
  const n = v => v.split('.').reduce((a, x) => a * 1000 + +x, 0);
  for (const f of ['package.json', 'package-lock.json']) assert.equal(JSON.parse(readFileSync(new URL('../' + f, import.meta.url))).version, VERSION, f);
  LOG.forEach((x, i) => { assert.match(x.v, /^\d+\.\d+\.\d+$/); assert.match(x.d, /^1\d\d\/\d\d\/\d\d$/); assert.ok(x.t.length); if (i) assert.ok(n(LOG[i - 1].v) > n(x.v) && LOG[i - 1].d >= x.d, x.v); });
  assert.doesNotMatch(JSON.stringify(LOG), /@|https?:|AKfyc/);
});
