import { useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { back, useGuard } from '../router.js';
import { call } from '../api.js';
import { useName } from '../names.js';
import { send, remove } from '../queue.js';
import { sessionOf, familyName, upsert, drop, withPrices } from '../data.js';
import { isBuyun, isDou, isPaid, money, regSummary, rocTime, editPrices, priceMap, priceChanged, amountOf, checkEntry, groupKey, PROGRESS } from '../rules.js';
import { Header, Row, Contact, Pill, Pending, Modal, Field, Chips, Check, EntryForm, useAction, NeedOnline } from '../components.jsx';
import { Gone, report } from './Members.jsx';
import { collect, setProg } from './Pay.jsx';

export function RegDetail({ id }) {
  const { data, online } = useStore();
  const [mode, setMode] = useState('');
  const [busy, run] = useAction();
  const r = data.報名.get(id), s = r && sessionOf(data, r.場次ID);
  const by = useName(r?.收款登記帳號);
  if (!s) return <Gone title="報名" />;
  const paid = isPaid(r), m = data.會員.get(r.個人ID), name = i => data.會員.get(i)?.姓名 || '（找不到）', lock = busy || !online || r._pending;
  const stale = m && !m._pending && ['姓名', '性別', '住址', '國曆生日', '農曆生日', ...(isBuyun(s) ? [] : ['聯絡電話', '誕辰'])].filter(k => (m[k] || '') !== (r[k] || ''));
  const del = () => run(async () => {
    if (!await ask({ title: '刪除這筆報名？', body: <><b>{r.姓名}</b><span>{s.場次名稱}・{regSummary(s, r)}</span><b>{money(r.應繳金額)}</b></>, ok: '刪除', danger: true })) return;
    await call('deleteRegistration', { 報名ID: id, 更新時間: r.更新時間 });
    back('/session/' + encodeURIComponent(s.場次ID)); await drop('報名', id); toast(`已刪除 ${r.姓名} 的報名`, 'ok');
  });
  const refresh = () => run(async () => {
    if (!await ask({ title: '更新為目前會員資料？', body: `會更新：${stale.join('、')}。金額不變。`, ok: '更新' })) return;
    await upsert(await call('refreshRegistrant', { 報名ID: id, 更新時間: r.更新時間 })); toast('已更新', 'ok');
  });
  return (
    <>
      <Header title={r.姓名} backTo={'/session/' + encodeURIComponent(s.場次ID)} />
      <main class="page">
        <section class="card">
          <div class="sec" style="margin:0"><span class="big">{money(r.應繳金額)}</span><span><Pending x={r} /> <Pill r={r} /></span></div>
          <dl class="kv wide">
            <Row k="場次">{s.場次名稱}</Row>
            {isBuyun(s) ? <><Row k="斗府">{r.斗府}</Row><Row k="金紙">{`${r.金紙份數} 份 × ${money(r.金紙單價)}`}</Row><Row k="基本費">{money(r.基本費)}</Row></> : <Row k="項目">{regSummary(s, r)}</Row>}
            {isDou(s) && <Row k="斗簽">{r.斗簽?.length ? r.斗簽.map(name).join('、') : '無'}</Row>}
            <Row k="備註">{r.備註}</Row><Row k="報名">{rocTime(r.報名時間)}</Row>
            {paid && <><Row k="收款">{rocTime(r.收款時間) || '日期未記錄'}</Row><Row k="收款帳號">{r.收款登記帳號 && <>{r.收款登記帳號}{by && <span class="nb">（{by}）</span>}</>}</Row></>}
          </dl>
          <button class="btn block" disabled={busy} onClick={() => setMode('edit')}>{paid ? (isBuyun(s) ? '修改斗府、備註' : '修改備註') : '修改報名'}</button>
        </section>
        {r._pending && <p class="note warn">這筆還沒上傳，上傳後才能收款或刪除。</p>}
        <NeedOnline what="收款、取消收款和刪除" />
        {!paid && <button class="btn primary block" disabled={lock} onClick={() => run(() => collect(s, [r]))}>{busy ? '處理中…' : `收款 ${money(r.應繳金額)}`}</button>}
        {isBuyun(s) && <section class="card"><h2>工作進度</h2><div class="checks">{PROGRESS.map(p => <Check on={r[p]} onChange={() => setProg([r], p, !r[p])}><span class="grow">{p}</span>{r[p] ? '完成' : '未完成'}</Check>)}</div></section>}
        <section class="card"><h2>報名時的個人資料</h2>
          <dl class="kv"><Row k="家庭">{familyName(data, r.家庭ID)}</Row><Row k="性別">{r.性別}</Row><Contact m={r} /><Row k="國曆">{r.國曆生日}</Row><Row k="農曆">{r.農曆生日}</Row><Row k="時辰">{r.誕辰}</Row></dl>
          {stale?.length > 0 && !r._pending && <><p class="note warn">和目前的會員資料不同：{stale.join('、')}</p><button class="btn block" disabled={lock} onClick={refresh}>更新為目前會員資料</button></>}
          {m && <a class="btn block" href={`#/member/${r.個人ID}`}>看會員資料</a>}
        </section>
        <a class="btn block" href={`#/payfam/${encodeURIComponent(s.場次ID)}/${encodeURIComponent(groupKey(r))}`}>看全家的報名</a>
        {paid ? <button class="btn danger block" disabled={lock} onClick={() => setMode('cancel')}>取消收款</button>
          : <button class="btn danger block" disabled={lock} onClick={del}>刪除報名</button>}
      </main>
      {mode === 'edit' && <Edit r={r} s={s} onClose={() => setMode('')} />}
      {mode === 'cancel' && <Cancel r={r} s={s} onClose={() => setMode('')} />}
    </>
  );
}

function Edit({ r, s, onClose }) {
  const { data } = useStore();
  const [r0] = useState(r); // 打開時看到的版本
  const init = isBuyun(s) ? { 斗府: r0.斗府, 金紙份數: r0.金紙份數, 備註: r0.備註 || '' } : { 項目: r0.項目 || [], ...(isDou(s) ? { 斗簽: r0.斗簽 || [] } : {}), 備註: r0.備註 || '' };
  const [e, setE] = useState(init);
  const [re, setRe] = useState(false);
  const [busy, run] = useAction();
  const paid = isPaid(r0), diff = Object.fromEntries(Object.entries(e).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(init[k])));
  const dirty = re || Object.keys(diff).length > 0;
  useGuard(dirty && !busy, '修改還沒儲存，離開後不會保留。');
  const prices = { ...priceMap(s), ...editPrices(s, r0, e, re) }, amount = amountOf(s.活動類型, e, editPrices(s, r0, e, re));
  const close = async () => { if (!dirty || await ask({ title: '還沒儲存', body: '關閉後，剛才的修改不會保留。', ok: '關閉，不要儲存', cancel: '留在這裡', danger: true })) onClose(); };
  const save = () => run(async () => {
    const x = checkEntry(s, e); if (x) return toast(x, 'err');
    if (!dirty) return onClose();
    if ('備註' in diff) diff.備註 = diff.備註.trim();
    const pay = re || '項目' in diff || '金紙份數' in diff;
    const res = await send('updateRegistration', { 報名ID: r0.報名ID, 欄位: diff, ...(r0.更新時間 !== undefined ? { 更新時間: r0.更新時間 } : {}), ...(re ? { 重算單價: true } : {}), ...(pay ? { 預期金額: amount } : {}) }, `${r0.姓名}・${s.場次名稱}`);
    if (res.problem?.kind === 'price') {
      await remove(res.item.id);
      await upsert(withPrices(s, res.problem.目前單價));
      return toast('價格剛剛調整過，還沒儲存。請核對新的金額再按儲存。', 'warn', 6000);
    }
    report(res);
    onClose();
  });
  return (
    <Modal title={`修改：${r0.姓名}`} onClose={close} foot={<>{!paid && <div class="sec" style="margin:0"><span>應繳</span><span class="big">{amount == null ? '—' : money(amount)}</span></div>}<button class="btn primary block" disabled={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</button></>}>
      {paid && <p class="note warn">已繳費。要改項目{isBuyun(s) ? '或金紙' : ''}，請先取消收款。</p>}
      {(!paid || isBuyun(s)) && <EntryForm session={s} member={{ 個人ID: r0.個人ID, 家庭ID: data.會員.get(r0.個人ID)?.家庭ID }} value={e} onChange={setE} prices={prices} lockMoney={paid} />}
      {!paid && priceChanged(s, r0) && <><p class="note">報名後價格調整過，目前沿用報名時的價格。</p><Check on={re} onChange={() => setRe(!re)}>改用現在的價格</Check></>}
      <Field label="備註"><textarea rows="2" value={e.備註} onInput={ev => setE({ ...e, 備註: ev.target.value })} /></Field>
    </Modal>
  );
}

const REASONS = ['收錯人', '金額錯誤', '要修改項目', '退費'];
function Cancel({ r, s, onClose }) {
  const [why, setWhy] = useState('');
  const [busy, run] = useAction();
  const save = () => run(async () => {
    if (!why.trim()) return toast('請選或填寫原因', 'err');
    if (!await ask({ title: '確定取消收款？', body: <><b>{r.姓名}　{money(r.應繳金額)}</b><span>{s.場次名稱}</span><span>原因：{why.trim()}</span></>, ok: '取消這筆收款', cancel: '不要取消', danger: true })) return;
    await upsert(await call('cancelPayment', { 報名ID: r.報名ID, 原因: why.trim(), 更新時間: r.更新時間 }));
    toast(`${r.姓名} 已改回未繳費`, 'ok'); onClose();
  });
  return (
    <Modal title="取消收款" onClose={onClose} foot={<button class="btn danger block" disabled={busy} onClick={save}>{busy ? '處理中…' : '下一步'}</button>}>
      <p><b>{r.姓名}　{money(r.應繳金額)}</b></p>
      <Chips label="原因" options={REASONS} value={why} onChange={setWhy} />
      <Field label="原因" need><input value={why} onInput={e => setWhy(e.target.value)} /></Field>
    </Modal>
  );
}
