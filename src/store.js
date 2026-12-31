// 全域狀態：簡單的訂閱式 store
import { useEffect, useState } from 'preact/hooks';

const state = {
  user: null,          // me 的回傳
  data: null,          // 目前資料（已疊上待上傳），見 data.js
  names: null,         // 帳號對應的姓名，見 names.js
  namesAt: 0,
  dataAt: 0,           // 上次向後端更新的時間
  loading: false,      // 正在向後端更新資料
  loadErr: '',
  pending: 0,          // 待上傳筆數
  pendingStuck: 0,     // 需要使用者處理的筆數（衝突、重複、失敗、換過後端）
  pendingOld: 0,       // 超過 24 小時未送出的筆數
  online: navigator.onLine,
  syncing: false,
  toast: null,
  dialog: null,        // 確認視窗，見 components.jsx 的 ask
  needLogin: false,
  denied: false        // 帳號被停用或不在名單，見 api.js
};
const subs = new Set();

export function getState() { return state; }
export function setState(patch) {
  Object.assign(state, patch);
  subs.forEach(f => f());
}
export function useStore() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force(x => x + 1); subs.add(f); return () => subs.delete(f); }, []);
  return state;
}

let toastTimer;
export function toast(msg, kind = 'info', ms = 3500) {
  clearTimeout(toastTimer);
  setState({ toast: { msg, kind } });
  toastTimer = setTimeout(() => setState({ toast: null }), ms);
}

// 確認視窗：回傳 Promise<按下的選項值>；取消回傳 null
export function ask({ title, body, options, ok = '確定', danger = false, cancel = '取消' }) {
  getState().dialog?.resolve(null);
  return new Promise(resolve => {
    setState({ dialog: { title, body, cancel, options: options || [{ label: ok, value: true, danger }], resolve: v => { setState({ dialog: null }); resolve(v); } } });
  });
}
