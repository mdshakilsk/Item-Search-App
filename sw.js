/* SHINSUNG PWA service worker (#10417) — lightweight offline cache for the
   standalone web deployment (Netlify / Cloudflare Pages / GitHub Pages).
   It is registered only on an https: host or localhost (see index.html), so
   Pickle's sandboxed mini-app WebView (file:// / custom scheme) never runs it.
   Strategy: network-first for every same-origin GET, falling back to the
   cached copy when offline; navigation falls back to index.html. */
var CACHE_NAME = "shinsung-pwa-v16"; /* v16 (#12914/#12927/#12932/#12998/#13010): Owner-only 화면 문구 수정 expanded to ALL editor form labels & section headers (온도 설정 · 시간 설정 · 압력 · 노즐 · 설비 · 기본 정보 · 결재 · 개정; 14 → 49 labels, still label_patch:ko synced, per-label & all 기본값 복원); Owner-only Custom Table Builder (+ 새 표 pill next to ✏️ 편집 on Detail/Sheet/Check views and a card in Data Center → 백업 · 관리: create/edit/delete/reset custom tables, title, location P1/P2/Detail, scope 이 품목만/전체 공통, rows 1–12 × cols 1–6, header row + header colour, live preview, custom_tbl: prefix in BACKUP_PREFIXES, esc()-escaped, scaled to stay on ONE A4 landscape page); #12998 (IMG_8214) every mold-choice panel (Aa0 / 55499-S2AA0 too) uses the exact same compact number-only chips as 2520431 — no car-name hint text inside the buttons, no .has-hints wide stretch (1 → id 28 / 2 → id 106 intact); #13010 (IMG_8215) crisp circular ✕ clear button inside the Home search box right edge (hidden when empty; clears the query, resets the mold panel, keeps focus). */
/* previous: shinsung-pwa-v15 */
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
