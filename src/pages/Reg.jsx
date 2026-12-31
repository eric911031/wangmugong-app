import { useMemo } from 'preact/hooks';
import { useStore } from '../store.js';
import { sess } from '../ns.js';
import { sortSessions, regsOf, sessionOf, familyName } from '../data.js';
import { isOpen, isPaid, money, regSummary, byName } from '../rules.js';
import { Header, Search, Chips, Empty, Pill, Pending, useSess } from '../components.jsx';
import { Gone } from './Members.jsx';

export function Reg() {
  const { data } = useStore();
  const all = sortSessions(data.場次), open = all.filter(isOpen), prep = all.filter(s => s.狀態 === '準備中'), done = all.filter(s => s.狀態 === '已結束');
  const L = ({ l }) => <ul class="list">{l.map(s => { const r = regsOf(data, s.場次ID); return <li><a class="row" href={`#/session/${encodeURIComponent(s.場次ID)}`}><span class="grow"><b>{s.場次名稱}</b><small>已報名 {r.length} 人・未繳 {r.filter(x => !isPaid(x)).length} 人</small></span></a></li>; })}</ul>;
  return (
    <>
      <Header title="報名" />
      <main class="page">
        <h2 class="sec">開放報名</h2>
        {open.length ? <L l={open} /> : <Empty>目前沒有開放報名的場次。<br />可到「更多 → 場次與價格」開放。</Empty>}
        {prep.length > 0 && <><h2 class="sec">準備中</h2><L l={prep} /></>}
        {done.length > 0 && <details><summary>已結束的場次（{done.length}）</summary><L l={done} /></details>}
      </main>
    </>
  );
}

export function Session({ id }) {
  const { data } = useStore();
  const s = sessionOf(data, id);
  const [v, setV] = useSess('session.' + id, { q: '', p: '' });
  const regs = useMemo(() => s ? regsOf(data, id).sort((a, b) => byName(familyName(data, a.家庭ID) || a.姓名, familyName(data, b.家庭ID) || b.姓名) || byName(a.姓名, b.姓名)) : [], [data, id]);
  if (!s) return <Gone title="場次" />;
  const q = v.q.trim(), l = regs.filter(r => (!v.p || r.繳費狀態 === v.p) && (!q || r.姓名.includes(q) || familyName(data, r.家庭ID).includes(q)));
  const un = regs.filter(r => !isPaid(r));
  // 名冊頁會記得上次看的場次：先換成這一場再過去
  const roster = <a class="btn block" href="#/rosters" onClick={() => { try { sess.setItem('rosters', JSON.stringify(s.場次ID)); } catch {} }}>生成名冊</a>;
  return (
    <>
      <Header title={s.場次名稱} backTo="/reg" />
      <main class="page">
        {isOpen(s) ? <div class="pair"><a class="btn primary" href={`#/enroll/${encodeURIComponent(id)}`}>＋ 新增報名</a>{roster}</div> : roster}
        {!isOpen(s) && <p class="note warn">這個場次{s.狀態 === '準備中' ? '還在準備中' : '已結束'}，不能新增報名。</p>}
        <Search value={v.q} onChange={q => setV({ ...v, q })} placeholder="找姓名或家庭" />
        <Chips label="繳費狀態" options={[['', `全部 ${regs.length}`], ['未繳費', `未繳 ${un.length}`], ['已繳費', `已繳 ${regs.length - un.length}`]]} value={v.p} onChange={p => setV({ ...v, p })} />
        {l.length ? <ul class="list">{l.map(r => <li key={r.報名ID}><a class="row" href={`#/r/${r.報名ID}`}><span class="grow"><b>{r.姓名}</b><small>{regSummary(s, r)}</small></span><span class="end"><b>{money(r.應繳金額)}</b><span><Pending x={r} /> <Pill r={r} /></span></span></a></li>)}</ul>
          : <Empty>{regs.length ? '沒有符合的報名' : '還沒有人報名'}</Empty>}
      </main>
    </>
  );
}
