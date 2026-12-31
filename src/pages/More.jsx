import app from '../../app.config.js';
import { useState } from 'preact/hooks';
import { useStore, ask, toast } from '../store.js';
import { go } from '../router.js';
import { config, VERSION, STAGE, DEV_TOOLS, validApiUrl, validClientId } from '../config.js';
import { LOG } from '../changelog.js';
import { flush } from '../queue.js';
import { sync } from '../data.js';
import { logout, myPending } from '../session.js';
import { mapUrl, rocTime, stamp } from '../rules.js';
import { Header, Field, useAction } from '../components.jsx';

const LINKS = [['/rosters', '名冊'], ['/sessions', '場次與價格'], ['/users', '使用者']];
export function More() {
  const { user, data, dataAt, pending, loading, online } = useStore();
  const [busy, run] = useAction();
  const addr = data?.宮址;
  const mapLink = /^https:\/\//.test(addr?.Google地圖 || '') ? addr.Google地圖 : mapUrl(addr?.地址 || addr?.名稱 || '南寮王母宮');
  const out = () => run(async () => {
    const n = (await myPending()).length;
    if (!n) { if (await ask({ title: '登出？', body: '會清除手機上的信眾資料。你在其他手機的登入也會一起登出。', ok: '登出' })) { await logout(); go('/'); } return; }
    const c = await ask({ title: `還有 ${n} 筆沒有上傳`, body: online ? '登出前要怎麼處理？' : '目前沒有網路，連上網路後才能上傳。', options: [...(online ? [{ label: '先上傳再登出', value: 'up' }] : []), { label: `放棄這 ${n} 筆並登出`, value: 'drop', danger: true }] });
    if (c === 'up') {
      await flush({ retryFailed: true });
      const left = (await myPending()).length;
      if (left) { toast(`還有 ${left} 筆沒有上傳成功，所以沒有登出`, 'err', 5000); return go('/queue'); }
      await logout(); go('/');
    } else if (c === 'drop' && await ask({ title: '確定放棄？', body: `${n} 筆資料會從手機刪除，無法復原。`, ok: '放棄並登出', danger: true })) { await logout({ discard: true }); go('/'); }
  });
  async function reset() {
    if (!await ask({ title: '重設示範資料？', body: '你在示範版輸入的內容會清掉。', ok: '重設' })) return;
    (await import('../mock.js')).resetDemo(); await sync({ full: true }); toast('已重設', 'ok');
  }
  return (
    <>
      <Header title="更多" />
      <main class="page">
        <ul class="list">
          {LINKS.map(([p, t]) => <li><a class="row" href={'#' + p}><b class="grow">{t}</b></a></li>)}
          <li><a class="row" href="#/queue"><b class="grow">待上傳</b><small>{pending} 筆</small></a></li>
        </ul>
        <ul class="list">
          <li><button class="row plain" disabled={loading || !online} onClick={() => sync({ full: true })}><b class="grow">{loading ? '更新中…' : '更新資料'}</b><small>{dataAt ? rocTime(stamp(dataAt)) : '還沒下載'}</small></button></li>
          <li><a class="row" target="_blank" rel="noopener noreferrer" href={mapLink}><b class="grow">宮址地圖</b></a></li>
          <li><a class="row" href="#/help"><b class="grow">加到手機主畫面</b></a></li>
          <li><a class="row" href="#/changelog"><b class="grow">更新日誌</b><small>版本 {VERSION}</small></a></li>
        </ul>
        <section class="card"><p><b>{user.姓名 || user.Email}</b><br /><small>{user.Email}・{user.角色}</small></p><button class="btn danger block" disabled={busy} onClick={out}>{busy ? '處理中…' : '登出'}</button></section>
        {DEV_TOOLS && config.mock && <button class="btn block" onClick={reset}>重設示範資料</button>}
        <p class="center"><small>版本 {VERSION}{config.mock ? '（示範版）' : STAGE && `（${STAGE}）`}　<a href="#/settings">設定</a></small></p>
      </main>
    </>
  );
}

export function Help() {
  return (
    <>
      <Header title="加到主畫面" backTo="/more" />
      <main class="page">
        <section class="card"><h2>iPhone</h2><ol><li>用 Safari 打開這個網址。</li><li>按「分享」（方框加向上箭頭）。</li><li>按「加入主畫面」，再按「加入」。</li><li>以後從主畫面的「{app.shortName}」打開。</li></ol></section>
        <section class="card"><h2>Android</h2><ol><li>用 Chrome 打開這個網址。</li><li>按右上角「⋮」。</li><li>按「安裝應用程式」或「加到主畫面」。</li></ol></section>
      </main>
    </>
  );
}

export function Changelog() {
  return (
    <>
      <Header title="更新日誌" backTo="/more" />
      <main class="page">
        {LOG.map((x, i) => <section class="card" key={x.v}><h2>版本 {x.v}{i === 0 && <> <span class="pill done">目前版本</span></>}</h2><small>{x.d}</small><ul class="log">{x.t.map(t => <li>{t}</li>)}</ul></section>)}
      </main>
    </>
  );
}

export function Settings() {
  const [f, setF] = useState({ apiUrl: config.overridden ? config.apiUrl : '', clientId: config.overridden ? config.clientId : '' });
  const api = f.apiUrl.trim(), cid = f.clientId.trim(), badA = api && !validApiUrl(api), badC = cid && !validClientId(cid);
  async function save() {
    if (badA || badC) return;
    if (!await ask({ title: '更換設定？', body: '會清掉手機上已下載的資料並重新登入。待上傳的資料會留著，不會自動送到新的後端。', ok: '更換', danger: true })) return;
    config.set('apiUrl', api); config.set('clientId', cid);
    if (DEV_TOOLS) config.set('mock', '');
    location.hash = '#/'; location.reload(); // 開啟時由 checkBackend 清快取與登入
  }
  return (
    <>
      <Header title="設定" backTo="/more" />
      <main class="page">
        <p class="note warn">一般不需要改。留白就是用預設值。</p>
        <Field label="後端網址" err={badA && '要是 https://script.google.com/macros/s/…/exec'}><input value={f.apiUrl} autocapitalize="off" autocomplete="off" onInput={e => setF({ ...f, apiUrl: e.target.value })} /></Field>
        <Field label="Google 用戶端 ID" err={badC && '結尾要是 .apps.googleusercontent.com'}><input value={f.clientId} autocapitalize="off" autocomplete="off" onInput={e => setF({ ...f, clientId: e.target.value })} /></Field>
        <button class="btn primary block" disabled={!!(badA || badC)} onClick={save}>儲存</button>
      </main>
    </>
  );
}
