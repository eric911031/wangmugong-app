// 登出、換帳號、換後端時清掉手機上的信眾資料。
import { local, sess } from './ns.js';
import { auth } from './auth.js';
import { call } from './api.js';
import { kv, queueStore } from './db.js';
import { setState, getState } from './store.js';
import { refresh, isMine } from './queue.js';
import { dropMemory } from './data.js';
import { clearScrolls } from './router.js';
import { backendId, DEV_TOOLS } from './config.js';

const get = k => { try { return local.getItem(k) || ''; } catch { return ''; } };
const set = (k, v) => { try { v ? local.setItem(k, v) : local.removeItem(k); } catch {} };

export async function clearUserData() {
  await kv.clear().catch(() => {});
  try { sess.clear(); } catch {}
  clearScrolls();
  dropMemory();
}

// 開 App 時：後端網址和上次不同 → 清快取並要求重新登入。待上傳留著，但不會自動送（queue.js 的 isForeign）
export async function checkBackend() {
  const now = backendId(), prev = get('backend');
  if (!DEV_TOOLS) set('mockdb', '');
  if (prev && prev !== now) { await clearUserData(); auth.logout(); }
  set('backend', now);
}
// 登入後：和上一次不是同一人就清掉前一人的快取
export async function switchUser(me) {
  const prev = get('lastUser');
  if (prev && prev !== me.Email) await clearUserData();
  set('lastUser', me.Email);
  await kv.set('me', { ...me, sessionToken: undefined }).catch(() => {});
}
// 帳號被停用：登出並清掉快取。待上傳留著，和強制重新登入相同
export async function lockOut() {
  auth.logout();
  setState({ user: null, needLogin: false });
  await clearUserData();
  set('lastUser', '');
  await refresh().catch(() => {});
}
export async function myPending() {
  const email = getState().user?.Email;
  return (await queueStore.all()).filter(i => isMine(i, email));
}
// 後端 logout 會讓這個帳號所有裝置重新登入
export async function logout({ discard = false } = {}) {
  if (discard) for (const it of await myPending()) await queueStore.del(it.id);
  if (navigator.onLine) { try { await call('logout'); } catch { /* 連不上也照樣清除這支手機 */ } }
  auth.logout();
  setState({ user: null, needLogin: false });
  await clearUserData();
  set('lastUser', '');
  await refresh().catch(() => {});
}
