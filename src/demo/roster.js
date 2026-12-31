// 只有示範版會用到。內容和後端的名冊排版程式 Roster.gs 相同，讓示範版的名冊和正式版一樣；後端改版面時要一起換。
/**
 * Roster.gs：名冊排版（W4）。
 * 全部是純函式：不讀試算表、不碰雲端硬碟、不寫紀錄。讀資料、鎖定、轉 PDF、存檔由後端負責。
 *
 * 主函式  rosterBuild_(場次, 種類代碼, 報名列, 會員姓名對應, 罕用字圖?) → {檔名, html, 人數}
 * 輔助    rosterKinds_(場次, 報名列) → 這個場次要產生的種類代碼[]
 *         rosterSkipped_(報名列) → {未繳費, 缺收款時間}
 *         rosterRareChars_(報名列, 會員姓名對應) → 名冊會用到的罕用字[]，交給 RosterGlyphs.gs 取圖
 *
 * 罕用字圖是 {字: 'data:image/png;base64,…'}。Google 轉檔的字型缺很多罕用字，會印成方框，所以改畫成圖。
 * 沒有傳，或沒有那個字的圖時，照原樣輸出文字。
 *
 * 資料有問題時整份停止，丟出 code 為 INVALID_STATE 的錯誤；訊息只含報名ID，不含姓名。
 */

var ROSTER_BUYUN = 'BUYUN';
var ROSTER_FONT = '"Noto Serif CJK TC","Noto Serif TC","Microsoft JhengHei",serif';
var ROSTER_LAMP_ROWS = 33;      // 燈種：每頁 3 組 × 33 列
var ROSTER_DOU_ROWS = 10;       // 燈斗：每頁左右各 10 組
var ROSTER_DOU_SIGNS = 4;       // 每組最多 4 位斗簽
var ROSTER_BUYUN_UNITS = 30;    // 補運：每欄 30 格，每格 24pt
var ROSTER_BUYUN_WIDTH = 132;   // 補運姓名欄可用寬度（pt）

function rosterBuild_(場次, 種類代碼, 報名列, 會員姓名對應, 罕用字圖) {
  var glyphs = 罕用字圖 || {};
  var session = 場次 || {};
  var year = Number(session['年度']);
  if (Math.floor(year) !== year || year < 1 || year > 999) rosterFail_('場次的年度不正確，無法產生名冊。');
  var sessionName = rosterText_(session['場次名稱']);
  if (!sessionName) rosterFail_('場次沒有名稱，無法產生名冊。');
  var type = rosterText_(session['活動類型']);
  var kind = rosterText_(種類代碼);

  if (type === '進錢補運') {
    if (kind !== ROSTER_BUYUN) rosterFail_('進錢補運沒有這種名冊：' + kind);
    var people = rosterEntries_(session, null, 報名列);
    return {
      '檔名': rosterFileName_(sessionName + '_名單'),
      html: rosterBuyunHtml_(sessionName + '名單', people, glyphs),
      '人數': people.length
    };
  }
  if (type !== '祈福燈' && type !== '燈斗') rosterFail_('不支援的活動類型：' + type);

  var item = (session['項目'] || []).filter(function (x) { return rosterText_(x['項目代碼']) === kind; })[0];
  if (!kind || !item) rosterFail_('這個場次沒有這種名冊：' + kind);
  var itemName = rosterText_(item['項目名稱']);
  if (!itemName) rosterFail_('項目沒有名稱：' + kind);

  var entries = rosterEntries_(session, kind, 報名列);
  if (type === '燈斗') rosterAddSigns_(entries, 會員姓名對應);
  return {
    '檔名': rosterFileName_(sessionName + '_' + itemName),
    html: type === '燈斗' ? rosterDouHtml_(year, itemName, entries, glyphs) : rosterLampHtml_(year, itemName, entries, glyphs),
    '人數': entries.length
  };
}

/** 啟用中的項目，加上已停用但仍有人報名的項目。 */
function rosterKinds_(場次, 報名列) {
  if (rosterText_(場次['活動類型']) === '進錢補運') return [ROSTER_BUYUN];
  var used = Object.create(null);
  (報名列 || []).forEach(function (r) { rosterList_(r['項目']).forEach(function (c) { used[c] = true; }); });
  return (場次['項目'] || []).filter(function (x) {
    return x['啟用'] === true || /^true$/i.test(rosterText_(x['啟用'])) || used[rosterText_(x['項目代碼'])];
  }).sort(function (a, b) { return Number(a['排序'] || 0) - Number(b['排序'] || 0); })
    .map(function (x) { return rosterText_(x['項目代碼']); });
}

/** 沒有列入名冊的筆數。收款時間無法辨識的也算「缺收款時間」。 */
function rosterSkipped_(報名列) {
  var out = { '未繳費': 0, '缺收款時間': 0 };
  (報名列 || []).forEach(function (r) {
    if (!rosterText_(r['報名ID'])) return;
    if (rosterText_(r['繳費狀態']) !== '已繳費') out['未繳費']++;
    else if (rosterPaidAt_(r['收款時間']) === null) out['缺收款時間']++;
  });
  return out;
}

/* ---------------- 資料整理 ---------------- */

function rosterFail_(message) {
  var e = new Error(message);
  e.code = 'INVALID_STATE';
  e.isApiError = true; // 讓 Api.gs 的 errorOut_ 把訊息回給前端
  throw e;
}

function rosterText_(v) {
  return v === null || v === undefined ? '' : String(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
}

/** 陣列，或試算表裡以逗號分隔的文字。去除空白與重複。 */
function rosterList_(v) {
  var seen = Object.create(null);
  return (Array.isArray(v) ? v : rosterText_(v).split(/[,，、]/)).map(rosterText_).filter(function (x) {
    if (!x || seen[x]) return false;
    seen[x] = true;
    return true;
  });
}

/** 收款時間 → 毫秒。文字與試算表序號都當成台北時間。無法辨識回 null。 */
function rosterPaidAt_(v) {
  var TAIPEI = 8 * 3600000;
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.round((v - 25569) * 86400) * 1000 - TAIPEI : null;
  var m = rosterText_(v).match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  var n = m.slice(1).map(function (x) { return Number(x || 0); });
  var d = new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4], n[5]));
  if (d.getUTCFullYear() !== n[0] || d.getUTCMonth() !== n[1] - 1 || d.getUTCDate() !== n[2] ||
      d.getUTCHours() !== n[3] || d.getUTCMinutes() !== n[4] || d.getUTCSeconds() !== n[5]) return null;
  return d.getTime() - TAIPEI;
}

/** 已繳費且有收款時間者，依收款時間、報名ID 排序後編號。kind 為 null 時不看項目（補運）。 */
function rosterEntries_(session, kind, rows) {
  var sessionId = rosterText_(session['場次ID']);
  var known = Object.create(null), seen = Object.create(null), out = [];
  (session['項目'] || []).forEach(function (x) { known[rosterText_(x['項目代碼'])] = true; });
  (rows || []).forEach(function (r) {
    var id = rosterText_(r['報名ID']);
    if (!id) return;
    if (seen[id]) rosterFail_('報名ID 重複，已停止產生名冊：' + id);
    seen[id] = true;
    if (rosterText_(r['場次ID']) !== sessionId) rosterFail_('報名不屬於這個場次，已停止產生名冊：' + id);
    if (rosterText_(r['繳費狀態']) !== '已繳費') return;
    var paidAt = rosterPaidAt_(r['收款時間']);
    if (paidAt === null) return;
    var name = rosterText_(r['姓名']);
    if (!name) rosterFail_('已繳費的報名沒有姓名，已停止產生名冊：' + id);
    if (kind !== null) {
      var codes = rosterList_(r['項目']);
      if (!codes.length || codes.some(function (c) { return !known[c]; })) {
        rosterFail_('已繳費的報名項目空白，或不在這個場次，已停止產生名冊：' + id);
      }
      if (codes.indexOf(kind) < 0) return;
    }
    out.push({ id: id, memberId: rosterText_(r['個人ID']), name: name, paidAt: paidAt, signIds: rosterList_(r['斗簽']) });
  });
  out.sort(function (a, b) { return a.paidAt - b.paidAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  out.forEach(function (e, i) { e.number = i + 1; });
  return out;
}

/** 斗簽個人ID → 姓名。names 可以是物件 {個人ID: 姓名} 或 Map。 */
function rosterAddSigns_(entries, names) {
  var isMap = names && typeof names.get === 'function';
  entries.forEach(function (e) {
    if (e.memberId && e.signIds.indexOf(e.memberId) >= 0) rosterFail_('斗簽包含斗首本人，請修正後再產生名冊：' + e.id);
    e.signs = e.signIds.map(function (id) {
      var has = names && (isMap ? names.has(id) : Object.prototype.hasOwnProperty.call(names, id));
      var name = has ? rosterText_(isMap ? names.get(id) : names[id]) : '';
      if (!name) rosterFail_('斗簽找不到會員姓名，請修正後再產生名冊：' + e.id);
      return name;
    });
  });
}

function rosterFileName_(base) {
  var s = rosterText_(base).replace(/[\\\/:*?"<>|\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
  return (s || '名冊') + '.pdf';
}

/* ---------------- 共用排版 ---------------- */

function rosterEscape_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** 拆成字，組合符號與異體字選擇符跟著前一個字。 */
function rosterGlyphs_(text) {
  var out = [];
  Array.from(text).forEach(function (ch) {
    if (/[\p{Mark}\u200d]/u.test(ch) && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  });
  return out;
}

/** Google 轉檔字型不一定有的漢字：擴充 A 之後的各區與相容漢字。範圍和 RosterGlyphs.gs 的字庫相同。 */
function rosterIsRare_(glyph) {
  var c = glyph.codePointAt(0);
  return (c >= 0x3400 && c <= 0x4dbf) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x20000 && c <= 0x3ffff);
}

function rosterRareChars_(報名列, 會員姓名對應) {
  var seen = Object.create(null), names = 會員姓名對應;
  var isMap = names && typeof names.get === 'function';
  function add(text) {
    rosterGlyphs_(rosterText_(text)).forEach(function (g) {
      if (rosterIsRare_(g)) seen[String.fromCodePoint(g.codePointAt(0))] = true;
    });
  }
  (報名列 || []).forEach(function (r) {
    add(r['姓名']);
    rosterList_(r['斗簽']).forEach(function (id) {
      if (names && (isMap ? names.has(id) : Object.prototype.hasOwnProperty.call(names, id))) add(isMap ? names.get(id) : names[id]);
    });
  });
  return Object.keys(seen);
}

/** 姓名 → HTML。有圖的罕用字畫成和字級一樣大的圖，其餘是跳脫後的文字。 */
function rosterDraw_(text, size, glyphs) {
  return rosterGlyphs_(text).map(function (g) {
    var src = rosterIsRare_(g) && glyphs[String.fromCodePoint(g.codePointAt(0))];
    if (!src) return rosterEscape_(g);
    return '<img alt="' + rosterEscape_(g) + '" src="' + src + '" style="width:' + size + 'pt;height:' + size +
      'pt;vertical-align:' + -Math.round(size * 12) / 100 + 'pt">';
  }).join('');
}

/** 估計寬度，單位為字級。偏寬估計，因為轉檔程式不能實際量測。 */
function rosterWidth_(text) {
  return rosterGlyphs_(text).reduce(function (sum, ch) {
    if (!/^[\x20-\x7e]/.test(ch)) return sum + 1.05;
    return sum + (/[MW@%]/.test(ch) ? 1 : /[ilI.,' ]/.test(ch) ? 0.4 : 0.75);
  }, 0);
}

/** 斷行，每行不超過 width。 */
function rosterLines_(text, font, width) {
  var lines = [], line = '';
  rosterGlyphs_(text).forEach(function (g) {
    if (line && rosterWidth_(line + g) * font > width) { lines.push(line); line = ''; }
    line += g;
  });
  lines.push(line);
  return lines;
}

/** rosterFitStyle_ 實際採用的字級。 */
function rosterFitSize_(text, font, width, height) {
  var size = font;
  if (rosterWidth_(text) * size <= width) return size;
  while (size > 3 && rosterLines_(text, size, width).length * Math.ceil(size * 1.2) > height) size -= 0.5;
  return size;
}

/**
 * 固定高度的格子：先用 font；放不下就縮小並換行，直到總高不超過 height。
 * 避免長姓名把表格撐高、多出一頁。放得下時回傳空字串，沿用 CSS。
 */
function rosterFitStyle_(text, font, base, width, height) {
  var size = rosterFitSize_(text, font, width, height);
  if (rosterWidth_(text) * font <= width) return size === base ? '' : ' style="font-size:' + size + 'pt"';
  return ' style="font-size:' + size + 'pt;line-height:' + Math.ceil(size * 1.2) + 'pt"';
}

function rosterDoc_(css, sections) {
  return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>' +
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '.page{page-break-after:always;padding:0 .5pt}.page:last-child{page-break-after:auto}' +
    'table{border-collapse:collapse;table-layout:fixed;width:100%}tr{page-break-inside:avoid}' +
    'footer .none{font-size:11pt;font-weight:bold;color:#b00020}' + css +
    '</style></head><body>' + sections.join('') + '</body></html>';
}

function rosterFooter_(count, total, page, pages) {
  return '<footer>' + (count ? '' : '<span class="none">目前沒有已繳費的人，共 0 人</span>　｜　') +
    (count ? total + '　｜　' : '') + '第 ' + page + ' / ' + pages + ' 頁</footer>';
}

/* ---------------- 燈種：每頁 99 人，直向排列 ---------------- */

function rosterLampPages_(entries) {
  var perPage = ROSTER_LAMP_ROWS * 3, pages = [];
  for (var p = 0; p < Math.max(1, Math.ceil(entries.length / perPage)); p++) {
    var rows = [];
    for (var r = 0; r < ROSTER_LAMP_ROWS; r++) {
      var cells = [];
      for (var c = 0; c < 3; c++) {
        var i = p * perPage + c * ROSTER_LAMP_ROWS + r;
        cells.push({ number: i + 1, name: entries[i] ? entries[i].name : '' });
      }
      rows.push(cells);
    }
    pages.push(rows);
  }
  return pages;
}

function rosterLampHtml_(year, itemName, entries, glyphs) {
  var pages = rosterLampPages_(entries);
  var title = year + itemName + ' - 姓名';
  var titleStyle = rosterFitStyle_(title, 10, 10, 122, 24);
  var sections = pages.map(function (rows, p) {
    return '<section class="page"><table><colgroup>' + '<col class="number"><col class="person">'.repeat(3) +
      '</colgroup><thead><tr>' +
      ('<th class="number">編號</th><th class="person"' + titleStyle + '>' + rosterEscape_(title) + '</th>').repeat(3) +
      '</tr></thead><tbody>' + rows.map(function (row) {
        return '<tr>' + row.map(function (cell) {
          var font = Array.from(cell.name).length > 9 ? 8 : 11;
          return '<td>' + cell.number + '</td><td class="name"' + rosterFitStyle_(cell.name, font, 11, 122, 20) + '>' +
            rosterDraw_(cell.name, rosterFitSize_(cell.name, font, 122, 20), glyphs) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      rosterFooter_(entries.length, '共 ' + entries.length + ' 人', p + 1, pages.length) + '</section>';
  });
  return rosterDoc_('@page{size:A4 portrait;margin:30pt}body{margin:0;color:#172431;font-family:' + ROSTER_FONT + '}' +
    'col.number{width:9.2%}col.person{width:24.1333%}' +
    'th,td{border:.5pt solid #56616c;text-align:center;padding:0 2pt;font-weight:normal}' +
    'thead tr,th{height:25pt;font-size:10pt}th.number{background:#ffe17b}th.person{background:#d9eaf1}' +
    'tbody tr,td{height:22pt;font-size:11pt;line-height:13pt}td.name{overflow-wrap:anywhere}' +
    'footer{text-align:right;font-size:8pt;line-height:12pt;padding-top:5pt;color:#59616a}', sections);
}

/* ---------------- 燈斗：每頁 20 組，超過 4 位斗簽接「續」 ---------------- */

function rosterDouPages_(entries) {
  var slots = [], pages = [], perPage = ROSTER_DOU_ROWS * 2;
  entries.forEach(function (e) {
    var start = 0;
    do {
      var signs = e.signs.slice(start, start + ROSTER_DOU_SIGNS);
      // 有很長的姓名時一組只放 2 位，避免字小到看不清楚（一行 7pt 放不下）。
      if (signs.length > 2 && signs.some(function (n) { return rosterWidth_('斗簽：' + n) * 7 > 174; })) signs = signs.slice(0, 2);
      slots.push({ number: e.number, name: start ? '' : e.name, continued: start > 0, signs: signs });
      start += signs.length;
    } while (start < e.signs.length);
  });
  for (var p = 0; p < Math.max(1, Math.ceil(slots.length / perPage)); p++) {
    var rows = [];
    for (var r = 0; r < ROSTER_DOU_ROWS; r++) {
      rows.push([slots[p * perPage + r] || null, slots[p * perPage + ROSTER_DOU_ROWS + r] || null]);
    }
    pages.push(rows);
  }
  return pages;
}

function rosterDouHtml_(year, itemName, entries, glyphs) {
  var pages = rosterDouPages_(entries);
  var signCount = entries.reduce(function (n, e) { return n + e.signs.length; }, 0);
  var head = '<th class="num">序</th><th class="person"><span class="hint">斗首<br><span>斗簽</span></span>姓名</th>' +
    '<th class="check">收費</th><th class="check">疏文</th>';
  var sections = pages.map(function (rows, p) {
    return '<section class="page"><table><colgroup>' +
      '<col class="num"><col class="person"><col class="check"><col class="check">'.repeat(2) +
      '</colgroup><thead><tr><th colspan="8" class="title">民國' + year + '年　點燈祈福法會　登記表：<span>' +
      rosterEscape_(itemName) + '</span></th></tr><tr>' + head.repeat(2) + '</tr></thead><tbody>' +
      rows.map(function (row) {
        return '<tr class="chief">' + row.map(function (slot) {
          var text = !slot ? '斗首：' : slot.continued ? '' : '斗首：' + slot.name;
          var font = slot && Array.from(slot.name).length > 10 ? 9 : 12;
          return '<td rowspan="2">' + (slot ? slot.number + (slot.continued ? '<small>續</small>' : '') : '') +
            '</td><td class="name"' + rosterFitStyle_(text, font, 12, 174, 24) + '>' +
            rosterDraw_(text, rosterFitSize_(text, font, 174, 24), glyphs) +
            '</td><td rowspan="2" class="paid">' + (slot ? '已繳' : '') + '</td><td rowspan="2"></td>';
        }).join('') + '</tr><tr class="signs">' + row.map(function (slot) {
          var compact = slot && slot.signs.length > 2;
          return '<td class="name' + (compact ? ' compact' : '') + '">' + (slot ? slot.signs.map(function (name) {
            var text = '斗簽：' + name;
            var base = compact ? 9 : 12;
            var font = Array.from(name).length > 10 ? 9 : base;
            return '<div' + rosterFitStyle_(text, font, base, 174, compact ? 10 : 20) + '>' +
              rosterDraw_(text, rosterFitSize_(text, font, 174, compact ? 10 : 20), glyphs) + '</div>';
          }).join('') : '') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>' +
      rosterFooter_(entries.length, '共 ' + entries.length + ' 組／斗簽 ' + signCount + ' 位', p + 1, pages.length) +
      '</section>';
  });
  return rosterDoc_('@page{size:A4 portrait;margin:24pt}body{margin:0;color:#222;font-family:' + ROSTER_FONT + '}' +
    'col.num{width:5.4%}col.person{width:34.2%}col.check{width:5.2%}' +
    'th,td{border:.6pt solid #444;padding:0 5pt;font-weight:normal;text-align:center}' +
    'th{height:38pt;font-size:14pt;padding:0}th.title{height:30pt;text-align:left;font-size:12pt;padding:0 7pt}' +
    'th.title span{color:#b3555b}' +
    '.hint{float:left;text-align:left;color:#668caf;font-size:10pt;line-height:15pt;margin-left:7pt}.hint span{color:#b3555b}' +
    'tr.chief{height:26pt}tr.signs{height:44pt}td{font-size:12pt;line-height:15pt;overflow-wrap:anywhere}' +
    'td[rowspan]{padding:0}.name{text-align:left}' +
    '.signs .name{vertical-align:middle}.signs .name div{line-height:17pt}.paid{font-size:10pt}' +
    'small{display:block;font-size:8pt;line-height:10pt}.signs .name.compact div{font-size:9pt;line-height:10pt}' +
    'footer{text-align:right;color:#666;font-size:8pt;line-height:12pt;padding-top:3pt}', sections);
}

/* ---------------- 補運：每頁 3 欄，每欄 30 格，姓名不截斷 ---------------- */

function rosterBuyunFit_(name) {
  var font = Math.max(11, Math.min(16, Math.floor(ROSTER_BUYUN_WIDTH / Math.max(rosterWidth_(name), 1))));
  return { font: font, lineHeight: Math.ceil(font * 1.25), lines: rosterLines_(name, font, ROSTER_BUYUN_WIDTH) };
}

function rosterBuyunPages_(entries) {
  var columns = [], column = [], used = 0, pages = [];
  entries.forEach(function (e) {
    var fit = rosterBuyunFit_(e.name);
    var maxLines = Math.floor((ROSTER_BUYUN_UNITS * 24 - 4) / fit.lineHeight);
    for (var start = 0; start < fit.lines.length; start += maxLines) {
      var lines = fit.lines.slice(start, start + maxLines);
      var units = Math.ceil((lines.length * fit.lineHeight + 4) / 24);
      if (used + units > ROSTER_BUYUN_UNITS) { columns.push(column); column = []; used = 0; }
      column.push({ number: e.number, font: fit.font, lineHeight: fit.lineHeight, lines: lines, units: units, continued: start > 0 });
      used += units;
    }
  });
  if (column.length || !columns.length) columns.push(column);
  while (columns.length % 3) columns.push([]);
  for (var i = 0; i < columns.length; i += 3) pages.push(columns.slice(i, i + 3));
  return pages;
}

function rosterBuyunHtml_(title, entries, glyphs) {
  var pages = rosterBuyunPages_(entries);
  // 標題置中，右側保留「衣服確認」的位置，過長就縮小。
  var titleSize = Math.max(9, Math.min(19, Math.floor(400 / rosterWidth_(title))));
  var sections = pages.map(function (columns, p) {
    return '<section class="page"><header><strong style="font-size:' + titleSize + 'pt">' + rosterEscape_(title) +
      '</strong><span>衣服確認</span></header><table class="columns"><tr>' + columns.map(function (column) {
        var used = 0;
        var rows = column.map(function (e) {
          used += e.units;
          return '<tr style="height:' + e.units * 24 + 'pt"><td class="number">' + e.number +
            (e.continued ? '<small>續</small>' : '') + '</td><td class="name" style="font-size:' + e.font +
            'pt;line-height:' + e.lineHeight + 'pt">' + e.lines.map(function (line) { return rosterDraw_(line, e.font, glyphs); }).join('<br>') + '</td></tr>';
        });
        for (; used < ROSTER_BUYUN_UNITS; used++) rows.push('<tr class="blank"><td class="number"></td><td></td></tr>');
        return '<td class="column"><table class="roster"><colgroup><col style="width:36pt"><col></colgroup>' +
          '<thead><tr><th>序</th><th>姓名</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></td>';
      }).join('') + '</tr></table>' +
      rosterFooter_(entries.length, '共 ' + entries.length + ' 人', p + 1, pages.length) + '</section>';
  });
  return rosterDoc_('@page{size:A4 portrait;margin:24pt}body{margin:0;color:#000;font-family:' + ROSTER_FONT + '}' +
    'header{height:28pt;border:1pt solid #000;text-align:center;position:relative;line-height:26pt}' +
    'header span{position:absolute;right:7pt;font-size:11pt}' +
    '.columns>tbody>tr>td{width:33.3333%;vertical-align:top;padding:0}' +
    '.roster th,.roster td{border:.7pt solid #000;text-align:center;vertical-align:middle;padding:0 3pt}' +
    '.roster th{height:24pt;font-size:16pt;font-weight:bold}.roster td{font-weight:normal}' +
    '.roster .number{font-size:15pt;padding:0}.number small{display:block;font-size:9pt;line-height:10pt}' +
    '.name{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-all}.blank{height:24pt}' +
    'footer{text-align:right;font-size:8pt;line-height:12pt;padding-top:4pt}', sections);
}

export { rosterBuild_ as build, rosterKinds_ as kinds, rosterSkipped_ as skipped };
