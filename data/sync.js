/* SHINSUNG 실시간 동기화 — Firebase Realtime Database (REST + SSE), zero dependencies.
   Loaded before app.js. app.js calls window.__AAITTEM_SYNC__.start({ prefixes, onStatus, onRemoteChange }).

   Model:  <db>/shinsung_state/<encodedLocalStorageKey> = { v: "<localStorage string>", t: <ms> }
           or { d: true, t: <ms> } for a delete tombstone (newer t always wins).
   Only user-editable keys (the same keys JSON backup covers) are synced; UI
   language and this module's own timestamp map stay device-local.
   Offline-first: localStorage is the app's source of truth at boot; this module
   hydrates newer remote entries, streams live changes (EventSource on the
   Firebase REST endpoint) and falls back to polling only while the page is
   visible. Every request is guarded — if the host is unreachable (Pickle's
   sandboxed WebView has no network), the app just keeps working offline. */
(function () {
  "use strict";

  /* Same public Firebase client URL the user's project exposes (no secrets). */
  var DB_URL = ["https:", "//", "shinsung-item-search-default-rtdb", ".asia-southeast1.firebasedatabase.app"].join("");
  var ROOT = "shinsung_state";
  var META_KEY = "__shinsung_sync_meta_v1";
  var FLUSH_MS = 550;
  var POLL_MS = 8000;
  var RETRY_MS = 5000;
  var REQUEST_TIMEOUT_MS = 15000;

  var PREFIXES = [];
  var started = false;
  var applying = false;
  var flushing = false;
  var pulling = false;

  var pending = {};            /* key -> { v: string } | { d: true, t: number } */
  var meta = {};               /* key -> ms timestamp of the last known value/tombstone */
  var status = "connecting";   /* connecting | syncing | live | offline */
  var lastSyncAt = 0;
  var lastError = "";

  var es = null;
  var esOpen = false;
  var flushTimer = null;
  var pollTimer = null;
  var retryTimer = null;
  var flushWaiters = [];

  var hooks = { onStatus: null, onRemoteChange: null };

  /* ── key encoding: Firebase keys may not contain . $ # [ ] / ─────── */
  function encodeKey(k) {
    return String(k)
      .replace(/%/g, "%25")
      .replace(/\./g, "%2E")
      .replace(/\$/g, "%24")
      .replace(/#/g, "%23")
      .replace(/\[/g, "%5B")
      .replace(/\]/g, "%5D")
      .replace(/\//g, "%2F");
  }
  function decodeKey(s) {
    return String(s).replace(/%([0-9a-fA-F]{2})/g, function (m, h) {
      var c = String.fromCharCode(parseInt(h, 16));
      if (c === "%" || c === "." || c === "$" || c === "#" || c === "[" || c === "]" || c === "/") return c;
      return m;
    });
  }

  function isSyncKey(k) {
    if (!k || k === META_KEY) return false;
    for (var i = 0; i < PREFIXES.length; i++) {
      if (k.indexOf(PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  /* ── safe localStorage access ─────────────────────────────────────── */
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function lsAllKeys() {
    var out = [];
    try {
      var ls = window.localStorage;
      for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k) out.push(k); }
    } catch (e) {}
    return out;
  }
  function loadMeta() {
    meta = {};
    var raw = lsGet(META_KEY);
    if (!raw) return;
    try {
      var o = JSON.parse(raw);
      if (o && typeof o === "object" && !Array.isArray(o)) meta = o;
    } catch (e) { meta = {}; }
  }
  function saveMeta() { try { lsSet(META_KEY, JSON.stringify(meta)); } catch (e) {} }

  function countKeys(o) { var n = 0; for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) n++; return n; }

  function setStatus(s, err) {
    status = s;
    lastError = err || "";
    notifyStatus();
  }
  function notifyStatus() {
    if (!hooks.onStatus) return;
    try {
      hooks.onStatus({ status: status, lastSyncAt: lastSyncAt, error: lastError, pending: countKeys(pending) });
    } catch (e) {}
  }

  function hasXHR() { try { return typeof window.XMLHttpRequest === "function"; } catch (e) { return false; } }
  function onlineNow() {
    try { if (typeof navigator !== "undefined" && navigator.onLine === false) return false; } catch (e) {}
    return true;
  }

  /* ── tiny XHR helper (no Promise dependency, safe in every WebView) ── */
  function request(method, url, body, cb) {
    if (!hasXHR()) { cb(false, 0, null); return; }
    var settled = false;
    function fin(ok, code, data) { if (settled) return; settled = true; try { cb(ok, code, data); } catch (e) {} }
    try {
      var xhr = new window.XMLHttpRequest();
      xhr.open(method, url, true);
      if (body !== null && body !== undefined) {
        try { xhr.setRequestHeader("Content-Type", "application/json"); } catch (e1) {}
      }
      xhr.timeout = REQUEST_TIMEOUT_MS;
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        var ok = xhr.status >= 200 && xhr.status < 300;
        var data = null;
        if (ok) { try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch (e2) { data = null; } }
        fin(ok, xhr.status, data);
      };
      xhr.onerror = function () { fin(false, 0, null); };
      xhr.ontimeout = function () { fin(false, 0, null); };
      xhr.send(body === null || body === undefined ? null : JSON.stringify(body));
    } catch (e3) { fin(false, 0, null); }
  }

  /* ── local change notifications (called from app.js storage helpers) ── */
  function notifyLocalSet(key, value) {
    if (!started || applying || !isSyncKey(key)) return;
    var now = Date.now();
    pending[key] = { v: String(value) };
    var t = now;
    if (meta[key] && meta[key] >= t) t = meta[key] + 1; /* keep strictly increasing per key */
    pending[key].t = t;
    meta[key] = t;
    saveMeta();
    if (status !== "syncing") setStatus("syncing");
    else notifyStatus();
    scheduleFlush(FLUSH_MS);
  }
  function notifyLocalRemove(key) {
    if (!started || applying || !isSyncKey(key)) return;
    var now = Date.now();
    var t = now;
    if (meta[key] && meta[key] >= t) t = meta[key] + 1;
    pending[key] = { d: true, t: t };
    meta[key] = t;
    saveMeta();
    if (status !== "syncing") setStatus("syncing");
    else notifyStatus();
    scheduleFlush(FLUSH_MS);
  }

  function scheduleFlush(ms) {
    if (typeof setTimeout !== "function") return;
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    flushTimer = setTimeout(function () { flushTimer = null; flushPending(); }, ms == null ? FLUSH_MS : ms);
  }

  function drainWaiters(ok) {
    var w = flushWaiters; flushWaiters = [];
    for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) {} }
  }

  /* Write-through: one PATCH sends every queued key (encoded) under shinsung_state. */
  function flushPending(cb) {
    if (!started || !hasXHR()) { if (cb) cb(false); return; }
    if (cb) flushWaiters.push(cb);
    if (flushing) return;
    var keys = Object.keys(pending);
    if (!keys.length) { drainWaiters(true); return; }
    if (!onlineNow()) { setStatus("offline", "offline"); drainWaiters(false); scheduleRetry(); return; }
    flushing = true;
    var batch = {}, sent = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], p = pending[k];
      if (!p) continue;
      sent[k] = p;
      batch[encodeKey(k)] = p.d ? { d: true, t: p.t } : { v: p.v, t: p.t };
      delete pending[k];
    }
    request("PATCH", DB_URL + "/" + ROOT + ".json", batch, function (ok) {
      flushing = false;
      if (ok) {
        lastSyncAt = Date.now();
        status = "live"; lastError = "";
        notifyStatus();
        drainWaiters(true);
        if (countKeys(pending)) scheduleFlush(180);
      } else {
        /* put unsent entries back, never overwriting a newer queued edit */
        for (var k2 in sent) if (Object.prototype.hasOwnProperty.call(sent, k2) && !pending[k2]) pending[k2] = sent[k2];
        status = "offline"; lastError = "write";
        notifyStatus();
        drainWaiters(false);
        scheduleRetry();
      }
    });
  }

  /* ── remote → local ──────────────────────────────────────────────── */
  function applyEntry(key, entry, out) {
    if (!isSyncKey(key)) return;
    if (!entry || typeof entry !== "object") return;
    var t = Number(entry.t) || 0;
    var localT = Number(meta[key]) || 0;
    var cur = lsGet(key);
    if (entry.d === true) {
      if (t > localT) {
        if (cur != null) { applying = true; try { lsDel(key); } catch (e) {} applying = false; out.changed = true; }
        meta[key] = t;
      } else if (localT > t && cur != null) {
        out.localNewer.push(key);
      }
      return;
    }
    if (typeof entry.v !== "string") return;
    if (t > localT) {
      meta[key] = t;
      if (cur !== entry.v) {
        applying = true; try { lsSet(key, entry.v); } catch (e) {} applying = false;
        out.changed = true;
      }
    } else if (localT > t) {
      if (cur != null) out.localNewer.push(key);
    } else if (cur == null) {
      applying = true; try { lsSet(key, entry.v); } catch (e) {} applying = false;
      out.changed = true;
    }
  }

  function finishApply(out, remoteKeys) {
    /* keys that exist only on this device (e.g. edits from before sync was
       enabled) are uploaded once so every other device receives them. */
    var now = Date.now();
    lsAllKeys().forEach(function (k) {
      if (!isSyncKey(k)) return;
      if (remoteKeys && remoteKeys[k]) return;
      if (pending[k]) return;
      var v = lsGet(k);
      if (v == null) return;
      var t = Number(meta[k]) || now;
      meta[k] = t;
      pending[k] = { v: v, t: t };
    });
    var seen = {};
    (out.localNewer || []).forEach(function (k) {
      if (seen[k]) return; seen[k] = true;
      var v = lsGet(k);
      if (v == null) return;
      if (!pending[k]) pending[k] = { v: v, t: Number(meta[k]) || now };
    });
    saveMeta();
    if (countKeys(pending)) scheduleFlush(120);
    if (out.changed && hooks.onRemoteChange) {
      try { hooks.onRemoteChange(); } catch (e) {}
    }
  }

  function applyEntries(data) {
    var out = { changed: false, localNewer: [] };
    var remoteKeys = {};
    if (data && typeof data === "object") {
      Object.keys(data).forEach(function (enc) {
        var key = decodeKey(enc);
        remoteKeys[key] = true;
        applyEntry(key, data[enc], out);
      });
    }
    finishApply(out, remoteKeys);
  }

  function applyOne(key, entry) {
    var out = { changed: false, localNewer: [] };
    var remoteKeys = {};
    remoteKeys[key] = true;
    applyEntry(key, entry, out);
    finishApply(out, remoteKeys);
  }

  /* ── full hydrate (GET) ──────────────────────────────────────────── */
  function pullAll(cb) {
    if (!started || !hasXHR()) { if (cb) cb(false); return; }
    if (pulling) { if (cb) cb(true); return; }
    if (!onlineNow()) { setStatus("offline", "offline"); if (cb) cb(false); return; }
    pulling = true;
    request("GET", DB_URL + "/" + ROOT + ".json", null, function (ok, code, data) {
      pulling = false;
      if (!ok) {
        setStatus("offline", "read");
        if (cb) cb(false);
        scheduleRetry();
        return;
      }
      lastSyncAt = Date.now();
      applyEntries((data && typeof data === "object") ? data : {});
      status = "live"; lastError = "";
      notifyStatus();
      if (cb) cb(true);
    });
  }

  /* ── realtime stream (Firebase REST SSE: put / patch events) ─────── */
  function closeStream() {
    esOpen = false;
    if (es) { try { es.close(); } catch (e) {} }
    es = null;
  }

  function handleStreamEvent(type, ev) {
    var payload = null;
    try { payload = JSON.parse(ev.data); } catch (e) { return; }
    if (!payload || typeof payload.path !== "string") return;
    lastSyncAt = Date.now();
    var path = payload.path === "/" ? "/" : payload.path.replace(/\/+$/, "");
    if (path === "" || path === "/") {
      if (type === "put") {
        applyEntries((payload.data && typeof payload.data === "object") ? payload.data : {});
      } else if (payload.data && typeof payload.data === "object") {
        applyEntries(payload.data);
      }
      if (!flushing) { status = "live"; lastError = ""; }
      notifyStatus();
      return;
    }
    var parts = path.split("/").filter(Boolean);
    var key = decodeKey(parts[0]);
    if (parts.length === 1) {
      applyOne(key, payload.data);
      if (!flushing) { status = "live"; lastError = ""; }
      notifyStatus();
    } else {
      /* nested path (never written by this module) — re-read that key */
      request("GET", DB_URL + "/" + ROOT + "/" + encodeKey(key) + ".json", null, function (ok, code, data) {
        if (ok) applyOne(key, data);
      });
    }
  }

  function connectSSE() {
    if (!started) return;
    if (typeof window.EventSource !== "function") { startPolling(); return; }
    if (es) return;
    try {
      es = new window.EventSource(DB_URL + "/" + ROOT + ".json");
    } catch (e) { es = null; startPolling(); return; }
    try {
      es.addEventListener("open", function () {
        esOpen = true;
        if (!flushing && onlineNow()) { status = "live"; lastError = ""; notifyStatus(); }
      });
      es.addEventListener("put", function (ev) { handleStreamEvent("put", ev); });
      es.addEventListener("patch", function (ev) { handleStreamEvent("patch", ev); });
      es.addEventListener("keep-alive", function () {});
      es.addEventListener("cancel", function () {
        closeStream();
        setStatus("offline", "stream");
        startPolling();
        scheduleRetry();
      });
      es.addEventListener("error", function () {
        esOpen = false;
        if (!es) return;
        if (es.readyState === 2) {
          closeStream();
          if (status !== "syncing") setStatus("offline", "stream");
          startPolling();
          scheduleRetry();
        } else {
          /* browser reconnects on its own; polling covers the gap */
          startPolling();
        }
      });
    } catch (e2) {}
  }

  function startPolling() {
    if (typeof setInterval !== "function" || pollTimer) return;
    pollTimer = setInterval(function () {
      if (!started || esOpen) return;
      try { if (document && document.visibilityState === "hidden") return; } catch (e) {}
      if (!onlineNow()) return;
      pullAll();
      if (countKeys(pending)) flushPending();
    }, POLL_MS);
  }

  function scheduleRetry() {
    if (typeof setTimeout !== "function" || retryTimer) return;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (!started) return;
      if (!onlineNow()) { scheduleRetry(); return; }
      if (!es) connectSSE();
      pullAll();
      if (countKeys(pending)) flushPending();
    }, RETRY_MS);
  }

  /* ── lifecycle ───────────────────────────────────────────────────── */
  function onOnline() {
    if (!started) return;
    if (!es) connectSSE();
    pullAll();
    if (countKeys(pending)) flushPending();
  }
  function onOffline() {
    if (!started) return;
    esOpen = false;
    setStatus("offline", "offline");
  }
  function onVisibility() {
    try {
      if (!started || !document || document.visibilityState === "hidden") return;
      if (!es) connectSSE();
      pullAll();
      if (countKeys(pending)) flushPending();
    } catch (e) {}
  }

  function start(opts) {
    if (started) return;
    PREFIXES = (opts && opts.prefixes) ? opts.prefixes.slice() : [];
    hooks.onStatus = (opts && opts.onStatus) || null;
    hooks.onRemoteChange = (opts && opts.onRemoteChange) || null;
    loadMeta();
    started = true;
    try { if (typeof window.addEventListener === "function") { window.addEventListener("online", onOnline); window.addEventListener("offline", onOffline); } } catch (e) {}
    try { if (document && typeof document.addEventListener === "function") document.addEventListener("visibilitychange", onVisibility); } catch (e2) {}
    if (!hasXHR()) { setStatus("offline", "no-request"); return; }
    if (!onlineNow()) { setStatus("offline", "offline"); return; }
    setStatus("connecting");
    pullAll(function () {
      connectSSE();
      startPolling();
      if (countKeys(pending)) flushPending();
    });
  }

  /* Manual sync: push queued edits, then pull everything again. */
  function manualSync(cb) {
    if (!started || !hasXHR()) { if (cb) cb(false); return; }
    if (!onlineNow()) { setStatus("offline", "offline"); if (cb) cb(false); return; }
    setStatus("syncing");
    flushPending(function (ok) {
      if (!ok) { if (cb) cb(false); return; }
      pullAll(function (ok2) {
        if (!ok2) { if (cb) cb(false); return; }
        flushPending(function (ok3) {
          if (ok3) { lastSyncAt = Date.now(); status = "live"; }
          notifyStatus();
          if (cb) cb(!!ok3);
        });
      });
    });
  }

  /* Used by Data Center's confirmed "맞춤 수정 모두 지우기": write tombstones
     for every synced key this device knows — plus any key still present in the
     cloud from another device — so the clear reaches all devices. */
  function tombstoneAll(cb) {
    if (!started || !hasXHR()) { if (cb) cb(false); return; }
    var finish = function (remoteData) {
      var now = Date.now(), seen = {}, remoteT = {};
      lsAllKeys().forEach(function (k) { if (isSyncKey(k)) seen[k] = 1; });
      Object.keys(meta).forEach(function (k) { if (isSyncKey(k)) seen[k] = 1; });
      if (remoteData && typeof remoteData === "object") {
        Object.keys(remoteData).forEach(function (enc) {
          var k = decodeKey(enc);
          if (!isSyncKey(k)) return;
          seen[k] = 1;
          var entry = remoteData[enc];
          if (entry && typeof entry === "object") remoteT[k] = Number(entry.t) || 0;
        });
      }
      var keys = Object.keys(seen);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], t = now + i;
        if (meta[k] && meta[k] >= t) t = meta[k] + 1;
        if (remoteT[k] && remoteT[k] >= t) t = remoteT[k] + 1;
        pending[k] = { d: true, t: t };
        meta[k] = t;
      }
      saveMeta();
      if (status !== "syncing") setStatus("syncing"); else notifyStatus();
      flushPending(cb);
    };
    if (!onlineNow()) { finish(null); return; }
    request("GET", DB_URL + "/" + ROOT + ".json", null, function (ok, code, data) {
      finish(ok && data && typeof data === "object" ? data : null);
    });
  }

  function getStatus() {
    return {
      started: started,
      status: status,
      lastSyncAt: lastSyncAt,
      error: lastError,
      pending: countKeys(pending),
      streamOpen: esOpen
    };
  }

  window.__AAITTEM_SYNC__ = {
    start: start,
    notifyLocalSet: notifyLocalSet,
    notifyLocalRemove: notifyLocalRemove,
    flushNow: function (cb) { flushPending(cb); },
    manualSync: manualSync,
    pull: pullAll,
    tombstoneAll: tombstoneAll,
    getStatus: getStatus,
    getMeta: function () { try { return JSON.parse(JSON.stringify(meta)); } catch (e) { return {}; } },
    encodeKey: encodeKey,
    decodeKey: decodeKey,
    dbUrl: DB_URL
  };
})();
