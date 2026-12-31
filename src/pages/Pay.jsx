import { useMemo, useState } from 'preact/hooks';
import { local } from '../ns.js';
import { useStore, ask, toast } from '../store.js';
import { call } from '../api.js';
import { send } from '../queue.js';
import { back } from '../router.js';
import { sortSessions, sessionOf, regsOf, familyName, upsert, drop } from '../data.js';
import { groupRegs, isBuyun, isOpen, isPaid, matchFilter, money, regSummary, rocTime, PROGRESS } from '../rules.js';
import { Header, Chips, Search, Empty, Pill, Pending, Progress, MoneyTable, Check, Modal, useSess, useAction, NeedOnline } from '../components.jsx';
import { Gone, report } from './Members.jsx';

// 確認收款：個人與全家共用。先列姓名、金額、合計再確認
export async function collect(s, regs) {
  const total = regs.reduce((a, r) => a + (+r.應繳金額 || 0), 0);
  if (!await ask({ title: regs.length > 1 ? `確定收款？共 ${regs.length} 人` : '確定收款？', body: <><span>{s.場次名稱}</span><MoneyTable total={total} rows={regs.map(r => [r.姓名, r.應繳金額, regSummary(s, r)])} /></>, ok: `已收到 ${money(total)}` })) return;
  try {
    await upsert(await call('confirmPayment', { 場次ID: s.場次ID, 報名: regs.map(r => ({ 報名ID: r.報名ID, 更新時間: r.更新時間 })), 預期合計: total }));
    toast(`已收款 ${money(total)}`, 'ok');
  } catch (e) {
    if (e.network) e.message = '沒有收到回應，不確定有沒有完成。請看繳費狀態，未繳的話再按一次收款，不會重複收。';
    throw e;
  }
}
// 補運的報名沒有存時辰，看會員資料
export const hourOf = (data, r) => r.誕辰 || data.會員.get(r.個人ID)?.誕辰 || '';
export async function setProg(regs, item, done) {
  const r = await send('setProgress', { 報名ID: regs.map(x => x.報名ID), 項目: item, 完成: done }, `${regs.map(x => x.姓名).join('、')}：${item}${done ? '完成' : '未完成'}`);
  if (r.problem || r.queued) report(r);
}

// 刪除一筆未繳費的報名；沒有確認就回 false
export async function removeReg(s, r) {
  if (!await ask({ title: '刪除這筆報名？', body: <><b>{r.姓名}</b><span>{s.場次名稱}・{regSummary(s, r)}</span><b>{money(r.應繳金額)}</b></>, ok: '刪除', danger: true })) return false;
  await call('deleteRegistration', { 報名ID: r.報名ID, 更新時間: r.更新時間 });
  return true;
}

export const NOF = { 繳費: '', 疏文封條: '', 衣服: '', 紙人草人: '' };
const SHORT = { 疏文封條: '疏文', 衣服: '衣服', 紙人草人: '紙人' };
// 一個場次的報名名單：以家庭或個人顯示，可找人、篩繳費和工作進度。報名頁與收款頁共用
// v：{ view, q, f }；counts：繳費狀態後面要不要加人數
export function RegList({ s, v, setV, counts }) {
  const { data } = useStore();
  const { regs, groups } = useMemo(() => { const regs = regsOf(data, s.場次ID); return { regs, groups: groupRegs(regs, id => familyName(data, id)) }; }, [data, s]);
  const f = isBuyun(s) ? v.f : { ...NOF, 繳費: v.f.繳費 }, q = v.q.trim(), sid = encodeURIComponent(s.場次ID), used = PROGRESS.filter(p => f[p]).length;
  const setF = p => setV({ ...v, f: { ...v.f, ...p } }), paid = regs.filter(isPaid).length, n = x => counts ? ' ' + x : '';
  // 家裡任一人符合就列出整戶
  const gs = groups.filter(g => g.報名.some(r => matchFilter(r, f)) && (!q || g.名稱.includes(q) || g.報名.some(r => r.姓名.includes(q))));
  const rs = groups.flatMap(g => g.報名.map(r => ({ r, g }))).filter(({ r, g }) => matchFilter(r, f) && (!q || g.名稱.includes(q) || r.姓名.includes(q)));
  return (
    <>
      <Chips label="名單" options={[['家庭', '家庭名單'], ['個人', '個人名單']]} value={v.view} onChange={view => setV({ ...v, view })} />
      <Search value={v.q} onChange={q => setV({ ...v, q })} placeholder="找姓名或家庭" />
      <Chips label="繳費狀態" options={[['', '全部' + n(regs.length)], ['未繳費', '未繳' + n(regs.length - paid)], ['已繳費', '已繳' + n(paid)]]} value={f.繳費} onChange={x => setF({ 繳費: x })} />
      {isBuyun(s) && <details open={used > 0}><summary>篩選工作進度{used ? `（${used} 項）` : ''}</summary><div class="stack">
        {PROGRESS.map(p => <div class="fld"><span class="lbl">{p}</span><Chips label={p} options={[['', '全部'], ['未完成', '未完成'], ['已完成', '已完成']]} value={f[p]} onChange={x => setF({ [p]: x })} /></div>)}
        <button class="btn block" onClick={() => setV({ ...v, f: NOF })}>清除篩選</button></div></details>}
      {v.view === '家庭' ? gs.length > 0 && <ul class="list">{gs.map(g => <li key={g.key}><a class="row fam" href={`#/payfam/${sid}/${encodeURIComponent(g.key)}`}>
        <span class="grow"><b>{g.名稱}</b>{g.家庭ID && <small>{g.報名.map(r => r.姓名).join('、')}</small>}{isBuyun(s) && <small>{PROGRESS.map(p => `${SHORT[p]} ${g.報名.filter(r => r[p]).length}/${g.報名.length}`).join('　')}</small>}</span>
        <span class="end"><b><small>合計 </small>{money(g.合計)}</b><span>{g.報名.some(r => r._pending || r._progress) && <Pending x={{ _pending: true, _problem: g.報名.some(r => r._problem) }} />} {g.已繳 === g.報名.length ? <span class="pill done">✓ 已繳</span> : <span class="pill todo">{g.已繳 ? `未繳 ${money(g.未繳合計)}` : '未繳'}</span>}</span></span></a></li>)}</ul>
        : rs.length > 0 && <ul class="list">{rs.map(({ r }) => <li key={r.報名ID}><a class="row" href={`#/r/${r.報名ID}`}><span class="grow"><b>{r.姓名}</b><small>{regSummary(s, r)}</small>{isBuyun(s) && <Progress r={r} />}</span><span class="end"><b>{money(r.應繳金額)}</b><span><Pending x={r} /> <Pill r={r} /></span></span></a></li>)}</ul>}
      {!(v.view === '家庭' ? gs : rs).length && <Empty>{regs.length ? '沒有符合的資料' : '還沒有人報名'}</Empty>}
    </>
  );
}

export function Pay() {
  const { data } = useStore();
  const all = sortSessions(data.場次);
  const [v, setV] = useSess('pay', { sid: local.getItem('paySession') || '', view: '家庭', q: '', f: NOF });
  const s = sessionOf(data, v.sid) || all.find(x => x.狀態 === '開放報名') || all[0];
  if (!s) return <><Header title="收款與進度" /><main class="page"><Empty>還沒有場次。</Empty></main></>;
  const regs = regsOf(data, s.場次ID), sum = l => l.reduce((a, r) => a + r.應繳金額, 0), owe = regs.filter(r => !isPaid(r));
  return (
    <>
      <Header title="收款與進度" />
      <main class="page">
        <select aria-label="場次" value={s.場次ID} onChange={e => { local.setItem('paySession', e.target.value); setV({ ...v, sid: e.target.value }); }}>{all.map(x => <option value={x.場次ID}>{x.場次名稱}</option>)}</select>
        <p class="note">已收 <b>{money(sum(regs.filter(isPaid)))}</b><br />未收 <b>{money(sum(owe))}</b>（{owe.length} 人）</p>
        <RegList s={s} v={v} setV={setV} />
      </main>
    </>
  );
}

export function PayFamily({ id, sub }) {
  const { data, online } = useStore();
  const [busy, run] = useAction();
  const [del, setDel] = useState(false);
  const s = sessionOf(data, id), g = s && groupRegs(regsOf(data, id), x => familyName(data, x)).find(x => x.key === sub);
  if (!g) return <Gone title="收款與進度" />;
  const owe = g.報名.filter(r => !isPaid(r)), wait = owe.some(r => r._pending);
  const remove = async r => {
    if (!await removeReg(s, r)) return;
    setDel(false);
    if (g.報名.length === 1) back('/session/' + encodeURIComponent(id));
    await drop('報名', r.報名ID); toast(`已刪除 ${r.姓名} 的報名`, 'ok');
  };
  return (
    <>
      <Header title={g.名稱} backTo="/pay" />
      <main class="page">
        <p class="muted">{s.場次名稱}</p>
        {owe.length > 0 ? <section class="card">
          <div class="sec" style="margin:0"><span>未繳 {owe.length} 人</span><span class="big">{money(g.未繳合計)}</span></div>
          {wait && <p class="note warn">有報名還沒上傳，上傳後才能收款。</p>}
          <NeedOnline what="收款" />
          <button class="btn primary block" disabled={busy || !online || wait} onClick={() => run(() => collect(s, owe))}>{busy ? '處理中…' : owe.length > 1 ? '全家一起收款' : '收款'}</button>
          {owe.length < g.報名.length && <small>全家合計 {money(g.合計)}，已繳 {money(g.合計 - g.未繳合計)}</small>}
        </section> : <section class="card"><div class="sec" style="margin:0"><span>✓ 全部已繳費</span><span class="big">{money(g.合計)}</span></div></section>}
        <ul class="list">{g.報名.map(r => <li key={r.報名ID}><a class="row" href={`#/r/${r.報名ID}`}><span class="grow"><b>{r.姓名}</b><small>{regSummary(s, r)}</small>{isBuyun(s) && <small>{[r.農曆生日 || r.國曆生日, hourOf(data, r)].filter(Boolean).join('・')}</small>}{isPaid(r) && <small>{rocTime(r.收款時間) || '日期未記錄'} 收款</small>}{isBuyun(s) && <Progress r={r} />}</span><span class="end"><b>{money(r.應繳金額)}</b><span><Pending x={r} /> <Pill r={r} /></span></span></a></li>)}</ul>
        {/* 編輯這一家的報名：加人或減人 */}
        <div class="pair">
          {isOpen(s) && g.家庭ID && data.家庭.has(g.家庭ID) && <a class="btn" href={`#/enroll/${encodeURIComponent(id)}?family=${encodeURIComponent(g.家庭ID)}&add=1`}>＋ 加報家人</a>}
          <button class="btn danger" onClick={() => setDel(true)}>刪除報名</button>
        </div>
        {isBuyun(s) && <section class="card"><h2>全家工作進度</h2><div class="checks">{PROGRESS.map(p => { const n = g.報名.filter(r => r[p]).length, all = n === g.報名.length; return <Check on={all} onChange={() => setProg(g.報名, p, !all)}><span class="grow">{p}</span><small>{n}／{g.報名.length} 人完成</small></Check>; })}</div></section>}
      </main>
      {del && <Modal title="要刪除誰的報名？" onClose={() => setDel(false)}>
        <NeedOnline what="刪除" />
        <ul class="list">{g.報名.map(r => <li key={r.報名ID}><div class="row plain"><span class="grow"><b>{r.姓名}</b><small>{isPaid(r) ? '已繳費，要先取消收款' : r._pending ? '還沒上傳' : `${regSummary(s, r)}・${money(r.應繳金額)}`}</small></span>
          {isPaid(r) ? <a class="btn small" href={`#/r/${r.報名ID}`}>看明細</a> : <button class="btn small danger" disabled={busy || !online || r._pending} onClick={() => run(() => remove(r))}>刪除</button>}</div></li>)}</ul>
        <p class="note">只刪除這個場次的報名，會員資料會留著。</p>
      </Modal>}
    </>
  );
}
