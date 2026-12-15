/* 또박또박 따라 쓰기 - 화면과 동작 */
(function () {
  'use strict';
  const $app = document.getElementById('app');
  const esc = Worksheet.esc;
  const { ic, pic } = UI;
  const inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  const COLORS = [
    { n: '검정', v: '#1c2024' }, { n: '파랑', v: '#3e63dd' }, { n: '빨강', v: '#e5484d' }, { n: '초록', v: '#23905d' }
  ];
  /* 학생 그림 뒤에 깔리는 연한 색 */
  const TINTS = ['#fff1d6', '#e6f0ff', '#e6f5ec', '#f0ebff', '#ffe9ee', '#e2f5f3', '#fdeee2'];
  const tintOf = (e) => {
    let h = 0;
    for (const ch of String(e || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return TINTS[h % TINTS.length];
  };
  const lvStyle = (L) => '--tint:' + L.tint + ';--deep:' + L.deep;
  /* 도담북스 표시(첫 화면 아래, 선생님 메뉴, 학습지 꼬리말) */
  const ORG_LOGO = '<img src="img/dodam-logo.png" width="640" height="291" alt="도담북스 · 학생 맞춤형 자기주도 독서교육 연구회" draggable="false">';
  const orgFoot = () => '<footer class="site-foot">' + ORG_LOGO + '</footer>';
  const avatarHTML = (e) => '<span class="av" style="--tint:' + tintOf(e) + '" aria-hidden="true">' + pic(e) + '</span>';
  const MODE_NAME = { trace: '따라 쓰기', copy: '보고 쓰기' };
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  let current = null;           // 지금 화면의 정리 함수
  let teacherUnlocked = false;
  const tState = { sentLevel: 1, recStudent: 'all', recLimit: 60, ws: null };

  /* ---------- 작은 도구 ---------- */
  const level = (n) => PILSA.LEVELS[n - 1];
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
  const oneLine = (t) => String(t).replace(/\n/g, ' / ');
  const firstLine = (t) => { const ls = String(t).split('\n'); return ls[0] + (ls.length > 1 ? ' …' : ''); };

  function guest() { return { id: 'guest', name: '손님', avatar: '✏️', level: 0, mode: 'trace' }; }
  function student(id) {
    if (id === 'guest') return guest();
    return Store.state.students.find((s) => s.id === id) || null;
  }
  function recommended() {
    const t = PILSA.SCHOOL_TYPES[Store.settings.schoolType];
    return t ? t.levels.slice() : [1, 2, 3, 4];
  }
  function hasBatchim(ch) {
    const c = ch.charCodeAt(0);
    return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0;
  }
  function calling(name) {
    const last = name.slice(-1);
    const c = last.charCodeAt(0);
    if (c < 0xAC00 || c > 0xD7A3) return name;
    return name + (hasBatchim(last) ? '아' : '야');
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dayLabel(ts) { const d = new Date(ts); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ')'; }
  function timeLabel(ts) { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fullLabel(ts) { const d = new Date(ts); return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. ' + timeLabel(ts); }
  function weekStart() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const diff = (d.getDay() + 6) % 7; d.setDate(d.getDate() - diff);
    return d.getTime();
  }
  function todayStart() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }

  function toast(msg) {
    const old = document.querySelector('.toast'); if (old) old.remove();
    const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2400);
  }

  function openModal(html, cls) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = '<div class="modal ' + (cls || '') + '" role="dialog" aria-modal="true">' + html + '</div>';
    document.body.appendChild(back);
    const el = back.firstChild;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() { back.remove(); document.removeEventListener('keydown', onKey); }
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    const first = el.querySelector('input[type=text], textarea, .btn.primary, button');
    if (first) setTimeout(() => { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }, 40);
    return { el, close };
  }

  function confirmBox(title, text, okLabel, danger) {
    return new Promise((resolve) => {
      const m = openModal('<h3>' + esc(title) + '</h3><p>' + esc(text) + '</p><div class="row">' +
        '<button class="btn soft" data-r="0">취소</button>' +
        '<button class="btn ' + (danger ? 'warn' : 'primary') + '" data-r="1">' + esc(okLabel || '확인') + '</button></div>');
      m.el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-r]'); if (!b) return;
        m.close(); resolve(b.dataset.r === '1');
      });
    });
  }

  function download(name, text, type) {
    try {
      const blob = new Blob([text], { type: type || 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
      if (inFrame) toast('파일 저장이 안 되면 정식 웹사이트 주소에서 해 주세요.');
    } catch (e) { toast('이 화면에서는 파일을 저장할 수 없어요.'); }
  }

  function imagesReady(root) {
    return Promise.all(Array.from(root.querySelectorAll('img')).map((im) => (im.complete ? null : new Promise((r) => {
      im.addEventListener('load', r); im.addEventListener('error', r); setTimeout(r, 3000);
    }))));
  }

  function printPages(pages) {
    const root = document.getElementById('print-root');
    root.innerHTML = pages.join('');
    const fonts = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    Promise.all([fonts, imagesReady(root)]).then(() => setTimeout(() => {
      try { window.print(); } catch (e) { toast('이 화면에서는 인쇄할 수 없어요.'); }
    }, 200));
  }

  /* ---------- 라우터 ---------- */
  const routes = [
    [/^#?\/?$/, home],
    [/^#\/s\/([^/]+)$/, levelPicker],
    [/^#\/s\/([^/]+)\/l\/([1-4])$/, sentenceList],
    [/^#\/s\/([^/]+)\/w\/([^/]+)$/, writeScreen],
    [/^#\/s\/([^/]+)\/stickers$/, stickerBoard],
    [/^#\/t(?:\/([a-z]+))?$/, teacher]
  ];
  function route() {
    if (current) { try { current(); } catch (e) { /* ignore */ } current = null; }
    document.querySelectorAll('.modal-back, .overlay, .confetti').forEach((n) => n.remove());
    document.body.classList.remove('writing');
    Sound.stop();
    $app.onclick = null; $app.onchange = null; $app.oninput = null;
    const h = location.hash || '#/';
    for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) {
        const r = fn.apply(null, m.slice(1));
        if (typeof r === 'function') current = r;
        window.scrollTo(0, 0);
        return;
      }
    }
    go('#/');
  }

  function bindActs(root, acts) {
    root.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || !root.contains(b)) return;
      const fn = acts[b.dataset.act] || (b.dataset.act === 'nav' ? () => go(b.dataset.to) : null);
      if (fn) fn(b, e);
    };
  }

  function topbar(o) {
    return '<header class="topbar">' +
      '<button class="icon-btn" data-act="nav" data-to="' + esc(o.back) + '" aria-label="' + esc(o.backLabel || '뒤로') + '">' + ic(o.backIcon || 'chevron-left') + '</button>' +
      '<h1>' + esc(o.title) + '</h1>' +
      (o.stu ? whoHTML(o.stu) : '') + (o.right || '') + '</header>';
  }
  function whoHTML(stu) {
    return '<div class="who">' + avatarHTML(stu.avatar) + '<span>' + esc(stu.name) + '</span></div>' +
      '<button class="pill" data-act="nav" data-to="#/s/' + esc(stu.id) + '/stickers" aria-label="내 스티커 ' + Store.stickerCount(stu.id) + '개 보기">' + pic('⭐') + Store.stickerCount(stu.id) + '</button>';
  }

  /* ---------- 첫 화면 ---------- */
  function hero(withTeacher) {
    return '<div class="home-bg" aria-hidden="true"></div><header class="appbar">' +
      '<div class="brand"><span class="logo" aria-hidden="true">또</span><span><b>또박또박</b><small>따라 쓰기</small></span></div>' +
      (withTeacher ? '<button class="btn soft small teacher-link" data-act="nav" data-to="#/t">' + ic('lock') + '선생님</button>' : '') +
      '</header>';
  }

  function home() {
    if (!Store.settings.schoolType) return setup();
    const list = Store.state.students;
    $app.innerHTML = '<div class="screen">' + hero(true) +
      '<main class="wrap"><div class="page-head"><h2>누가 쓸까요?</h2>' +
      '<p>' + (list.length ? '내 이름 카드를 눌러요.' : '선생님 화면에서 학생을 등록하면 여기에 이름 카드가 생겨요.') + '</p></div>' +
      '<div class="people">' +
      list.map((s) => '<button class="person" data-act="student" data-id="' + esc(s.id) + '">' + avatarHTML(s.avatar) + '<b>' + esc(s.name) + '</b>' +
        '<span class="meta">수준 ' + s.level + '<i class="dot"></i>' + pic('⭐') + Store.stickerCount(s.id) + '</span></button>').join('') +
      '<button class="person guest" data-act="nav" data-to="#/s/guest">' + avatarHTML('✏️') + '<b>그냥 쓰기</b><span class="meta">수준을 골라서 써요</span></button>' +
      '</div></main>' + orgFoot() + '</div>';
    bindActs($app, {
      student: (b) => {
        const s = student(b.dataset.id);
        if (!s) return;
        go(s.level ? '#/s/' + s.id + '/l/' + s.level : '#/s/' + s.id);
      }
    });
  }

  function setup() {
    const T = PILSA.SCHOOL_TYPES;
    const choice = (k, sub) => '<button class="choice" data-act="type" data-t="' + k + '">' +
      '<span class="av" style="--tint:' + T[k].tint + '" aria-hidden="true">' + pic(T[k].icon) + '</span>' +
      '<span><b>' + T[k].name + '</b><span class="sub">' + sub + '</span></span>' + ic('chevron-right', 'go') + '</button>';
    $app.innerHTML = '<div class="screen">' + hero(false) +
      '<main class="wrap"><div class="page-head"><h2>이 태블릿은 어디에서 쓰나요?</h2>' +
      '<p>처음 한 번만 고르면 돼요. 고른 곳에 맞는 수준을 먼저 보여 줘요. 나중에 선생님 화면의 설정에서 바꿀 수 있어요.</p></div>' +
      '<div class="choice-grid">' + choice('school', '수준 1~2를 먼저 보여 줘요') + choice('class', '수준 2~4를 먼저 보여 줘요') + '</div></main>' + orgFoot() + '</div>';
    bindActs($app, {
      type: (b) => {
        Store.settings.schoolType = b.dataset.t;
        Store.save();
        Store.requestPersist();
        route();
      }
    });
  }

  /* ---------- 수준 고르기 ---------- */
  function levelPicker(sid) {
    const stu = student(sid);
    if (!stu) return go('#/');
    const rec = recommended();
    const order = [1, 2, 3, 4];
    const prog = Store.progressOf(sid);
    $app.innerHTML = topbar({ back: '#/', backIcon: 'house', backLabel: '처음 화면', title: '수준을 골라요', stu }) +
      '<main class="wrap"><div class="levels" style="margin-top:26px">' +
      order.map((n) => {
        const L = level(n);
        const list = Store.sentencesOf(n);
        const done = list.filter((s) => prog[s.id]).length;
        const ex = list.slice(0, n === 1 ? 3 : 1).map((s) => firstLine(s.text)).join(', ');
        const isRec = rec.indexOf(n) >= 0;
        const badge = stu.level === n ? '내 수준' : (isRec ? '추천' : '');
        const pct = list.length ? Math.round(done / list.length * 100) : 0;
        return '<button class="level-card' + (isRec ? '' : ' other') + '" style="' + lvStyle(L) + '" data-act="nav" data-to="#/s/' + esc(sid) + '/l/' + n + '">' +
          (badge ? '<span class="badge">' + badge + '</span>' : '') +
          '<span class="lv-pic" aria-hidden="true">' + pic(L.icon) + '</span><span class="lv">수준 ' + n + '</span>' +
          '<span class="nm">' + esc(L.name) + '</span><span class="ex">' + esc(ex) + '</span>' +
          '<span class="foot"><span class="bar"><i style="width:' + pct + '%"></i></span>' + done + ' / ' + list.length + '</span></button>';
      }).join('') + '</div></main>';
    bindActs($app, {});
  }

  /* ---------- 문장 목록 ---------- */
  function sentenceList(sid, nStr) {
    const n = +nStr;
    const stu = student(sid);
    if (!stu) return go('#/');
    const L = level(n);
    const list = Store.sentencesOf(n);
    const prog = Store.progressOf(sid);
    const done = list.filter((s) => prog[s.id]).length;
    const next = list.find((s) => !prog[s.id]) || list[0];
    const back = stu.level ? '#/' : '#/s/' + sid;
    const pct = list.length ? Math.round(done / list.length * 100) : 0;
    $app.innerHTML = topbar({ back, backIcon: stu.level ? 'house' : 'chevron-left', backLabel: stu.level ? '처음 화면' : '수준 고르기', title: '수준 ' + n + ' · ' + L.name, stu }) +
      '<main class="wrap" style="' + lvStyle(L) + '"><div class="list-head">' +
      (next ? '<button class="btn primary lg" data-act="write" data-id="' + esc(next.id) + '">' + ic('play') + (done ? '이어서 쓰기' : '시작하기') + '</button>' : '') +
      '<div class="list-prog"><span class="bar"><i style="width:' + pct + '%"></i></span>' + done + ' / ' + list.length + ' 썼어요</div>' +
      '<span class="grow"></span>' +
      '<div class="segmented" role="group" aria-label="수준 바꾸기">' +
      [1, 2, 3, 4].map((k) => '<button class="' + (k === n ? 'on' : '') + '" data-act="nav" data-to="#/s/' + esc(sid) + '/l/' + k + '" aria-label="수준 ' + k + '"' + (k === n ? ' aria-current="true"' : '') + '>' + k + '</button>').join('') +
      '</div></div>' +
      '<div class="sent-grid">' +
      list.map((s, i) => {
        const p = prog[s.id];
        return '<button class="sent-card' + (p ? ' done' : '') + '" data-act="write" data-id="' + esc(s.id) + '">' +
          '<span class="no">' + (i + 1) + '</span><span class="pbox" aria-hidden="true">' + pic(s.emoji) + '</span>' +
          '<span><span class="tx">' + esc(firstLine(s.text)) + '</span>' + (s.source ? '<span class="src">' + esc(s.source) + '</span>' : '') + '</span>' +
          (p ? '<span class="done-mark" role="img" aria-label="다 씀">' + pic(p.sticker || '⭐') + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
      (list.length ? '' : '<p class="hint">이 수준에 보이는 문장이 없어요.</p>') + '</main>';
    bindActs($app, { write: (b) => go('#/s/' + sid + '/w/' + b.dataset.id) });
  }

  /* ---------- 따라 쓰기 ---------- */
  function writeScreen(sid, id) {
    const stu = student(sid);
    const s = Store.sentence(id);
    if (!stu || !s) return go('#/');
    const st = Store.settings;
    const list = Store.sentencesOf(s.level);
    const idx = list.findIndex((x) => x.id === id);
    let mode = stu.mode === 'copy' ? 'copy' : 'trace';
    let started = Date.now();
    let overlay = null, confetti = null, nudgeT = null;
    document.body.classList.add('writing');
    const canListen = Sound.canSpeak && st.tts;

    const L = level(s.level);
    $app.innerHTML = '<div class="write" style="' + lvStyle(L) + '">' +
      '<div class="write-top">' +
      '<button class="icon-btn" data-act="nav" data-to="#/s/' + esc(sid) + '/l/' + s.level + '" aria-label="문장 목록으로">' + ic('chevron-left') + '</button>' +
      '<div class="model"><span class="pbox" aria-hidden="true">' + pic(s.emoji) + '</span><div style="min-width:0"><div class="tx">' + esc(oneLine(s.text)) + '</div>' +
      (s.source ? '<div class="src">' + esc(s.source) + '</div>' : '') + '</div></div>' +
      (canListen ? '<button class="listen" data-act="listen" aria-label="소리로 듣기">' + ic('volume-2') + '<span>듣기</span></button>' : '') +
      (idx >= 0 ? '<span class="count">' + (idx + 1) + ' / ' + list.length + '</span>' : '') +
      '</div>' +
      '<div class="stage" id="stage"><div class="page-dots" id="dots"></div></div>' +
      '<div class="write-tools">' +
      '<div class="tool-group">' +
      '<button class="tool" data-act="undo" aria-label="한 획 지우기">' + ic('undo-2') + '<span class="lbl">지우기</span></button>' +
      '<button class="tool" data-act="clear" aria-label="이 줄 다 지우기">' + ic('eraser') + '<span class="lbl">다 지우기</span></button></div>' +
      '<div class="swatches" role="group" aria-label="펜 색">' +
      COLORS.map((c, i) => '<button class="swatch' + (i === 0 ? ' on' : '') + '" style="--c:' + c.v + '" data-act="color" data-c="' + c.v + '" aria-label="' + c.n + ' 펜" aria-pressed="' + (i === 0) + '"></button>').join('') +
      '</div>' +
      '<div class="segmented mode" role="group" aria-label="쓰기 방식">' +
      '<button data-act="setmode" data-m="trace">' + ic('pen-line') + '<span class="lbl">따라 쓰기</span></button>' +
      '<button data-act="setmode" data-m="copy">' + ic('eye') + '<span class="lbl">보고 쓰기</span></button></div>' +
      '<span class="grow"></span>' +
      '<div class="nav-group"><button class="tool hidden" data-act="prev" id="prevBtn" aria-label="앞 줄">' + ic('arrow-left') + '<span class="lbl">앞 줄</span></button>' +
      '<button class="btn primary xl" data-act="next" id="nextBtn"></button></div>' +
      '</div></div>';

    const stage = document.getElementById('stage');
    const dots = document.getElementById('dots');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    let status = { page: 0, pages: 1 };

    function paintMode() {
      $app.querySelectorAll('[data-act="setmode"]').forEach((b) => {
        const on = b.dataset.m === mode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    }
    function onChange(stt) {
      status = stt;
      dots.innerHTML = stt.pages > 1 ? Array.from({ length: stt.pages }, (_, i) => '<i' + (i === stt.page ? ' class="on"' : '') + '></i>').join('') : '';
      prevBtn.classList.toggle('hidden', stt.page === 0);
      nextBtn.innerHTML = stt.page < stt.pages - 1 ? '다음 줄' + ic('arrow-right') : ic('check') + '다 썼어요';
    }
    paintMode();
    const pad = new TracePad(stage, { text: s.text, level: s.level, mode, tone: st.guideTone, penWidth: st.penWidth, onChange });

    function nudge(msg) {
      const old = stage.querySelector('.nudge'); if (old) old.remove();
      const n = document.createElement('div'); n.className = 'nudge'; n.setAttribute('role', 'status');
      n.innerHTML = ic('pen-line') + '<span>' + esc(msg) + '</span>';
      stage.appendChild(n);
      clearTimeout(nudgeT); nudgeT = setTimeout(() => n.remove(), 2200);
      Sound.speak(msg);
    }

    const nextSentence = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;

    function finish() {
      const sticker = pick(PILSA.STICKERS);
      const image = pad.exportImage(900);
      const rec = {
        id: Store.uid('r'), studentId: sid, studentName: stu.name, sentenceId: s.id, text: s.text, level: s.level,
        mode: pad.mode, createdAt: Date.now(), seconds: Math.round((Date.now() - started) / 1000),
        sticker, image, coverage: Math.round(pad.inkedCellRatio() * 100)
      };
      Store.addRecord(rec);
      Store.markDone(sid, s.id, sticker);
      celebrate(sticker);
    }

    function celebrate(sticker) {
      const praise = pick(PILSA.PRAISE);
      const who = sid === 'guest' ? '' : calling(stu.name) + ', ';
      overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = '<div class="cheer"><div class="cheer-pic" aria-hidden="true">' + pic(sticker) + '</div>' +
        '<h2>' + esc(who + praise) + '</h2>' +
        '<p class="got">' + pic('⭐') + '<span>스티커를 받았어요 · 모두 ' + Store.stickerCount(sid) + '개</span></p><div class="row">' +
        (nextSentence ? '<button class="btn primary xl" data-c="next">다음 문장' + ic('arrow-right') + '</button>' : '<button class="btn primary xl" data-c="list">' + ic('check') + '이 수준을 다 썼어요</button>') +
        '<button class="btn soft lg" data-c="again">' + ic('rotate-ccw') + '한 번 더</button>' +
        '<button class="btn soft lg" data-c="list">' + ic('layout-grid') + '목록</button></div></div>';
      document.body.appendChild(overlay);
      overlay.addEventListener('click', (e) => {
        const b = e.target.closest('[data-c]'); if (!b) return;
        const c = b.dataset.c;
        if (c === 'next' && nextSentence) go('#/s/' + sid + '/w/' + nextSentence.id);
        else if (c === 'list') go('#/s/' + sid + '/l/' + s.level);
        else if (c === 'again') { closeCheer(); pad.clearAll(); started = Date.now(); }
      });
      const fb = overlay.querySelector('.btn'); if (fb) fb.focus();
      if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const hues = ['#3e63dd', '#f2b526', '#23905d', '#e5484d', '#8e6ae0', '#12a594', '#ff8a4c'];
        confetti = document.createElement('div');
        confetti.className = 'confetti';
        confetti.setAttribute('aria-hidden', 'true');
        confetti.innerHTML = Array.from({ length: 46 }, () => '<i class="' + (Math.random() < 0.35 ? 'c' : '') + '" style="left:' + (Math.random() * 100).toFixed(1) + '%;background:' + pick(hues) +
          ';--dx:' + Math.round(Math.random() * 160 - 80) + 'px;--rot:' + Math.round(360 + Math.random() * 540) + 'deg;animation-duration:' +
          (2.4 + Math.random() * 1.8).toFixed(2) + 's;animation-delay:' + (Math.random() * 0.5).toFixed(2) + 's"></i>').join('');
        document.body.appendChild(confetti);
        setTimeout(() => { if (confetti) { confetti.remove(); confetti = null; } }, 4800);
      }
      Sound.chime();
      setTimeout(() => Sound.speak(who + praise), 450);
    }
    function closeCheer() {
      if (overlay) { overlay.remove(); overlay = null; }
      if (confetti) { confetti.remove(); confetti = null; }
    }

    bindActs($app, {
      listen: () => Sound.speak(s.text),
      undo: () => pad.undo(),
      clear: () => pad.clearPage(),
      color: (b) => {
        pad.setColor(b.dataset.c);
        $app.querySelectorAll('.swatch').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      },
      setmode: (b) => {
        if (b.dataset.m === mode) return;
        mode = b.dataset.m === 'copy' ? 'copy' : 'trace';
        paintMode(); pad.setMode(mode);
      },
      prev: () => pad.setPage(status.page - 1),
      next: () => {
        if (!pad.hasInk(status.page)) { nudge(mode === 'copy' ? '먼저 빈칸에 글씨를 써 보세요' : '먼저 글씨를 따라 써 보세요'); return; }
        if (status.page < status.pages - 1) { pad.setPage(status.page + 1); Sound.tick(); return; }
        finish();
      }
    });

    let speakT = null;
    if (canListen) speakT = setTimeout(() => Sound.speak(s.text), 500);
    return () => { clearTimeout(speakT); clearTimeout(nudgeT); closeCheer(); pad.destroy(); };
  }

  /* ---------- 스티커 판 ---------- */
  function stickerBoard(sid) {
    const stu = student(sid);
    if (!stu) return go('#/');
    const back = stu.level ? '#/s/' + sid + '/l/' + stu.level : '#/s/' + sid;
    $app.innerHTML = topbar({ back, title: '내 스티커', stu }) +
      '<main class="wrap"><div class="page-head"><h2 id="stTitle">스티커를 모아요</h2><p id="stSub">따라 쓰기를 끝낼 때마다 스티커가 하나씩 생겨요.</p></div>' +
      '<section class="panel"><div class="sticker-board" id="board"></div></section></main>';
    bindActs($app, {});
    Store.listRecords(sid).then((rows) => {
      const board = document.getElementById('board');
      if (!board) return;
      const n = rows.length;
      document.getElementById('stTitle').textContent = n ? '스티커 ' + n + '개를 모았어요' : '아직 스티커가 없어요';
      if (n) document.getElementById('stSub').textContent = '정말 잘하고 있어요. 다음 스티커도 모아 볼까요?';
      const total = Math.max(20, Math.ceil((n + 1) / 10) * 10);
      let html = rows.map((r) => '<div class="st" title="' + esc(dayLabel(r.createdAt)) + '">' + pic(r.sticker || '⭐') + '</div>').join('');
      for (let i = n; i < total; i++) html += '<div class="st empty" aria-hidden="true"></div>';
      board.innerHTML = html;
    });
  }

  /* ---------- 선생님 ---------- */
  const T_NAV = [
    ['students', 'users', '학생'], ['sentences', 'book-open-text', '문장'], ['records', 'chart-column', '학습 기록'],
    ['print', 'printer', '학습지 만들기'], ['settings', 'settings', '설정'], ['help', 'circle-help', '사용 안내']
  ];

  function teacher(tab) {
    tab = tab || 'students';
    if (Store.settings.pin && !teacherUnlocked) {
      $app.innerHTML = '<div class="screen">' + hero(false) + '<main class="wrap"><div class="page-head"><h2>선생님 화면</h2><p>비밀번호를 눌러 주세요.</p></div></main>' + orgFoot() + '</div>';
      pinGate();
      return;
    }
    const fns = { students: tStudents, sentences: tSentences, records: tRecords, print: tPrint, settings: tSettings, help: tHelp };
    if (!fns[tab]) return go('#/t');
    $app.innerHTML = '<div class="t-layout"><nav class="t-nav" aria-label="선생님 메뉴">' +
      '<div class="brand"><span class="logo sm" aria-hidden="true">또</span><span><b>또박또박</b><small>선생님 화면</small></span></div>' +
      T_NAV.map(([k, icon, nm]) => '<a href="#/t/' + k + '" class="' + (k === tab ? 'on' : '') + '"' + (k === tab ? ' aria-current="page"' : '') + '>' + ic(icon) + nm + '</a>').join('') +
      '<span class="spacer"></span><div class="t-org">' + ORG_LOGO + '</div><a href="#/">' + ic('arrow-left') + '학생 화면으로</a></nav>' +
      '<main class="t-main" id="tmain"></main></div>';
    const el = document.getElementById('tmain');
    return fns[tab](el);
  }

  function pinPad(title, onDone, onCancel) {
    let val = '';
    const m = openModal('<h3>' + esc(title) + '</h3><div class="pin-dots" aria-live="polite">' + '<i></i>'.repeat(4) + '</div>' +
      '<div class="pinpad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => '<button data-d="' + d + '">' + d + '</button>').join('') +
      '<button data-d="x" aria-label="취소">' + ic('x') + '</button><button data-d="0">0</button><button data-d="b" aria-label="하나 지우기">' + ic('delete') + '</button></div>', 'pin');
    const dots = m.el.querySelectorAll('.pin-dots i');
    const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < val.length));
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-d]'); if (!b) return;
      const d = b.dataset.d;
      if (d === 'x') { m.close(); if (onCancel) onCancel(); return; }
      if (d === 'b') { val = val.slice(0, -1); paint(); return; }
      if (val.length < 4) { val += d; paint(); }
      if (val.length === 4) {
        const v = val;
        setTimeout(() => {
          const ok = onDone(v);
          if (ok === false) { val = ''; paint(); m.el.querySelector('h3').textContent = '다시 눌러 주세요'; }
          else m.close();
        }, 150);
      }
    });
    return m;
  }

  function pinGate() {
    pinPad('선생님 비밀번호', (v) => {
      if (v !== Store.settings.pin) return false;
      teacherUnlocked = true;
      route();
      return true;
    }, () => go('#/'));
  }

  /* 학생 */
  function tStudents(el) {
    const list = Store.state.students;
    el.innerHTML = '<h2>학생</h2><p class="lead">학생마다 별명, 그림, 수준, 쓰기 방식을 정해요. 실명 대신 별명을 쓰면 개인정보 걱정을 줄일 수 있어요.</p>' +
      '<div class="toolbar"><button class="btn primary" data-act="add">' + ic('plus') + '학생 추가</button></div>' +
      '<div class="box">' + (list.length ? list.map((s) =>
        '<div class="trow">' + avatarHTML(s.avatar) + '<div class="main"><b>' + esc(s.name) + '</b>' +
        '<small>수준 ' + s.level + ' ' + esc(level(s.level).name) + ' · ' + MODE_NAME[s.mode || 'trace'] + ' · 스티커 ' + Store.stickerCount(s.id) + '개</small></div>' +
        '<div class="acts"><button class="btn small soft" data-act="edit" data-id="' + esc(s.id) + '">수정</button>' +
        '<button class="btn small warn" data-act="del" data-id="' + esc(s.id) + '">삭제</button></div></div>').join('')
        : '<p class="hint">아직 등록한 학생이 없어요. 학생을 추가하면 첫 화면에 이름 카드가 생겨요.</p>') + '</div>';
    bindActs(el, {
      add: () => studentForm(null, () => tStudents(el)),
      edit: (b) => studentForm(student(b.dataset.id), () => tStudents(el)),
      del: (b) => {
        const s = student(b.dataset.id); if (!s) return;
        confirmBox(s.name + ' 학생을 지울까요?', '이 학생의 학습 기록과 스티커도 함께 지워져요.', '지우기', true).then((ok) => {
          if (!ok) return;
          Store.state.students = Store.state.students.filter((x) => x.id !== s.id);
          delete Store.state.progress[s.id];
          Store.save();
          Store.deleteRecordsOf(s.id).then(() => { toast('지웠어요.'); tStudents(el); });
        });
      }
    });
  }

  function seg(name, items, value) {
    return '<div class="seg">' + items.map(([v, label]) =>
      '<label><input type="radio" name="' + name + '" value="' + esc(v) + '"' + (String(v) === String(value) ? ' checked' : '') + '><span>' + label + '</span></label>').join('') + '</div>';
  }

  function studentForm(stu, done) {
    const isNew = !stu;
    const v = stu || { name: '', avatar: pick(PILSA.AVATARS), level: recommended()[0], mode: 'trace' };
    const m = openModal('<h3>' + (isNew ? '학생 추가' : '학생 수정') + '</h3><form id="sf">' +
      '<label class="field"><span>별명</span><input type="text" name="name" maxlength="12" value="' + esc(v.name) + '" placeholder="예: 하늘, 별님" required autocomplete="off"></label>' +
      '<div class="field"><span>그림</span><div class="seg av-pick">' + PILSA.AVATARS.map((a) =>
        '<label><input type="radio" name="avatar" value="' + a + '"' + (a === v.avatar ? ' checked' : '') + '><span>' + pic(a) + '</span></label>').join('') + '</div></div>' +
      '<div class="field"><span>수준</span>' + seg('level', PILSA.LEVELS.map((L) => [L.n, L.n + ' ' + L.name]), v.level) + '</div>' +
      '<div class="field"><span>쓰기 방식</span>' + seg('mode', [['trace', ic('pen-line') + '따라 쓰기 (연한 글씨 위에)'], ['copy', ic('eye') + '보고 쓰기 (빈칸에)']], v.mode || 'trace') + '</div>' +
      '<div class="row"><button type="button" class="btn soft" data-x="1">취소</button><button class="btn primary">저장</button></div></form>', 'wide');
    const f = m.el.querySelector('#sf');
    m.el.querySelector('[data-x]').onclick = () => m.close();
    f.onsubmit = (e) => {
      e.preventDefault();
      const name = f.name.value.trim();
      if (!name) { f.name.focus(); return; }
      const data = { name, avatar: f.avatar.value || '🐶', level: +f.level.value || 1, mode: f.mode.value === 'copy' ? 'copy' : 'trace' };
      if (isNew) Store.state.students.push(Object.assign({ id: Store.uid('s'), createdAt: Date.now() }, data));
      else Object.assign(stu, data);
      Store.save();
      m.close(); toast('저장했어요.'); done();
    };
  }

  /* 문장 */
  function tSentences(el) {
    const lvN = tState.sentLevel;
    const list = Store.sentencesOf(lvN, true);
    const hidden = Store.state.hidden;
    el.innerHTML = '<h2>문장</h2><p class="lead">기본 문장은 숨기거나 다시 보이게 할 수 있고, 우리 반 문장을 새로 넣을 수 있어요. 시처럼 줄을 나누려면 엔터로 줄을 바꿔 주세요.</p>' +
      '<div class="toolbar"><div class="segmented">' + PILSA.LEVELS.map((L) =>
        '<button class="' + (L.n === lvN ? 'on' : '') + '" data-act="lv" data-n="' + L.n + '">' + L.n + ' ' + L.name + '</button>').join('') +
      '</div><span class="grow"></span><button class="btn primary" data-act="add">' + ic('plus') + '문장 추가</button></div>' +
      '<div class="box" style="' + lvStyle(level(lvN)) + '">' + (list.length ? list.map((s) => {
        const off = hidden.indexOf(s.id) >= 0;
        return '<div class="trow' + (off ? ' off' : '') + '"><span class="pbox" aria-hidden="true">' + pic(s.emoji) + '</span><div class="main"><b>' + esc(oneLine(s.text)) + '</b>' +
          '<small>' + (s.builtin ? '<span class="tag">기본</span>' : '<span class="tag custom">우리 반</span>') + ' ' + esc(s.source || '') + (off ? ' · 숨김' : '') + '</small></div>' +
          '<div class="acts"><button class="btn small soft" data-act="try" data-id="' + esc(s.id) + '">써 보기</button>' +
          (s.builtin ? '<button class="btn small soft" data-act="toggle" data-id="' + esc(s.id) + '">' + (off ? '보이기' : '숨기기') + '</button>'
            : '<button class="btn small soft" data-act="edit" data-id="' + esc(s.id) + '">수정</button><button class="btn small warn" data-act="del" data-id="' + esc(s.id) + '">삭제</button>') +
          '</div></div>';
      }).join('') : '<p class="hint">이 수준에 문장이 없어요.</p>') + '</div>';
    bindActs(el, {
      lv: (b) => { tState.sentLevel = +b.dataset.n; tSentences(el); },
      add: () => sentenceForm(null, () => tSentences(el)),
      edit: (b) => sentenceForm(Store.state.custom.find((c) => c.id === b.dataset.id), () => tSentences(el)),
      del: (b) => confirmBox('이 문장을 지울까요?', '지운 문장은 학생 화면과 학습지에서 사라져요.', '지우기', true).then((ok) => {
        if (!ok) return;
        Store.state.custom = Store.state.custom.filter((c) => c.id !== b.dataset.id);
        Store.save(); tSentences(el);
      }),
      toggle: (b) => {
        const i = hidden.indexOf(b.dataset.id);
        if (i >= 0) hidden.splice(i, 1); else hidden.push(b.dataset.id);
        Store.save(); tSentences(el);
      },
      try: (b) => go('#/s/guest/w/' + b.dataset.id)
    });
  }

  function sentenceForm(c, done) {
    const isNew = !c;
    const v = c || { level: tState.sentLevel, text: '', emoji: '✏️', source: '' };
    const m = openModal('<h3>' + (isNew ? '문장 추가' : '문장 수정') + '</h3><form id="ef">' +
      '<div class="field"><span>수준</span>' + seg('level', PILSA.LEVELS.map((L) => [L.n, L.n + ' ' + L.name]), v.level) + '</div>' +
      '<label class="field"><span>문장</span><textarea name="text" maxlength="160" required placeholder="예: 오늘도 즐겁게 공부해요.">' + esc(v.text) + '</textarea></label>' +
      '<div class="field"><span>그림 (아래에서 고르거나 이모지를 직접 넣어요)</span><input type="text" name="emoji" maxlength="8" value="' + esc(v.emoji) + '" style="max-width:120px;font-size:28px;text-align:center">' +
      '<div class="seg av-pick" style="margin-top:6px">' + PILSA.EMOJI_PICKS.map((e) => '<label><input type="radio" name="ep" value="' + e + '"' + (e === v.emoji ? ' checked' : '') + '><span>' + pic(e) + '</span></label>').join('') + '</div></div>' +
      '<label class="field"><span>출처 (없으면 비워 두세요)</span><input type="text" name="source" maxlength="40" value="' + esc(v.source || '') + '" autocomplete="off"></label>' +
      '<div class="row"><button type="button" class="btn soft" data-x="1">취소</button><button class="btn primary">저장</button></div></form>', 'wide');
    const f = m.el.querySelector('#ef');
    m.el.querySelector('[data-x]').onclick = () => m.close();
    f.addEventListener('change', (e) => { if (e.target.name === 'ep') f.emoji.value = e.target.value; });
    f.onsubmit = (e) => {
      e.preventDefault();
      const text = f.text.value.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
      if (!text) { f.text.focus(); return; }
      const data = { level: +f.level.value || 1, text, emoji: f.emoji.value.trim() || '✏️', source: f.source.value.trim() };
      if (isNew) Store.state.custom.push(Object.assign({ id: Store.uid('c'), createdAt: Date.now() }, data));
      else Object.assign(c, data);
      tState.sentLevel = data.level;
      Store.save(); m.close(); toast('저장했어요.'); done();
    };
  }

  /* 학습 기록 */
  function tRecords(el) {
    const sel = tState.recStudent;
    const studs = Store.state.students;
    const who = (id) => id === 'guest' ? '손님' : ((student(id) || {}).name || '지운 학생');
    el.innerHTML = '<h2>학습 기록</h2><p class="lead">학생이 "다 썼어요"를 누를 때마다 쓴 글씨가 그림으로 저장돼요. 기록은 이 기기 안에만 있어요.</p>' +
      '<div class="toolbar"><div class="chips">' +
      [['all', '', '전체']].concat(studs.map((s) => [s.id, s.avatar, s.name])).concat([['guest', '✏️', '손님']]).map(([id, av, nm]) =>
        '<button class="chip' + (id === sel ? ' on' : '') + '" data-act="who" data-id="' + esc(id) + '">' + (av ? pic(av) : '') + esc(nm) + '</button>').join('') +
      '</div><span class="grow"></span><button class="btn small soft" data-act="csv">' + ic('file-spreadsheet') + '표로 저장(CSV)</button><button class="btn small primary" data-act="print">' + ic('printer') + '기록 인쇄</button></div>' +
      '<div id="recBody"><p class="hint">불러오는 중…</p></div>';
    let rows = [];
    bindActs(el, {
      who: (b) => { tState.recStudent = b.dataset.id; tState.recLimit = 60; tRecords(el); },
      more: () => { tState.recLimit += 60; paint(); },
      open: (b) => {
        const r = rows.find((x) => x.id === b.dataset.id); if (!r) return;
        const m = openModal('<h3>' + esc(oneLine(r.text)) + '</h3><p>' + esc(who(r.studentId)) + ' · ' + fullLabel(r.createdAt) + ' · 수준 ' + r.level + ' · ' + MODE_NAME[r.mode] +
          (r.seconds ? ' · ' + Math.max(1, Math.round(r.seconds / 60)) + '분' : '') + '</p>' +
          (r.image ? '<img alt="쓴 글씨" src="' + esc(r.image) + '" style="width:100%;border-radius:16px;box-shadow:inset 0 0 0 1px var(--line);border:1px solid var(--line)">' : '') +
          '<div class="row"><button class="btn warn" data-r="del">' + ic('trash-2') + '기록 지우기</button><button class="btn primary" data-r="x">닫기</button></div>', 'wide');
        m.el.addEventListener('click', (e) => {
          const b2 = e.target.closest('[data-r]'); if (!b2) return;
          if (b2.dataset.r === 'x') return m.close();
          confirmBox('이 기록을 지울까요?', '지운 기록은 되돌릴 수 없어요.', '지우기', true).then((ok) => {
            if (!ok) return;
            Store.deleteRecord(r.id).then(() => { m.close(); toast('지웠어요.'); tRecords(el); });
          });
        });
      },
      csv: () => {
        const head = ['날짜', '시간', '학생', '수준', '문장', '쓰기 방식', '걸린 시간(초)', '칸 채움(%)'];
        const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
        const lines = [head.join(',')].concat(rows.map((r) => [dayKey(r.createdAt), timeLabel(r.createdAt), who(r.studentId), r.level, oneLine(r.text), MODE_NAME[r.mode], r.seconds || '', r.coverage == null ? '' : r.coverage].map(q).join(',')));
        download('또박또박-기록-' + dayKey(Date.now()) + '.csv', '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
      },
      print: () => {
        if (!rows.length) { toast('인쇄할 기록이 없어요.'); return; }
        const recs = rows.slice(0, 60).map((r) => ({ image: r.image, text: r.text, level: r.level, when: fullLabel(r.createdAt), modeName: MODE_NAME[r.mode] }));
        const first = rows[rows.length - 1], last = rows[0];
        printPages(Worksheet.portfolio(recs, {
          title: (sel === 'all' ? '전체 학생' : who(sel)) + ' 학습 기록',
          subtitle: '또박또박 따라 쓰기',
          range: dayLabel(Math.min(first.createdAt, last.createdAt)) + ' ~ ' + dayLabel(Math.max(first.createdAt, last.createdAt))
        }));
      }
    });
    function paint() {
      const body = document.getElementById('recBody'); if (!body) return;
      const wk = weekStart(), td = todayStart();
      const stats = '<div class="stats">' +
        '<div class="stat"><b>' + rows.length + '</b><span>모두 쓴 문장</span></div>' +
        '<div class="stat"><b>' + rows.filter((r) => r.createdAt >= wk).length + '</b><span>이번 주</span></div>' +
        '<div class="stat"><b>' + rows.filter((r) => r.createdAt >= td).length + '</b><span>오늘</span></div>' +
        '<div class="stat"><b>' + (rows.length ? dayLabel(rows[0].createdAt).replace(/ \(.\)/, '') : '-') + '</b><span>마지막으로 쓴 날</span></div></div>';
      if (!rows.length) { body.innerHTML = stats + '<p class="hint">아직 기록이 없어요.</p>'; return; }
      let html = stats, lastDay = '';
      const shown = rows.slice(0, tState.recLimit);
      let open = false;
      shown.forEach((r) => {
        const k = dayKey(r.createdAt);
        if (k !== lastDay) {
          if (open) html += '</div>';
          html += '<div class="day-head">' + dayLabel(r.createdAt) + '</div><div class="rec-grid">';
          open = true; lastDay = k;
        }
        html += '<button class="rec" data-act="open" data-id="' + esc(r.id) + '"><div class="img">' + (r.image ? '<img alt="" loading="lazy" src="' + esc(r.image) + '">' : '') + '</div>' +
          '<div class="meta"><b>' + esc(oneLine(r.text)) + '</b><small>' + esc(who(r.studentId)) + ' · ' + timeLabel(r.createdAt) + ' · 수준 ' + r.level + ' · ' + MODE_NAME[r.mode] + '</small></div></button>';
      });
      if (open) html += '</div>';
      if (rows.length > shown.length) html += '<div style="text-align:center;margin-top:18px"><button class="btn soft" data-act="more">더 보기 (' + (rows.length - shown.length) + '개 남음)</button></div>';
      body.innerHTML = html;
    }
    Store.listRecords(sel === 'all' ? null : sel).then((r) => { rows = r; paint(); });
  }

  /* 학습지 만들기 */
  function tPrint(el) {
    if (!tState.ws) {
      const lv0 = recommended()[0];
      tState.ws = { level: lv0, trace: 2, copy: 1, size: '', tone: 'light', emoji: true, name: true, sel: {} };
    }
    const o = tState.ws;
    const sizeFor = (n) => (n <= 2 ? 'l' : 'm');
    el.innerHTML = '<h2>학습지 만들기</h2><p class="lead">문장을 골라 A4 따라 쓰기 학습지를 만들어요. 인쇄하거나 PDF로 저장해서 연필로 따라 쓸 수 있어요.</p>' +
      (inFrame ? '<div class="note">지금은 미리 보기 화면이라 인쇄 버튼이 동작하지 않을 수 있어요. 정식 웹사이트 주소에서는 바로 인쇄돼요.</div>' : '') +
      '<div class="print-layout"><div class="box" id="wsCtl"></div><div class="preview" id="wsPrev" aria-label="학습지 미리 보기"></div></div>';
    const ctl = document.getElementById('wsCtl');
    const prev = document.getElementById('wsPrev');

    function selected() {
      const list = Store.sentencesOf(o.level);
      if (!o.sel[o.level]) o.sel[o.level] = list.slice(0, o.level === 1 ? 6 : 3).map((s) => s.id);
      const ids = o.sel[o.level];
      return list.filter((s) => ids.indexOf(s.id) >= 0);
    }
    function opts() {
      const L = level(o.level);
      return { size: o.size || sizeFor(o.level), trace: o.trace, copy: o.copy, tone: o.tone, emoji: o.emoji, name: o.name, title: '또박또박 따라 쓰기', subtitle: '수준 ' + L.n + ' · ' + L.name };
    }
    function pages() { return Worksheet.worksheet(selected(), opts()); }
    function paintCtl() {
      const list = Store.sentencesOf(o.level);
      selected();
      const ids = o.sel[o.level];
      ctl.innerHTML =
        '<div class="field"><span>수준</span>' + seg('w-level', PILSA.LEVELS.map((L) => [L.n, L.n + ' ' + L.name]), o.level) + '</div>' +
        '<div class="field"><span>문장 고르기 (' + ids.length + '개)</span><div class="toolbar" style="margin:0"><button type="button" class="btn small soft" data-act="all">모두 고르기</button><button type="button" class="btn small soft" data-act="none">모두 빼기</button></div>' +
        '<div class="check-list">' + list.map((s) => '<label><input type="checkbox" name="w-s" value="' + esc(s.id) + '"' + (ids.indexOf(s.id) >= 0 ? ' checked' : '') + '>' + pic(s.emoji) + '<span>' + esc(oneLine(s.text)) + '</span></label>').join('') + '</div></div>' +
        '<div class="field"><span>따라 쓰기 줄 (연한 글씨)</span>' + seg('w-trace', [[0, '없음'], [1, '1번'], [2, '2번'], [3, '3번']], o.trace) + '</div>' +
        '<div class="field"><span>보고 쓰기 줄 (빈칸)</span>' + seg('w-copy', [[0, '없음'], [1, '1번'], [2, '2번']], o.copy) + '</div>' +
        '<div class="field"><span>칸 크기</span>' + seg('w-size', [['l', '크게'], ['m', '보통'], ['s', '작게']], o.size || sizeFor(o.level)) + '</div>' +
        '<div class="field"><span>연한 글씨 진하기</span>' + seg('w-tone', [['light', '연하게'], ['medium', '보통'], ['dark', '진하게']], o.tone) + '</div>' +
        '<div class="field"><span>넣을 것</span><div class="seg">' +
        '<label><input type="checkbox" name="w-emoji"' + (o.emoji ? ' checked' : '') + '><span>그림</span></label>' +
        '<label><input type="checkbox" name="w-name"' + (o.name ? ' checked' : '') + '><span>이름·날짜 칸</span></label></div></div>' +
        '<button type="button" class="btn primary lg" style="width:100%" data-act="print">' + ic('printer') + '인쇄하기</button>' +
        '<p class="hint" style="margin-top:12px">인쇄 창에서 용지는 A4, 배율은 기본값(100%)으로 두세요. 대상(프린터)에서 "PDF로 저장"을 고르면 파일로 저장돼요.</p>';
    }
    function paintPrev() {
      const ps = pages();
      const w = Math.max(240, prev.clientWidth - 36);
      const k = Math.min(1, w / 793.7);
      prev.innerHTML = ps.length && selected().length ? ps.map((p) =>
        '<div class="sheet-wrap" style="width:' + (793.7 * k) + 'px;height:' + (1122.5 * k) + 'px"><div style="transform:scale(' + k + ');transform-origin:0 0;width:210mm">' + p + '</div></div>').join('')
        : '<p class="hint" style="text-align:center;padding:40px 0">왼쪽에서 문장을 골라 주세요.</p>';
    }
    ctl.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'w-level') { o.level = +t.value; o.size = ''; paintCtl(); }
      else if (t.name === 'w-s') {
        const ids = o.sel[o.level];
        const i = ids.indexOf(t.value);
        if (t.checked && i < 0) ids.push(t.value);
        if (!t.checked && i >= 0) ids.splice(i, 1);
        ctl.querySelector('.field:nth-child(2) > span').textContent = '문장 고르기 (' + ids.length + '개)';
      }
      else if (t.name === 'w-trace') o.trace = +t.value;
      else if (t.name === 'w-copy') o.copy = +t.value;
      else if (t.name === 'w-size') o.size = t.value;
      else if (t.name === 'w-tone') o.tone = t.value;
      else if (t.name === 'w-emoji') o.emoji = t.checked;
      else if (t.name === 'w-name') o.name = t.checked;
      if (o.trace === 0 && o.copy === 0) { o.trace = 1; paintCtl(); }
      paintPrev();
    });
    bindActs(ctl, {
      all: () => { o.sel[o.level] = Store.sentencesOf(o.level).map((s) => s.id); paintCtl(); paintPrev(); },
      none: () => { o.sel[o.level] = []; paintCtl(); paintPrev(); },
      print: () => {
        if (!selected().length) { toast('문장을 먼저 골라 주세요.'); return; }
        printPages(pages());
      }
    });
    paintCtl(); paintPrev();
    const onResize = () => paintPrev();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }

  /* 설정 */
  function tSettings(el) {
    const st = Store.settings;
    el.innerHTML = '<h2>설정</h2><p class="lead">바꾸면 바로 저장돼요. 이 설정은 이 기기에만 적용돼요.</p>' +
      '<div class="box"><h3 style="margin-top:0">학교 유형</h3>' + seg('schoolType', [['school', pic('🏫') + '특수학교 (수준 1~2 추천)'], ['class', pic('📚') + '특수학급 (수준 2~4 추천)']], st.schoolType) + '</div>' +
      '<div class="box"><h3 style="margin-top:0">소리</h3><div class="seg" style="margin-bottom:14px">' +
      '<label><input type="checkbox" name="tts"' + (st.tts ? ' checked' : '') + '><span>' + ic('volume-2') + '문장 읽어 주기</span></label>' +
      '<label><input type="checkbox" name="sfx"' + (st.sfx ? ' checked' : '') + '><span>' + ic('sparkles') + '칭찬 효과음</span></label></div>' +
      '<label class="field"><span>읽어 주는 빠르기: <b id="rateV">' + st.ttsRate.toFixed(2) + '</b></span><input type="range" name="ttsRate" min="0.6" max="1.2" step="0.05" value="' + st.ttsRate + '"></label>' +
      '<button class="btn small soft" data-act="hear">들어 보기</button> <span class="hint" id="voiceInfo"></span></div>' +
      '<div class="box"><h3 style="margin-top:0">따라 쓰기 화면</h3>' +
      '<div class="field"><span>연한 글씨 진하기</span>' + seg('guideTone', [['light', '연하게'], ['medium', '보통'], ['dark', '진하게']], st.guideTone) + '</div>' +
      '<div class="field"><span>펜 굵기</span>' + seg('penWidth', [['s', '가늘게'], ['m', '보통'], ['l', '굵게']], st.penWidth) + '</div></div>' +
      '<div class="box"><h3 style="margin-top:0">선생님 화면 비밀번호</h3><p class="hint">학생이 선생님 화면에 들어오지 못하게 숫자 4자리를 정할 수 있어요.</p>' +
      (st.pin ? '<button class="btn small soft" data-act="pin">비밀번호 바꾸기</button> <button class="btn small warn" data-act="nopin">비밀번호 없애기</button>' : '<button class="btn small primary" data-act="pin">비밀번호 만들기</button>') + '</div>' +
      '<div class="box"><h3 style="margin-top:0">백업과 옮기기</h3><p class="hint">학생, 문장, 기록을 파일 하나로 저장해요. 다른 태블릿에서 "백업 불러오기"를 하면 그대로 옮겨져요.</p>' +
      '<div class="seg" style="margin-bottom:12px"><label><input type="checkbox" name="withImg" checked><span>쓴 글씨 그림도 넣기</span></label></div>' +
      '<button class="btn small primary" data-act="backup">' + ic('download') + '백업 파일 저장</button> <label class="btn small soft" style="cursor:pointer">' + ic('upload') + '백업 불러오기<input type="file" accept=".json,application/json" name="restore" class="sr"></label>' +
      '<p class="hint" id="usage" style="margin-top:12px"></p></div>' +
      '<div class="box"><h3 style="margin-top:0">지우기</h3><button class="btn small warn" data-act="wipeRec">모든 학습 기록 지우기</button> <button class="btn small warn" data-act="reset">처음 상태로 되돌리기</button></div>';

    const info = document.getElementById('voiceInfo');
    const voiceText = () => {
      info.textContent = !Sound.canSpeak ? '이 기기는 읽어 주기를 지원하지 않아요.' :
        (Sound.hasKoreanVoice ? '이 기기에 한국어 음성이 있어요.' : '한국어 음성을 찾지 못하면 읽어 주기가 안 되거나 다른 목소리로 나올 수 있어요.');
    };
    voiceText(); setTimeout(voiceText, 1200);
    Store.estimate().then((e) => {
      const u = document.getElementById('usage');
      if (e && u && e.usage != null) u.textContent = '이 기기에서 쓰는 저장 공간: 약 ' + (e.usage / 1048576).toFixed(1) + 'MB';
    });

    el.onchange = (e) => {
      const t = e.target;
      if (t.name === 'restore') { restore(t.files && t.files[0]); t.value = ''; return; }
      if (t.name === 'withImg') return;
      if (t.type === 'checkbox') st[t.name] = t.checked;
      else if (t.name === 'ttsRate') st.ttsRate = +t.value;
      else st[t.name] = t.value;
      Store.save(); toast('저장했어요.');
    };
    el.oninput = (e) => { if (e.target.name === 'ttsRate') document.getElementById('rateV').textContent = (+e.target.value).toFixed(2); };

    function restore(file) {
      if (!file) return;
      confirmBox('백업을 불러올까요?', '지금 이 기기에 있는 학생, 문장, 기록이 백업 파일 내용으로 바뀌어요.', '불러오기', true).then((ok) => {
        if (!ok) return;
        const rd = new FileReader();
        rd.onload = () => {
          let obj = null;
          try { obj = JSON.parse(rd.result); } catch (err) { toast('파일을 읽지 못했어요.'); return; }
          Store.importData(obj).then(() => { toast('불러왔어요.'); tSettings(el); }, (err) => toast(err.message || '불러오지 못했어요.'));
        };
        rd.readAsText(file);
      });
    }

    bindActs(el, {
      hear: () => Sound.speak('나는 할 수 있어요. 천천히 해도 괜찮아요.'),
      pin: () => {
        pinPad('새 비밀번호 4자리', (v1) => {
          setTimeout(() => pinPad('한 번 더 눌러 주세요', (v2) => {
            if (v1 !== v2) { toast('두 번 누른 숫자가 달라요. 다시 해 주세요.'); return true; }
            st.pin = v1; Store.save(); teacherUnlocked = true; toast('비밀번호를 만들었어요.'); tSettings(el);
            return true;
          }), 200);
          return true;
        });
      },
      nopin: () => { st.pin = ''; Store.save(); toast('비밀번호를 없앴어요.'); tSettings(el); },
      backup: () => {
        const withImg = el.querySelector('[name=withImg]').checked;
        Store.exportData(withImg).then((data) => download('또박또박-백업-' + dayKey(Date.now()) + '.json', JSON.stringify(data), 'application/json'));
      },
      wipeRec: () => confirmBox('모든 학습 기록을 지울까요?', '학생과 문장은 그대로 두고, 쓴 글씨 기록과 스티커만 지워요.', '지우기', true).then((ok) => {
        if (!ok) return;
        Store.state.progress = {}; Store.save();
        Store.clearRecords().then(() => toast('기록을 지웠어요.'));
      }),
      reset: () => confirmBox('처음 상태로 되돌릴까요?', '학생, 우리 반 문장, 기록, 설정이 모두 지워져요. 먼저 백업 파일을 저장해 두면 안전해요.', '모두 지우기', true).then((ok) => {
        if (!ok) return;
        Store.resetAll().then(() => { teacherUnlocked = false; go('#/'); });
      })
    });
  }

  /* 사용 안내 */
  function tHelp(el) {
    el.innerHTML = '<div class="help"><h2>사용 안내</h2><p class="lead">처음 준비부터 인쇄, 기록 관리까지 한 번에 볼 수 있어요.</p>' +
      '<div class="box"><h3 style="margin-top:0">1. 처음 준비 (5분)</h3><ol>' +
      '<li>태블릿 브라우저로 이 웹사이트 주소를 열어요.</li>' +
      '<li>홈 화면에 추가해요. 아이패드는 사파리의 공유 버튼에서 "홈 화면에 추가", 갤럭시탭은 크롬 메뉴(⋮)에서 "홈 화면에 추가"를 눌러요. 앱처럼 화면 가득 열리고, 인터넷이 잠깐 끊겨도 써져요.</li>' +
      '<li>처음 화면에서 특수학교나 특수학급을 골라요.</li>' +
      '<li>선생님 화면의 "학생"에서 학생마다 별명, 그림, 수준, 쓰기 방식을 정해요.</li></ol></div>' +
      '<div class="box"><h3 style="margin-top:0">2. 수업에서</h3><ol>' +
      '<li>학생이 첫 화면에서 자기 그림 카드를 눌러요.</li>' +
      '<li>"시작하기"나 "이어서 쓰기"를 누르면 문장을 소리로 읽어 주고, 연한 글씨가 나와요.</li>' +
      '<li>손가락이나 펜으로 따라 쓰고 "다 썼어요"를 누르면 칭찬 스티커를 받아요.</li>' +
      '<li>잘못 쓰면 "지우기"(한 획)나 "다 지우기"를 눌러요. 펜을 쓰는 동안에는 손바닥이 닿아도 그려지지 않아요.</li>' +
      '<li>아래쪽의 "보고 쓰기"를 누르면 연한 글씨 없이 빈칸에 보고 써요. "따라 쓰기"를 누르면 다시 연한 글씨가 나와요.</li></ol></div>' +
      '<div class="box"><h3 style="margin-top:0">3. 학습지 인쇄</h3><ol>' +
      '<li>선생님 화면의 "학습지 만들기"에서 수준과 문장을 골라요.</li>' +
      '<li>따라 쓰기 줄(연한 글씨)과 보고 쓰기 줄(빈칸) 수, 칸 크기를 정해요.</li>' +
      '<li>"인쇄하기"를 누르고 용지는 A4, 배율은 기본값(100%)으로 인쇄해요. PDF로 저장해서 나눠 줄 수도 있어요.</li></ol></div>' +
      '<div class="box"><h3 style="margin-top:0">4. 기록과 개인정보</h3><ul>' +
      '<li>학생 이름, 문장, 쓴 글씨 기록은 이 태블릿 안에만 저장돼요. 인터넷의 다른 곳으로 보내지 않아요.</li>' +
      '<li>그래서 다른 태블릿에서는 기록이 보이지 않아요. 옮기려면 "설정"에서 백업 파일을 저장하고, 다른 태블릿에서 불러와요.</li>' +
      '<li>아이패드 사파리는 웹사이트를 오래(약 7일) 열지 않으면 저장한 내용을 지울 수 있어요. 홈 화면에 추가해서 쓰고, 한 달에 한 번쯤 백업 파일을 저장해 두세요.</li>' +
      '<li>브라우저의 방문 기록이나 웹사이트 데이터를 지우면 기록도 함께 지워져요.</li></ul></div>' +
      '<div class="box"><h3 style="margin-top:0">5. 문장과 글꼴</h3><ul>' +
      '<li>기본 문장 100개는 새로 쓴 문장, 속담, 저작권 보호기간이 끝난 시(김소월, 이육사, 윤동주, 정지용, 권태응)로 만들었어요.</li>' +
      '<li>글꼴은 Pretendard(SIL 오픈 폰트 라이선스 1.1)를 이 웹사이트에 맞게 줄인 "Ttobak Sans"를 써요.</li>' +
      '<li>그림은 Microsoft Fluent Emoji(MIT 라이선스), 아이콘은 Lucide(ISC 라이선스)를 써요. 그래서 어느 기기에서나 같은 모양으로 보여요.</li></ul></div></div>';
  }

  /* ---------- 시작 ---------- */
  /* 그림 파일을 못 불러오면(인터넷이 끊긴 채 처음 여는 그림 등) 기기의 이모지 글자로 바꿔 보여 줘요. */
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.classList.contains('pic') || !t.dataset.e) return;
    const sp = document.createElement('span');
    sp.className = t.className + ' pic-txt';
    sp.setAttribute('aria-hidden', 'true');
    sp.textContent = t.dataset.e;
    t.replaceWith(sp);
  }, true);
  window.addEventListener('hashchange', route);
  document.addEventListener('pointerdown', function unlockOnce() {
    Sound.unlock();
    document.removeEventListener('pointerdown', unlockOnce);
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !inFrame) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
  if (!Store.storageOK) setTimeout(() => toast('이 화면에서는 기록이 저장되지 않을 수 있어요.'), 800);
  route();
})();
