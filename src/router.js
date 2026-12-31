// 網址用 #/路徑?參數。離開沒存的表單前先問；返回時還原捲動位置。
import { useEffect, useState } from 'preact/hooks';
import { ask } from './store.js';

function parse() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { full: h, path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

const guards = new Map();   // 有未存內容的畫面 → { msg, within }。within＝同一頁裡只換 ? 參數也要提醒
let current = parse();
let restoring = false;
let stack = [current.full], swap = false, bent = false; // 走過的畫面；bent＝瀏覽器紀錄被提醒視窗打亂過
const scrolls = new Map();
let leaving = false; // 已儲存、正在換頁：表單還沒卸下前不要再提醒
const guardFor = path => leaving ? null : [...guards.values()].reverse().find(g => g.within || path !== current.path)?.msg;
const done = () => { leaving = true; setTimeout(() => { leaving = false; }, 1000); };
export const hasGuard = () => !leaving && guards.size > 0;
export const clearScrolls = () => scrolls.clear();
// 畫面有未存內容時：useGuard(有沒有內容, 提醒文字)
export function useGuard(on, msg, within = false) {
  useEffect(() => { if (!on) return; const k = {}; guards.set(k, { msg, within }); return () => guards.delete(k); }, [on, msg, within]);
}
addEventListener('beforeunload', e => { if (hasGuard()) { e.preventDefault(); e.returnValue = ''; } });
addEventListener('scroll', () => { if (!document.body.classList.contains('noscroll')) scrolls.set(current.full, scrollY); }, { passive: true });

export function useRoute() {
  const [r, setR] = useState(current);
  useEffect(() => {
    const f = async () => {
      if (restoring) { restoring = false; return; }
      const next = parse();
      if (next.full === current.full) return;
      const guard = guardFor(next.path);
      if (guard) {
        const target = next.full;
        restoring = true; bent = true; location.hash = current.full;
        if (await ask({ title: '還沒送出', body: guard, ok: '離開，不要儲存', cancel: '留在這裡', danger: true })) { done(); location.hash = target; }
        return;
      }
      if (swap) stack[stack.length - 1] = next.full;
      else if (stack.at(-2) === next.full) stack.pop();
      else stack.push(next.full);
      swap = false; leaving = false;
      const y = scrolls.get(next.full) || 0;
      current = next; setR(next);
      requestAnimationFrame(() => requestAnimationFrame(() => scrollTo(0, y)));
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}
export function go(path) { location.hash = path; }
// 送出後換頁：不再提醒，也不把表單留在返回紀錄裡
export function replace(path) { if (path === current.full) return done(); done(); scrolls.delete(path); swap = true; location.replace('#' + path); }
// saved：已經存好才返回，不再提醒
export function back(fallback = '/', saved = false) {
  if (saved) done();
  if (stack.length < 2) { swap = true; location.replace('#' + fallback); } else if (bent) go(stack.at(-2)); else history.back();
}
