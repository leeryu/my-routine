/* 배포 시 앱 파일 변경이 있으면 CACHE 버전을 올릴 것 (v1 → v2 …) */
const CACHE = 'routine-v25';
const CORE = [
  './',
  './index.html',
  './css/style.css',
  './js/storage-migration.js',
  './js/completion-sync.js',
  './js/progression.js',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

/* 네트워크 우선 → 성공 시 캐시 갱신, 실패(오프라인) 시 캐시 폴백.
   cache:'no-cache' = 브라우저 HTTP 캐시(GitHub Pages max-age=600)를 건너뛰고 서버에 재검증해서 배포 직후에도 새 파일을 받는다 */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(e.request)
          .then((r) => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())),
      ),
  );
});
