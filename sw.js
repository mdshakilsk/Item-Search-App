/* SHINSUNG PWA service worker (#10417) — lightweight offline cache for the
   standalone web deployment (Netlify / Cloudflare Pages / GitHub Pages).
   It is registered only on an https: host or localhost (see index.html), so
   Pickle's sandboxed mini-app WebView (file:// / custom scheme) never runs it.
   Strategy: network-first for every same-origin GET, falling back to the
   cached copy when offline; navigation falls back to index.html. */
var CACHE_NAME = "shinsung-pwa-v13"; /* v13 (#12522/#12541/#12583/#12621/#12638): 압력·속도 pill + 인젝션 압,속 / 가스배기 압력·속도 panel now follow the selected machine (highlightMachine) instead of the focused Excel columns — visible for ALL 353 items × 20 machines (71–90호기), incl. out-of-range machines (e.g. 2520431 mold 13 @ 82호기) and empty-grid items; 내 호기만 보기 / 전체 열 보기 (toggle-grid-cols) still only when the sheet has the machine's columns. Data Center cards + Detail 호기 범위 badge show 71–90호기 (legacy 71–80 / 81–90 half-range no longer shown as a limit; seed data untouched); editor 시트 미리보기 follows the active tab — 기본·사진 → 성형조건표 + 체크시트 together, 성형조건표 → Page 1 only, 체크시트 → Page 2 only. Also carries v12: Owner Master-PIN sheet cell editor (sheet_patch:*), icon-only intro buttons, home-dark-bg overscroll. */
/* previous: shinsung-pwa-v12 */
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
