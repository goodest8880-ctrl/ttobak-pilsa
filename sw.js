/* 오프라인에서도 열리도록 화면 파일을 기기에 저장해 둡니다. 파일을 바꾸면 VERSION을 올리세요. */
const VERSION = 'ttobak-v4';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css',
  './js/data.js', './js/ui.js', './js/store.js', './js/sound.js', './js/trace.js', './js/worksheet.js', './js/app.js',
  './fonts/ttobak-sans.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './img/dodam-logo.png', './img/dodam-mark.png', './icons/icon-maskable-512.png'
];

/* 그림 목록은 js/ui.js에 있어요. 그림은 하나씩 저장하고, 몇 개를 못 받아도 설치는 끝나요. */
let PICS = [];
try {
  importScripts('./js/ui.js');
  PICS = (self.UI && self.UI.PICS ? self.UI.PICS : []).map((k) => './pics/' + k + '.svg');
} catch (e) { PICS = []; }

/* 브라우저에 남아 있는 옛 파일 말고 새 파일을 받아요. */
const fresh = (u) => new Request(u, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(ASSETS.map(fresh)).then(() => Promise.all(PICS.map((u) => c.add(fresh(u)).catch(() => null)))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* 저장해 둔 파일을 바로 보여 주고, 뒤에서 새 파일로 바꿔 둡니다(느린 와이파이에서도 빨리 열리게). */
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => null);
        if (hit) { e.waitUntil(net); return hit; }
        return net.then((res) => res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error()));
      })
    )
  );
});
