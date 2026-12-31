// 純規則：計價、生日、分組。不碰畫面與儲存，前端與假後端共用，tests/unit.test.mjs 直接測。
export const TYPES = ['祈福燈', '燈斗', '進錢補運'];
export const DOUFU = ['東斗', '南斗', '西斗', '北斗', '中斗'];
export const PROGRESS = ['疏文封條', '衣服', '紙人草人'];
export const HOURS = ['子時', '丑時', '寅時', '卯時', '辰時', '巳時', '午時', '未時', '申時', '酉時', '戌時', '亥時'];
export const SESSION_STATUS = ['準備中', '開放報名', '已結束'];
export const MAX_BATCH = 30;
export const BASE = 'BUYUN_BASE', PAPER = 'BUYUN_JINZHI';

export const isBuyun = s => s?.活動類型 === '進錢補運';
export const isDou = s => s?.活動類型 === '燈斗';
export const isPaid = r => r?.繳費狀態 === '已繳費';
export const isOpen = s => s?.狀態 === '開放報名';

// ---- 場次與計價 ----
export const items = s => [...(s?.項目 || [])].sort((a, b) => (+a.排序 || 0) - (+b.排序 || 0));
export const activeItems = s => items(s).filter(i => i.啟用 && +i.單價 > 0);
export function priceMap(s) { return Object.fromEntries((s?.項目 || []).filter(i => i.啟用).map(i => [i.項目代碼, +i.單價 || 0])); }
export function itemName(s, code) { return (s?.項目 || []).find(i => i.項目代碼 === code)?.項目名稱 || code; }

// entry：{項目:[], 金紙份數}；prices：{代碼:單價}。有項目沒有單價時回 null
export function amountOf(type, entry, prices) {
  if (type === '進錢補運') {
    const n = Number(entry.金紙份數);
    if (!(prices[BASE] > 0) || !(prices[PAPER] > 0) || !Number.isInteger(n) || n < 0) return null;
    return prices[BASE] + n * prices[PAPER];
  }
  if (!entry.項目?.length) return null;
  let sum = 0;
  for (const c of entry.項目) { if (!(prices[c] > 0)) return null; sum += prices[c]; }
  return sum;
}
// 這批報名用到的單價（送給後端比對用）
export function usedPrices(type, entries, prices) {
  const codes = type === '進錢補運' ? [BASE, PAPER] : [...new Set(entries.flatMap(e => e.項目 || []))];
  return Object.fromEntries(codes.map(c => [c, prices[c] ?? 0]));
}
// 修改報名後的金額：原有項目沿用報名時單價，新加的用目前單價；reprice 時全部用目前單價
export function editPrices(session, reg, entry, reprice) {
  const now = priceMap(session);
  if (isBuyun(session)) return reprice ? { [BASE]: now[BASE], [PAPER]: now[PAPER] } : { [BASE]: +reg.基本費, [PAPER]: +reg.金紙單價 };
  const old = reprice ? {} : reg.單價明細 || {};
  return Object.fromEntries((entry.項目 || []).map(c => [c, old[c] > 0 ? +old[c] : now[c]]));
}
export const regPrices = (s, r) => isBuyun(s) ? { [BASE]: +r.基本費, [PAPER]: +r.金紙單價 } : r.單價明細 || {};
export function priceChanged(session, reg) {
  const now = priceMap(session), old = regPrices(session, reg);
  return Object.keys(old).some(c => now[c] > 0 && +old[c] !== now[c]);
}
export function checkEntry(session, e) {
  if (isBuyun(session)) {
    if (!DOUFU.includes(e.斗府)) return '請選斗府';
    if (e.金紙份數 === '' || !Number.isInteger(Number(e.金紙份數)) || Number(e.金紙份數) < 0) return '金紙份數要填 0 以上的整數';
    return '';
  }
  return e.項目?.length ? '' : isDou(session) ? '請選斗' : '請選燈';
}
export function regSummary(session, r) {
  if (isBuyun(session)) return `${r.斗府 || '未選斗府'}・金紙 ${r.金紙份數 ?? 0} 份`;
  return (r.項目 || []).map(c => itemName(session, c)).join('、') || '未選項目';
}

// ---- 家庭分組：用報名當時的家庭；沒有家庭的自成一組 ----
export const groupKey = r => r.家庭ID ? 'f:' + r.家庭ID : 'p:' + r.個人ID;
export function groupRegs(regs, familyName) {
  const m = new Map();
  for (const r of regs) {
    const k = groupKey(r);
    if (!m.has(k)) m.set(k, { key: k, 家庭ID: r.家庭ID || '', 名稱: r.家庭ID ? familyName(r.家庭ID) || '（已刪除的家庭）' : r.姓名, 報名: [] });
    m.get(k).報名.push(r);
  }
  const out = [...m.values()];
  for (const g of out) {
    g.已繳 = g.報名.filter(isPaid).length;
    g.合計 = g.報名.reduce((a, r) => a + (+r.應繳金額 || 0), 0);
    g.未繳合計 = g.報名.filter(r => !isPaid(r)).reduce((a, r) => a + (+r.應繳金額 || 0), 0);
  }
  return out.sort((a, b) => byName(a.名稱, b.名稱));
}
export const byName = (a, b) => String(a).localeCompare(String(b), 'zh-Hant-TW', { numeric: true });
// 篩選：f = {繳費, 疏文封條, 衣服, 紙人草人}，空字串＝不限
export function matchFilter(r, f) {
  if (f.繳費 && r.繳費狀態 !== f.繳費) return false;
  return PROGRESS.every(p => !f[p] || (f[p] === '已完成') === !!r[p]);
}

// ---- 顯示 ----
export const money = n => 'NT$' + (Number(n) || 0).toLocaleString('en-US');
// 西元 yyyy-MM-dd[ HH:mm[:ss]] → 民國 116/01/05 14:30
export function rocTime(s, withTime = true) {
  const m = String(s || '').match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (!m) return s ? String(s) : '';
  const d = `${m[1] - 1911}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
  return withTime && m[4] ? `${d} ${m[4].padStart(2, '0')}:${m[5]}` : d;
}

// ---- 生日 ----
const DIG = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const MON = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const dayText = d => d <= 10 ? '初' + DIG[d] : d < 20 ? '十' + DIG[d - 10] : d === 20 ? '二十' : d < 30 ? '廿' + DIG[d - 20] : '三十';
export const DAY_NAMES = Array.from({ length: 30 }, (_, i) => dayText(i + 1));
export const MONTH_NAMES = MON.map(m => m + '月');

export function parseSolar(s) {
  const m = String(s || '').trim().match(/^(\d{1,3})\D+(\d{1,2})\D+(\d{1,2})\D*$/);
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}
export const fmtSolar = ({ y, m, d }) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
function cnDay(t) {
  if (/^\d+$/.test(t)) return +t;
  const s = t.replace(/^初/, '').replace(/^廿/, '二十').replace(/^卅/, '三十');
  const m = s.match(/^([二三])?(十)?([一二三四五六七八九])?$/);
  if (!m) return s === '十' ? 10 : null;
  const one = m[3] ? DIG.indexOf(m[3]) : 0;
  if (!m[2]) return m[1] && !m[3] ? DIG.indexOf(m[1]) : m[1] ? null : one || null;
  return (m[1] ? DIG.indexOf(m[1]) : 1) * 10 + one;
}
export function parseLunar(s) {
  const t = String(s || '').replace(/\s+/g, '');
  let m = t.match(/^(?:農曆)?(\d{1,3})[/-](閏?)(\d{1,2})[/-](\d{1,2})$/);
  if (m) return { y: +m[1], leap: !!m[2], m: +m[3], d: +m[4] };
  m = t.match(/^(?:農曆)?(?:民國)?(\d{1,3})年(閏?)(正|元|冬|臘|十[一二]?|[一二三四五六七八九]|\d{1,2})月(.+?)日?$/);
  if (!m) return null;
  const mon = { 元: 1, 一: 1, 冬: 11, 臘: 12 }[m[3]] || (/^\d+$/.test(m[3]) ? +m[3] : MON.indexOf(m[3]) + 1);
  const d = cnDay(m[4]);
  return mon && d ? { y: +m[1], leap: !!m[2], m: mon, d } : null;
}
export const fmtLunar = ({ y, m, d, leap }) => `農曆${y}年${leap ? '閏' : ''}${MON[m - 1]}月${dayText(d)}`;

const rocNow = () => new Date(Date.now() + 8 * 3600e3).getUTCFullYear() - 1911;
const yearErr = y => !Number.isInteger(y) || y < 1 ? '請填民國年' : y > rocNow() ? '年份請填民國年，不是西元年' : '';
export function checkSolar(o) {
  if (!Number.isInteger(o.y) || !Number.isInteger(o.m) || !Number.isInteger(o.d)) return '國曆生日的年、月、日都要填';
  const e = yearErr(o.y); if (e) return '國曆生日：' + e;
  const dt = new Date(Date.UTC(o.y + 1911, o.m - 1, o.d));
  if (dt.getUTCMonth() !== o.m - 1 || dt.getUTCDate() !== o.d) return `國曆生日：沒有民國 ${o.y} 年 ${o.m} 月 ${o.d} 日這一天`;
  if (dt.getTime() > Date.now() + 8 * 3600e3) return '國曆生日不能晚於今天';
  return '';
}
export function checkLunar(o) {
  if (!Number.isInteger(o.y) || !Number.isInteger(o.m) || !Number.isInteger(o.d)) return '農曆生日的年、月、日都要填';
  const e = yearErr(o.y); if (e) return '農曆生日：' + e;
  if (o.m < 1 || o.m > 12 || o.d < 1 || o.d > 30) return '農曆生日的日期不正確';
  return '';
}
// 欄位裡有兩支號碼時打第一支；沒有像電話的數字就不給按鈕
export const telUrl = t => { const n = String(t || '').match(/\+?\d[\d\-() ]{5,}(?:#\d+)?/); return n ? 'tel:' + n[0].replace('#', ',').replace(/[^\d+,]/g, '') : ''; };
export const mapUrl = addr => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr);
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const stamp = (ms = Date.now()) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
export const cls = (...a) => a.filter(Boolean).join(' ');
