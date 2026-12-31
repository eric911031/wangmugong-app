// 只有示範版會用到：把名冊排版（HTML）畫成 A4 PDF，全程在手機上完成。正式版由後端轉檔。
// 做法：先讓瀏覽器排版，再照每個格子和文字的位置畫到畫布，一頁一張圖放進 PDF。
const PT = 96 / 72, W = 595.28, H = 841.89, SCALE = 2.2;

export async function htmlToPdf(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), css = doc.querySelector('style').textContent;
  const margin = +(css.match(/@page\{[^}]*margin:([\d.]+)pt/)?.[1] || 0);
  const host = document.createElement('div');
  host.style.cssText = `all:initial;position:absolute;left:-10000px;top:0;width:${(W - margin * 2) * PT}px;-webkit-text-size-adjust:none;text-size-adjust:none`;
  const root = host.attachShadow({ mode: 'open' }), st = document.createElement('style'), body = document.createElement('div');
  st.textContent = css.replace(/@page\{[^}]*\}/, '').replace('body{', '.body{');
  body.className = 'body'; body.lang = 'zh-Hant'; body.append(...doc.body.childNodes);
  root.append(st, body); document.body.append(host);
  try {
    await document.fonts?.ready;
    return toPdf([...body.querySelectorAll('.page')].map(p => draw(p, margin * PT)));
  } finally { host.remove(); }
}

function draw(page, m) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), o = page.getBoundingClientRect();
  c.width = Math.round(W * PT * SCALE); c.height = Math.round(H * PT * SCALE);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(SCALE, 0, 0, SCALE, (m - o.left) * SCALE, (m - o.top) * SCALE);
  const els = [page, ...page.querySelectorAll('*')].map(e => [e, getComputedStyle(e), e.getBoundingClientRect()]);
  for (const [, s, r] of els) if (!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)) { g.fillStyle = s.backgroundColor; g.fillRect(r.left, r.top, r.width, r.height); }
  for (const [, s, r] of els) for (const [side, x, y, w, h] of [['Top', r.left, r.top, r.width, 0], ['Bottom', r.left, r.bottom, r.width, 0], ['Left', r.left, r.top, 0, r.height], ['Right', r.right, r.top, 0, r.height]]) {
    const b = parseFloat(s[`border${side}Width`]);
    if (!b || s[`border${side}Style`] !== 'solid') continue;
    g.fillStyle = s[`border${side}Color`]; g.fillRect(x - b / 2, y - b / 2, w + b, h + b);
  }
  const range = document.createRange();
  g.textBaseline = 'alphabetic';
  for (const [e, s] of els) for (const n of e.childNodes) {
    if (n.nodeType !== 3 || !n.data.trim()) continue;
    g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; g.fillStyle = s.color;
    const up = g.measureText('國').fontBoundingBoxAscent, size = parseFloat(s.fontSize);
    let i = 0;
    for (const ch of n.data.match(/\P{Mark}[\p{Mark}\u200d]*|[\s\S]/gu)) {
      range.setStart(n, i); range.setEnd(n, i += ch.length);
      const r = range.getClientRects()[0];
      if (r && ch.trim()) g.fillText(ch, r.left, r.top + (up || size * .88));
    }
  }
  const bin = atob(c.toDataURL('image/jpeg', .9).split(',')[1]), out = { w: c.width, h: c.height, jpg: Uint8Array.from(bin, x => x.charCodeAt(0)) };
  c.width = c.height = 0; // 馬上釋放記憶體
  return out;
}

function toPdf(pages) {
  const enc = new TextEncoder(), parts = [], at = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, ...x) => { at[n] = len; put(`${n} 0 obj\n`); x.forEach(put); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  pages.forEach((p, i) => {
    const n = 3 + i * 3, s = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    obj(n + 1, `<</Length ${s.length}>>stream\n${s}\nendstream`);
    obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpg.length}>>stream\n`, p.jpg, '\nendstream');
  });
  const x = len;
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  let s = '';
  for (const b of parts) for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
