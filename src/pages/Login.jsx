import app from '../../app.config.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { auth, renderGoogleButton, redirectLogin, redirectError } from '../auth.js';
import { config, DEV_TOOLS, STAGE } from '../config.js';
import { ask } from '../store.js';

export function Login({ onLogin, expired, error }) {
  const btn = useRef();
  const [err, setErr] = useState(redirectError);
  const demo = DEV_TOOLS && config.mock;
  useEffect(() => {
    if (!config.clientId || !btn.current) return;
    renderGoogleButton(btn.current, cred => { auth.setGoogle(cred); onLogin(); }).catch(e => setErr(e.message));
  }, []);
  async function resetCfg() {
    if (!await ask({ title: '恢復預設設定？', body: '這支手機上改過的後端網址和用戶端 ID 會清掉。' })) return;
    config.reset(); location.reload();
  }
  return (
    <main class="login">
      <img src="icon-192.png" width="96" height="96" alt="" />
      <h1>{app.name}</h1>
      {expired && <p class="note warn">請重新登入。待上傳的資料都還在，登入後會自動上傳。</p>}
      {demo && <>
        <p class="note">示範版：裡面的人名和資料都是虛構的，請不要輸入真的信眾資料。</p>
        <button class="btn primary block" onClick={() => { auth.setMock('demo@example.com'); onLogin(); }}>進入示範版</button>
      </>}
      {!demo && STAGE && <p class="note">{STAGE}：資料只存在測試用的試算表，不會動到正式資料。</p>}
      {demo ? null : config.clientId ? <>
        <p>請用登記過的 Google 帳號登入</p>
        <div ref={btn} class="gbtn" />
        <button class="btn block" onClick={redirectLogin}>上面的按鈕沒反應，換一種方式登入</button>
      </> : <p class="note warn">還沒設定 Google 登入。</p>}
      {(err || error) && <p class="note alert" role="alert">{error || err}</p>}
      {config.overridden && <button class="btn block" onClick={resetCfg}>恢復預設設定</button>}
    </main>
  );
}
