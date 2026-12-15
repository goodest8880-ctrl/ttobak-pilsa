/* 소리: 문장 읽어 주기(기기에 있는 한국어 음성)와 칭찬 효과음 */
(function () {
  'use strict';
  var synth = window.speechSynthesis || null;
  var koVoice = null;
  var unlocked = false;
  var ctx = null;

  function pickVoice() {
    if (!synth) return;
    var vs = [];
    try { vs = synth.getVoices() || []; } catch (e) { vs = []; }
    var ko = vs.filter(function (v) { return /^ko/i.test(v.lang || ''); });
    // 기기 안 음성(오프라인)을 먼저, 그다음 아무 한국어 음성
    koVoice = ko.filter(function (v) { return v.localService; })[0] || ko[0] || null;
  }
  if (synth) {
    pickVoice();
    try { synth.addEventListener('voiceschanged', pickVoice); } catch (e) { synth.onvoiceschanged = pickVoice; }
  }

  function speakable(text) {
    return String(text || '')
      .replace(/[「」『』]/g, '')
      .replace(/\n+/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function speak(text, opts) {
    opts = opts || {};
    if (!synth || !Store.settings.tts) return false;
    try {
      synth.cancel();
      var u = new SpeechSynthesisUtterance(speakable(text));
      u.lang = 'ko-KR';
      if (koVoice) u.voice = koVoice;
      u.rate = opts.rate || Store.settings.ttsRate || 0.85;
      u.pitch = opts.pitch || 1.05;
      if (opts.onend) u.onend = opts.onend;
      synth.speak(u);
      return true;
    } catch (e) { return false; }
  }

  function stop() { try { if (synth) synth.cancel(); } catch (e) { /* ignore */ } }

  function audio() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { ctx = null; }
    return ctx;
  }

  /* 첫 터치 때 소리 잠금 풀기(아이패드 등) */
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    var a = audio();
    if (a && a.state === 'suspended') { try { a.resume(); } catch (e) { /* ignore */ } }
    if (synth) {
      try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ko-KR'; synth.speak(u); } catch (e) { /* ignore */ }
    }
  }

  function tone(a, freq, start, dur, type, gain) {
    var o = a.createOscillator();
    var g = a.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain || 0.18, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(a.destination);
    o.start(start); o.stop(start + dur + 0.05);
  }

  /* 칭찬 효과음: 도-미-솔-도 */
  function chime() {
    if (!Store.settings.sfx) return;
    var a = audio(); if (!a) return;
    try {
      if (a.state === 'suspended') a.resume();
      var t = a.currentTime + 0.02;
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        tone(a, f, t + i * 0.11, 0.45, 'triangle', 0.16);
      });
    } catch (e) { /* ignore */ }
  }
  function tick() {
    if (!Store.settings.sfx) return;
    var a = audio(); if (!a) return;
    try { tone(a, 880, a.currentTime + 0.01, 0.08, 'sine', 0.06); } catch (e) { /* ignore */ }
  }

  window.Sound = {
    speak: speak,
    stop: stop,
    chime: chime,
    tick: tick,
    unlock: unlock,
    get canSpeak() { return !!synth; },
    get hasKoreanVoice() { return !!koVoice; }
  };
})();
