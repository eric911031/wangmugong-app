// 名冊預覽：用 PDF.js 在手機上直接畫出 PDF。很多手機瀏覽器不能在頁面裡嵌入 PDF，所以不用內建檢視器。
// 檔案不會離開這支手機。PDF.js 較大，第一次預覽時才下載。
import { useEffect, useRef, useState } from 'preact/hooks';
import { Spinner } from './components.jsx';

const MAX = 12e6; // 一頁畫布的像素上限，避免手機記憶體不足
const ZOOMS = [1, 1.5, 2, 3];
let lib;
const load = () => lib ||= Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  .then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m; }).catch(e => { lib = null; throw e; });

export function PdfView({ file }) {
  const box = useRef(), pos = useRef(null);
  const [pages, setPages] = useState(null);
  const [bad, setBad] = useState(false);
  const [z, setZ] = useState(0);
  const [wide, setWide] = useState(0);
  const [at, setAt] = useState(1);
  useEffect(() => {
    let task, live = true;
    (async () => {
      const [m, data] = await Promise.all([load(), file.arrayBuffer()]);
      if (!live) return;
      // 圖片用 PDF.js 自己的解碼：Safari 26 走瀏覽器解碼時，JPEG 會變成空白
      task = m.getDocument({ data, isImageDecoderSupported: false, isOffscreenCanvasSupported: false });
      const pdf = await task.promise, l = [];
      for (let i = 1; i <= pdf.numPages; i++) l.push(await pdf.getPage(i));
      if (live) setPages(l);
    })().catch(e => { if (live) { console.warn('名冊預覽失敗', e); setBad(true); } });
    return () => { live = false; task?.destroy(); };
  }, [file]);
  useEffect(() => {
    const el = box.current, f = () => setWide(Math.min(el.clientWidth - 16, 900)), o = new ResizeObserver(f);
    f(); o.observe(el);
    return () => o.disconnect();
  }, []);
  // 放大縮小後，畫面中央維持在同一個位置
  useEffect(() => {
    const el = box.current, p = pos.current;
    if (p) { el.scrollTop = p.y * el.scrollHeight - el.clientHeight / 2; el.scrollLeft = p.x * el.scrollWidth - el.clientWidth / 2; pos.current = null; }
  }, [z]);
  const zoom = d => { const el = box.current; pos.current = { x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight }; setZ(z + d); };
  const onScroll = () => { const el = box.current, mid = el.scrollTop + el.clientHeight / 2; setAt(Math.max(1, [...el.querySelectorAll('.pv-page')].filter(x => x.offsetTop <= mid).length)); };
  return (
    <>
      <div class="pv-body" ref={box} tabIndex={0} onScroll={onScroll}>
        {bad ? <p class="note warn">這支手機無法在這裡預覽。請用下面的按鈕打開名冊。</p>
          : !pages ? <Spinner label="開啟名冊中…" />
          : <div class="pv-pages">{pages.map((p, i) => <Page key={i} page={p} n={i + 1} width={wide * ZOOMS[z]} root={box} />)}</div>}
      </div>
      {pages && <div class="pv-tools"><button class="btn small" disabled={!z} onClick={() => zoom(-1)}>縮小</button><span aria-live="polite">第 {at}／{pages.length} 頁</span><button class="btn small" disabled={z === ZOOMS.length - 1} onClick={() => zoom(1)}>放大</button></div>}
    </>
  );
}

// 靠近畫面的頁才畫，離開就釋放
function Page({ page, n, width, root }) {
  const el = useRef(), [near, setNear] = useState(false);
  const v = page.getViewport({ scale: 1 });
  useEffect(() => {
    const o = new IntersectionObserver(x => setNear(x.at(-1).isIntersecting), { root: root.current, rootMargin: '60% 0px' });
    o.observe(el.current);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    if (!near || width <= 0) return;
    const c = document.createElement('canvas'), css = width / v.width;
    const vp = page.getViewport({ scale: Math.min(css * Math.max(devicePixelRatio || 1, 1.5), Math.sqrt(MAX / (v.width * v.height))) });
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const task = page.render({ canvas: c, viewport: vp });
    let live = true;
    // 畫好才換上，放大時先看到舊的，不會閃白
    task.promise.then(() => { if (live) { free(el.current); el.current.replaceChildren(c); } }, () => {});
    return () => { live = false; task.cancel(); };
  }, [near, width]);
  useEffect(() => { if (!near) free(el.current); }, [near]);
  return <div class="pv-page" ref={el} role="img" aria-label={`名冊第 ${n} 頁`} style={{ width: width + 'px', height: width * v.height / v.width + 'px' }} />;
}
const free = e => { const c = e?.firstChild; if (c) { c.width = c.height = 0; c.remove(); } };
