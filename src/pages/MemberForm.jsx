import { useMemo, useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { replace, back, useGuard } from '../router.js';
import { send, remove } from '../queue.js';
import { membersOf, familyName } from '../data.js';
import { byName, HOURS, parseSolar, parseLunar, fmtSolar, fmtLunar, checkSolar, checkLunar, DAY_NAMES, MONTH_NAMES, uuid } from '../rules.js';
import { Header, Field, Chips, Modal, Search, Check, useAction } from '../components.jsx';
import { FamilyModal, Gone, report } from './Members.jsx';

const blank = { y: '', m: '', d: '', leap: false };
const num = v => v === '' ? NaN : Number(v);
const has = o => o.y !== '' || o.m !== '' || o.d !== '';
const nums = o => ({ y: num(o.y), m: num(o.m), d: num(o.d), leap: o.leap });

export function MemberForm({ id, query }) {
  const { data } = useStore();
  const old = id ? data.會員.get(id) : null;
  if (id && !old) return <Gone title="會員" />;
  return <NewOrEdit key={id || 'new'} old={old} family={query.family || ''} />;
}
// 新增可以一位接一位：每存一位就換一張空白表單，帶入同一個家庭和住址
function NewOrEdit({ old, family }) {
  const [next, setNext] = useState({ n: 0, 家庭ID: family });
  return <Form key={next.n} old={old} family={next.家庭ID} addr={next.住址} onNext={old ? null : d => { setNext({ n: next.n + 1, 家庭ID: d.家庭ID, 住址: d.家庭ID ? d.住址 : '' }); scrollTo(0, 0); }} />;
}
// onDone：在報名流程裡新增。存好後交回會員，不離開報名
export function Form({ old, family, name = '', phone = '', addr: lastAddr = '', onDone, onNext }) {
  const { data } = useStore();
  const [newId] = useState(() => old?.個人ID || uuid());
  const [ver] = useState(old?.更新時間);
  const [init] = useState(() => {
    const addr = family ? [...new Set(membersOf(data, family).map(m => m.住址).filter(Boolean))] : [];
    return { 家庭ID: old?.家庭ID ?? family, 姓名: old?.姓名 || name, 性別: old?.性別 || '', 聯絡電話: old?.聯絡電話 || phone, 住址: old?.住址 || (old ? '' : lastAddr || (addr.length === 1 ? addr[0] : '')), 誕辰: old?.誕辰 || '',
      s: { ...blank, ...parseSolar(old?.國曆生日) }, l: { ...blank, ...parseLunar(old?.農曆生日) } };
  });
  const [f, setF] = useState(init);
  const [err, setErr] = useState({});
  const [pick, setPick] = useState(false);
  const [busy, run] = useAction();
  const set = p => { setF(o => ({ ...o, ...p })); setErr({}); };
  useGuard(!busy && JSON.stringify(f) !== JSON.stringify(init), '這位會員的資料還沒儲存，離開後不會保留。', true);
  const kin = f.家庭ID ? membersOf(data, f.家庭ID).filter(m => m.個人ID !== newId) : [];
  const sug = k => [...new Set(kin.map(m => m[k]).filter(Boolean))].filter(v => v !== f[k]).slice(0, 3);
  const same = useMemo(() => { const n = f.姓名.trim(); return n ? [...data.會員.values()].filter(m => m.個人ID !== newId && m.姓名 === n) : []; }, [f.姓名, data]);
  // 原本的文字認不出來（舊格式）又沒改：原樣送回
  const text = (k, o, i, fmt) => JSON.stringify(o) === JSON.stringify(i) && old ? old[k] || '' : has(o) ? fmt(nums(o)) : '';

  const save = again => run(async () => {
    const e = {};
    if (!f.姓名.trim()) e.姓名 = '請填姓名';
    if (!f.性別) e.性別 = '請選性別';
    if (has(f.s)) e.s = checkSolar(nums(f.s));
    if (has(f.l)) e.l = checkLunar(nums(f.l));
    if (!has(f.s) && !has(f.l) && !(old?.國曆生日 || old?.農曆生日)) e.s = '國曆或農曆生日至少填一種';
    if (Object.values(e).some(Boolean)) { setErr(e); return toast('有欄位要修正，請看紅字', 'err'); }
    if (!old && same.length && !await ask({ title: `已經有 ${same.length} 位「${f.姓名.trim()}」`, body: <SameList l={same} data={data} />, ok: '不是同一人，照樣新增' })) return;
    const d = { 個人ID: newId, 家庭ID: f.家庭ID, 姓名: f.姓名.trim(), 性別: f.性別, 聯絡電話: f.聯絡電話.trim(), 住址: f.住址.trim(), 誕辰: f.誕辰,
      國曆生日: text('國曆生日', f.s, init.s, fmtSolar), 農曆生日: text('農曆生日', f.l, init.l, fmtLunar), ...(ver !== undefined ? { 更新時間: ver } : {}) };
    let r = await send('saveMember', d, d.姓名);
    if (r.problem?.kind === 'birthday') {
      const g = Object.fromEntries(r.problem.建議.map(x => [x.換算依據, x]));
      await remove(r.item.id);
      const basis = await ask({ title: '國曆和農曆不是同一天', body: '請選正確的那一種，另一種會自動換算。', cancel: '回去修改', options: [
        { label: `國曆對：${g.國曆?.國曆生日 || d.國曆生日}`, value: '國曆' }, { label: `農曆對：${(g.農曆?.農曆生日 || d.農曆生日).replace('農曆', '')}`, value: '農曆' }] });
      if (!basis) return;
      r = await send('saveMember', { ...d, 換算依據: basis }, d.姓名);
    }
    if (r.problem) {
      if (r.problem.kind === 'conflict') { report(r); return replace('/queue'); }
      await remove(r.item.id);
      return toast(r.error, 'err', 6000);
    }
    if (again) { report(r, `已新增 ${d.姓名}，請填下一位`); return onNext(d, newId); }
    report(r, onDone ? `已新增 ${d.姓名}，接著報名` : undefined);
    if (onDone) onDone(newId); else if (old) back('/member/' + newId, true); else replace('/member/' + newId);
  });
  const D = (k, lunar) => {
    const o = f[k], up = p => set({ [k]: { ...o, ...p } });
    const n = key => ev => { const v = ev.target.value.replace(/\D/g, '').slice(0, key === 'y' ? 4 : 2); ev.target.value = v; up({ [key]: v === '' ? '' : +v }); };
    return (
      <div class="fld" role="group" aria-label={lunar ? '農曆生日' : '國曆生日'}><span class="lbl">{lunar ? '農曆生日' : '國曆生日'}</span>
        <div class="date">
          <label><span>民國年</span><input inputmode="numeric" value={o.y} onInput={n('y')} /></label>
          {lunar ? <>
            <label><span>月</span><select value={o.m} onChange={e => up({ m: e.target.value === '' ? '' : +e.target.value })}><option value="" />{MONTH_NAMES.map((t, i) => <option value={i + 1}>{t}</option>)}</select></label>
            <label><span>日</span><select value={o.d} onChange={e => up({ d: e.target.value === '' ? '' : +e.target.value })}><option value="" />{DAY_NAMES.map((t, i) => <option value={i + 1}>{t}</option>)}</select></label>
          </> : <>
            <label><span>月</span><input inputmode="numeric" value={o.m} onInput={n('m')} /></label>
            <label><span>日</span><input inputmode="numeric" value={o.d} onInput={n('d')} /></label>
          </>}
        </div>
        {lunar && has(o) && <Check on={o.leap} onChange={() => up({ leap: !o.leap })}>這個月是閏月</Check>}
        {err[k] && <small class="bad">{err[k]}</small>}
      </div>
    );
  };
  return (
    <>
      <Header title={old ? '修改會員' : '新增會員'} backTo={onDone ? location.hash.slice(1).split('?')[0] : '/members'} />
      <main class="page">
        {onDone && <p class="note">存好後會回到報名，並選好這個人。</p>}
        <div class="fld"><span class="lbl">家庭</span><button class="btn block" onClick={() => setPick(true)}>{familyName(data, f.家庭ID) || '選擇家庭（可不選）'}</button></div>
        <Field label="姓名" need err={err.姓名}><input value={f.姓名} autocomplete="off" onInput={e => set({ 姓名: e.target.value })} /></Field>
        {!old && same.length > 0 && <div class="note warn">已經有同名的人，請核對：<SameList l={same} data={data} /></div>}
        <div class="fld"><span class="lbl">性別<em>必填</em></span><Chips label="性別" options={['男', '女']} value={f.性別} onChange={v => set({ 性別: v })} />{err.性別 && <small class="bad">{err.性別}</small>}</div>
        <Field label="電話"><input type="tel" autocomplete="off" value={f.聯絡電話} onInput={e => set({ 聯絡電話: e.target.value })} /></Field>
        <Sug l={sug('聯絡電話')} onPick={v => set({ 聯絡電話: v })} />
        <Field label="住址"><textarea rows="2" autocomplete="off" value={f.住址} onInput={e => set({ 住址: e.target.value })} /></Field>
        <Sug l={sug('住址')} onPick={v => set({ 住址: v })} />
        <Field label="出生時辰"><select value={f.誕辰} onChange={e => set({ 誕辰: e.target.value })}><option value="">不清楚</option>{HOURS.map(h => <option>{h}</option>)}</select></Field>
        <p class="note">生日填國曆或農曆其中一種就好，另一種會自動換算。</p>
        {D('s')}
        {D('l', true)}
        <button class="btn primary block" disabled={busy} onClick={() => save(false)}>{busy ? '儲存中…' : onDone ? '儲存並加入報名' : '儲存'}</button>
        {onNext && <button class="btn block" disabled={busy} onClick={() => save(true)}>儲存並新增下一位{f.家庭ID ? '家人' : ''}</button>}
      </main>
      {pick && <FamilyPicker value={f.家庭ID} onClose={() => setPick(false)} onPick={v => { set({ 家庭ID: v }); setPick(false); }} />}
    </>
  );
}
const SameList = ({ l, data }) => <>{l.slice(0, 5).map(m => <div><b>{m.姓名}</b>　{familyName(data, m.家庭ID) || '未分家庭'}<br /><small>{[m.國曆生日, m.聯絡電話].filter(Boolean).join('・')}</small></div>)}</>;
const Sug = ({ l, onPick }) => l.length ? <div class="chips">{l.map(v => <button type="button" class="chip" onClick={() => onPick(v)}>用家人的：{v}</button>)}</div> : null;

function FamilyPicker({ value, onPick, onClose }) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [add, setAdd] = useState(false);
  const l = [...data.家庭.values()].filter(f => !q.trim() || f.家庭名稱.includes(q.trim()) || membersOf(data, f.家庭ID).some(m => m.姓名.includes(q.trim()))).sort((a, b) => byName(a.家庭名稱, b.家庭名稱));
  if (add) return <FamilyModal fam={{ 家庭名稱: q.trim() }} onClose={() => setAdd(false)} onSaved={onPick} />;
  return (
    <Modal title="選擇家庭" onClose={onClose}>
      <Search value={q} onChange={setQ} placeholder="找家庭或成員姓名" />
      <div class="pair"><button class="btn" onClick={() => setAdd(true)}>＋ 新增家庭</button><button class="btn" onClick={() => onPick('')}>不選家庭</button></div>
      <ul class="list">{l.map(f => <li><button class="row" onClick={() => onPick(f.家庭ID)}><span class="grow"><b>{f.家庭ID === value ? '✓ ' : ''}{f.家庭名稱}</b><small>{membersOf(data, f.家庭ID).map(m => m.姓名).join('、')}</small></span></button></li>)}</ul>
    </Modal>
  );
}
