/* SHINSUNG PWA service worker (#10417) — lightweight offline cache for the
   standalone web deployment (Netlify / Cloudflare Pages / GitHub Pages).
   It is registered only on an https: host or localhost (see index.html), so
   Pickle's sandboxed mini-app WebView (file:// / custom scheme) never runs it.
   Strategy: network-first for every same-origin GET, falling back to the
   cached copy when offline; navigation falls back to index.html. */
var CACHE_NAME = "shinsung-pwa-v19"; /* v19 (#13506): login-gate layout polish — the looping intro video stays dead-center in the full viewport on portrait iPhone (object-fit: contain, centered) and PC (object-fit: cover), and after 5.0 s the frosted-glass Company Login card pops up in the DEAD CENTER of the screen (scale .94 → 1 + fade, backdrop blur 18px, max-height 100dvh - 40px scroll) floating directly over the still-looping video; 🔊 sound toggle stays top-right under the safe area. */
/* previous: shinsung-pwa-v18 (#13181 / #13223 / #13226 / #13208 / #13213 / #13252 / #13385 / #13397): 30 s HD login-gate video + inline poster fallback + 5 s Company Login card (appLogin, salted SHA-256) → Home; Master-PIN-only Data Center; ZERO editing outside Data Center; SHIN-AI multilingual chat box; glossy 3D orange S logo + 83% icons. */
var PRECACHE = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "intro_v18.mp4",
  "intro_v18_poster.jpg",
  "shin_ai_mascot.jpg",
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
  /* v18 (#13181) — the 30 s intro video: iOS Safari sends HTTP Range requests
     (206 Partial Content). NEVER intercept / cache those: let the browser talk
     to the network directly so <video> seeking / looping never breaks. */
  var isVideo = /\.(mp4|webm|mov)$/i.test(url.pathname);
  var isRange = false;
  try { isRange = !!req.headers.get("range"); } catch (eR) { isRange = false; }
  if (isVideo && isRange) return;
  e.respondWith(
    fetch(req).then(function (res) {
      /* Only full 200 responses are cached — a 206 partial or an opaque /
         error response must never poison the cache. */
      if (res && res.status === 200) {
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
