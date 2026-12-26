/* SHINSUNG PWA service worker (#10417) — lightweight offline cache for the
   standalone web deployment (Netlify / Cloudflare Pages / GitHub Pages).
   It is registered only on an https: host or localhost (see index.html), so
   Pickle's sandboxed mini-app WebView (file:// / custom scheme) never runs it.
   Strategy: network-first for every same-origin GET, falling back to the
   cached copy when offline; navigation falls back to index.html. */
var CACHE_NAME = "shinsung-pwa-v15"; /* v15 (#12837/#12077/#12851/#12895): Home Search Aa0 and any same-code 2+ distinct molds → 금형 선택 1, 2 … chips with a car/name hint (55499-S2AA0: 1 = LX3, MX5,MQ4i → id 28, 2 = TMA PE → id 106, on any 71–90호기) — only genuinely different records (no explicit trailing mold number, different 차종) split; 172 items get their REAL 금형 사진 from the user's Drive Excel workbooks (data/mold_images.js, 60 distinct photos deduped by hash, max 600px JPEG q70; custom std_patch:<id>.moldPhotoData always wins; items without a workbook mold photo stay empty); light sub-page top bars (detail-top / std-page-top) are solid opaque #eef3ee (var(--bg)) sticky bars with no backdrop blur, matching #sa-top-mask. Also carries v14: 가스 배출 label (21 langs), 결재 · 배포 card, 기존|변경|변경 rolling history + dates, A4 side margins 14px. */
/* previous: shinsung-pwa-v14 */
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
  "data/mold_images.js",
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
