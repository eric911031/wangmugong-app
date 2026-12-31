import { useMemo, useState } from 'preact/hooks';
import { useStore, toast } from '../store.js';
import { go, replace, back, useGuard } from '../router.js';
import { send, remove } from '../queue.js';
import { sessionOf, regsOf, membersOf, familyName, upsert, sync, withPrices } from '../data.js';
import { isBuyun, isDou, isOpen, priceMap, amountOf, usedPrices, checkEntry, regSummary, money, uuid, groupKey, MAX_BATCH } from '../rules.js';
import { Header, Search, Empty, EntryForm, MoneyTable, Check, Field, Pending, useAction } from '../components.jsx';
import { grouped, Gone, report } from './Members.jsx';
import { Form } from './MemberForm.jsx';

const fresh = s => isBuyun(s) ? { 斗府: '', 金紙份數: 0 } : { 項目: [], 斗簽: [] };

// 全家報名：選人 → 選項目 → 核對 → 一次送出。送出前不會建立任何報名
export function Enroll({ id, query }) {
  const { data } = useStore();
  const s = sessionOf(data, id);
  const taken = useMemo(() => new Set(regsOf(data, id).map(r => r.個人ID)), [data, id]);
  const fam = query.family || data.會員.get(query.member)?.家庭ID || '';
  const [step, setStep] = useState(1);
  const [other, setOther] = useState(!fam && !query.member);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(() => {
    const ids = query.member ? [query.member] : query.family && !query.add ? membersOf(data, query.family).map(m => m.個人ID) : []; // 加報：由使用者自己勾要加的人
    return s ? ids.filter(i => data.會員.has(i) && !taken.has(i)).slice(0, MAX_BATCH).map(i => ({ 個人ID: i, 報名ID: uuid(), 備註: '', ...fresh(s) })) : [];
  });
  const [batch] = useState(uuid);
  const [pre, setPre] = useState({}); // 新增會員時先帶入的家庭、姓名或電話
  const [added, setAdded] = useState([]); // 這次順便新增的會員
  const [notice, setNotice] = useState('');
  const [bad, setBad] = useState('');
  const [busy, run] = useAction();
  const dirty = step > 1 || sel.some(e => e.項目?.length || e.斗府 || e.金紙份數 > 0 || e.備註) || (!query.member && (!query.family || query.add) && sel.length > 0) || added.some(i => sel.some(e => e.個人ID === i));
  useGuard(dirty && !busy, '這次的報名還沒送出，離開後不會建立任何報名。');
  if (!s) return <Gone title="報名" />;
  if (!isOpen(s)) return <><Header title={s.場次名稱} backTo="/reg" /><main class="page"><Empty>這個場次目前沒有開放報名。</Empty></main></>;

  const prices = priceMap(s), amt = e => amountOf(s.活動類型, e, prices), total = sel.reduce((a, e) => a + (amt(e) || 0), 0);
  const has = i => sel.some(e => e.個人ID === i), name = i => data.會員.get(i)?.姓名 || '';
  const toggle = i => {
    if (!has(i) && sel.length >= MAX_BATCH) return toast(`一次最多 ${MAX_BATCH} 人`, 'warn');
    setSel(has(i) ? sel.filter(e => e.個人ID !== i) : [...sel, { 個人ID: i, 報名ID: uuid(), 備註: '', ...fresh(s) }]);
  };
  // 新增會員放在網址上（?new=1），手機的返回鍵才會回到選人，已經選好的不會不見
  const here = `/enroll/${encodeURIComponent(id)}`, qs = p => { const x = new URLSearchParams(p).toString(); return here + (x && '?' + x); };
  const { new: adding, ...keep } = query;
  const add = p => { setPre(p); go(qs({ ...keep, new: 1 })); };
  const onAdded = i => {
    take(i); setQ(''); back(qs(keep), true);
  };
  const take = i => {
    setAdded([...added, i]);
    if (sel.length < MAX_BATCH) setSel([...sel, { 個人ID: i, 報名ID: uuid(), 備註: '', ...fresh(s) }]);
    else toast(`會員已新增。一次最多報名 ${MAX_BATCH} 人，這位請下一次再報名`, 'warn', 5000);
  };
  if (adding) return <Form key={added.length} old={null} family={pre.家庭ID || ''} name={pre.姓名} phone={pre.電話} addr={pre.住址} onDone={onAdded} onNext={(d, i) => { take(i); setPre({ 家庭ID: d.家庭ID, 住址: d.家庭ID ? d.住址 : '' }); setQ(''); scrollTo(0, 0); }} />;
  const upd = (i, e) => { setSel(sel.map(x => x.個人ID === i ? e : x)); setBad(''); };
  const to = n => { setStep(n); setBad(''); scrollTo(0, 0); };
  function review() {
    const e = sel.find(x => checkEntry(s, x) || amt(x) == null);
    if (e) { setBad(e.個人ID); toast(`${name(e.個人ID)}：${checkEntry(s, e) || '還沒有設定單價'}`, 'err'); document.getElementById('p-' + e.個人ID)?.scrollIntoView({ block: 'center' }); return; }
    setNotice(''); to(3);
  }
  // 斗簽只存名字，不會替家人報名
  const clean = e => isBuyun(s) ? { 報名ID: e.報名ID, 個人ID: e.個人ID, 斗府: e.斗府, 金紙份數: +e.金紙份數, 備註: e.備註.trim() } : { 報名ID: e.報名ID, 個人ID: e.個人ID, 項目: e.項目, ...(isDou(s) ? { 斗簽: e.斗簽 } : {}), 備註: e.備註.trim() };
  const submit = () => run(async () => {
    const list = sel.map(clean);
    const r = await send('createRegistrations', { 批次ID: batch, 場次ID: id, 報名: list, 預期合計: total, 預期單價: usedPrices(s.活動類型, list, prices) }, `${s.場次名稱}：${sel.map(e => name(e.個人ID)).join('、')}`);
    if (r.problem) {
      await remove(r.item.id); // 還在這個畫面，直接在這裡處理
      if (r.problem.kind === 'price') {
        await upsert(withPrices(s, r.problem.目前單價));
        setNotice('價格剛剛調整過，還沒有送出。請重新核對金額。'); sync();
      } else if (r.problem.kind === 'duplicate') {
        const dup = new Set(r.problem.重複.map(d => d.個人ID));
        setNotice(`${[...dup].map(name).join('、')} 已經有人幫忙報名了，已從這次移除。其他人還沒送出，請再核對。`);
        setSel(sel.filter(e => !dup.has(e.個人ID))); sync();
      } else setNotice('沒有送出：' + r.error);
      scrollTo(0, 0);
      return;
    }
    report(r, `已報名 ${sel.length} 人`);
    // 接著就能收款：同一家的人直接到這家的收款畫面
    const keys = [...new Set(sel.map(e => groupKey({ ...data.會員.get(e.個人ID), 個人ID: e.個人ID })))];
    const to = keys.length === 1 ? `/payfam/${encodeURIComponent(id)}/${encodeURIComponent(keys[0])}` : `/session/${encodeURIComponent(id)}`;
    if (query.add && keys[0] === 'f:' + fam && keys.length === 1) back(to, true); else replace(to); // 加報是從這家的畫面來的，回到同一頁
  });
  const groups = other ? grouped(data, q.trim()) : fam ? [{ f: data.家庭.get(fam), l: membersOf(data, fam) }] : [{ f: null, l: [data.會員.get(query.member)].filter(Boolean) }];
  // 找不到時，把輸入的姓名或電話帶進新增會員
  const find = groups.length || !q.trim() ? {} : /^[\d\s()+#-]+$/.test(q.trim()) ? { 電話: q.trim() } : { 姓名: q.trim() };
  const lastFam = data.會員.get(added.at(-1))?.家庭ID;
  const extra = other ? [] : sel.filter(e => !groups[0].l.some(m => m.個人ID === e.個人ID));
  return (
    <>
      <Header title={s.場次名稱} backTo="/reg" onBack={step > 1 ? () => to(step - 1) : () => back('/reg')} />
      <main class="page">
        <ol class="steps">{['1 選人', '2 選項目', '3 核對'].map((t, i) => <li class={step === i + 1 ? 'on' : ''} aria-current={step === i + 1 ? 'step' : undefined}>{t}</li>)}</ol>
        {notice && <p class="note alert" role="alert">{notice}</p>}
        {step === 1 && <>
          {other && <Search value={q} onChange={setQ} placeholder="找姓名、電話或家庭" />}
          <button class="btn block" onClick={() => add(other ? find : { 家庭ID: fam })}>{other ? '＋ 新增會員' : fam ? '＋ 新增這一家的人' : '＋ 新增會員'}</button>
          {other && lastFam && <button class="btn block" onClick={() => add({ 家庭ID: lastFam })}>＋ 再新增「{familyName(data, lastFam)}」的人</button>}
          {other && sel.length > 0 && <p class="note">已選：{sel.map(e => name(e.個人ID)).join('、')}</p>}
          {groups.map(g => g.l.length > 0 && <ul class="list" key={g.f?.家庭ID || 'none'}>
            <li><div class="row head plain"><b>{g.f?.家庭名稱 || '未分家庭'}</b></div></li>
            {g.l.map(m => <li key={m.個人ID}><Check on={has(m.個人ID)} disabled={taken.has(m.個人ID)} onChange={() => toggle(m.個人ID)}><span class="grow"><b>{m.姓名}</b>{m.聯絡電話 && <small>{m.聯絡電話}</small>}</span>{taken.has(m.個人ID) ? <span class="pill">已報名</span> : <Pending x={m} />}</Check></li>)}
          </ul>)}
          {other && !groups.length && <Empty>找不到。如果還不是會員，請按「＋ 新增會員」。</Empty>}
          {extra.length > 0 && <p class="note">另外選了：{extra.map(e => name(e.個人ID)).join('、')}</p>}
          {!other && <button class="btn block" onClick={() => setOther(true)}>加入其他人</button>}
          <div class="bar"><span class="sum">{sel.length} 人</span><button class="btn primary" disabled={!sel.length} onClick={() => { setNotice(''); to(2); }}>下一步</button></div>
        </>}
        {step === 2 && <>
          {sel.map((e, i) => <section class="card" id={'p-' + e.個人ID} key={e.個人ID} style={bad === e.個人ID ? 'border:3px solid var(--bad)' : ''}>
            <h2 class="sec" style="margin:0"><span>{name(e.個人ID)}</span><span>{money(amt(e) || 0)}</span></h2>
            {i > 0 && <button class="btn small" onClick={() => upd(e.個人ID, isBuyun(s) ? { ...e, 斗府: sel[0].斗府, 金紙份數: sel[0].金紙份數 } : { ...e, 項目: [...sel[0].項目] })}>和{name(sel[0].個人ID)}選一樣的</button>}
            <EntryForm session={s} member={data.會員.get(e.個人ID)} value={e} prices={prices} onChange={v => upd(e.個人ID, v)} />
            <Field label="備註"><input value={e.備註} onInput={ev => upd(e.個人ID, { ...e, 備註: ev.target.value })} /></Field>
          </section>)}
          <div class="bar"><span class="sum"><small>合計</small>{money(total)}</span><button class="btn primary" onClick={review}>核對</button></div>
        </>}
        {step === 3 && <>
          <section class="card"><h2>請核對，還沒有送出</h2>
            <MoneyTable total={total} rows={sel.map(e => [name(e.個人ID), amt(e), <>{regSummary(s, e)}{e.斗簽?.length > 0 && <><br />斗簽：{e.斗簽.map(name).join('、')}</>}{e.備註 && <><br />備註：{e.備註}</>}</>])} />
          </section>
          <div class="bar"><button class="btn" disabled={busy} onClick={() => to(2)}>修改</button><button class="btn primary" disabled={busy || !sel.length} onClick={submit}>{busy ? '送出中…' : `送出 ${sel.length} 人`}</button></div>
        </>}
      </main>
    </>
  );
}
