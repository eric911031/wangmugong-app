// 把截圖縮小後印在記錄裡（GitHub 的附件伺服器在測試端下載不到）。畫面只有虛構資料。
import fs from 'node:fs';
import sharp from 'sharp';
const dir = process.argv[2];
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
  if (f.endsWith('.png')) {
    const b = (await sharp(dir + '/' + f).resize({ width: 300 }).jpeg({ quality: 55 }).toBuffer()).toString('base64');
    for (let i = 0; i < b.length; i += 6000) console.log(`@@IMG ${f} ${b.slice(i, i + 6000)}`);
  } else if (f.endsWith('.xml')) {
    const s = fs.readFileSync(dir + '/' + f, 'utf8'), l = [...new Set([...s.matchAll(/ (?:label|name|text|content-desc)="([^"]{1,60})"/g)].map(m => m[1]))];
    console.log(`@@TXT ${f} ${l.slice(0, 90).join(' ¦ ')}`);
  }
}
