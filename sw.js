/* SHINSUNG PWA service worker (#10417) — lightweight offline cache for the
   standalone web deployment (Netlify / Cloudflare Pages / GitHub Pages).
   It is registered only on an https: host or localhost (see index.html), so
   Pickle's sandboxed mini-app WebView (file:// / custom scheme) never runs it.
   Strategy: network-first for every same-origin GET, falling back to the
   cached copy when offline; navigation falls back to index.html. */
var CACHE_NAME = "shinsung-pwa-v14"; /* v14 (#12736/#12699/#12693/#12783): gas-vent label renamed to 가스 배출 across all 21 language packs (sl.gasVent; saved values + seed.js untouched); Data Center 성형조건표 editor groups 작성 · 검토 · 승인 · 배포본 into a bordered 결재 · 배포 card (se.secSign, 21 packs); 기존 | 변경 | 변경 rolling history — saving a changed field fills 변경1 → 변경2, and when both are full the window slides (기존 ← old 변경1, 변경1 ← old 변경2, 변경2 ← new) with YYYY-MM-DD save-date badges under each column header (전체 표 보기) and beside changed fields in the 기계 조건 editor, stored inside the synced cond_patch → __hist (Firebase sync + JSON backup); 성형조건표 A4 sheet side margins tightened (p1-frame left/right 108.78px → 14px, width 903.88 → 1094px, vertically centred). Also carries v13: 압력·속도 pill + panel for the selected machine on every item (353×20), Data Center + Detail 71–90호기 badges, 3-tab 시트 미리보기; v12 Owner sheet cell editor (sheet_patch:*). */
/* previous: shinsung-pwa-v13 */
var PRECACHE = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "intro.webp",
  "data/seed.js",
  "data/images.js",
  "data/i18n.js",
  "data/intro.js",
  "data/sync.js"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(PRECACHE.map(function (u) {
        return cache.add(new Request(u, { cache: "reload" })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE_NAME ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (!req || req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  /* Firebase Realtime Database (REST + SSE live stream) is ALWAYS network-only:
     it must never be cached or answered from the offline shell. */
  if (url.hostname === "firebasedatabase.app" || /(^|\.)firebasedatabase\.app$/i.test(url.hostname)) return;
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(req, copy).catch(function () {});
        });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === "navigate") return caches.match("index.html");
        return new Response("", { status: 504, statusText: "offline" });
      });
    })
  );
});
