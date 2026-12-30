"""罕用字字庫：把花園明朝的字轉成 96px 單色 PNG，存成一個可以隨機讀取的檔案。
用法：python3 -I build.py <HanaMinA.ttf> <HanaMinB.ttf> <輸出.bin>   （需要 fonttools、pillow）
格式：'WMGLYPH1'(8) + 字數 N(uint32 BE) + 0(uint32) + 偏移量 (N+1)*uint32 BE（檔案開頭起算）+ PNG 資料。
第 i 個字依 RANGES 順序排列；前後偏移相同代表沒有這個字。RANGES 必須和 RosterGlyphs.gs 相同。"""
import io, os, struct, sys, hashlib
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
RANGES = [(0x3400, 0x4DBF), (0xF900, 0xFAFF), (0x20000, 0x2EBEF), (0x2F800, 0x2FA1F)]
PX, UP, BOLD = 96, 4, 2   # 先畫 4 倍大、每邊加粗 0.5px 再縮小，筆畫粗細才接近名冊的正文字型
FONTS = []

def init(paths):
    FONTS.extend((TTFont(p, lazy=True).getBestCmap(), ImageFont.truetype(p, PX * UP)) for p in paths)

def draw(cp):
    for cm, f in FONTS:
        if cp not in cm: continue
        im = Image.new('L', (PX * UP, PX * UP), 255)
        ImageDraw.Draw(im).text((0, round(PX * UP * .88)), chr(cp), font=f, fill=0, anchor='ls', stroke_width=BOLD, stroke_fill=0)
        if im.getextrema() == (255, 255): continue
        im = im.resize((PX, PX), Image.BOX).point(lambda v: 0 if v < 128 else 255, '1')
        o = io.BytesIO(); im.save(o, 'PNG', optimize=True)
        return o.getvalue()
    return b''

if __name__ == '__main__':
    from multiprocessing import Pool
    cps = [cp for a, b in RANGES for cp in range(a, b + 1)]
    with Pool(max(1, os.cpu_count() - 1), init, (sys.argv[1:3],)) as pool:
        pngs = pool.map(draw, cps, 500)
    n = len(cps); offs = [16 + 4 * (n + 1)]
    for x in pngs: offs.append(offs[-1] + len(x))
    out = b'WMGLYPH1' + struct.pack('>II', n, 0) + struct.pack('>%dI' % (n + 1), *offs) + b''.join(pngs)
    open(sys.argv[3], 'wb').write(out)
    print(n, sum(map(bool, pngs)), len(out), hashlib.sha256(out).hexdigest())
