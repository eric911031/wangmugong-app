import { useMemo, useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { go, replace } from '../router.js';
import { call } from '../api.js';
import { send } from '../queue.js';
import { membersOf, familyName, regsOf, sessionOf, sortSessions, drop } from '../data.js';
import { byName, isOpen, mapUrl, regSummary, rocTime, uuid, money } from '../rules.js';
import { Header, Search, Empty, Modal, Pending, Pill, Row, Field, useSess, useAction, NeedOnline } from '../components.jsx';

export const hit = (m, fam, q) => !q || [m.姓名, fam, m.聯絡電話, String(m.聯絡電話 || '').replace(/\D/g, '')].some(v => String(v || '').includes(q));
// 依家庭分組；沒有家庭的放最後
export function grouped(data, q = '') {
  const fams = [...data.家庭.values()].map(f => ({ f, l: [] })).sort((a, b) => byName(a.f.家庭名稱, b.f.家庭名稱));
  const map = new Map(fams.map(g => [g.f.家庭ID, g])), none = { f: null, l: [] };
  for (const m of data.會員.values()) (map.get(m.家庭ID) || none).l.push(m);
  return [...fams, none].map(g => {
    const famHit = q && g.f?.家庭名稱.includes(q);
    return { ...g, l: g.l.filter(m => famHit || hit(m, '', q)).sort((a, b) => byName(a.姓名, b.姓名)), show: famHit || !q };
  }).filter(g => g.l.length || (g.f && g.show));
}

export function Members() {
  const { data } = useStore();
  const [q, setQ] = useSess('members.q', '');
  const [edit, setEdit] = useState(null);
  const groups = useMemo(() => grouped(data, q.trim()), [data, q]);
  return (
    <>
      <Header title="會員" />
      <main class="page">
        <Search value={q} onChange={setQ} placeholder="找姓名、電話或家庭" />
        <div class="pair"><a class="btn primary" href="#/member-new">＋ 新增會員</a><button class="btn" onClick={() => setEdit({})}>＋ 新增家庭</button></div>
        {groups.map(g => (
          <ul class="list" key={g.f?.家庭ID || 'none'}>
            {g.f ? <li><a class="row head" href={`#/family/${g.f.家庭ID}`}><span class="grow"><b>{g.f.家庭名稱}</b></span><Pending x={g.f} /><small>{membersOf(data, g.f.家庭ID).length} 人</small></a></li>
              : <li><div class="row head plain"><b>未分家庭</b></div></li>}
            {g.l.map(m => <li key={m.個人ID}><a class="row" href={`#/member/${m.個人ID}`}><span class="grow"><b>{m.姓名}</b>{m.聯絡電話 && <small>{m.聯絡電話}</small>}</span><Pending x={m} /></a></li>)}
          </ul>
        ))}
        {!groups.length && <Empty>{q ? '找不到符合的會員' : '還沒有會員'}</Empty>}
      </main>
      {edit && <FamilyModal fam={edit} onClose={() => setEdit(null)} onSaved={id => { setEdit(null); go('/family/' + id); }} />}
    </>
  );
}

export function FamilyModal({ fam, onClose, onSaved }) {
  const { data } = useStore();
  const [f, setF] = useState({ 家庭名稱: fam.家庭名稱 || '', 備註: fam.備註 || '' });
  const [err, setErr] = useState('');
  const [busy, run] = useAction();
  const save = () => run(async () => {
    const n = f.家庭名稱.trim();
    if (!n) return setErr('請填家庭名稱');
    if ([...data.家庭.values()].some(x => x.家庭ID !== fam.家庭ID && x.家庭名稱 === n)) return setErr('已經有這個家庭名稱，請加上可以分辨的字，例如地名');
    const id = fam.家庭ID || uuid();
    const r = await send('saveFamily', { 家庭ID: id, 家庭名稱: n, 備註: f.備註.trim(), ...(fam.更新時間 !== undefined ? { 更新時間: fam.更新時間 } : {}) }, n);
    report(r); onSaved(id);
  });
  return (
    <Modal title={fam.家庭ID ? '修改家庭' : '新增家庭'} onClose={onClose} foot={<button class="btn primary block" disabled={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>}>
      <Field label="家庭名稱" need err={err}><input value={f.家庭名稱} onInput={e => { setF({ ...f, 家庭名稱: e.target.value }); setErr(''); }} /></Field>
      <Field label="備註"><textarea rows="2" value={f.備註} onInput={e => setF({ ...f, 備註: e.target.value })} /></Field>
    </Modal>
  );
}
// 送出結果的提示（離線佇列共用）
export function report(r, okMsg = '已儲存') {
  if (r.problem) toast('沒有存進去：' + (r.error || '請到「待上傳」處理'), 'err', 6000);
  else if (r.queued) toast('已存在手機，有網路時會自動上傳', 'warn', 4500);
  else toast(okMsg, 'ok');
}

// 選場次再報名；只有一個開放中的就直接進去
export async function enrollFor(data, qs) {
  const open = sortSessions(data.場次).filter(isOpen);
  if (!open.length) return toast('目前沒有開放報名的場次', 'warn');
  const id = open.length === 1 ? open[0].場次ID : await ask({ title: '要報名哪一場？', options: open.map(s => ({ label: s.場次名稱, value: s.場次ID })) });
  if (id) go(`/enroll/${encodeURIComponent(id)}?${qs}`);
}

export function Member({ id }) {
  const { data, online } = useStore();
  const [busy, run] = useAction();
  const m = data.會員.get(id);
  if (!m) return <Gone title="會員" />;
  const regs = [...data.報名.values()].filter(r => r.個人ID === id).map(r => ({ r, s: sessionOf(data, r.場次ID) })).filter(x => x.s).sort((a, b) => b.s.年度 - a.s.年度 || byName(a.s.場次名稱, b.s.場次名稱));
  const sign = [...data.報名.values()].some(r => r.斗簽?.includes(id));
  const years = [...new Set(regs.map(x => x.s.年度))];
  const del = () => run(async () => {
    if (!await ask({ title: `刪除「${m.姓名}」？`, body: '刪除後無法復原。', ok: '刪除', danger: true })) return;
    await call('deleteMember', { 個人ID: id, 更新時間: m.更新時間 });
    replace('/members'); await drop('會員', id); toast('已刪除', 'ok');
  });
  const fam = familyName(data, m.家庭ID);
  return (
    <>
      <Header title={m.姓名} backTo="/members" right={<a class="hdr-act" style="color:#fff;text-decoration:none;display:flex;align-items:center" href={`#/member-edit/${id}`}>修改</a>} />
      <main class="page">
        <button class="btn primary block" onClick={() => enrollFor(data, 'member=' + encodeURIComponent(id))}>報名活動</button>
        <section class="card">
          <Pending x={m} />
          <dl class="kv">
            <Row k="家庭">{fam && <a href={`#/family/${m.家庭ID}`}>{fam}</a>}</Row>
            <Row k="性別">{m.性別}</Row><Row k="電話">{m.聯絡電話}</Row><Row k="住址">{m.住址}</Row>
            <Row k="國曆">{m.國曆生日 || (m._pending && '上傳後換算')}</Row><Row k="農曆">{m.農曆生日 || (m._pending && '上傳後換算')}</Row><Row k="時辰">{m.誕辰}</Row>
            <Row k="註冊">{rocTime(m.註冊日期, false)}</Row>
          </dl>
          {(m.聯絡電話 || m.住址) && <div class="pair">
            {m.聯絡電話 && <a class="btn" href={'tel:' + m.聯絡電話.replace(/[^\d+#]/g, '')}>撥電話</a>}
            {m.住址 && <a class="btn" target="_blank" rel="noopener noreferrer" href={mapUrl(m.住址)}>看地圖</a>}
          </div>}
        </section>
        <h2 class="sec">報名紀錄</h2>
        {years.map(y => <ul class="list" key={y}><li><div class="row head plain"><b>{y} 年</b></div></li>
          {regs.filter(x => x.s.年度 === y).map(({ r, s }) => <li><a class="row" href={`#/r/${r.報名ID}`}><span class="grow"><b>{s.場次名稱}</b><small>{regSummary(s, r)}・{money(r.應繳金額)}</small></span><Pill r={r} /></a></li>)}</ul>)}
        {!regs.length && <p class="muted">還沒有報名</p>}
        {m.家庭ID && <a class="btn block" href={`#/member-new?family=${m.家庭ID}`}>＋ 新增同住家人</a>}
        {regs.length || sign ? <p class="muted">有報名紀錄或列為斗簽，不能刪除。</p>
          : !m._pending && <><NeedOnline what="刪除" /><button class="btn danger block" disabled={busy || !online} onClick={del}>刪除會員</button></>}
      </main>
    </>
  );
}

export function Family({ id }) {
  const { data, online } = useStore();
  const [edit, setEdit] = useState(false);
  const [busy, run] = useAction();
  const f = data.家庭.get(id);
  if (!f) return <Gone title="家庭" />;
  const l = membersOf(data, id).sort((a, b) => byName(a.姓名, b.姓名));
  const used = [...data.報名.values()].some(r => r.家庭ID === id);
  const del = () => run(async () => {
    if (!await ask({ title: `刪除「${f.家庭名稱}」？`, body: '刪除後無法復原。', ok: '刪除', danger: true })) return;
    await call('deleteFamily', { 家庭ID: id, 更新時間: f.更新時間 });
    replace('/members'); await drop('家庭', id); toast('已刪除', 'ok');
  });
  return (
    <>
      <Header title={f.家庭名稱} backTo="/members" right={<button class="hdr-act" onClick={() => setEdit(true)}>修改</button>} />
      <main class="page">
        {l.length > 0 && <button class="btn primary block" onClick={() => enrollFor(data, 'family=' + encodeURIComponent(id))}>為全家報名</button>}
        {f.備註 && <p class="note">{f.備註}</p>}
        <ul class="list">
          <li><div class="row head plain"><b>成員 {l.length} 人</b></div></li>
          {l.map(m => <li><a class="row" href={`#/member/${m.個人ID}`}><span class="grow"><b>{m.姓名}</b><small>{m.國曆生日 && `國曆 ${m.國曆生日}`}</small></span><Pending x={m} /></a></li>)}
        </ul>
        <a class="btn block" href={`#/member-new?family=${id}`}>＋ 新增成員</a>
        {!l.length && !used && !f._pending && <><NeedOnline what="刪除" /><button class="btn danger block" disabled={busy || !online} onClick={del}>刪除家庭</button></>}
      </main>
      {edit && <FamilyModal fam={f} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}
    </>
  );
}
export const Gone = ({ title }) => <><Header title={title} backTo="/members" /><main class="page"><Empty>找不到這筆資料，可能已被刪除。</Empty></main></>;
