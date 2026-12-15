/* 따라 쓰기 판: 칸 공책 위에 연한 글씨(또는 빈칸)를 그리고, 손가락·펜으로 쓴 획을 저장합니다.
 * 획은 "처음 닿은 칸" 기준으로 저장하므로 화면을 돌려 칸 위치가 바뀌어도 글씨가 칸을 따라갑니다. */
(function () {
  'use strict';
  var FONT = "'Ttobak Sans', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
  var PUNCT = /^[.,!?;:·…~'"“”‘’「」『』()\-]$/;
  var GAP = 0.4;                                   // 띄어쓰기 칸 너비(칸 크기 대비)
  var PREF = { 1: 300, 2: 170, 3: 128, 4: 100 };     // 수준별 알맞은 칸 크기(px)
  var MINS = { 1: 110, 2: 80, 3: 68, 4: 58 };
  var PEN = { s: 0.045, m: 0.064, l: 0.09 };       // 펜 굵기(칸 크기 대비)
  var TONES = { light: '#cdd3dc', medium: '#a8b0bc', dark: '#848d99' };

  /* ---------- 글자 나누기와 줄 바꾸기(학습지와 같이 씀) ---------- */
  function unitOf(ch) { return PUNCT.test(ch) ? 0.5 : 1; }
  function tokenize(text) {
    return String(text || '').split(/\n/).map(function (line) {
      return line.trim().split(/\s+/).filter(Boolean).map(function (w) { return Array.from(w); });
    }).filter(function (l) { return l.length; });
  }
  function wrap(text, maxUnits, gap) {
    gap = gap == null ? GAP : gap;
    var rows = [];
    tokenize(text).forEach(function (words) {
      var row = [], w = 0;
      words.forEach(function (chars) {
        var cells = chars.map(function (c) { return { ch: c, u: unitOf(c) }; });
        var ww = cells.reduce(function (s, c) { return s + c.u; }, 0);
        if (row.length && w + gap + ww > maxUnits + 1e-6) { rows.push(row); row = []; w = 0; }
        if (ww > maxUnits + 1e-6) {
          if (row.length) { row.push({ gap: true, u: gap }); w += gap; }
          cells.forEach(function (c) {
            if (row.length && w + c.u > maxUnits + 1e-6) { rows.push(row); row = []; w = 0; }
            row.push(c); w += c.u;
          });
          return;
        }
        if (row.length) { row.push({ gap: true, u: gap }); w += gap; }
        cells.forEach(function (c) { row.push(c); });
        w += ww;
      });
      if (row.length) rows.push(row);
    });
    return rows;
  }
  function rowUnits(row) { return row.reduce(function (s, c) { return s + c.u; }, 0); }
  /* 줄 수는 가장 적게, 그 안에서 줄 길이는 고르게(한두 글자만 남는 줄 막기) */
  function wrapBalanced(text, maxUnits, gap) {
    gap = gap == null ? GAP : gap;
    var out = [];
    var lines = tokenize(text);
    for (var li = 0; li < lines.length; li++) {
      var words = lines[li];
      var ws = words.map(function (cs) { return cs.reduce(function (a, c) { return a + unitOf(c); }, 0); });
      if (Math.max.apply(null, ws) > maxUnits + 1e-6) {
        out = out.concat(wrap(words.map(function (cs) { return cs.join(''); }).join(' '), maxUnits, gap));
        continue;
      }
      var n = ws.length, BIG = 1e6;
      var f = [0], from = [0];
      for (var j = 1; j <= n; j++) {
        f[j] = Infinity;
        var width = -gap;
        for (var i = j - 1; i >= 0; i--) {
          width += ws[i] + gap;
          if (width > maxUnits + 1e-6) break;
          var slack = maxUnits - width;
          var cost = f[i] + BIG + slack * slack;
          if (cost < f[j]) { f[j] = cost; from[j] = i; }
        }
      }
      var cuts = [], k = n;
      while (k > 0) { cuts.unshift([from[k], k]); k = from[k]; }
      cuts.forEach(function (c) {
        var row = [];
        for (var q = c[0]; q < c[1]; q++) {
          if (row.length) row.push({ gap: true, u: gap });
          words[q].forEach(function (ch) { row.push({ ch: ch, u: unitOf(ch) }); });
        }
        out.push(row);
      });
    }
    return out;
  }
  function lineUnits(text, gap) {
    gap = gap == null ? GAP : gap;
    return tokenize(text).map(function (words) {
      return words.reduce(function (s, cs) { return s + cs.reduce(function (a, c) { return a + unitOf(c); }, 0); }, 0) + gap * (words.length - 1);
    });
  }
  function longestWord(text) {
    var m = 1;
    tokenize(text).forEach(function (ws) {
      ws.forEach(function (cs) { m = Math.max(m, cs.reduce(function (s, c) { return s + unitOf(c); }, 0)); });
    });
    return m;
  }

  function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  function drawStroke(ctx, pts, width, color) {
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (pts.length === 1) {
      ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], width / 2, 0, Math.PI * 2); ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) {
      ctx.lineTo(pts[1][0], pts[1][1]);
    } else {
      var m = mid(pts[0], pts[1]);
      ctx.lineTo(m[0], m[1]);
      for (var i = 1; i < pts.length - 1; i++) {
        m = mid(pts[i], pts[i + 1]);
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
      }
      var l = pts[pts.length - 1];
      ctx.lineTo(l[0], l[1]);
    }
    ctx.stroke();
  }

  /* ---------- TracePad ---------- */
  function TracePad(host, opts) {
    this.host = host;
    this.opts = opts || {};
    this.mode = this.opts.mode === 'copy' ? 'copy' : 'trace';
    this.color = this.opts.color || '#1c2024';
    this.strokes = [];
    this.page = 0;
    this.active = null;
    this.lastPen = 0;
    this.metrics = {};
    this.guide = document.createElement('canvas');
    this.guide.setAttribute('aria-hidden', 'true');
    this.ink = document.createElement('canvas');
    this.ink.className = 'ink';
    this.ink.setAttribute('role', 'img');
    this.ink.setAttribute('aria-label', '글씨를 쓰는 칸');
    host.appendChild(this.guide);
    host.appendChild(this.ink);
    this.gctx = this.guide.getContext('2d');
    this.ictx = this.ink.getContext('2d');
    this._bind();
    this.layout(true);
    var self = this;
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(function () { self.layout(); });
      this.ro.observe(host);
    } else {
      this._onResize = function () { self.layout(); };
      window.addEventListener('resize', this._onResize);
    }
    if (document.fonts && document.fonts.load) {
      document.fonts.load('600 40px "Ttobak Sans"', this.opts.text || '가').then(function () {
        self.metrics = {};
        self.redraw();
      }, function () {});
    }
  }

  TracePad.prototype.layout = function (force) {
    var W = this.host.clientWidth, H = this.host.clientHeight;
    if (!W || !H) return;
    if (!force && W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    [this.guide, this.ink].forEach(function (c) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    });
    this.rect = null;

    var text = this.opts.text || '';
    var lv = this.opts.level || 2;
    var copy = this.mode === 'copy';
    var pad = Math.max(16, Math.min(W, H) * 0.035);
    var strip = copy ? 0.46 : 0;          // 보고 쓰기: 칸 위 본보기 글씨 줄
    var rowF = 1 + strip + 0.2;           // 한 줄 높이(칸 크기 대비)
    var availW = W - pad * 2, availH = H - pad * 2 - 18;
    var S0 = Math.min(PREF[lv] || 100, availH / (1 + strip));
    // 가장 긴 어절이 한 줄에 들어가도록
    S0 = Math.min(S0, availW / longestWord(text));
    if (lv === 1) {
      var units1 = rowUnits(wrap(text, 999)[0] || []);
      S0 = Math.min(S0, availW / Math.max(units1, 1));
    }
    var S = S0, rows = null, perPage = 1;
    var minS = Math.max(MINS[lv] || 60, S0 * 0.7);
    var perPageAt = function (sz) { return Math.max(1, Math.floor((availH + sz * 0.2) / (sz * rowF))); };
    var lus = lineUnits(text);
    if (lus.length > 1) {
      // 시: 한 줄이 칸 한 줄에 다 들어가도록(넘치면 여러 쪽으로 나눔)
      var sLine = availW / Math.max.apply(null, lus);
      if (sLine >= minS) { S = Math.min(S0, sLine); rows = wrap(text, availW / S); perPage = perPageAt(S); }
    }
    if (!rows) {
      for (var s = S0; s >= minS; s -= 2) {
        var r = wrapBalanced(text, availW / s);
        var pp = perPageAt(s);
        if (r.length <= pp) { S = s; rows = r; perPage = pp; break; }
      }
    }
    if (!rows) {
      S = Math.max(Math.min(S0, PREF[lv] || 100), 40);
      rows = wrapBalanced(text, availW / S);
      perPage = perPageAt(S);
    }
    this.S = S;

    var blockW = 0;
    rows.forEach(function (row) { blockW = Math.max(blockW, rowUnits(row) * S); });
    var x0 = Math.max(pad, (W - blockW) / 2);

    var cells = [], pages = [];
    for (var p = 0; p * perPage < rows.length; p++) {
      var pr = rows.slice(p * perPage, (p + 1) * perPage);
      var blockH = pr.length * S * rowF - S * 0.2;
      var y = Math.max(pad, (H - 18 - blockH) / 2) + strip * S;
      var page = { index: p, cells: [] };
      pr.forEach(function (row) {
        var x = x0;
        row.forEach(function (c) {
          if (c.gap) { x += c.u * S; return; }
          var cell = { page: p, x: x, y: y, w: c.u * S, h: S, ch: c.ch, punct: c.u < 1, i: cells.length };
          cells.push(cell);
          page.cells.push(cell);
          x += c.u * S;
        });
        y += S * rowF;
      });
      pages.push(page);
    }
    this.cells = cells;
    this.pages = pages;
    this.strip = strip;
    if (this.page >= pages.length) this.page = pages.length - 1;
    if (this.page < 0) this.page = 0;
    this.redraw();
    this._changed();
  };

  TracePad.prototype._metric = function (ctx, fs, weight) {
    var key = weight + ':' + Math.round(fs);
    if (this.metrics[key]) return this.metrics[key];
    ctx.font = weight + ' ' + fs + 'px ' + FONT;
    var m = ctx.measureText('한');
    var asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent;
    if (!(asc > 0)) { asc = fs * 0.82; desc = fs * 0.08; }
    return (this.metrics[key] = { asc: asc, desc: desc });
  };

  /* 칸과 연한 글씨 그리기(내보내기에도 씀) */
  TracePad.prototype.drawGuide = function (ctx, p) {
    var S = this.S, self = this, copy = this.mode === 'copy';
    var tone = TONES[this.opts.tone] || TONES.light;
    var page = this.pages[p];
    if (!page) return;
    var lw = Math.max(1.5, S * 0.018);
    ctx.save();
    page.cells.forEach(function (c) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      if (!c.punct) {
        ctx.save();
        ctx.setLineDash([S * 0.05, S * 0.05]);
        ctx.strokeStyle = '#dfe4ec';
        ctx.lineWidth = Math.max(1, S * 0.012);
        ctx.beginPath();
        ctx.moveTo(c.x + c.w / 2, c.y); ctx.lineTo(c.x + c.w / 2, c.y + c.h);
        ctx.moveTo(c.x, c.y + c.h / 2); ctx.lineTo(c.x + c.w, c.y + c.h / 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = '#b3bfd1';
      ctx.lineWidth = lw;
      ctx.strokeRect(c.x, c.y, c.w, c.h);
      if (!copy) {
        var fs = S * 0.74;
        var m = self._metric(ctx, fs, 600);
        ctx.font = '600 ' + fs + 'px ' + FONT;
        ctx.fillStyle = tone;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        var tw = ctx.measureText(c.ch).width;
        var by = c.y + (c.h - (m.asc + m.desc)) / 2 + m.asc;
        ctx.fillText(c.ch, c.x + (c.w - tw) / 2, by);
      } else {
        var fs2 = S * 0.34;
        ctx.font = '700 ' + fs2 + 'px ' + FONT;
        ctx.fillStyle = '#4d545e';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(c.ch, c.x + c.w / 2, c.y - S * 0.1);
      }
    });
    ctx.restore();
  };

  TracePad.prototype._strokePx = function (s) {
    var c = this.cells[s.cell], S = this.S;
    if (!c) return [];
    return s.pts.map(function (q) { return [c.x + q[0] * S, c.y + q[1] * S]; });
  };

  TracePad.prototype.drawInk = function (ctx, p) {
    var self = this;
    this.strokes.forEach(function (s) {
      var c = self.cells[s.cell];
      if (!c || c.page !== p) return;
      drawStroke(ctx, self._strokePx(s), s.w * self.S, s.color);
    });
  };

  TracePad.prototype.redraw = function () {
    if (!this.cells) return;
    var d = this.dpr;
    var g = this.gctx, k = this.ictx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.guide.width, this.guide.height);
    g.setTransform(d, 0, 0, d, 0, 0);
    this.drawGuide(g, this.page);
    k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, this.ink.width, this.ink.height);
    k.setTransform(d, 0, 0, d, 0, 0);
    this.drawInk(k, this.page);
    if (this.active) drawStroke(k, this.active.px, this.active.stroke.w * this.S, this.active.stroke.color);
  };

  /* ---------- 입력 ---------- */
  TracePad.prototype._bind = function () {
    var self = this, c = this.ink;
    this._h = {
      down: function (e) { self._down(e); },
      move: function (e) { self._move(e); },
      up: function (e) { self._up(e); },
      cancel: function (e) { self._up(e); },
      touch: function (e) { e.preventDefault(); }
    };
    c.addEventListener('pointerdown', this._h.down);
    c.addEventListener('pointermove', this._h.move);
    c.addEventListener('pointerup', this._h.up);
    c.addEventListener('pointercancel', this._h.cancel);
    c.addEventListener('lostpointercapture', this._h.cancel);
    c.addEventListener('touchstart', this._h.touch, { passive: false });
    c.addEventListener('touchmove', this._h.touch, { passive: false });
    c.addEventListener('contextmenu', this._h.touch);
  };

  TracePad.prototype._pt = function (e) {
    var r = this.rect || (this.rect = this.ink.getBoundingClientRect());
    return [e.clientX - r.left, e.clientY - r.top];
  };

  TracePad.prototype._cellAt = function (pt) {
    var page = this.pages[this.page];
    if (!page || !page.cells.length) return -1;
    var best = -1, bd = Infinity;
    for (var i = 0; i < page.cells.length; i++) {
      var c = page.cells[i];
      if (pt[0] >= c.x && pt[0] <= c.x + c.w && pt[1] >= c.y && pt[1] <= c.y + c.h) return c.i;
      var dx = pt[0] - (c.x + c.w / 2), dy = pt[1] - (c.y + c.h / 2);
      var d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = c.i; }
    }
    return best;
  };

  TracePad.prototype._down = function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var now = Date.now();
    if (e.pointerType === 'pen') {
      this.lastPen = now;
      if (this.active && this.active.ptype !== 'pen') { this.active = null; this.redraw(); }
    } else if (e.pointerType === 'touch' && now - this.lastPen < 1500) {
      return; // 펜을 쓰는 중에 손바닥이 닿은 것
    }
    if (this.active) return;
    e.preventDefault();
    this.rect = this.ink.getBoundingClientRect();
    var pt = this._pt(e);
    var ci = this._cellAt(pt);
    if (ci < 0) return;
    try { this.ink.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    var c = this.cells[ci], S = this.S;
    var stroke = { cell: ci, color: this.color, w: PEN[this.opts.penWidth] || PEN.m, pts: [[(pt[0] - c.x) / S, (pt[1] - c.y) / S]] };
    this.active = { id: e.pointerId, ptype: e.pointerType, stroke: stroke, px: [pt] };
    var k = this.ictx;
    drawStroke(k, [pt], stroke.w * S, stroke.color);
  };

  TracePad.prototype._move = function (e) {
    var a = this.active;
    if (!a || e.pointerId !== a.id) return;
    e.preventDefault();
    var evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    if (!evs.length) evs = [e];
    var k = this.ictx, S = this.S, c = this.cells[a.stroke.cell];
    k.strokeStyle = a.stroke.color; k.lineWidth = a.stroke.w * S; k.lineCap = 'round'; k.lineJoin = 'round';
    for (var i = 0; i < evs.length; i++) {
      var pt = this._pt(evs[i]);
      var last = a.px[a.px.length - 1];
      if (Math.abs(pt[0] - last[0]) + Math.abs(pt[1] - last[1]) < 1) continue;
      a.px.push(pt);
      a.stroke.pts.push([(pt[0] - c.x) / S, (pt[1] - c.y) / S]);
      var n = a.px.length;
      k.beginPath();
      if (n === 2) {
        var m0 = mid(a.px[0], a.px[1]);
        k.moveTo(a.px[0][0], a.px[0][1]); k.lineTo(m0[0], m0[1]);
      } else {
        var m1 = mid(a.px[n - 3], a.px[n - 2]), m2 = mid(a.px[n - 2], a.px[n - 1]);
        k.moveTo(m1[0], m1[1]); k.quadraticCurveTo(a.px[n - 2][0], a.px[n - 2][1], m2[0], m2[1]);
      }
      k.stroke();
    }
  };

  TracePad.prototype._up = function (e) {
    var a = this.active;
    if (!a || e.pointerId !== a.id) return;
    var n = a.px.length;
    if (n >= 2) {
      var k = this.ictx, m = mid(a.px[n - 2], a.px[n - 1]);
      k.beginPath(); k.moveTo(m[0], m[1]); k.lineTo(a.px[n - 1][0], a.px[n - 1][1]); k.stroke();
    }
    // 소수점 줄이기(저장 크기)
    a.stroke.pts = a.stroke.pts.map(function (q) { return [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000]; });
    this.strokes.push(a.stroke);
    this.active = null;
    this._changed();
  };

  /* ---------- 바깥에서 부르는 기능 ---------- */
  TracePad.prototype._changed = function () {
    if (this.opts.onChange) this.opts.onChange(this.status());
  };
  TracePad.prototype.status = function () {
    return { page: this.page, pages: this.pages ? this.pages.length : 1, ink: this.hasInk(this.page), anyInk: this.strokes.length > 0 };
  };
  TracePad.prototype.hasInk = function (p) {
    var cells = this.cells || [];
    return this.strokes.some(function (s) { return cells[s.cell] && cells[s.cell].page === p; });
  };
  TracePad.prototype.inkedCellRatio = function () {
    if (!this.cells || !this.cells.length) return 0;
    var seen = {};
    this.strokes.forEach(function (s) { seen[s.cell] = 1; });
    var letters = this.cells.filter(function (c) { return !c.punct; });
    var n = letters.filter(function (c) { return seen[c.i]; }).length;
    return letters.length ? n / letters.length : 1;
  };
  TracePad.prototype.undo = function () {
    for (var i = this.strokes.length - 1; i >= 0; i--) {
      var c = this.cells[this.strokes[i].cell];
      if (c && c.page === this.page) { this.strokes.splice(i, 1); break; }
    }
    this.redraw(); this._changed();
  };
  TracePad.prototype.clearPage = function () {
    var cells = this.cells, p = this.page;
    this.strokes = this.strokes.filter(function (s) { return !(cells[s.cell] && cells[s.cell].page === p); });
    this.redraw(); this._changed();
  };
  TracePad.prototype.clearAll = function () { this.strokes = []; this.page = 0; this.redraw(); this._changed(); };
  TracePad.prototype.setColor = function (c) { this.color = c; };
  TracePad.prototype.setPage = function (p) {
    if (!this.pages || p < 0 || p >= this.pages.length) return;
    this.page = p; this.redraw(); this._changed();
  };
  TracePad.prototype.setMode = function (mode) {
    this.mode = mode === 'copy' ? 'copy' : 'trace';
    this.layout(true);
  };
  TracePad.prototype.setOption = function (k, v) { this.opts[k] = v; this.redraw(); };

  /* 쓴 글씨를 그림(JPEG)으로: 모든 쪽을 위아래로 이어 붙임 */
  TracePad.prototype.exportImage = function (maxW) {
    maxW = maxW || 1000;
    var S = this.S, self = this, pad = S * 0.35, stripH = this.strip * S;
    var boxes = this.pages.map(function (pg) {
      var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      pg.cells.forEach(function (c) {
        x1 = Math.min(x1, c.x); y1 = Math.min(y1, c.y - stripH); x2 = Math.max(x2, c.x + c.w); y2 = Math.max(y2, c.y + c.h);
      });
      self.strokes.forEach(function (s) {
        var c = self.cells[s.cell];
        if (!c || c.page !== pg.index) return;
        self._strokePx(s).forEach(function (q) {
          x1 = Math.min(x1, q[0]); y1 = Math.min(y1, q[1]); x2 = Math.max(x2, q[0]); y2 = Math.max(y2, q[1]);
        });
      });
      return { x: x1 - pad, y: y1 - pad, w: x2 - x1 + pad * 2, h: y2 - y1 + pad * 2 };
    });
    var W = 0, H = 0;
    boxes.forEach(function (b) { W = Math.max(W, b.w); H += b.h; });
    var scale = Math.min(1.4, maxW / W);
    var cv = document.createElement('canvas');
    cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    var yOff = 0;
    boxes.forEach(function (b, i) {
      ctx.save();
      ctx.scale(scale, scale);
      ctx.translate(-b.x + (W - b.w) / 2, yOff - b.y);
      self.drawGuide(ctx, i);
      self.drawInk(ctx, i);
      ctx.restore();
      if (i > 0) {
        ctx.fillStyle = '#e8e6e1';
        ctx.fillRect(0, Math.round(yOff * scale), cv.width, 2);
      }
      yOff += b.h;
    });
    try { return cv.toDataURL('image/jpeg', 0.8); } catch (e) { return ''; }
  };

  TracePad.prototype.destroy = function () {
    if (this.ro) this.ro.disconnect();
    if (this._onResize) window.removeEventListener('resize', this._onResize);
    var c = this.ink, h = this._h;
    c.removeEventListener('pointerdown', h.down);
    c.removeEventListener('pointermove', h.move);
    c.removeEventListener('pointerup', h.up);
    c.removeEventListener('pointercancel', h.cancel);
    c.removeEventListener('lostpointercapture', h.cancel);
    if (this.guide.parentNode) this.guide.parentNode.removeChild(this.guide);
    if (this.ink.parentNode) this.ink.parentNode.removeChild(this.ink);
  };

  window.TracePad = TracePad;
  window.Wrap = { wrap: wrap, wrapBalanced: wrapBalanced, rowUnits: rowUnits, unitOf: unitOf, tokenize: tokenize, GAP: GAP };
})();
