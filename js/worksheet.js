/* A4 따라 쓰기 학습지와 학습 기록 모음(포트폴리오) 만들기 */
(function () {
  'use strict';
  var SIZES = { l: 20, m: 16, s: 12.5 };            // 칸 크기(mm)
  var TONE = { light: '#c2c9d4', medium: '#9fa9b8', dark: '#7c8696' };
  var CONTENT_W = 186;                               // 210 - 좌우 여백 24
  var BODY_H = 297 - 24 - 18 - 9;                    // 머리말, 꼬리말 뺀 높이
  var MODEL_H = 10, ROW_GAP = 2, BLOCK_GAP = 5;
  var LOGO = '<img class="ws-logo" src="img/dodam-logo.png" alt="도담북스">';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function mm(v) { return (Math.round(v * 100) / 100) + 'mm'; }

  function rowHTML(row, c, tone, filled) {
    var g = Wrap.GAP;
    return '<div class="ws-row">' + row.map(function (cell) {
      if (cell.gap) return '<div class="ws-gap" style="width:' + mm(g * c) + '"></div>';
      var w = cell.u * c;
      var inner = filled ? '<span style="font-size:' + mm(c * 0.72) + ';color:' + tone + '">' + esc(cell.ch) + '</span>' : '';
      return '<div class="ws-cell' + (cell.u < 1 ? ' p' : '') + '" style="width:' + mm(w) + ';height:' + mm(c) + '">' + inner + '</div>';
    }).join('') + '</div>';
  }

  function modelHTML(item, o, cont) {
    return '<div class="ws-model">' +
      (o.emoji ? (window.UI ? UI.pic(item.emoji) : '<span class="pic pic-txt">' + esc(item.emoji) + '</span>') : '') +
      '<span>' + esc(item.text.replace(/\n/g, ' / ')) + '</span>' +
      (item.source ? '<span class="src">' + esc(item.source) + '</span>' : '') +
      (cont ? '<span class="src">(이어서)</span>' : '') +
      '</div>';
  }

  function headHTML(o) {
    return '<div class="ws-head"><div class="ws-title"><small>' + esc(o.subtitle || '') + '</small>' + esc(o.title || '또박또박 따라 쓰기') + '</div>' +
      (o.name ? '<div class="ws-fill">이름<u></u> 날짜<u class="short"></u>월<u class="short"></u>일</div>' : '') +
      '</div>';
  }

  /* items: [{text, emoji, source}], o: {size, trace, copy, tone, emoji, name, title, subtitle} */
  function worksheet(items, o) {
    var c = SIZES[o.size] || SIZES.m;
    var maxUnits = CONTENT_W / c;
    var tone = TONE[o.tone] || TONE.light;
    var rowH = c + ROW_GAP;
    var pages = [], cur = [], used = 0;

    function newPage() { pages.push(cur); cur = []; used = 0; }

    items.forEach(function (item) {
      var rows = Wrap.wrapBalanced(item.text, maxUnits);
      var lines = [];
      for (var t = 0; t < (o.trace || 0); t++) rows.forEach(function (r) { lines.push({ row: r, filled: true }); });
      for (var k = 0; k < (o.copy || 0); k++) rows.forEach(function (r) { lines.push({ row: r, filled: false }); });
      if (!lines.length) rows.forEach(function (r) { lines.push({ row: r, filled: true }); });
      var total = MODEL_H + lines.length * rowH + BLOCK_GAP;
      if (used > 0 && used + total > BODY_H && total <= BODY_H) newPage();
      var i = 0, cont = false;
      while (i < lines.length) {
        if (used > 0 && used + MODEL_H + rowH > BODY_H) newPage();
        var html = modelHTML(item, o, cont);
        used += MODEL_H;
        while (i < lines.length && used + rowH <= BODY_H) {
          html += rowHTML(lines[i].row, c, tone, lines[i].filled);
          used += rowH; i++;
        }
        cur.push('<div class="ws-item">' + html + '</div>');
        used += BLOCK_GAP;
        cont = true;
        if (i < lines.length) newPage();
      }
    });
    if (cur.length) pages.push(cur);
    var n = pages.length;
    return pages.map(function (p, idx) {
      return '<div class="sheet">' + headHTML(o) + p.join('') +
        '<div class="ws-foot">' + LOGO + '<span>또박또박 따라 쓰기 · ' + (idx + 1) + ' / ' + n + '</span></div></div>';
    });
  }

  /* 학습 기록 모음: 한 장에 6개 */
  function portfolio(records, o) {
    var per = 6, pages = [];
    for (var i = 0; i < records.length; i += per) pages.push(records.slice(i, i + per));
    if (!pages.length) pages.push([]);
    var n = pages.length;
    return pages.map(function (recs, idx) {
      return '<div class="sheet">' +
        '<div class="ws-head"><div class="ws-title"><small>' + esc(o.subtitle || '') + '</small>' + esc(o.title) + '</div>' +
        '<div class="ws-fill">' + esc(o.range || '') + '</div></div>' +
        '<div class="port-grid">' + recs.map(function (r) {
          return '<div class="port-item">' + (r.image ? '<img alt="" src="' + esc(r.image) + '">' : '<div style="height:62mm"></div>') +
            '<div><b>' + esc(r.text.replace(/\n/g, ' / ')) + '</b><br>' + esc(r.when) + ' · 수준 ' + esc(r.level) + ' · ' + esc(r.modeName) + '</div></div>';
        }).join('') + '</div>' +
        '<div class="ws-foot">' + LOGO + '<span>또박또박 따라 쓰기 · 학습 기록 · ' + (idx + 1) + ' / ' + n + '</span></div></div>';
    });
  }

  window.Worksheet = { worksheet: worksheet, portfolio: portfolio, SIZES: SIZES, esc: esc };
})();
