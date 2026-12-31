import { useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { back, useGuard } from '../router.js';
import { call } from '../api.js';
import { sortSessions, sessionOf, regsOf, upsert, drop } from '../data.js';
import { items, isBuyun, money, uuid, TYPES, SESSION_STATUS, BASE, PAPER } from '../rules.js';
import { Header, Field, Chips, Check, Empty, useAction, NeedOnline } from '../components.jsx';
import { Gone } from './Members.jsx';

export function Sessions() {
  const { data } = useStore();
  return (
    <>
      <Header title="場次與價格" backTo="/more" />
      <main class="page">
        <a class="btn primary block" href="#/session-edit/new">＋ 新增場次</a>
        <ul class="list">{sortSessions(data.場次).map(s => <li><a class="row" href={`#/session-edit/${encodeURIComponent(s.場次ID)}`}><span class="grow"><b>{s.場次名稱}</b>{items(s).filter(i => i.啟用).map(i => <small>{i.項目名稱} {money(i.單價)}</small>)}</span><span class={'pill ' + (s.狀態 === '開放報名' ? 'done' : '')}>{s.狀態}</span></a></li>)}</ul>
        {!data.場次.length && <Empty>還沒有場次</Empty>}
      </main>
    </>
  );
}

const NAME = { 祈福燈: '祈福燈', 燈斗: '祈福燈斗', 進錢補運: '進錢補運' };
const autoName = (y, t) => `${y || ''}年${NAME[t]}`;
export function SessionEdit({ id }) {
  const { data } = useStore();
  const old = id === 'new' ? null : sessionOf(data, id);
  if (id !== 'new' && !old) return <Gone title="場次" />;
  return <Form old={old} />;
}
function Form({ old }) {
  const { data, online } = useStore();
  const latest = t => sortSessions(data.場次).find(s => s.活動類型 === t);
  const copy = t => {
    const p = latest(t);
    if (p) return { 項目: items(p).map(i => ({ ...i })), 複製自: p.場次ID };
    return { 項目: t === '進錢補運' ? [[BASE, '基本費'], [PAPER, '金紙']].map(([c, n], i) => ({ 項目代碼: c, 項目名稱: n, 單價: '', 排序: i + 1, 啟用: true })) : [], 複製自: undefined };
  };
  const [init] = useState(() => {
    if (old) return { ...old, 項目: items(old).map(i => ({ ...i })) };
    const y = Math.max(new Date().getFullYear() - 1910, ...data.場次.map(s => +s.年度 || 0));
    return { 場次ID: uuid(), 活動類型: '祈福燈', 年度: y, 場次名稱: autoName(y, '祈福燈'), 狀態: '準備中', 開始日: '', 截止日: '', 備註: '', ...copy('祈福燈') };
  });
  const [f, setF] = useState(init);
  const [busy, run] = useAction();
  const used = old ? regsOf(data, old.場次ID).length : 0;
  useGuard(!busy && JSON.stringify(f) !== JSON.stringify(init), '場次還沒儲存，離開後不會保留。');
  const set = p => setF({ ...f, ...p });
  // 名稱沒有手動改過時，跟著年度與活動變
  const base = p => { const n = { ...f, ...p }; if (f.場次名稱 === autoName(f.年度, f.活動類型)) n.場次名稱 = autoName(n.年度, n.活動類型); setF(n); };
  const item = (i, p) => set({ 項目: f.項目.map((x, j) => j === i ? { ...x, ...p } : x) });
  const save = () => run(async () => {
    if (!(+f.年度 > 0 && +f.年度 < 1000)) return toast('請填民國年度', 'err');
    if (!f.場次名稱.trim()) return toast('請填場次名稱', 'err');
    const bad = f.項目.find(i => !i.項目名稱.trim() || (i.啟用 && !(+i.單價 > 0)));
    if (bad) return toast(bad.項目名稱.trim() ? `「${bad.項目名稱}」要填價格` : '請填項目名稱', 'err');
    if (f.狀態 === '開放報名' && !f.項目.some(i => i.啟用)) return toast('至少要有一個項目才能開放報名', 'err');
    // 同年度、同活動已經有場次：同名不能存，不同名先確認
    const name = f.場次名稱.trim(), same = data.場次.filter(s => s.場次ID !== f.場次ID && s.活動類型 === f.活動類型 && +s.年度 === +f.年度);
    if (same.length && (!old || +old.年度 !== +f.年度 || old.活動類型 !== f.活動類型 || old.場次名稱 !== name)) {
      if (same.some(s => s.場次名稱.trim() === name)) return toast(`已經有「${name}」。請改年度；同一年要再辦一場，請改場次名稱`, 'err', 6000);
      if (!await ask({ title: `${+f.年度} 年已經有這個活動`, body: `已有場次：${same.map(s => s.場次名稱).join('、')}\n\n確定要再${old ? '改成' : '新增'}「${name}」嗎？報名時請注意不要選錯場次。`, ok: old ? '確定修改' : '確定新增' })) return;
    }
    const changed = old ? f.項目.filter(i => { const o = old.項目.find(x => x.項目代碼 === i.項目代碼); return o && +o.單價 !== +i.單價; }) : [];
    if (used && changed.length && !await ask({ title: '調整價格？', body: `${changed.map(i => `${i.項目名稱}：${money(old.項目.find(x => x.項目代碼 === i.項目代碼).單價)} 改為 ${money(i.單價)}`).join('\n')}\n\n只影響之後的新報名，已報名的 ${used} 人金額不變。`, ok: '調整價格' })) return;
    const { 更新時間, 複製自, ...x } = f;
    const s = await call('saveSession', { ...x, 年度: +f.年度, 場次名稱: f.場次名稱.trim(), 項目: f.項目.map(({ _new, ...i }, n) => ({ ...i, 項目名稱: i.項目名稱.trim(), 單價: +i.單價 || 0, 排序: n + 1 })), ...(old ? { 更新時間 } : {}), ...(複製自 ? { 複製自 } : {}) });
    back('/sessions', true); await upsert(s); toast('已儲存', 'ok');
  });
  const del = () => run(async () => {
    if (!await ask({ title: `刪除「${old.場次名稱}」？`, body: '刪除後無法復原。', ok: '刪除', danger: true })) return;
    await call('deleteSession', { 場次ID: old.場次ID, 更新時間: old.更新時間 });
    back('/sessions', true); await drop('場次', old.場次ID); toast('已刪除', 'ok');
  });
  return (
    <>
      <Header title={old ? '修改場次' : '新增場次'} backTo="/sessions" />
      <main class="page">
        <NeedOnline what="場次設定" />
        <div class="fld"><span class="lbl">活動類型</span><Chips label="活動類型" disabled={used > 0} options={TYPES} value={f.活動類型} onChange={t => base({ 活動類型: t, ...(old ? {} : copy(t)) })} /></div>
        <Field label="年度（民國）" hint={used > 0 && `已有 ${used} 人報名，不能改活動類型和年度`}><input inputmode="numeric" disabled={used > 0} value={f.年度} onInput={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 3); e.target.value = v; base({ 年度: v }); }} /></Field>
        <Field label="場次名稱"><input value={f.場次名稱} onInput={e => set({ 場次名稱: e.target.value })} /></Field>
        <div class="fld"><span class="lbl">狀態</span><Chips label="狀態" options={SESSION_STATUS} value={f.狀態} onChange={v => set({ 狀態: v })} /></div>
        <h2 class="sec">項目與價格</h2>
        {!old && f.複製自 && <p class="note">已帶入「{sessionOf(data, f.複製自)?.場次名稱}」的項目和價格，可以修改。</p>}
        {f.項目.map((i, n) => <section class="card" key={i.項目代碼}>
          <Field label="項目"><input value={i.項目名稱} disabled={isBuyun(f)} onInput={e => item(n, { 項目名稱: e.target.value })} /></Field>
          <Field label="價格（元）"><input inputmode="numeric" value={i.單價} onInput={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 7); e.target.value = v; item(n, { 單價: v }); }} /></Field>
          {!isBuyun(f) && <Check on={i.啟用} onChange={() => item(n, { 啟用: !i.啟用 })}>開放選擇</Check>}
          {i._new && <button class="btn danger" onClick={() => set({ 項目: f.項目.filter((_, j) => j !== n) })}>移除</button>}
        </section>)}
        {!isBuyun(f) && <button class="btn block" onClick={() => set({ 項目: [...f.項目, { 項目代碼: 'ITEM_' + uuid().slice(0, 8).toUpperCase(), 項目名稱: '', 單價: '', 排序: f.項目.length + 1, 啟用: true, _new: true }] })}>＋ 新增項目</button>}
        <details><summary>日期與備註</summary><div class="stack">
          <Field label="開始日" hint="日期只供參考，能不能報名看狀態"><input type="date" value={f.開始日} onInput={e => set({ 開始日: e.target.value })} /></Field>
          <Field label="截止日"><input type="date" value={f.截止日} onInput={e => set({ 截止日: e.target.value })} /></Field>
          <Field label="備註"><textarea rows="2" value={f.備註} onInput={e => set({ 備註: e.target.value })} /></Field></div></details>
        <button class="btn primary block" disabled={busy || !online} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>
        {old && !used && <button class="btn danger block" disabled={busy || !online} onClick={del}>刪除場次</button>}
      </main>
    </>
  );
}
