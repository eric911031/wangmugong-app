// 帳號 → 使用者名單上的姓名。記在手機上，離線也看得到；登出或換帳號時一起清掉。
import { useEffect } from 'preact/hooks';
import { call } from './api.js';
import { kv } from './db.js';
import { getState, setState, useStore } from './store.js';

const key = e => String(e || '').trim().toLowerCase();
export function keepNames(list) {
  if (!Array.isArray(list)) return;
  const names = Object.fromEntries(list.map(u => [key(u.Email), u.姓名 || '']));
  setState({ names, namesAt: Date.now() });
  kv.set('names', names).catch(() => {});
}
async function load() {
  const { user, names, namesAt, online } = getState();
  const same = () => user && getState().user?.Email === user.Email; // 途中登出或換人：丟掉結果
  if (!names) { const x = await kv.get('names').catch(() => null); if (x && same() && !getState().names) setState({ names: x }); }
  if (!online || Date.now() - namesAt < 600e3) return;
  setState({ namesAt: Date.now() });
  // 讀不到名單（例如沒有權限）就只顯示帳號
  await call('admin.list', { 分頁: '使用者' }).then(l => { if (same()) keepNames(l); }, () => {});
}
export function useName(email) {
  const { names, online } = useStore();
  useEffect(() => { if (email) load(); }, [email, online]);
  return names?.[key(email)] || '';
}
