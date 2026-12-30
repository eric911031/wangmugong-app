import { useMemo } from 'preact/hooks';
import { local } from '../ns.js';
import { useStore, ask, toast } from '../store.js';
import { call } from '../api.js';
import { send } from '../queue.js';
import { sortSessions, sessionOf, regsOf, familyName, upsert } from '../data.js';
import { groupRegs, isBuyun, isPaid, matchFilter, money, regSummary, rocTime, PROGRESS } from '../rules.js';
import { Header, Chips, Search, Empty, Pill, Pending, Progress, MoneyTable, Check, useSess, useAction, NeedOnline } from '../components.jsx';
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
export async function setProg(regs, item, done) {
  const r = await send('setProgress', { 報名ID: regs.map(x => x.報名ID), 項目: item, 完成: done }, `${regs.map(x => x.姓名).join('、')}：${item}${done ? '完成' : '未完成'}`);
  if (r.problem || r.queued) report(r);
}

const NOF = { 繳費: '', 疏文封條: '', 衣服: '', 紙人草人: '' };
export function Pay() {
  const { data } = useStore();
  const all = sortSessions(data.場次);
  const [v, setV] = useSess('pay', { sid: local.getItem('paySession') || '', view: '家庭', q: '', f: NOF });
  const s = sessionOf(data, v.sid) || all.find(x => x.狀態 === '開放報名') || all[0];
  const f = s && isBuyun(s) ? v.f : { ...NOF, 繳費: v.f.繳費 };
  const { regs, groups } = useMemo(() => { const regs = s ? regsOf(data, s.場次ID) : []; return { regs, groups: groupRegs(regs, id => familyName(data, id)) }; }, [data, s]);
  if (!s) return <><Header title="收款與進度" /><main class="page"><Empty>還沒有場次。</Empty></main></>;
  const q = v.q.trim(), sid = encodeURIComponent(s.場次ID), used = PROGRESS.filter(p => f[p]).length;
  const setF = p => setV({ ...v, f: { ...v.f, ...p } });
  // 家裡任一人符合就列出整戶
  const gs = groups.filter(g => g.報名.some(r => matchFilter(r, f)) && (!q || g.名稱.includes(q) || g.報名.some(r => r.姓名.includes(q))));
  const rs = groups.flatMap(g => g.報名.map(r => ({ r, g }))).filter(({ r, g }) => matchFilter(r, f) && (!q || g.名稱.includes(q) || r.姓名.includes(q)));
  const owe = regs.filter(r => !isPaid(r)), got = regs.filter(isPaid).reduce((a, r) => a + r.應繳金額, 0);
  return (
    <>
      <Header title="收款與進度" />
      <main class="page">
        <select aria-label="場次" value={s.場次ID} onChange={e => { local.setItem('paySession', e.target.value); setV({ ...v, sid: e.target.value }); }}>{all.map(x => <option value={x.場次ID}>{x.場次名稱}</option>)}</select>
        <p class="note">已收 <b>{money(got)}</b><br />未收 <b>{money(owe.reduce((a, r) => a + r.應繳金額, 0))}</b>（{owe.length} 人）</p>
        <Chips label="名單" options={[['家庭', '家庭名單'], ['個人', '個人名單']]} value={v.view} onChange={view => setV({ ...v, view })} />
        <Search value={v.q} onChange={q => setV({ ...v, q })} placeholder="找姓名或家庭" />
        <Chips label="繳費狀態" options={[['', '全部'], ['未繳費', '未繳'], ['已繳費', '已繳']]} value={f.繳費} onChange={x => setF({ 繳費: x })} />
        {isBuyun(s) && <details open={used > 0}><summary>篩選工作進度{used ? `（${used} 項）` : ''}</summary><div class="stack">
          {PROGRESS.map(p => <div class="fld"><span class="lbl">{p}</span><Chips label={p} options={[['', '全部'], ['未完成', '未完成'], ['已完成', '已完成']]} value={f[p]} onChange={x => setF({ [p]: x })} /></div>)}
          <button class="btn block" onClick={() => setV({ ...v, f: NOF })}>清除篩選</button></div></details>}
        {v.view === '家庭' ? <ul class="list">{gs.map(g => <li key={g.key}><a class="row" href={`#/payfam/${sid}/${encodeURIComponent(g.key)}`}>
          <span class="grow"><b>{g.名稱}</b><small>已繳 {g.已繳}／{g.報名.length} 人</small>{isBuyun(s) && <small>{PROGRESS.map(p => `${{ 疏文封條: '疏文', 衣服: '衣服', 紙人草人: '紙人' }[p]} ${g.報名.filter(r => r[p]).length}/${g.報名.length}`).join('　')}</small>}</span>
          <span class="end">{g.未繳合計 > 0 || g.已繳 < g.報名.length ? <><small>未繳</small><b class="bad">{money(g.未繳合計)}</b></> : <span class="pill done">✓ 已繳</span>}</span></a></li>)}</ul>
          : <ul class="list">{rs.map(({ r }) => <li key={r.報名ID}><a class="row" href={`#/r/${r.報名ID}`}><span class="grow"><b>{r.姓名}</b>{isBuyun(s) ? <Progress r={r} /> : <small>{regSummary(s, r)}</small>}</span><span class="end"><b>{money(r.應繳金額)}</b><span><Pending x={r} /> <Pill r={r} /></span></span></a></li>)}</ul>}
        {!(v.view === '家庭' ? gs : rs).length && <Empty>{regs.length ? '沒有符合的資料' : '還沒有人報名'}</Empty>}
      </main>
    </>
  );
}

export function PayFamily({ id, sub }) {
  const { data, online } = useStore();
  const [busy, run] = useAction();
  const s = sessionOf(data, id), g = s && groupRegs(regsOf(data, id), x => familyName(data, x)).find(x => x.key === sub);
  if (!g) return <Gone title="收款與進度" />;
  const owe = g.報名.filter(r => !isPaid(r)), wait = owe.some(r => r._pending);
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
        </section> : <p class="note">✓ 全部已繳費</p>}
        <ul class="list">{g.報名.map(r => <li key={r.報名ID}><a class="row" href={`#/r/${r.報名ID}`}><span class="grow"><b>{r.姓名}</b><small>{regSummary(s, r)}</small>{isPaid(r) && <small>{rocTime(r.收款時間) || '日期未記錄'} 收款</small>}{isBuyun(s) && <Progress r={r} />}</span><span class="end"><b>{money(r.應繳金額)}</b><span><Pending x={r} /> <Pill r={r} /></span></span></a></li>)}</ul>
        {isBuyun(s) && <section class="card"><h2>全家工作進度</h2><div class="checks">{PROGRESS.map(p => { const n = g.報名.filter(r => r[p]).length, all = n === g.報名.length; return <Check on={all} onChange={() => setProg(g.報名, p, !all)}><span class="grow">{p}</span><small>{n}／{g.報名.length} 人完成</small></Check>; })}</div></section>}
      </main>
    </>
  );
}
