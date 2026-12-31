import { useEffect, useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { call, errText } from '../api.js';
import { keepNames } from '../names.js';
import { Header, Spinner, Modal, Field, NeedOnline, useAction } from '../components.jsx';

const on = u => u.啟用 === true || /^(true|是)$/i.test(String(u.啟用));
export function Users() {
  const { user, online } = useStore();
  const [l, setL] = useState(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(null);
  const [busy, run] = useAction();
  const load = () => call('admin.list', { 分頁: '使用者' }).then(x => { setL(x); keepNames(x); setErr(''); }, e => setErr(errText(e)));
  useEffect(() => { if (online) load(); }, [online]);
  const me = u => u.Email.toLowerCase() === user.Email.toLowerCase();
  const toggle = u => run(async () => {
    if (!await ask({ title: on(u) ? `停用 ${u.姓名 || u.Email}？` : `重新啟用 ${u.姓名 || u.Email}？`, body: on(u) ? '停用後立刻不能使用。' : '', ok: on(u) ? '停用' : '啟用', danger: on(u) })) return;
    await call('admin.save', { 分頁: '使用者', 資料列: [{ Email: u.Email, 姓名: u.姓名, 角色: u.角色, 啟用: !on(u) }] }); await load(); toast('已儲存', 'ok');
  });
  const revoke = u => run(async () => {
    if (!await ask({ title: `要求 ${u.姓名 || u.Email} 重新登入？`, body: '手機遺失時使用。這個帳號在所有手機上都要重新登入。' + (me(u) ? '\n這是你自己的帳號，這支手機也會登出。' : ''), ok: '要求重新登入', danger: true })) return;
    await call('admin.revokeUser', { Email: u.Email }); toast('已要求重新登入', 'ok');
  });
  return (
    <>
      <Header title="使用者" backTo="/more" />
      <main class="page">
        <NeedOnline what="使用者名單" />
        <button class="btn primary block" disabled={!online} onClick={() => setEdit({})}>＋ 新增使用者</button>
        {err && <p class="note alert">{err}</p>}
        {online && !l && !err && <Spinner />}
        {l?.map(u => <section class="card" key={u.Email}><div class="sec" style="margin:0"><span class="grow">{u.姓名 || '（沒有姓名）'}{me(u) && '（你）'}</span><span class={'pill ' + (on(u) ? 'done' : '')}>{on(u) ? '使用中' : '已停用'}</span></div><small>{u.Email}・{u.角色}</small>
          <div class="pair"><button class="btn" disabled={busy || !online} onClick={() => setEdit(u)}>改姓名</button>{!me(u) && <button class={'btn' + (on(u) ? ' danger' : '')} disabled={busy || !online} onClick={() => toggle(u)}>{on(u) ? '停用' : '啟用'}</button>}</div>
          {on(u) && <button class="btn block" disabled={busy || !online} onClick={() => revoke(u)}>要求重新登入</button>}</section>)}
      </main>
      {edit && <Edit u={edit} all={l || []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}
function Edit({ u, all, onClose, onSaved }) {
  const [f, setF] = useState({ Email: u.Email || '', 姓名: u.姓名 || '' });
  const [busy, run] = useAction();
  const save = () => run(async () => {
    const e = f.Email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return toast('請填正確的 Google 帳號（電子郵件）', 'err');
    if (!f.姓名.trim()) return toast('請填姓名', 'err');
    if (!u.Email && all.some(x => x.Email.toLowerCase() === e)) return toast('這個帳號已經在名單上', 'err');
    await call('admin.save', { 分頁: '使用者', 資料列: [{ Email: e, 姓名: f.姓名.trim(), 角色: u.角色 || '管理員', 啟用: u.Email ? on(u) : true }] });
    toast('已儲存', 'ok'); onSaved();
  });
  return (
    <Modal title={u.Email ? '改姓名' : '新增使用者'} onClose={onClose} foot={<button class="btn primary block" disabled={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>}>
      <Field label="Google 帳號（電子郵件）" need><input type="email" autocapitalize="off" autocomplete="off" disabled={!!u.Email} value={f.Email} onInput={e => setF({ ...f, Email: e.target.value })} /></Field>
      <Field label="姓名" need><input value={f.姓名} onInput={e => setF({ ...f, 姓名: e.target.value })} /></Field>
      {!u.Email && <p class="note">新增的人是管理員，可以看到全部信眾資料並收款。</p>}
    </Modal>
  );
}
