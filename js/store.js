/* 저장소: 설정·학생·문장은 localStorage, 글씨 그림 기록은 IndexedDB.
 * 모든 자료는 이 기기(브라우저) 안에만 저장되고 서버로 보내지 않습니다. */
(function () {
  'use strict';
  var KEY = 'ttobak.v1';
  var state = null;
  var lsOK = true;

  function defaults() {
    return {
      version: 1,
      settings: {
        introSeen: false,      // 소개 페이지를 봤는지
        schoolType: null,      // 'school' | 'class'
        tts: true,             // 소리로 읽어 주기
        sfx: true,             // 효과음
        ttsRate: 0.85,
        guideTone: 'light',    // light | medium | dark
        penWidth: 'm',         // s | m | l
        pin: ''
      },
      students: [],            // {id, name, avatar, level, mode, createdAt}
      custom: [],              // {id, level, text, emoji, source, createdAt}
      hidden: [],              // 숨긴 기본 문장 id
      progress: {}             // progress[studentKey][sentenceId] = {n, last, sticker}
    };
  }

  function merge(base, obj) {
    if (!obj || typeof obj !== 'object') return base;
    var out = base;
    Object.keys(obj).forEach(function (k) {
      if (k === 'settings' && obj.settings && typeof obj.settings === 'object') {
        Object.keys(obj.settings).forEach(function (s) { out.settings[s] = obj.settings[s]; });
      } else if (k in out) {
        out[k] = obj[k];
      }
    });
    if (!Array.isArray(out.students)) out.students = [];
    if (!Array.isArray(out.custom)) out.custom = [];
    if (!Array.isArray(out.hidden)) out.hidden = [];
    if (!out.progress || typeof out.progress !== 'object') out.progress = {};
    return out;
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      state = merge(defaults(), raw ? JSON.parse(raw) : null);
    } catch (e) {
      lsOK = false;
      state = defaults();
    }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { lsOK = false; }
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------- 문장 ---------- */
  function builtinList() {
    return PILSA.BUILTIN.map(function (r) {
      return { id: r[0], level: r[1], text: r[2], emoji: r[3], source: r[4] || '', builtin: true };
    });
  }
  function allSentences(includeHidden) {
    var hidden = state.hidden;
    var list = builtinList().concat(state.custom.map(function (c) {
      return { id: c.id, level: c.level, text: c.text, emoji: c.emoji || '✏️', source: c.source || '', builtin: false };
    }));
    if (includeHidden) return list;
    return list.filter(function (s) { return hidden.indexOf(s.id) < 0; });
  }
  function sentencesOf(level, includeHidden) {
    return allSentences(includeHidden).filter(function (s) { return s.level === level; });
  }
  function sentence(id) {
    var list = allSentences(true);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ---------- 기록 (IndexedDB) ---------- */
  var dbPromise = null;
  var memRecords = [];   // IndexedDB를 못 쓸 때
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      try {
        if (!window.indexedDB) throw new Error('no idb');
        var req = indexedDB.open('ttobak', 1);
        req.onupgradeneeded = function () {
          var d = req.result;
          if (!d.objectStoreNames.contains('records')) {
            var s = d.createObjectStore('records', { keyPath: 'id' });
            s.createIndex('student', 'studentId', { unique: false });
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      } catch (e) { reject(e); }
    });
    dbPromise.catch(function () {});
    return dbPromise;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var t = d.transaction('records', mode);
        var store = t.objectStore('records');
        var out = fn(store);
        t.oncomplete = function () {
          resolve(out && typeof out === 'object' && ('readyState' in out) ? out.result : out);
        };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error); };
      });
    });
  }
  function addRecord(rec) {
    return tx('readwrite', function (s) { s.put(rec); }).catch(function () { memRecords.push(rec); });
  }
  function listRecords(studentId) {
    return tx('readonly', function (s) {
      return studentId ? s.index('student').getAll(studentId) : s.getAll();
    }).then(function (rows) { return rows || []; }, function () {
      return memRecords.filter(function (r) { return !studentId || r.studentId === studentId; });
    }).then(function (rows) {
      return rows.slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
    });
  }
  function getRecord(id) {
    return tx('readonly', function (s) { return s.get(id); }).catch(function () {
      for (var i = 0; i < memRecords.length; i++) if (memRecords[i].id === id) return memRecords[i];
      return null;
    });
  }
  function deleteRecord(id) {
    return tx('readwrite', function (s) { s.delete(id); }).catch(function () {
      memRecords = memRecords.filter(function (r) { return r.id !== id; });
    });
  }
  function deleteRecordsOf(studentId) {
    return listRecords(studentId).then(function (rows) {
      return Promise.all(rows.map(function (r) { return deleteRecord(r.id); }));
    });
  }
  function clearRecords() {
    return tx('readwrite', function (s) { s.clear(); }).catch(function () { memRecords = []; });
  }

  /* ---------- 진도 ---------- */
  function markDone(studentKey, sentenceId, sticker) {
    var p = state.progress[studentKey] || (state.progress[studentKey] = {});
    var e = p[sentenceId] || { n: 0 };
    e.n += 1; e.last = Date.now(); e.sticker = sticker;
    p[sentenceId] = e;
    save();
  }
  function progressOf(studentKey) { return state.progress[studentKey] || {}; }
  function stickerCount(studentKey) {
    var p = progressOf(studentKey), n = 0;
    Object.keys(p).forEach(function (k) { n += p[k].n || 0; });
    return n;
  }

  /* ---------- 백업 ---------- */
  function exportData(withImages) {
    return listRecords(null).then(function (rows) {
      return {
        app: 'ttobak-pilsa', version: 1, exportedAt: new Date().toISOString(),
        state: state,
        records: rows.map(function (r) {
          var c = {}; Object.keys(r).forEach(function (k) { c[k] = r[k]; });
          if (!withImages) delete c.image;
          return c;
        })
      };
    });
  }
  function importData(obj) {
    if (!obj || obj.app !== 'ttobak-pilsa' || !obj.state) return Promise.reject(new Error('형식이 맞지 않는 파일이에요.'));
    var seen = !!(state && state.settings && state.settings.introSeen);
    state = merge(defaults(), obj.state);
    if (seen) state.settings.introSeen = true;   // 이 기기에서 이미 본 소개 페이지는 다시 띄우지 않아요
    save();
    var recs = Array.isArray(obj.records) ? obj.records : [];
    return clearRecords().then(function () {
      return Promise.all(recs.map(function (r) { return r && r.id ? addRecord(r) : null; }));
    });
  }
  function resetAll() {
    state = defaults();
    save();
    return clearRecords();
  }

  function requestPersist() {
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    } catch (e) { /* ignore */ }
  }
  function estimate() {
    try {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
    } catch (e) { /* ignore */ }
    return Promise.resolve(null);
  }

  load();

  window.Store = {
    get state() { return state; },
    get settings() { return state.settings; },
    get storageOK() { return lsOK; },
    save: save,
    uid: uid,
    allSentences: allSentences,
    sentencesOf: sentencesOf,
    sentence: sentence,
    addRecord: addRecord,
    listRecords: listRecords,
    getRecord: getRecord,
    deleteRecord: deleteRecord,
    deleteRecordsOf: deleteRecordsOf,
    clearRecords: clearRecords,
    markDone: markDone,
    progressOf: progressOf,
    stickerCount: stickerCount,
    exportData: exportData,
    importData: importData,
    resetAll: resetAll,
    requestPersist: requestPersist,
    estimate: estimate
  };
})();
