// 瀏覽器儲存的命名空間：所有 localStorage、sessionStorage 的 key 都加上 App id。
// 同一個 github.io 帳號底下的多個 App 共用儲存空間，程式裡不要直接用 localStorage／sessionStorage。
import app from '../app.config.js';

export const APP_ID = app.id;
const P = APP_ID + ':';

const wrap = get => ({
  getItem: k => get().getItem(P + k),
  setItem: (k, v) => get().setItem(P + k, v),
  removeItem: k => get().removeItem(P + k),
  keys: () => Object.keys(get()).filter(k => k.startsWith(P)).map(k => k.slice(P.length)),
  clear() { for (const k of this.keys()) get().removeItem(P + k); }
});

export const local = wrap(() => localStorage);
export const sess = wrap(() => sessionStorage);
