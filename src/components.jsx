import { useEffect, useRef, useState } from 'preact/hooks';
import { local, sess } from './ns.js';
import { config, DEV_TOOLS, STAGE } from './config.js';
import { useStore, getState, toast } from './store.js';
import { back, go } from './router.js';
import { cls, money, isPaid, mapUrl, telUrl, isDou, isBuyun, activeItems, items, DOUFU, amountOf, byName } from './rules.js';
import { membersOf } from './data.js';
import { errText } from './api.js';
import { sync } from './data.js';

export function Toast() {
  const { toast: t } = useStore();
  return t ? <div class={cls('toast', t.kind)} role="status">{t.msg}</div> : null;
}
export function Spinner({ label = '載入中…' }) { return <div class="spinner"><span class="spin" />{label}</div>; }
export function Empty({ children }) { return <div class="empty">{children}</div>; }

// 標題下方標示目前是哪一版，避免誤認成正式版
const stageName = () => DEV_TOOLS && config.mock ? '示範版' : STAGE;
export function Header({ title, backTo, onBack, right }) {
  const { pending, online, syncing } = useStore();
  return (
    <>
      <header class="hdr">
        {onBack || backTo ? <button class="hdr-btn" onClick={onBack || (() => back(backTo))}>‹ 返回</button> : <span class="hdr-side" />}
        <div class="hdr-mid"><h1 class="hdr-title">{title}</h1>{stageName() && <small class="stage">{stageName()}</small>}</div>
        <div class="hdr-side end">
          {(pending > 0 || !online) ? <button class={cls('sync', !online && 'off')} onClick={() => go('/queue')}>{!online ? '離線' : syncing ? '上傳中' : '待上傳'}{pending > 0 ? ` ${pending}` : ''}</button> : right}
        </div>
      </header>
      <Banners />
    </>
  );
}

// iPhone 用 Safari 開（不是主畫面 App）時，iOS 可能在一段時間沒開後清掉網站資料（含待上傳）
export const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const HIDE = 'a2hsHideUntil';
export function Banners() {
  const { pending, pendingOld, pendingStuck, loadErr, data } = useStore();
  const [hide, setHide] = useState(() => +local.getItem(HIDE) || 0);
  function close() { const t = Date.now() + 7 * 86400e3; local.setItem(HIDE, String(t)); setHide(t); }
  return (
    <>
      {pendingStuck > 0 && <a class="banner alert" href="#/queue">有 {pendingStuck} 筆資料需要你處理，按這裡查看</a>}
      {pendingOld > 0 && !pendingStuck && <a class="banner alert" href="#/queue">有 {pendingOld} 筆資料超過一天沒有上傳，請連上網路</a>}
      {loadErr && navigator.onLine && data && <button class="banner" onClick={() => sync()}>資料更新失敗，按這裡再試一次</button>}
      {isIos() && !isStandalone() && (pending > 0 || hide < Date.now()) && (
        <div class="banner"><a class="grow" href="#/help">請把 App 加到主畫面使用。看做法</a>{pending === 0 && <button class="x" aria-label="關閉提示" onClick={close}>×</button>}</div>
      )}
    </>
  );
}

const svg = d => <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>;
const TABS = [
  ['/members', '會員', ['members', 'member', 'member-new', 'member-edit', 'family'], svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3.5 2.6 3.5 5.5" /></>)],
  ['/reg', '報名', ['reg', 'session', 'enroll', 'r'], svg(<><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M12 8v8M8 12h8" /></>)],
  ['/pay', '收款與進度', ['pay', 'payfam'], svg(<><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></>)],
  ['/more', '更多', null, svg(<path d="M4 6h16M4 12h16M4 18h16" />)]
];
export function TabBar({ p0 }) {
  const { pendingStuck } = useStore();
  const cur = TABS.find(t => t[2]?.includes(p0)) || TABS[3];
  return (
    <nav class="tabs">
      {TABS.map(t => (
        <a href={'#' + t[0]} class={cls('tab', t === cur && 'on')} aria-current={t === cur ? 'page' : undefined}>{t[3]}<span>{t[1]}</span>{t[0] === '/more' && pendingStuck > 0 && <i class="dot" />}</a>
      ))}
    </nav>
  );
}

export function useNoScroll() {
  useEffect(() => { document.body.classList.add('noscroll'); return () => document.body.classList.remove('noscroll'); }, []);
}
export function Modal({ title, onClose, children, foot }) {
  useNoScroll();
  return (
    <div class="modal-bg" onClick={e => e.target === e.currentTarget && onClose()}>
      <div class="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div class="modal-hdr"><b>{title}</b><button class="btn small" onClick={onClose}>關閉</button></div>
        <div class="modal-body">{children}</div>
        {foot && <div class="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}
export function Dialog() {
  const { dialog } = useStore();
  return dialog ? <DialogBox d={dialog} /> : null;
}
function DialogBox({ d }) {
  useNoScroll();
  return (
    <div class="modal-bg mid">
      <div class="dialog" role="alertdialog" aria-modal="true" aria-label={d.title}>
        <h2>{d.title}</h2>
        {d.body && <div class="dialog-body">{d.body}</div>}
        <div class="stack">
          {d.options.map(o => <button class={cls('btn block', o.danger ? 'danger' : 'primary')} onClick={() => d.resolve(o.value)}>{o.label}</button>)}
          {d.cancel && <button class="btn block" onClick={() => d.resolve(null)}>{d.cancel}</button>}
        </div>
      </div>
    </div>
  );
}

// 執行一個要連線的動作：送出中不能重複按；失敗顯示原因。回傳 [忙碌中, 執行]
export function useAction() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false), live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  async function run(fn, { onError } = {}) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { return await fn(); }
    catch (e) {
      if (onError) await onError(e); else toast(errText(e), 'err', 5000);
      if (['CONFLICT', 'NOT_FOUND', 'INVALID_STATE'].includes(e.code) || e.network) sync();
    } finally { lock.current = false; if (live.current) setBusy(false); }
  }
  return [busy, run];
}

// 篩選與搜尋：返回清單時保留（登出會清掉）
export function useSess(key, init) {
  const [v, setV] = useState(() => { try { return JSON.parse(sess.getItem(key)) ?? init; } catch { return init; } });
  return [v, x => { setV(x); try { sess.setItem(key, JSON.stringify(x)); } catch {} }];
}

export function Chips({ options, value, onChange, disabled, label }) {
  return (
    <div class="chips" role="group" aria-label={label}>
      {options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return <button type="button" disabled={disabled} aria-pressed={v === value} class={cls('chip', v === value && 'on')} onClick={() => onChange(v)}>{t}</button>; })}
    </div>
  );
}
export function Field({ label, hint, err, children, need }) {
  return <div class="fld"><label><span>{label}{need && <em>必填</em>}</span>{children}</label>{hint && <small>{hint}</small>}{err && <small class="bad">{err}</small>}</div>;
}
export function Search({ value, onChange, placeholder }) {
  return <input class="search" type="search" enterkeyhint="search" autocomplete="off" aria-label={placeholder} placeholder={placeholder} value={value} onInput={e => onChange(e.target.value)} />;
}
export const Pill = ({ r }) => <span class={cls('pill', isPaid(r) ? 'done' : 'todo')}>{isPaid(r) ? '✓ 已繳' : '未繳'}</span>;
export const Pending = ({ x }) => x._pending || x._progress ? <span class={cls('pill', x._problem ? 'bad' : 'wait')}>{x._problem ? '需處理' : '待上傳'}</span> : null;
export function Progress({ r }) {
  return <span class="prog">{[['疏文封條', '疏文'], ['衣服', '衣服'], ['紙人草人', '紙人']].map(([k, t]) => <span class={r[k] ? 'on' : ''}>{r[k] ? '✓' : '○'} {t}</span>)}</span>;
}
export const NeedOnline = ({ what = '這個動作' }) => { const { online } = useStore(); return online ? null : <p class="note warn">目前沒有網路，{what}要連線才能使用。</p>; };
export const Row = ({ k, children }) => children || children === 0 ? <><dt>{k}</dt><dd>{children}</dd></> : null;
// 欄位旁的小按鈕：看起來小，可點的範圍（.mini）仍有 48px 高
const Act = ({ k, text, href, label, name, ...a }) => <><dt>{k}</dt><dd class="act"><span>{text}</span><a class="mini" href={href} aria-label={`${label} ${name || ''} ${text}`} {...a}><span>{label}</span></a></dd></>;
export const Contact = ({ m }) => <>
  {m.聯絡電話 && (telUrl(m.聯絡電話) ? <Act k="電話" text={m.聯絡電話} href={telUrl(m.聯絡電話)} label="打電話" name={m.姓名} /> : <Row k="電話">{m.聯絡電話}</Row>)}
  {m.住址 && <Act k="住址" text={m.住址} href={mapUrl(m.住址)} label="看地圖" name={m.姓名} target="_blank" rel="noopener noreferrer" />}
</>;

// 名字與金額的核對表
export function MoneyTable({ rows, total }) {
  return (
    <table class="money">
      <tbody>{rows.map(([n, a, sub]) => <tr><th>{n}{sub && <small>{sub}</small>}</th><td>{money(a)}</td></tr>)}</tbody>
      {total != null && <tfoot><tr><th>合計</th><td>{money(total)}</td></tr></tfoot>}
    </table>
  );
}

// 一個人的報名內容：燈、斗、補運共用（全家報名與修改報名）
// prices：每個項目要顯示與計算的單價
export function EntryForm({ session, member, value: e, onChange, prices, lockMoney }) {
  const { data } = useStore();
  const set = p => onChange({ ...e, ...p });
  if (isBuyun(session)) {
    const n = Number(e.金紙份數) || 0;
    return (
      <>
        <div class="fld"><span class="lbl">斗府</span><Chips label="斗府" options={DOUFU} value={e.斗府} onChange={v => set({ 斗府: v })} /></div>
        <div class="fld"><span class="lbl">金紙份數（每份 {money(prices.BUYUN_JINZHI)}）</span>
          <div class="stepper">
            <button type="button" class="btn" aria-label="減一份" disabled={lockMoney || n <= 0} onClick={() => set({ 金紙份數: Math.max(0, n - 1) })}>−</button>
            <input inputmode="numeric" aria-label="金紙份數" disabled={lockMoney} value={e.金紙份數} onInput={ev => { const v = ev.target.value.replace(/\D/g, '').slice(0, 4); ev.target.value = v; set({ 金紙份數: v === '' ? '' : +v }); }} />
            <button type="button" class="btn" aria-label="加一份" disabled={lockMoney} onClick={() => set({ 金紙份數: n + 1 })}>＋</button>
          </div>
        </div>
      </>
    );
  }
  const on = new Set(e.項目), codes = activeItems(session).map(i => i.項目代碼);
  // 已停用但這筆原本就有的項目也要列出來，才能取消
  const list = items(session).filter(i => codes.includes(i.項目代碼) || on.has(i.項目代碼));
  const toggle = c => { on.has(c) ? on.delete(c) : on.add(c); set({ 項目: items(session).map(i => i.項目代碼).filter(x => on.has(x)) }); };
  const kin = isDou(session) && member?.家庭ID ? membersOf(data, member.家庭ID).filter(m => m.個人ID !== member.個人ID).sort((a, b) => byName(a.姓名, b.姓名)) : [];
  const signs = new Set(e.斗簽 || []);
  return (
    <>
      <div class="checks">
        {list.map(i => <Check disabled={lockMoney} on={on.has(i.項目代碼)} onChange={() => toggle(i.項目代碼)}><span class="grow">{i.項目名稱}</span><b>{money(prices[i.項目代碼] ?? i.單價)}</b></Check>)}
        {!list.length && <p class="note warn">這個場次還沒有設定價格，請先到「更多 → 場次與價格」。</p>}
      </div>
      {isDou(session) && <div class="fld"><span class="lbl">斗簽（同家庭的人，可不選）</span>
        {kin.length ? <div class="checks two">{kin.map(m => <Check disabled={lockMoney} on={signs.has(m.個人ID)} onChange={() => { signs.has(m.個人ID) ? signs.delete(m.個人ID) : signs.add(m.個人ID); set({ 斗簽: kin.map(x => x.個人ID).filter(x => signs.has(x)) }); }}><span class="grow">{m.姓名}</span></Check>)}</div>
          : <p class="muted">沒有同家庭的其他人</p>}</div>}
    </>
  );
}
export function Check({ on, onChange, disabled, children }) {
  return <label class={cls('check', on && 'on', disabled && 'dis')}><input type="checkbox" checked={!!on} disabled={disabled} onChange={onChange} />{children}</label>;
}
export const entryAmount = (session, e, prices) => amountOf(session.活動類型, e, prices);
export const online = () => getState().online && navigator.onLine;
