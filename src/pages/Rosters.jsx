import { useEffect, useState } from 'preact/hooks';
import { useStore, toast } from '../store.js';
import { call, errText } from '../api.js';
import { sortSessions, sessionOf } from '../data.js';
import { isBuyun, items, rocTime } from '../rules.js';
import { Header, Spinner, NeedOnline, Modal, useAction, useSess, isIos, isStandalone } from '../components.jsx';

export function Rosters() {
  const { data, online } = useStore();
  const all = sortSessions(data.場次);
  const [sid, setSid] = useSess('rosters', '');
  const s = sessionOf(data, sid) || all[0];
  const [l, setL] = useState(null);
  const [err, setErr] = useState('');
  const [skip, setSkip] = useState(null);
  const [file, setFile] = useState(null);
  const [doing, setDoing] = useState('');
  const [busy, run] = useAction();
  useEffect(() => {
    if (!s || !online) return;
    let live = true;
    setL(null); setErr(''); setSkip(null);
    call('listRosters', { 場次ID: s.場次ID }).then(x => live && setL(x), e => live && setErr(errText(e)));
    return () => { live = false; };
  }, [s?.場次ID, online]);
  if (!s) return <><Header title="名冊" backTo="/more" /><main class="page"><p>還沒有場次。</p></main></>;
  const kinds = isBuyun(s) ? [['BUYUN', '進錢補運名單']] : items(s).map(i => [i.項目代碼, i.項目名稱]);
  const make = code => run(async () => {
    setDoing(code || 'all');
    const r = await call('generateRoster', { 場次ID: s.場次ID, ...(code ? { 種類代碼: code } : {}) });
    setSkip(r.略過); setL(o => [...(o || []).filter(x => !r.名冊.some(y => y.種類代碼 ? y.種類代碼 === x.種類代碼 : y.名冊ID === x.名冊ID)), ...r.名冊]);
    toast('名冊已產生', 'ok');
  }).finally(() => setDoing(''));
  const get = x => run(async () => {
    setDoing(x.名冊ID);
    const r = await call('downloadRoster', { 名冊ID: x.名冊ID });
    setFile(new File([Uint8Array.from(atob(r.base64), c => c.charCodeAt(0))], r.檔名, { type: r.mime }));
  }).finally(() => setDoing(''));
  const find = ([c, n]) => l?.find(x => x.種類代碼 ? x.種類代碼 === c : String(x.檔名).includes(n));
  return (
    <>
      <Header title="名冊" backTo="/more" />
      <main class="page">
        <select aria-label="場次" value={s.場次ID} disabled={busy} onChange={e => setSid(e.target.value)}>{all.map(x => <option value={x.場次ID}>{x.場次名稱}</option>)}</select>
        <NeedOnline what="名冊" />
        <p class="muted">只列已繳費的人。</p>
        <button class="btn primary block" disabled={busy || !online} onClick={() => make()}>{doing === 'all' ? '產生中，請稍候…' : kinds.length > 1 ? '產生全部名冊' : '產生名冊'}</button>
        {skip && <p class="note">{skip.未繳費 || skip.缺收款時間 ? `沒有列入：未繳費 ${skip.未繳費 || 0} 筆${skip.缺收款時間 ? `、缺收款時間 ${skip.缺收款時間} 筆` : ''}` : '全部報名都已列入'}</p>}
        {err && <p class="note alert">{err}</p>}
        {online && !l && !err && <Spinner />}
        {l && kinds.map(k => { const x = find(k); return <section class="card" key={k[0]}><h2>{k[1]}</h2>
          {x ? <p>{x.人數} 人<br /><small>{rocTime(x.產生時間)} 產生</small></p> : <p class="muted">還沒產生</p>}
          <div class="pair">{x && <button class="btn primary" disabled={busy || !online} onClick={() => get(x)}>{doing === x.名冊ID ? '下載中…' : '下載'}</button>}{kinds.length > 1 && <button class="btn" disabled={busy || !online} onClick={() => make(k[0])}>{doing === k[0] ? '產生中…' : x ? '重新產生' : '產生'}</button>}</div></section>; })}
      </main>
      {file && <FileModal file={file} onClose={() => setFile(null)} />}
    </>
  );
}
// iPhone 主畫面 App 不能直接下載：檔案準備好後，由使用者按一下才開分享選單
function FileModal({ file, onClose }) {
  const [url] = useState(() => URL.createObjectURL(file));
  useEffect(() => () => URL.revokeObjectURL(url), []);
  const can = navigator.canShare?.({ files: [file] });
  // iPhone 主畫面 App 按下載只會打開預覽，要存檔得走分享
  const label = can && isIos() && isStandalone() ? '打開來看' : '存到這支手機';
  return (
    <Modal title="名冊已準備好" onClose={onClose}>
      <p><b>{file.name}</b></p>
      {can && <button class="btn primary block" onClick={() => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') toast(`無法開啟分享，請改用「${label}」`, 'err'); })}>列印、傳送或儲存</button>}
      <a class={'btn block' + (can ? '' : ' primary')} href={url} download={file.name}>{label}</a>
      <p class="note warn">名冊有信眾姓名，請只傳給廟方人員。</p>
    </Modal>
  );
}
