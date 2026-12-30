// 離線佇列：可離線的寫入先存進 IndexedDB 再送。恢復網路、回到 App、每 60 秒自動補送。
// 送出順序固定：家庭 → 會員 → 報名 → 修改報名 → 進度，後面引用到的資料一定先送。
// 前一筆沒送成功時，引用它的先不送。
import { queueStore } from './db.js';
import { call, ApiError } from './api.js';
import { setState, getState } from './store.js';
import { backendId } from './config.js';
import { amountOf, usedPrices, uuid } from './rules.js';

export const ORDER = ['saveFamily', 'saveMember', 'createRegistrations', 'updateRegistration', 'setProgress'];
export const ACTION = { saveFamily: '家庭', saveMember: '會員', createRegistrations: '報名', updateRegistration: '修改報名', setProgress: '工作進度' };
const DAY = 86400e3;
const RETRY_CODES = ['BUSY', 'UNAUTHENTICATED'];

let onChange = async () => {}, onResult = async () => {};
// data.js 註冊：佇列有變時重算畫面資料；送出成功或拿到目前資料時更新本機
export function connect(h) { onChange = h.onChange; onResult = h.onResult; }

export const isMine = (it, email) => !it.email || !email || it.email.toLowerCase() === email.toLowerCase();
export const isForeign = it => it.api !== backendId();
// 需要使用者處理，不自動送
export const isStuck = it => !!(it.problem || isForeign(it) || !isMine(it, getState().user?.Email));

// 這筆自己產生的 ID，以及引用到的 ID
export function idsOf(it) {
  const d = it.data;
  switch (it.action) {
    case 'saveFamily': return { own: [d.家庭ID], refs: [] };
    case 'saveMember': return { own: [d.個人ID], refs: [d.家庭ID].filter(Boolean) };
    case 'createRegistrations': return { own: d.報名.map(r => r.報名ID), refs: d.報名.flatMap(r => [r.個人ID, ...(r.斗簽 || [])]) };
    case 'updateRegistration': return { own: [], refs: [d.報名ID, ...(d.欄位.斗簽 || [])] };
    case 'setProgress': return { own: [], refs: d.報名ID };
    default: return { own: [], refs: [] };
  }
}
export const sortItems = l => [...l].sort((a, b) => ORDER.indexOf(a.action) - ORDER.indexOf(b.action) || a.createdAt - b.createdAt);
// 刪掉這筆時會連帶送不出去的
export function dependents(it, all) {
  const gone = new Set(idsOf(it).own), out = [];
  for (const x of sortItems(all)) if (x.id !== it.id && idsOf(x).refs.some(r => gone.has(r))) { out.push(x); idsOf(x).own.forEach(i => gone.add(i)); }
  return out;
}

async function changed() {
  const l = await queueStore.all(), now = Date.now();
  setState({ pending: l.length, pendingStuck: l.filter(isStuck).length, pendingOld: l.filter(i => now - i.createdAt > DAY).length });
  await onChange(l);
}
export const refresh = changed;

let last = 0;
const keyOf = (a, d) => a === 'setProgress' ? 'setProgress:' + uuid()
  : `${a}:${d.批次ID || d.報名ID || d.個人ID || d.家庭ID}`;
async function enqueue(action, data, summary) {
  const id = keyOf(action, data);
  const old = await queueStore.get(id).catch(() => null);
  last = Math.max(Date.now(), last + 1);
  const it = { id, rev: uuid(), action, data, summary, createdAt: last, tries: 0, error: '', problem: null, email: getState().user?.Email || '', api: backendId() };
  if (old) {
    // 同一筆還沒送出又改：合併，沿用第一次看到的版本（沒有＝新增）
    const { 更新時間: _v, ...rest } = data;
    it.data = action === 'updateRegistration' ? { ...old.data, ...rest, 欄位: { ...old.data.欄位, ...data.欄位 } } : { ...old.data, ...rest };
    if (!('換算依據' in data)) delete it.data.換算依據;
    it.createdAt = old.createdAt;
  }
  await queueStore.put(it);
  await changed();
  return it;
}

// 逾時後重送、其實第一次已經寫入：要改的值都已經是目前的值，就當成功
function sameAs(it, cur) {
  if (!cur) return false;
  const want = it.action === 'updateRegistration' ? it.data.欄位 : it.data;
  return Object.entries(want).every(([k, v]) => ['更新時間', '換算依據', '註冊日期', '出生曆法'].includes(k) || (/生日$/.test(k) && !v) || JSON.stringify(v ?? '') === JSON.stringify(cur[k] ?? ''));
}

// 送出後拿到新的更新時間：排在後面、改同一筆的動作接著用新版本
async function freshen(result) {
  for (const r of [].concat(result?.報名 || result || [])) {
    if (!r?.更新時間) continue;
    for (const x of await queueStore.all()) {
      if (x.action === 'updateRegistration' && r.報名ID && x.data.報名ID === r.報名ID) { x.data.更新時間 = r.更新時間; await queueStore.put(x); }
    }
  }
}

let flushing = null;
export function flush({ retryFailed = false } = {}) {
  if (flushing) return flushing;
  flushing = (async () => {
    setState({ syncing: true });
    const results = new Map(), blocked = new Set();
    let stopped = false;
    try {
      for (const { id } of sortItems(await queueStore.all())) {
        const it = await queueStore.get(id);
        if (!it) continue;
        const ids = idsOf(it);
        const wait = ids.refs.some(r => blocked.has(r));
        if (retryFailed && it.problem?.kind === 'error') it.problem = null;
        if (wait || isStuck(it)) { ids.own.forEach(i => blocked.add(i)); continue; }
        const done = async result => {
          await onResult(it, result);
          await freshen(result);
          const cur = await queueStore.get(id);
          if (!cur || cur.rev === it.rev) await queueStore.del(id);
          else { if (result?.更新時間) cur.data.更新時間 = result.更新時間; await queueStore.put(cur); } // 送出途中又改過：留著，接著新版本送
          results.set(id, result);
        };
        try {
          await done(await call(it.action, it.data));
        } catch (e) {
          if (!(e instanceof ApiError)) throw e;
          it.tries++; it.error = e.message;
          const save = async () => { const cur = await queueStore.get(id); if (cur && cur.rev === it.rev) await queueStore.put(it); };
          if (e.network || e.denied || RETRY_CODES.includes(e.code)) { // 帳號停用：留著，恢復權限後再送
            await save();
            if (e.code === 'UNAUTHENTICATED') setState({ needLogin: true });
            stopped = true;
            break;
          }
          if (e.code === 'CONFLICT' && sameAs(it, e.目前資料)) { await done(e.目前資料); continue; }
          it.problem = e.code === 'DUPLICATE' ? { kind: 'duplicate', 重複: e.重複 || [] }
            : e.code === 'CONFLICT' && e.目前單價 && it.action !== 'setProgress' ? { kind: 'price', 目前單價: e.目前單價, current: e.目前資料 || null }
            : e.code === 'CONFLICT' ? { kind: 'conflict', current: e.目前資料 || null }
            : e.建議 ? { kind: 'birthday', 建議: e.建議 }
            : { kind: 'error', code: e.code };
          await save();
          if (e.目前資料) await onResult(it, e.目前資料);
          ids.own.forEach(i => blocked.add(i));
        }
      }
    } finally {
      flushing = null;
      await changed();
      setState({ syncing: false, online: navigator.onLine });
    }
    return { results, stopped, sent: results.size };
  })();
  return flushing;
}

// 送出一筆：{result} 已送出；{queued} 留在手機等網路；{problem, item} 需要處理
export async function send(action, data, summary) {
  const it = await enqueue(action, data, summary);
  for (let i = 0; i < 3; i++) {
    const r = await flush();
    if (r.results.has(it.id) && !(await queueStore.get(it.id))) return { result: r.results.get(it.id) };
    const left = await queueStore.get(it.id);
    if (!left) return { result: null };
    if (left.problem) return { problem: left.problem, error: left.error, item: left };
    if (r.stopped || left.tries) return { queued: left };
  }
  return { queued: await queueStore.get(it.id) };
}

export const listItems = async () => sortItems(await queueStore.all());
export async function remove(ids) { for (const id of [].concat(ids)) await queueStore.del(id); await changed(); }

async function patch(id, fn) {
  const it = await queueStore.get(id);
  if (!it) return null;
  fn(it);
  it.rev = uuid(); it.problem = null; it.error = ''; it.tries = 0;
  await queueStore.put(it);
  await changed();
  return flush();
}
// 用我的覆蓋：改用目前版本的更新時間重送
export const useMine = id => patch(id, it => { it.data.更新時間 = it.problem?.current?.更新時間 ?? ''; delete it.data.預期金額; });
export const pickBirthday = (id, basis) => patch(id, it => { it.data.換算依據 = basis; });
// 換過後端：使用者確認後才送到目前的後端
export const adopt = id => patch(id, it => { it.api = backendId(); });
// 已有人報名：拿掉重複的人，其他人照送。type＝活動類型
export const dropDuplicates = (id, type) => patch(id, it => {
  const dup = new Set((it.problem?.重複 || []).map(d => d.個人ID));
  const d = it.data;
  d.報名 = d.報名.filter(r => !dup.has(r.個人ID));
  d.預期合計 = d.報名.reduce((a, r) => a + (amountOf(type, r, d.預期單價) || 0), 0);
  d.預期單價 = usedPrices(type, d.報名, d.預期單價);
});
export function repriced(it, type) {
  const prices = { ...it.data.預期單價, ...it.problem?.目前單價 };
  return { prices, total: it.data.報名.reduce((a, r) => a + (amountOf(type, r, prices) || 0), 0) };
}
export const acceptPrice = (id, type) => patch(id, it => {
  const { prices, total } = repriced(it, type);
  it.data.預期單價 = usedPrices(type, it.data.報名, prices); it.data.預期合計 = total;
});
