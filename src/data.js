// 信眾、家庭、場次、報名：全部下載到手機，先顯示快取再背景更新（增量；每天至少全量一次）。
// 畫面一律讀 getState().data，它是後端資料疊上待上傳後的結果。
import { call } from './api.js';
import { kv, queueStore } from './db.js';
import { getState, setState } from './store.js';
import { connect, isForeign, isMine, sortItems } from './queue.js';
import { amountOf, editPrices, isBuyun, usedPrices, BASE, PAPER } from './rules.js';

const KEY = 'dataset', DAY = 86400e3;
const ID = { 會員: '個人ID', 家庭: '家庭ID', 報名: '報名ID' };
const CATS = Object.keys(ID);
let base = null; // { 會員:Map, 家庭:Map, 報名:Map, 場次:[], 宮址, serverTime, at, fullAt }

const toMap = (cat, l) => new Map((l || []).map(x => [x[ID[cat]], x]));
async function persist() {
  const o = { ...base };
  for (const c of CATS) o[c] = [...base[c].values()];
  await kv.set(KEY, o).catch(() => {});
}
export async function loadCache() {
  const o = await kv.get(KEY).catch(() => null);
  if (!o) return false;
  base = { ...o };
  for (const c of CATS) base[c] = toMap(c, o[c]);
  await rebuild();
  return true;
}
export function dropMemory() { base = null; setState({ data: null, dataAt: 0, loadErr: '', names: null, namesAt: 0 }); }

// ---- 疊上待上傳 ----
export function overlay(b, queue, user) {
  const d = { 會員: new Map(b.會員), 家庭: new Map(b.家庭), 報名: new Map(b.報名), 場次: b.場次, 宮址: b.宮址 };
  const session = id => b.場次.find(s => s.場次ID === id);
  for (const it of sortItems(queue)) {
    if (isForeign(it) || !isMine(it, user?.Email)) continue;
    const x = it.data, mark = { _pending: true, _problem: !!it.problem };
    if (it.action === 'saveFamily') d.家庭.set(x.家庭ID, { ...d.家庭.get(x.家庭ID), ...x, ...mark });
    else if (it.action === 'saveMember') d.會員.set(x.個人ID, { ...d.會員.get(x.個人ID), ...x, ...mark });
    else if (it.action === 'createRegistrations') {
      const s = session(x.場次ID);
      if (!s) continue;
      for (const r of x.報名) {
        if (d.報名.has(r.報名ID)) continue;
        const m = d.會員.get(r.個人ID) || {};
        d.報名.set(r.報名ID, {
          斗簽: [], 項目: [], ...r, 場次ID: x.場次ID, 批次ID: x.批次ID, 家庭ID: m.家庭ID || '', 姓名: m.姓名 || '', 性別: m.性別 || '', 住址: m.住址 || '', 聯絡電話: m.聯絡電話 || '',
          國曆生日: m.國曆生日 || '', 農曆生日: m.農曆生日 || '', 誕辰: m.誕辰 || '', 報名時間: '', 繳費狀態: '未繳費',
          應繳金額: amountOf(s.活動類型, r, x.預期單價) || 0,
          ...(isBuyun(s) ? { 基本費: x.預期單價[BASE], 金紙單價: x.預期單價[PAPER] } : { 單價明細: usedPrices(s.活動類型, [r], x.預期單價) }), ...mark
        });
      }
    } else if (it.action === 'updateRegistration') {
      const r = d.報名.get(x.報名ID), s = r && session(r.場次ID);
      if (!s) continue;
      const n = { ...r, ...x.欄位, ...mark };
      if ('項目' in x.欄位 || '金紙份數' in x.欄位 || x.重算單價) {
        const p = editPrices(s, r, n, x.重算單價);
        n.應繳金額 = amountOf(s.活動類型, n, p) ?? r.應繳金額;
        if (isBuyun(s)) { n.基本費 = p[BASE]; n.金紙單價 = p[PAPER]; } else n.單價明細 = p;
      }
      d.報名.set(x.報名ID, n);
    } else if (it.action === 'setProgress') {
      for (const id of x.報名ID) { const r = d.報名.get(id); if (r) d.報名.set(id, { ...r, [x.項目]: x.完成, _progress: true }); }
    }
  }
  return d;
}
export async function rebuild(queue) {
  if (!base) return;
  const q = queue || await queueStore.all();
  if (base) setState({ data: overlay(base, q, getState().user), dataAt: base.at });
}

// 後端回傳的最新資料放進本機（會員、家庭、報名、場次、陣列都可以）
let touched = null; // 更新途中本機又有變動：更新完再套一次，避免被較舊的結果蓋掉
export async function upsert(x) {
  if (!base || !x) return;
  x = listOf(x); // 多筆的動作回傳 { 報名: [...] }
  touched?.push(() => put(x));
  put(x);
  await persist();
  await rebuild();
}
function put(x) {
  for (const o of [].concat(x)) {
    if (!o || typeof o !== 'object') continue;
    if (o.活動類型) base.場次 = base.場次.some(s => s.場次ID === o.場次ID) ? base.場次.map(s => s.場次ID === o.場次ID ? o : s) : [...base.場次, o];
    else if (o.報名ID) base.報名.set(o.報名ID, o);
    else if (o.個人ID) base.會員.set(o.個人ID, o);
    else if (o.家庭ID) base.家庭.set(o.家庭ID, o);
  }
}
export async function drop(cat, id) {
  if (!base) return;
  const rm = () => { if (cat === '場次') base.場次 = base.場次.filter(s => s.場次ID !== id); else base[cat].delete(id); };
  touched?.push(rm);
  rm();
  await persist();
  await rebuild();
}
const listOf = r => Array.isArray(r) ? r : r?.報名 || (r ? [r] : []);
async function onResult(it, r) {
  const l = listOf(r).filter(x => x && typeof x === 'object' && (x.報名ID || x.個人ID || x.家庭ID));
  // 進度沒有回傳報名資料時，照送出的內容更新本機
  if (it.action === 'setProgress' && !l.some(x => typeof x.報名ID === 'string') && base) {
    return upsert(it.data.報名ID.map(id => base.報名.get(id)).filter(Boolean).map(x => ({ ...x, [it.data.項目]: it.data.完成 })));
  }
  return upsert(l);
}
connect({ onChange: q => rebuild(q), onResult });

// ---- 向後端更新 ----
let running = null;
export function sync({ full = false } = {}) {
  if (running) return running;
  if (!getState().user) return Promise.resolve();
  if (!navigator.onLine) { setState({ online: false }); return Promise.resolve(); }
  const owner = getState().user.Email;
  running = (async () => {
    setState({ loading: true });
    touched = [];
    try {
      const inc = !full && base?.serverTime && Date.now() - base.fullAt < DAY;
      const [boot, r] = await Promise.all([call('bootstrap'), call('sync', { 分類: CATS, ...(inc ? { 更新於之後: base.serverTime } : {}) })]);
      if (getState().user?.Email !== owner) return; // 途中登出或換人：丟掉結果
      const now = Date.now();
      let next = { 場次: boot.場次 || [], 宮址: boot.宮址 || null, serverTime: r.serverTime || null, at: now, fullAt: inc ? base.fullAt : now };
      let needFull = false;
      for (const c of CATS) {
        if (!inc) { next[c] = toMap(c, r[c]); continue; }
        const m = new Map(base[c]);
        for (const x of r[c] || []) m.set(x[ID[c]], x);
        const ids = r.ids?.[c];
        if (ids) {
          const keep = new Set(ids);
          for (const id of m.keys()) if (!keep.has(id)) m.delete(id);
          if (ids.some(id => !m.has(id))) needFull = true; // 直接在試算表新增、沒有更新時間
        }
        next[c] = m;
      }
      base = next;
      for (const f of touched) f();
      await persist();
      await rebuild();
      setState({ loadErr: '', online: true });
      if (needFull) setTimeout(() => sync({ full: true }), 0);
    } catch (e) {
      if (e.code === 'UNAUTHENTICATED') setState({ needLogin: true });
      setState({ loadErr: e.message || '資料更新失敗' });
    } finally { running = null; touched = null; setState({ loading: false }); }
  })();
  return running;
}

// ---- 查詢小工具 ----
export const sessionOf = (d, id) => d.場次.find(s => s.場次ID === id);
export const regsOf = (d, sid) => [...d.報名.values()].filter(r => r.場次ID === sid);
export const membersOf = (d, fid) => [...d.會員.values()].filter(m => m.家庭ID === fid);
export const familyName = (d, id) => d.家庭.get(id)?.家庭名稱 || '';
// 年度新到舊；同年依類型
export const sortSessions = l => [...l].sort((a, b) => (+b.年度 || 0) - (+a.年度 || 0) || ['祈福燈', '燈斗', '進錢補運'].indexOf(a.活動類型) - ['祈福燈', '燈斗', '進錢補運'].indexOf(b.活動類型) || String(a.場次名稱).localeCompare(b.場次名稱));
// 後端告知的目前單價放進場次
export const withPrices = (s, p) => ({ ...s, 項目: s.項目.map(i => i.項目代碼 in p ? { ...i, 單價: p[i.項目代碼] } : i) });
