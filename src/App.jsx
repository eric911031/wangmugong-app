import { useEffect, useState } from 'preact/hooks';
import { useStore, setState, getState } from './store.js';
import { useRoute, replace } from './router.js';
import { auth } from './auth.js';
import { kv } from './db.js';
import { call, errText } from './api.js';
import { switchUser, checkBackend, lockOut } from './session.js';
import { flush, refresh } from './queue.js';
import { loadCache, sync } from './data.js';
import { Toast, TabBar, Spinner, Dialog } from './components.jsx';
import { Login } from './pages/Login.jsx';
import { Members, Member, Family } from './pages/Members.jsx';
import { MemberForm } from './pages/MemberForm.jsx';
import { Reg, Session } from './pages/Reg.jsx';
import { Enroll } from './pages/Enroll.jsx';
import { RegDetail } from './pages/RegDetail.jsx';
import { Pay, PayFamily } from './pages/Pay.jsx';
import { More, Help, Changelog, Settings } from './pages/More.jsx';
import { Sessions, SessionEdit } from './pages/Sessions.jsx';
import { Rosters } from './pages/Rosters.jsx';
import { Users } from './pages/Users.jsx';
import { Queue } from './pages/Queue.jsx';

let started = false;
function startAuto() {
  if (started) return;
  started = true;
  const ok = () => getState().user && !getState().needLogin;
  // 先補送再更新，避免把剛送出的那筆當成不存在
  const kick = async () => { if (!ok()) return; await flush().catch(() => {}); if (ok()) await sync(); };
  addEventListener('online', () => { setState({ online: true }); kick(); });
  addEventListener('offline', () => setState({ online: false }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });
  setInterval(() => { if (ok() && getState().pending) flush().catch(() => {}); }, 60e3);
  setInterval(() => { if (document.visibilityState === 'visible') kick(); }, 180e3);
}

export function App() {
  const route = useRoute();
  const { user, data, needLogin, loadErr, denied } = useStore();
  const [boot, setBoot] = useState('loading'); // loading | login | ready | error
  const [err, setErr] = useState('');

  async function start() {
    setBoot('loading'); setErr('');
    await checkBackend();
    if (!auth.usable()) { setBoot('login'); return; }
    // 有快取先顯示畫面，背景再向後端確認身分與更新資料
    const cached = await kv.get('me').catch(() => null);
    if (cached && !needLogin && (!auth.current()?.email || auth.current().kind === 'mock' || auth.current().email.toLowerCase() === cached.Email.toLowerCase())) {
      await enter(cached);
      verify(cached).catch(fail);
      return;
    }
    try { await verify(null); } catch (e) { fail(e, true); }
  }
  async function verify(cached) {
    const me = await call('me');
    if (me.sessionToken) auth.setSession(me.sessionToken, me.sessionExp);
    if (!cached || me.Email !== cached.Email) await enter(me); else setState({ user: me });
  }
  async function enter(me) {
    await switchUser(me);
    setState({ user: me, needLogin: false });
    await loadCache();
    await refresh();
    setBoot('ready');
    startAuto();
    flush().catch(() => {}).then(() => sync());
  }
  function fail(e, blocking) {
    if (e.denied) return; // 由下面的 denied 處理
    if (e.code === 'UNAUTHENTICATED') {
      auth.logout();
      setState({ user: null });
      kv.del('me').catch(() => {});
      setErr('');
      setBoot('login');
    } else if (blocking) { setErr(errText(e)); setBoot('error'); }
  }
  useEffect(() => { start(); }, []);
  // 開啟時、更新時或送出時發現帳號被停用
  useEffect(() => {
    if (!denied) return;
    lockOut().finally(() => { setState({ denied: false }); setErr('這個帳號沒有使用權限，請聯絡管理員。還沒上傳的資料會留在這支手機。'); setBoot('login'); });
  }, [denied]);

  const end = <><Dialog /><Toast /></>;
  if (boot === 'loading') return <div class="boot"><Spinner label="開啟中…" /></div>;
  if (boot === 'login' || needLogin || !user && boot === 'ready') return <><Login expired={needLogin} error={err} onLogin={() => { start(); }} />{end}</>;
  if (boot === 'error') return <div class="boot"><p>{err}</p><button class="btn primary" onClick={start}>再試一次</button></div>;

  const [p0, a, b] = route.parts;
  const P = {
    members: Members, member: Member, family: Family, 'member-new': MemberForm, 'member-edit': MemberForm, reg: Reg, session: Session, enroll: Enroll, r: RegDetail,
    pay: Pay, payfam: PayFamily, more: More, help: Help, changelog: Changelog, settings: Settings, sessions: Sessions, 'session-edit': SessionEdit, rosters: Rosters, users: Users, queue: Queue
  }[p0];
  if (!P) { setTimeout(() => replace('/members')); return null; }
  const free = ['more', 'help', 'changelog', 'settings', 'queue'].includes(p0);
  return (
    <div class="app">
      {data || free ? <P key={route.path} id={a} sub={b} query={route.query} />
        : <div class="boot">{loadErr ? <><p>{loadErr}</p><button class="btn primary" onClick={() => sync()}>再試一次</button></> : !navigator.onLine ? <p>第一次使用要先連上網路下載資料。</p> : <Spinner label="下載資料中…" />}</div>}
      <TabBar p0={p0} />
      {end}
    </div>
  );
}
