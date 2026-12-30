import { local } from './ns.js';
// 設定值：建置時的環境變數，可被「設定」頁存在 localStorage 的值覆蓋。
// 安全（S3）：
// - 正式建置只有管理者登入後才能開「設定」頁（見 App.jsx）。
// - 後端網址只接受 https://script.google.com/macros/s/… 開頭；不合格的覆蓋值一律忽略（手機上舊的值也一樣）。
// - 示範（假資料）模式只在開發建置（npm run dev）或 `npm run build:demo` 出現，正式建置不會載入。
function ls(key) { try { return local.getItem(key) || ''; } catch { return ''; } }

// 開發或示範建置才允許假資料與測試選項
export const DEV_TOOLS = import.meta.env.DEV || import.meta.env.VITE_ALLOW_MOCK === '1';

// Google 登入用戶端 ID（公開值，不是密碼）
const DEFAULT_CLIENT_ID = '291898913003-mvmiui572mv6j3oqgtmu584p9eobtddr.apps.googleusercontent.com';
// 後端 Web App 網址（也可用 repo 變數 VITE_API_URL 覆蓋）
const DEFAULT_API_URL = ''; // 填這個專案自己的 /exec 網址，不要沿用別的專案

const API_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)$/;
const CLIENT_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
export const validApiUrl = u => API_RE.test(String(u || '').trim());
export const validClientId = id => CLIENT_RE.test(String(id || '').trim());

// 沒有後端網址的示範版一律用假資料
export const config = {
  get apiUrl() {
    const o = ls('cfg.apiUrl');
    if (o && validApiUrl(o)) return o;
    const env = import.meta.env.VITE_API_URL;
    return env && validApiUrl(env) ? env : DEFAULT_API_URL;
  },
  get clientId() {
    const o = ls('cfg.clientId');
    if (o && validClientId(o)) return o;
    return import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_CLIENT_ID;
  },
  // 手機上有沒有改過的設定（登入頁可「恢復預設」）
  get overridden() { return !!(ls('cfg.apiUrl') || ls('cfg.clientId')); },
  get mock() { return DEV_TOOLS && (ls('cfg.mock') ? ls('cfg.mock') === '1' : !this.apiUrl); },
  set(key, val) { try { val ? local.setItem('cfg.' + key, val) : local.removeItem('cfg.' + key); } catch {} },
  reset() { for (const k of ['apiUrl', 'clientId', 'mock']) this.set(k, ''); }
};
// 目前連到哪個後端。快取、登入、待上傳都記著它，換後端時不會混用
export const backendId = () => config.mock ? 'mock' : config.apiUrl;

export const VERSION = '0.1.0';
