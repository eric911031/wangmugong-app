import { useEffect, useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { listItems, flush, remove, dependents, isMine, isForeign, isStuck, ACTION, useMine, adopt, pickBirthday, dropDuplicates, acceptPrice, repriced } from '../queue.js';
import { sessionOf, familyName } from '../data.js';
import { itemName, money, rocTime, stamp } from '../rules.js';
import { Header, Empty, useAction } from '../components.jsx';

export function Queue() {
  const { pending, pendingStuck, syncing, online, user, data } = useStore();
  const [l, setL] = useState([]);
  const [busy, run] = useAction();
  const load = () => listItems().then(setL);
  useEffect(() => { load(); }, [pending, pendingStuck, syncing]);
  const act = fn => run(async () => { await fn(); await load(); });
  const del = it => act(async () => {
    const dep = dependents(it, l);
    if (!await ask({ title: '刪除這筆？', body: `${ACTION[it.action]}：${it.summary}${dep.length ? `\n\n下面 ${dep.length} 筆會用到它，也會一起刪除：\n${dep.map(d => `${ACTION[d.action]}：${d.summary}`).join('\n')}` : ''}\n\n還沒上傳的內容會消失，無法復原。`, ok: '刪除', danger: true })) return;
    await remove([it.id, ...dep.map(d => d.id)]);
  });
  const retry = () => act(async () => { const r = await flush({ retryFailed: true }); toast(r.sent ? `已上傳 ${r.sent} 筆` : r.stopped ? '目前連不上，稍後會自動再試' : '沒有可以上傳的資料', r.sent ? 'ok' : 'warn'); });
  const ctx = { data, user, busy, act, del };
  const stuck = l.filter(isStuck), rest = l.filter(i => !isStuck(i));
  return (
    <>
      <Header title="待上傳" backTo="/more" />
      <main class="page">
        {!online && <p class="note warn">目前離線。連上網路後會自動上傳，請不要刪除這個 App。</p>}
        {stuck.length > 0 && <h2 class="sec bad">需要你處理（{stuck.length}）</h2>}
        {stuck.map(it => <Item key={it.id} it={it} {...ctx} />)}
        {rest.length > 0 && <><h2 class="sec">等待上傳（{rest.length}）</h2>{rest.map(it => <Item key={it.id} it={it} {...ctx} />)}</>}
        {l.length > 0 && <button class="btn primary block" disabled={busy || syncing || !online} onClick={retry}>{syncing ? '上傳中…' : online ? '立即上傳' : '沒有網路，無法上傳'}</button>}
        {!l.length && <Empty>沒有待上傳的資料</Empty>}
      </main>
    </>
  );
}

const show = v => v === '' || v == null || v?.length === 0 ? '（空白）' : Array.isArray(v) ? v.join('、') : String(v);
function Item({ it, data, user, busy, act, del }) {
  const p = it.problem, s = data && (sessionOf(data, it.data.場次ID) || sessionOf(data, data.報名.get(it.data.報名ID)?.場次ID));
  const B = ({ k = '', children, fn }) => <button class={'btn block ' + k} disabled={busy} onClick={() => act(fn)}>{children}</button>;
  let body = null;
  if (!isMine(it, user?.Email)) body = <p class="note warn">這是 {it.email} 留下的，要用那個帳號登入才能上傳。</p>;
  else if (isForeign(it)) body = <><p class="note warn">{it.api === 'mock' ? '這是示範版留下的虛構資料，不會送到正式系統，請刪除。' : 'App 換過後端，這筆是更換之前登記的。確認內容正確再上傳到現在的系統。'}</p>
    {it.api !== 'mock' && <B k="primary" fn={async () => { if (await ask({ title: '上傳到現在的系統？', body: `${ACTION[it.action]}：${it.summary}`, ok: '上傳' })) await adopt(it.id); }}>內容正確，上傳</B>}</>;
  else if (p?.kind === 'conflict') {
    const c = p.current, want = it.action === 'updateRegistration' ? it.data.欄位 : it.data;
    const name = (k, v) => k === '家庭ID' && data ? familyName(data, v) : k === '項目' && s ? (v || []).map(x => itemName(s, x)) : k === '斗簽' && data ? (v || []).map(x => data.會員.get(x)?.姓名 || x) : v;
    const rows = c && it.action !== 'createRegistrations' ? Object.keys(want).filter(k => !['更新時間', '換算依據', '個人ID', '報名ID', '重算單價', '預期金額'].includes(k) && !(k === '家庭ID' && it.action === 'saveFamily') && JSON.stringify(want[k] ?? '') !== JSON.stringify(c[k] ?? '')) : [];
    body = <><p class="note alert">別人先改過這筆資料，請選要用哪一個。</p>
      {rows.length > 0 && <table class="cmp"><thead><tr><th>欄位</th><th>你的</th><th>目前的</th></tr></thead><tbody>{rows.map(k => <tr class="diff"><th>{k === '家庭ID' ? '家庭' : k}</th><td>{show(name(k, want[k]))}</td><td>{show(name(k, c[k]))}</td></tr>)}</tbody></table>}
      {c && it.action !== 'createRegistrations' && <B k="primary" fn={async () => { if (await ask({ title: '用你的內容蓋過去？', body: it.summary, ok: '用我的' })) await useMine(it.id); }}>用我的</B>}</>;
  } else if (p?.kind === 'duplicate') {
    const ids = new Set(p.重複.map(d => d.個人ID)), names = [...ids].map(i => data?.會員.get(i)?.姓名 || '有人'), left = it.data.報名.filter(r => !ids.has(r.個人ID)).length;
    body = <><p class="note alert">{names.join('、')} 已經報名這個場次，所以這批都還沒送出。</p>{left > 0 && s && <B k="primary" fn={() => dropDuplicates(it.id, s.活動類型)}>只送其他 {left} 人</B>}</>;
  } else if (p?.kind === 'price' && it.action === 'updateRegistration') {
    body = <><p class="note alert">價格調整過，修改還沒送出。</p><B k="primary" fn={async () => { if (await ask({ title: '用新價格送出修改？', body: it.summary, ok: '送出' })) await useMine(it.id); }}>用新價格送出</B></>;
  } else if (p?.kind === 'price' && s) {
    const n = repriced(it, s.活動類型);
    body = <><p class="note alert">價格調整過。合計從 {money(it.data.預期合計)} 變成 {money(n.total)}。</p><B k="primary" fn={() => acceptPrice(it.id, s.活動類型)}>用新價格 {money(n.total)} 送出</B></>;
  } else if (p?.kind === 'birthday') body = <><p class="note alert">國曆和農曆生日不是同一天，請選正確的那一種。</p><B k="primary" fn={() => pickBirthday(it.id, '國曆')}>國曆對：{it.data.國曆生日}</B><B k="primary" fn={() => pickBirthday(it.id, '農曆')}>農曆對：{it.data.農曆生日}</B></>;
  else if (p) body = <p class="note alert">無法上傳：{it.error}</p>;
  else if (it.error && navigator.onLine) body = <small>等待重試：{it.error}</small>;
  return (
    <section class="card"><div><b>{ACTION[it.action]}：{it.summary}</b><br /><small>{rocTime(stamp(it.createdAt))}</small></div>{body}
      <button class="btn danger" disabled={busy} onClick={() => del(it)}>{p?.kind === 'conflict' ? '放棄我的' : '刪除'}</button></section>
  );
}
