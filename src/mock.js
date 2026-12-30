// 示範用假後端：照 API 合約回應。資料全部虛構，只存在這支手機（localStorage），正式版不含這個檔案。
import { ApiError } from './errors.js';
import { local } from './ns.js';
import * as R from './rules.js';

export const DEMO_EMAIL = 'demo@example.com';
const KEY = 'mockdb', V = 1;
let db;
const LAMPS = [['LAMP_GUANGMING', '光明燈', 300], ['LAMP_TAISUI', '太歲燈', 300], ['LAMP_WANGMU', '王母燈', 1000], ['LAMP_HUATUO', '華佗燈', 600], ['LAMP_BABAO', '八寶燈', 2000]];
const DOUS = [['DOU_PINGAN', '王母平安斗', 5000], ['DOU_YUANCHEN', '十二元辰斗', 3600]];
const BUYUN = [[R.BASE, '基本費', 2000], [R.PAPER, '金紙', 500]];
const its = l => l.map(([項目代碼, 項目名稱, 單價], i) => ({ 項目代碼, 項目名稱, 單價, 排序: i + 1, 啟用: true }));

// ---- 國曆農曆換算（瀏覽器內建曆法，只供示範）----
const cal = new Intl.DateTimeFormat('en-u-ca-chinese', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });
const lunarOf = dt => { const p = Object.fromEntries(cal.formatToParts(dt).map(x => [x.type, x.value])); return { y: +p.relatedYear - 1911, m: parseInt(p.month, 10), leap: /bis/.test(p.month), d: +p.day }; };
export const toLunar = ({ y, m, d }) => lunarOf(new Date(Date.UTC(y + 1911, m - 1, d)));
export function toSolar(o) {
  const t0 = Date.UTC(o.y + 1911, 0, 20);
  for (let i = 0; i < 400; i++) {
    const dt = new Date(t0 + i * 864e5), l = lunarOf(dt);
    if (l.y === o.y && l.m === o.m && l.d === o.d && l.leap === !!o.leap) return { y: dt.getUTCFullYear() - 1911, m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }
  return null;
}

function seed() {
  const T = '2026-12-01 09:00:00';
  const d = { v: V, 會員: [], 家庭: [], 報名: [], 場次: [], 使用者: [], 名冊: [], clock: 0 };
  const sur = [...'趙錢孫李周吳鄭王馮陳褚衛蔣沈韓楊朱秦尤許'], giv = ['大寶', '二寶', '小寶'];
  sur.forEach((s, i) => {
    const f = 'demo-f' + (i + 1);
    d.家庭.push({ 家庭ID: f, 家庭名稱: s + '家（示範）', 備註: '', 更新時間: T });
    giv.forEach((g, j) => person(s + g, i * 3 + j, f, i));
  });
  ['甲示範', '乙示範', '丙示範'].forEach((n, i) => person(n, 60 + i, '', 30 + i));
  function person(姓名, n, 家庭ID, h) {
    const so = { y: 40 + (n * 7) % 60, m: 1 + (n * 5) % 12, d: 1 + (n * 11) % 28 };
    d.會員.push({ 個人ID: 'demo-m' + (n + 1), 家庭ID, 姓名, 性別: n % 2 ? '女' : '男', 聯絡電話: '0900-000-' + String(n + 1).padStart(3, '0'), 住址: `虛構縣示範鎮假想路${h + 1}號`,
      國曆生日: R.fmtSolar(so), 農曆生日: R.fmtLunar(toLunar(so)), 誕辰: n % 3 ? R.HOURS[n % 12] : '', 出生曆法: '', 註冊日期: '2026-11-01', 更新時間: T });
  }
  const S = (場次ID, 活動類型, 年度, 場次名稱, 狀態, l) => d.場次.push({ 場次ID, 活動類型, 年度, 場次名稱, 狀態, 開始日: `${+年度 + 1910}-11-01`, 截止日: `${+年度 + 1911}-02-28`, 備註: '', 更新時間: T, 項目: its(l) });
  S('S116-LAMP', '祈福燈', 116, '116年祈福燈', '開放報名', LAMPS);
  S('S116-DOU', '燈斗', 116, '116年祈福燈斗', '開放報名', DOUS);
  S('S116-BUYUN', '進錢補運', 116, '116年進錢補運', '開放報名', BUYUN);
  S('DEMO-115', '祈福燈', 115, '115年祈福燈', '已結束', LAMPS);
  let k = 0;
  const reg = (sid, m, extra, paid, when = '2026-12-05') => {
    k++;
    const s = d.場次.find(x => x.場次ID === sid), prices = R.priceMap(s);
    const e = { 項目: [], 斗簽: [], ...extra };
    d.報名.push({ 報名ID: 'demo-r' + k, 場次ID: sid, 批次ID: 'demo-b' + (m.家庭ID || m.個人ID) + sid, ...snap(m), 報名時間: `${when} 10:${String(k % 60).padStart(2, '0')}:00`, ...e,
      應繳金額: R.amountOf(s.活動類型, e, prices), ...(R.isBuyun(s) ? { 基本費: prices[R.BASE], 金紙單價: prices[R.PAPER], 疏文封條: false, 衣服: false, 紙人草人: false, ...extra } : { 單價明細: R.usedPrices(s.活動類型, [e], prices) }),
      繳費狀態: paid ? '已繳費' : '未繳費', 收款時間: paid ? `${when} 11:${String(k % 60).padStart(2, '0')}:00` : '', 收款登記帳號: paid ? DEMO_EMAIL : '', 備註: '', 更新時間: T });
  };
  d.會員.forEach((m, n) => {
    const f = Math.floor(n / 3);
    if (f < 9) reg('S116-LAMP', m, { 項目: LAMPS.filter((_, i) => i === n % 5 || (n % 4 === 0 && i === 0)).map(x => x[0]) }, f % 3 === 0 || n % 3 === 0);
    if (f >= 4 && f < 14 && n % 3 === 0) reg('S116-DOU', m, { 項目: [DOUS[f % 2][0]], 斗簽: ['demo-m' + (n + 2), 'demo-m' + (n + 3)] }, f % 2 === 0);
    if (f >= 2 && f < 12 && (n % 3 < 2)) reg('S116-BUYUN', m, { 斗府: R.DOUFU[n % 5], 金紙份數: n % 4, 疏文封條: f % 2 === 0, 衣服: f % 4 === 0, 紙人草人: false }, f % 3 === 0 || n % 3 === 0);
    if (f < 6) reg('DEMO-115', m, { 項目: [LAMPS[0][0]] }, true, '2025-12-10');
  });
  d.使用者 = [{ Email: DEMO_EMAIL, 姓名: '示範管理員', 角色: '管理員', 啟用: true, 憑證版本: 1, 備註: '' }, { Email: 'helper@example.com', 姓名: '示範助理', 角色: '管理員', 啟用: true, 憑證版本: 1, 備註: '' }];
  return d;
}
const snap = m => Object.fromEntries(['個人ID', '家庭ID', '姓名', '性別', '聯絡電話', '住址', '國曆生日', '農曆生日', '誕辰'].map(k => [k, m[k] || '']));
function load() {
  if (db) return db;
  try { db = JSON.parse(local.getItem(KEY)); } catch {}
  if (!db || db.v !== V) { db = seed(); save(); }
  return db;
}
const save = () => { try { local.setItem(KEY, JSON.stringify(db)); } catch {} };
export function resetDemo() { db = seed(); save(); }

const err = (code, msg, extra) => { throw new ApiError(code, msg, false, extra); };
const clone = x => JSON.parse(JSON.stringify(x));
const now = () => { db.clock = Math.max(Math.floor(Date.now() / 1000), db.clock + 1); return R.stamp(db.clock * 1000); };
const find = (cat, key, id, name) => db[cat].find(x => x[key] === id) || err('NOT_FOUND', `找不到這${name}，可能已被刪除`);
const ver = (cur, data) => { if (!('更新時間' in data)) err('VALIDATION', '缺少更新時間'); if (data.更新時間 !== cur.更新時間) err('CONFLICT', '這筆資料已被別人修改', { 目前資料: cur }); };
const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k] ?? '']));

const MEMBER = ['家庭ID', '姓名', '性別', '聯絡電話', '住址', '國曆生日', '農曆生日', '誕辰'];
function birthdays(x, old, basis) {
  let s = x.國曆生日 ? R.parseSolar(x.國曆生日) : null, l = x.農曆生日 ? R.parseLunar(x.農曆生日) : null;
  if (x.國曆生日 && (!s || R.checkSolar(s))) err('VALIDATION', s ? R.checkSolar(s) : '國曆生日格式不正確');
  if (x.農曆生日 && (!l || R.checkLunar(l))) err('VALIDATION', l ? R.checkLunar(l) : '農曆生日格式不正確');
  if (!s && !l) err('VALIDATION', '國曆或農曆生日至少填一種');
  const fromS = () => ({ 國曆生日: R.fmtSolar(s), 農曆生日: R.fmtLunar(toLunar(s)) });
  const fromL = () => { const o = toSolar(l); if (!o) err('VALIDATION', `農曆生日：沒有農曆 ${x.農曆生日.replace('農曆', '')} 這一天`); return { 國曆生日: R.fmtSolar(o), 農曆生日: R.fmtLunar(l) }; };
  if (!l) return fromS();
  if (!s) return fromL();
  if (basis) return basis === '國曆' ? fromS() : fromL();
  if (old) {
    const cs = x.國曆生日 !== old.國曆生日, cl = x.農曆生日 !== old.農曆生日;
    if (!cs && !cl) return { 國曆生日: old.國曆生日, 農曆生日: old.農曆生日 };
    if (cs !== cl) return cs ? fromS() : fromL();
  }
  const a = fromS(), b = fromL();
  if (a.農曆生日 !== b.農曆生日) err('VALIDATION', '國曆和農曆生日不是同一天，請選以哪一種為準', { 建議: [{ 換算依據: '國曆', ...a }, { 換算依據: '農曆', ...b }] });
  return a;
}
function checkRegs(s, list, prices) {
  const need = R.usedPrices(s.活動類型, list, R.priceMap(s));
  for (const r of list) {
    const m = find('會員', '個人ID', r.個人ID, '位會員');
    const e = R.checkEntry(s, r); if (e) err('VALIDATION', `${m.姓名}：${e}`);
    if (R.amountOf(s.活動類型, r, R.priceMap(s)) == null) err('VALIDATION', '有項目還沒設定單價');
    for (const q of r.斗簽 || []) if (q === r.個人ID || !m.家庭ID || db.會員.find(x => x.個人ID === q)?.家庭ID !== m.家庭ID) err('VALIDATION', `${m.姓名}：斗簽要選同家庭的其他人`);
  }
  if (prices && Object.keys(need).some(c => +prices[c] !== +need[c])) err('CONFLICT', '價格已經調整，請重新核對金額', { 目前單價: R.priceMap(s) });
  return need;
}

const api = {
  bootstrap: () => ({ 場次: db.場次, 宮址: { 名稱: '南寮王母宮', 地址: '', Google地圖: '' }, serverTime: R.stamp(Date.now() - 120e3) }),
  sync(d) {
    const out = { ids: {}, serverTime: R.stamp(Date.now() - 120e3) };
    const key = { 會員: '個人ID', 家庭: '家庭ID', 報名: '報名ID' };
    for (const c of d.分類) {
      const l = db[c].filter(x => c !== '報名' || !d.場次ID || d.場次ID.includes(x.場次ID));
      out[c] = l.filter(x => !d.更新於之後 || x.更新時間 >= d.更新於之後);
      out.ids[c] = l.map(x => x[key[c]]);
    }
    return out;
  },
  memberHistory: d => db.報名.filter(r => r.個人ID === d.個人ID),
  saveMember(d) {
    const old = db.會員.find(m => m.個人ID === d.個人ID);
    const x = pick({ ...old, ...d }, MEMBER);
    if (!x.姓名.trim()) err('VALIDATION', '請填姓名');
    if (!['男', '女'].includes(x.性別)) err('VALIDATION', '請選性別');
    if (x.家庭ID && !db.家庭.some(f => f.家庭ID === x.家庭ID)) err('NOT_FOUND', '找不到這個家庭');
    if (old && !('更新時間' in d)) {
      if (MEMBER.every(k => !(k in d) || (/生日/.test(k) && !d[k]) || (d[k] || '') === (old[k] || ''))) return old;
      err('CONFLICT', '這筆資料已存在，內容不同', { 目前資料: old });
    }
    if (old) ver(old, d);
    Object.assign(x, birthdays(x, old, d.換算依據));
    const m = { 出生曆法: '', 註冊日期: R.stamp().slice(0, 10), ...old, 個人ID: d.個人ID, ...x, 更新時間: now() };
    if (old) Object.assign(old, m); else db.會員.push(m);
    return m;
  },
  deleteMember(d) {
    const m = find('會員', '個人ID', d.個人ID, '位會員'); ver(m, d);
    if (db.報名.some(r => r.個人ID === m.個人ID || r.斗簽?.includes(m.個人ID))) err('INVALID_STATE', '這位會員有報名紀錄或列為斗簽，不能刪除');
    db.會員 = db.會員.filter(x => x !== m); return { 個人ID: m.個人ID, 已刪除: true };
  },
  saveFamily(d) {
    const old = db.家庭.find(f => f.家庭ID === d.家庭ID), n = (d.家庭名稱 || '').trim();
    if (!n) err('VALIDATION', '請填家庭名稱');
    if (db.家庭.some(f => f !== old && f.家庭名稱 === n)) err('VALIDATION', `已經有「${n}」這個家庭，請換一個名稱`);
    if (old && !('更新時間' in d)) { if (old.家庭名稱 === n) return old; err('CONFLICT', '這筆資料已存在，內容不同', { 目前資料: old }); }
    if (old) ver(old, d);
    const f = { ...old, 家庭ID: d.家庭ID, 家庭名稱: n, 備註: d.備註 || '', 更新時間: now() };
    if (old) Object.assign(old, f); else db.家庭.push(f);
    return f;
  },
  deleteFamily(d) {
    const f = find('家庭', '家庭ID', d.家庭ID, '個家庭'); ver(f, d);
    if (db.會員.some(m => m.家庭ID === f.家庭ID) || db.報名.some(r => r.家庭ID === f.家庭ID)) err('INVALID_STATE', '這個家庭還有成員或報名紀錄，不能刪除');
    db.家庭 = db.家庭.filter(x => x !== f); return { 家庭ID: f.家庭ID, 已刪除: true };
  },
  createRegistrations(d) {
    const s = find('場次', '場次ID', d.場次ID, '個場次');
    const ex = d.報名.map(r => db.報名.find(x => x.報名ID === r.報名ID));
    if (ex.every(Boolean)) return { 報名: ex };
    if (!R.isOpen(s)) err('INVALID_STATE', `「${s.場次名稱}」目前沒有開放報名`);
    if (!d.報名.length || d.報名.length > R.MAX_BATCH) err('VALIDATION', `一次可報名 1 到 ${R.MAX_BATCH} 人`);
    const dup = d.報名.map(r => db.報名.find(x => x.場次ID === s.場次ID && x.個人ID === r.個人ID)).filter(Boolean);
    if (dup.length) err('DUPLICATE', `${dup.map(r => r.姓名).join('、')} 已經報名這個場次`, { 重複: dup.map(r => ({ 個人ID: r.個人ID, 報名ID: r.報名ID })) });
    const prices = checkRegs(s, d.報名, d.預期單價);
    const list = d.報名.map(r => {
      const e = R.isBuyun(s) ? { 斗府: r.斗府, 金紙份數: +r.金紙份數, 基本費: prices[R.BASE], 金紙單價: prices[R.PAPER], 疏文封條: false, 衣服: false, 紙人草人: false }
        : { 項目: r.項目, 斗簽: r.斗簽 || [], 單價明細: R.usedPrices(s.活動類型, [r], prices) };
      return { 報名ID: r.報名ID, 場次ID: s.場次ID, 批次ID: d.批次ID, ...snap(db.會員.find(m => m.個人ID === r.個人ID)), ...e, 應繳金額: R.amountOf(s.活動類型, r, prices), 報名時間: R.stamp(), 繳費狀態: '未繳費', 收款時間: '', 收款登記帳號: '', 備註: r.備註 || '', 更新時間: now() };
    });
    if (list.reduce((a, r) => a + r.應繳金額, 0) !== +d.預期合計) err('CONFLICT', '金額不符，請重新核對', { 目前單價: R.priceMap(s) });
    db.報名.push(...list); return { 報名: list };
  },
  updateRegistration(d) {
    const r = find('報名', '報名ID', d.報名ID, '筆報名'); ver(r, d);
    const s = db.場次.find(x => x.場次ID === r.場次ID), f = d.欄位, money = '項目' in f || '金紙份數' in f || '斗簽' in f || d.重算單價;
    if (R.isPaid(r) && money) err('INVALID_STATE', '已繳費，要先取消收款才能修改項目');
    const n = { ...r, ...f };
    checkRegs(s, [n]);
    if (money) {
      const p = R.editPrices(s, r, n, d.重算單價);
      n.應繳金額 = R.amountOf(s.活動類型, n, p);
      if (R.isBuyun(s)) { n.基本費 = p[R.BASE]; n.金紙單價 = p[R.PAPER]; } else n.單價明細 = p;
      if ('預期金額' in d && +d.預期金額 !== n.應繳金額) err('CONFLICT', '金額已變動，請重新核對', { 目前資料: r, 目前單價: R.priceMap(s) });
    }
    return Object.assign(r, n, { 更新時間: now() });
  },
  refreshRegistrant(d) {
    const r = find('報名', '報名ID', d.報名ID, '筆報名'); ver(r, d);
    return Object.assign(r, snap(find('會員', '個人ID', r.個人ID, '位會員')), { 家庭ID: r.家庭ID, 更新時間: now() });
  },
  deleteRegistration(d) {
    const r = find('報名', '報名ID', d.報名ID, '筆報名'); ver(r, d);
    if (R.isPaid(r)) err('INVALID_STATE', '已繳費的報名不能刪除，請先取消收款');
    db.報名 = db.報名.filter(x => x !== r); return { 報名ID: r.報名ID, 已刪除: true };
  },
  confirmPayment(d, me) {
    const l = d.報名.map(x => find('報名', '報名ID', x.報名ID, '筆報名')), sum = l.reduce((a, r) => a + r.應繳金額, 0);
    if (l.every(r => R.isPaid(r) && r.收款登記帳號 === me.Email) && sum === +d.預期合計) return { 報名: l };
    if (l.some(r => r.場次ID !== d.場次ID) || new Set(l.map(R.groupKey)).size > 1) err('VALIDATION', '只能一起收同一場次、同一家庭的款項');
    const paid = l.find(R.isPaid); if (paid) err('INVALID_STATE', `${paid.姓名} 已經繳費，請重新核對`);
    l.forEach((r, i) => ver(r, d.報名[i]));
    if (sum !== +d.預期合計) err('CONFLICT', '金額已變動，請重新核對');
    const t = R.stamp(); for (const r of l) Object.assign(r, { 繳費狀態: '已繳費', 收款時間: t, 收款登記帳號: me.Email, 更新時間: now() });
    return { 報名: l };
  },
  cancelPayment(d) {
    const r = find('報名', '報名ID', d.報名ID, '筆報名');
    if (!R.isPaid(r)) return r;
    if (!(d.原因 || '').trim()) err('VALIDATION', '請填取消原因');
    ver(r, d);
    return Object.assign(r, { 繳費狀態: '未繳費', 收款時間: '', 收款登記帳號: '', 更新時間: now() });
  },
  setProgress(d) {
    const l = d.報名ID.map(id => find('報名', '報名ID', id, '筆報名'));
    if (!R.PROGRESS.includes(d.項目)) err('VALIDATION', '沒有這個項目');
    for (const r of l) Object.assign(r, { [d.項目]: !!d.完成, 更新時間: now() });
    return { 報名: l };
  },
  saveSession(d) {
    const old = db.場次.find(s => s.場次ID === d.場次ID), used = db.報名.some(r => r.場次ID === d.場次ID);
    if (!d.場次名稱?.trim() || !(+d.年度 > 0) || !R.TYPES.includes(d.活動類型)) err('VALIDATION', '年度、活動和名稱都要填');
    if (old) { ver(old, d); if (used && (old.活動類型 !== d.活動類型 || +old.年度 !== +d.年度)) err('INVALID_STATE', '已經有人報名，不能改活動和年度'); }
    const { 複製自: _c, ...x } = d, s = { ...old, ...x, 更新時間: now() };
    if (old) Object.assign(old, s); else db.場次.push(s);
    return s;
  },
  deleteSession(d) {
    const s = find('場次', '場次ID', d.場次ID, '個場次'); ver(s, d);
    if (db.報名.some(r => r.場次ID === s.場次ID)) err('INVALID_STATE', '這個場次已經有人報名，不能刪除');
    db.場次 = db.場次.filter(x => x !== s); return { 場次ID: s.場次ID, 已刪除: true };
  },
  generateRoster(d) {
    const s = find('場次', '場次ID', d.場次ID, '個場次'), regs = db.報名.filter(r => r.場次ID === s.場次ID), ok = regs.filter(r => R.isPaid(r) && r.收款時間);
    const kinds = R.isBuyun(s) ? [['BUYUN', '進錢補運名單']] : R.items(s).map(i => [i.項目代碼, i.項目名稱]);
    const 名冊 = kinds.filter(k => !d.種類代碼 || k[0] === d.種類代碼).map(([c, n]) => ({ 名冊ID: `${s.場次ID}:${c}`, 場次ID: s.場次ID, 種類代碼: c, 檔名: `${s.年度}${n}.pdf`, 人數: ok.filter(r => c === 'BUYUN' || r.項目.includes(c)).length, 產生時間: now() }));
    db.名冊 = [...db.名冊.filter(x => !名冊.some(y => y.名冊ID === x.名冊ID)), ...名冊];
    return { 名冊, 略過: { 未繳費: regs.filter(r => !R.isPaid(r)).length, 缺收款時間: 0 } };
  },
  listRosters: d => db.名冊.filter(x => x.場次ID === d.場次ID),
  downloadRoster(d) {
    const r = find('名冊', '名冊ID', d.名冊ID, '份名冊');
    return { 檔名: r.檔名, mime: 'application/pdf', base64: btoa('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>/Contents 4 0 R>>endobj\n4 0 obj<</Length 48>>stream\nBT /F 28 Tf 90 700 Td (DEMO ROSTER SAMPLE) Tj ET\nendstream endobj\ntrailer<</Root 1 0 R>>') };
  },
  'admin.list': () => db.使用者,
  'admin.save'(d, me) {
    for (const x of d.資料列) {
      const e = String(x.Email || '').trim().toLowerCase(), old = db.使用者.find(u => u.Email === e);
      if (!/^\S+@\S+\.\S+$/.test(e)) err('VALIDATION', '電子郵件格式不正確');
      if (x.啟用 === false && e === me.Email) err('VALIDATION', '不能停用自己的帳號');
      const u = { 憑證版本: 1, 備註: '', ...old, ...x, Email: e };
      if (old) Object.assign(old, u); else db.使用者.push(u);
    }
    return db.使用者;
  },
  'admin.revokeUser'(d) { const u = find('使用者', 'Email', d.Email, '個帳號'); u.憑證版本++; return { Email: u.Email, 憑證版本: u.憑證版本 }; },
  logout: () => ({ 已登出: true })
};

// 示範版：任何帳號都當成示範管理員（Google 登入測試也走這裡）
export async function handle(action, data, token) {
  load();
  if (!token) err('UNAUTHENTICATED', '請重新登入');
  await new Promise(r => setTimeout(r, handle.delay));
  const me = { Email: DEMO_EMAIL, 姓名: '示範管理員', 角色: '管理員' };
  if (action === 'me') return { ...me, sessionToken: 'demo', sessionExp: null };
  if (!api[action]) err('BAD_REQUEST', '未知的動作：' + action);
  const before = JSON.stringify(db);
  let r;
  try { r = clone(api[action](clone(data), me)); save(); }
  catch (e) { db = JSON.parse(before); if (e.目前資料) e.目前資料 = clone(e.目前資料); throw e; }
  if (handle.lose === action) { handle.lose = ''; throw new ApiError('NETWORK', '（測試）回應遺失', true); }
  return r;
}
handle.delay = 250;
// 測試用：扮演另一支手機，或故意讓回應遺失
if (typeof window !== 'undefined') window.__mock = { call: (a, d) => handle(a, d, 'other'), get db() { return load(); }, set delay(v) { handle.delay = v; }, set lose(v) { handle.lose = v; } };
