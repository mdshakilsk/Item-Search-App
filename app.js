/* SHINSUNG — static offline mini-app (no backend, no network, no external scripts).
   Ported faithfully from the user's Muse export (App.tsx, StandardPrint.tsx,
   theme.css, itemImages.ts, server actions). All visible digits are ASCII 0-9. */
(function () {
  "use strict";

  var SEED = window.__ITEM_SEARCH_SEED__ || { items: [], standards: {}, machineFactor: {} };
  var MACHINES = [];
  for (var mi = 0; mi < 20; mi++) MACHINES.push(71 + mi);

  /* ── Official 설비명 mapping for the 71–90호기 machines (verbatim from
     the user, 2026-12-24). Both Page 1 (성형조건표) and Page 2
     (월 공정 자주 검사 체크 시트) show the equipment name of the active
     machine number. ── */
  function machineEquipName(num) {
    if (num === null || num === undefined || num === "") return "";
    var n = Math.round(Number(num));
    if (!isFinite(n)) return "";
    if (n === 71 || n === 72) return "신창기계 3000CC";
    if (n >= 73 && n <= 80) return "성진기계 3000CC";
    if (n >= 81 && n <= 85) return "대원기계";
    if (n === 86 || n === 87) return "신창기계 3000CC";
    if (n === 88 || n === 89) return "대원기계 3000CC";
    if (n === 90) return "성진 ENG 3000CC";
    return "";
  }
  function machineEquipDisplay(num) {
    var name = machineEquipName(num);
    if (!name) return "";
    return name + " (" + Math.round(Number(num)) + "호기)";
  }
  function isValidMachineNo(num) {
    if (num === null || num === undefined || num === "") return false;
    var n = Number(num);
    return isFinite(n) && Math.round(n) === n && n >= 71 && n <= 90 && !!machineEquipName(n);
  }
  /* Active machine precedence: the machine explicitly passed for this sheet →
     the machine picked from the sheet's own 71–90호기 dropdown
     (check_machine:<id>) → the machine selected during search (detail / home)
     → the item's own machine (recorded machine keys, then its machine range). */
  function resolveActiveMachine(item, preferred) {
    var cands = [preferred];
    if (item && item.id != null) {
      var saved = lsGetJSON("check_machine:" + item.id);
      if (saved) cands.push(saved.m != null ? saved.m : saved.value);
    }
    cands.push(state && state.detail ? state.detail.machine : 0);
    cands.push(state && state.home ? state.home.machine : 0);
    for (var i = 0; i < cands.length; i++) {
      if (isValidMachineNo(cands[i])) return Math.round(Number(cands[i]));
    }
    if (item) {
      var keys = (item.machines && typeof item.machines === "object") ? Object.keys(item.machines) : [];
      keys.sort(function (a, b) { return Number(a) - Number(b); });
      for (var k = 0; k < keys.length; k++) if (isValidMachineNo(keys[k])) return Math.round(Number(keys[k]));
      var rng = Array.isArray(item.machineRange) ? item.machineRange : [];
      for (var r = 0; r < rng.length; r++) if (isValidMachineNo(rng[r])) return Math.round(Number(rng[r]));
    }
    return 0;
  }
  /* Swaging (스웨징) standards carry their own equipment name (자동스웨징기);
     only 성형 (injection) standards follow the 71–90호기 machine mapping. */
  function isInjectionEquipContext(item, fields) {
    var pn = fields && fields.processName != null ? String(fields.processName).trim() : "";
    if (!pn && item && item.id != null) {
      var std = getStandard(item.id);
      pn = (std && std.fields && std.fields.processName != null) ? String(std.fields.processName).trim() : "";
    }
    return !pn || pn.indexOf("성형") >= 0;
  }
  var MACHINE_FACTOR = SEED.machineFactor || {};
  var FONT_SANS = '"Hind Siliguri", "Noto Sans Bengali", "Noto Sans KR", system-ui, sans-serif';

  /* ── Bengali digit guard: never render Bengali numerals in the UI ── */
  var BN_DIGIT_RE = /[\u09E6-\u09EF]/g;
  function asciiDigits(v) {
    return String(v == null ? "" : v).replace(BN_DIGIT_RE, function (d) {
      return String(d.charCodeAt(0) - 0x09E6);
    });
  }

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(v) {
    return asciiDigits(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function attr(v) { return esc(v); }
  function clean(v) { return String(v == null ? "" : v).replace(/\\n/g, " ").trim(); }

  /* ── i18n: Korean primary on top, selected language underneath ── */
  var I18N = window.__AAITTEM_I18N__ || { order: ["ko"], langs: {}, packs: {}, defaultLang: "ko" };
  var LANG_ORDER = I18N.order || ["ko"];
  var LANG_META = I18N.langs || {};
  var PACKS = {};
  (function () {
    var keys = I18N.keys || [];
    LANG_ORDER.forEach(function (code) {
      var arr = (I18N.packs && I18N.packs[code]) || [];
      var map = {};
      for (var i = 0; i < keys.length; i++) map[keys[i]] = arr[i] == null ? "" : String(arr[i]);
      PACKS[code] = map;
    });
  })();
  var UI_LANG_KEY = "ui_lang";
  var uiLang = (I18N.defaultLang && PACKS[I18N.defaultLang]) ? I18N.defaultLang : "ko";
  (function () {
    var saved = null;
    try { saved = window.localStorage.getItem(UI_LANG_KEY); } catch (e) {}
    if (saved && PACKS[saved]) uiLang = saved; /* read only — never written on page load */
  })();

  /* ── Owner-only UI Label Editor (#11583) — override store ──────────
     Only the Owner (Master PIN) can edit these. Overrides live in
     localStorage `label_patch:ko` as { "<i18n key>": "<custom text>" } —
     the prefix is in BACKUP_PREFIXES, so backup files and Firebase live
     sync carry it to every phone & PC. An empty value (or the default) is
     never stored, so clearing a box always restores the original label. */
  var LABEL_PATCH_KEY = "label_patch:ko";
  var LABEL_PATCH = {};
  /* Each group: i18n keys that may be renamed (in the order Shakil sees them). */
  var LABEL_GROUPS = [
    { id: "tabs", titleKey: "lbl.gTabs", items: ["ed.tabBasic", "ed.tabP1", "ed.tabP2"] },
    { id: "basic", titleKey: "lbl.gBasic", items: ["cs.formMeta", "ed.code", "ed.name", "ed.car", "ed.rubber", "ed.cv", "ed.client", "ed.note"] },
    /* sw v16 (#12914, IMG_8212) — ALL editor form field labels & section headers
       (temperature / time / pressure·nozzle·equipment / basic·approval·revision).
       Every key is an existing 21-pack i18n key, so K()/L()/bi() everywhere in
       the editor shows the owner's custom text immediately. */
    { id: "temp", titleKey: "lbl.gTemp", fold: true, items: ["cond.g5", "se.heatUpper", "se.heatLower", "se.moldTempUpper", "se.moldTempLower", "sl.chamberTemp", "sl.sprueTemp"] },
    { id: "time", titleKey: "lbl.gTime", fold: true, items: ["cond.g4", "sl.cureTime", "sl.chargeTime", "sl.injTime", "sl.moldOpenTime", "sl.gasVent"] },
    { id: "press", titleKey: "lbl.gPressEquip", fold: true, items: ["p1.gPress", "sl.injPressure", "sl.nozzle", "p1.gInfo", "sl.equipment", "sl.material"] },
    { id: "meta", titleKey: "lbl.gMetaSign", fold: true, items: ["se.sec1", "sl.car", "sl.name", "sl.code", "sl.processNo", "sl.processName", "sl.cycleTime", "sl.prodPerHour", "sl.cv", "sl.yearlyQty", "se.secSign", "sl.written", "sl.reviewed", "sl.approved", "sl.distribution", "se.sec2"] },
    { id: "buttons", titleKey: "lbl.gButtons", items: ["ed.previewBtn", "std.printP1", "std.printP2"] }
  ];
  var LABEL_KEYS = [];
  LABEL_GROUPS.forEach(function (g) { g.items.forEach(function (k) { LABEL_KEYS.push(k); }); });

  function labelDefaultText(key) { return packOf("ko")[key] || ""; }
  function labelOverride(key) {
    var v = LABEL_PATCH[key];
    return (typeof v === "string" && v.trim()) ? v : null;
  }
  function labelPatchLoad() {
    var out = {};
    var raw = lsGetJSON(LABEL_PATCH_KEY);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      Object.keys(raw).forEach(function (k) {
        if (LABEL_KEYS.indexOf(k) < 0) return;
        var v = raw[k];
        if (typeof v !== "string") return;
        v = v.trim();
        if (v && v !== labelDefaultText(k)) out[k] = v;
      });
    }
    LABEL_PATCH = out;
    return out;
  }

  function langCode() { return uiLang; }
  function packOf(code) { return PACKS[code] || {}; }
  function fmtParams(text, params) {
    var s = String(text == null ? "" : text);
    if (!params) return s;
    return s.replace(/\{(\w+)\}/g, function (m, k) { return params[k] != null ? String(params[k]) : m; });
  }
  /* One tiny override check in the lookup itself: a custom label shows
     everywhere the key is rendered (headings, fields, buttons, aria labels);
     without an override it is the original pack text. */
  function K(key, params) {
    var ov = labelOverride(key);
    return fmtParams(ov != null ? ov : (packOf("ko")[key] || ""), params);
  }
  function L(key, params) {
    if (uiLang === "ko") return "";
    var ov = labelOverride(key);
    if (ov != null) return fmtParams(ov, params); /* custom text shows in every language */
    var v = packOf(uiLang)[key];
    return fmtParams(v == null ? "" : v, params);
  }
  /* Bilingual HTML: Korean line on top, selected language below (hidden for Korean-only). */
  function bi(key, params) {
    var ko = K(key, params) || L(key, params);
    var sub = L(key, params);
    var out = '<span class="bi"><span class="bi-ko">' + esc(ko) + '</span>';
    if (sub && sub !== ko) out += '<span class="bi-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>';
    return out + '</span>';
  }
  /* Plain-text bilingual for aria-label, title, placeholder and toast. */
  function biText(key, params) {
    var ko = K(key, params);
    var sub = L(key, params);
    if (!ko) return sub;
    return (sub && sub !== ko) ? (ko + " · " + sub) : ko;
  }
  function langPillHtml(compact) {
    var m = LANG_META[uiLang] || { flag: "🌐", native: uiLang };
    return '<button type="button" class="lang-pill' + (compact ? " lang-pill-sm" : "") + '" data-action="open-lang" aria-label="' + attr(biText("lang.openAria")) + '" title="' + attr(biText("lang.openAria")) + '">' +
      '<span class="lang-globe" aria-hidden="true">🌐</span>' +
      '<span class="lang-flag" aria-hidden="true">' + esc(m.flag || "") + '</span>' +
      '<span class="lang-name">' + esc(m.native || uiLang) + '</span>' +
      '<span class="lang-caret" aria-hidden="true">▾</span></button>';
  }
  function openLangSheet() {
    var root = $("#modal-root");
    if (!root) return;
    var rows = LANG_ORDER.map(function (code) {
      var m = LANG_META[code] || {};
      var on = code === uiLang;
      return '<button type="button" class="lang-opt" data-lang-pick="' + attr(code) + '" role="option" aria-selected="' + (on ? "true" : "false") + '">' +
        '<span class="lang-opt-flag" aria-hidden="true">' + esc(m.flag || "") + '</span>' +
        '<span class="lang-opt-main"><span class="lang-opt-native" lang="' + attr(code) + '" dir="auto">' + esc(m.native || code) + '</span>' +
        '<span class="lang-opt-en">' + esc(m.english || "") + '</span></span>' +
        (on ? '<span class="lang-opt-check" aria-hidden="true">✓</span>' : '') + '</button>';
    }).join("");
    root.innerHTML = '<div class="modal-backdrop lang-backdrop" id="lang-backdrop"><div class="modal lang-modal" role="dialog" aria-modal="true" aria-labelledby="lang-title">' +
      '<div class="lang-head"><h3 id="lang-title">' + bi("lang.title") + '</h3>' +
      '<button type="button" class="lang-close" id="lang-close" data-action="close-lang" aria-label="' + attr(biText("lang.close")) + '">× ' + esc(K("lang.close")) + '</button></div>' +
      '<p class="lang-note">' + bi("lang.note") + '</p>' +
      '<div class="lang-list" role="listbox" aria-label="' + attr(K("lang.title")) + '">' + rows + '</div></div></div>';
    var bd = $("#lang-backdrop");
    if (bd) bd.addEventListener("click", function (e) { if (e.target.id === "lang-backdrop") { root.innerHTML = ""; updateTopMask(); } });
    updateTopMask();
  }
  function closeLangSheet() { var root = $("#modal-root"); if (root) root.innerHTML = ""; updateTopMask(); }
  function pickLang(code) {
    if (!PACKS[code]) return;
    uiLang = code;
    lsSetRaw(UI_LANG_KEY, code); /* written ONLY on an explicit language pick */
    closeLangSheet();
    try { document.documentElement.setAttribute("lang", code); } catch (e) {}
    var y = window.pageYOffset || 0;
    try { aiRefreshLabels(); } catch (eAiL) {}
    if (GATE.el && GATE.card) renderGateCard(true);
    render();
    try { if (window.scrollTo) window.scrollTo(0, y); } catch (e) {}
  }

  function highlightHtml(text, query) {
    var t = String(text == null ? "" : text);
    var q = String(query || "").trim();
    if (!q) return esc(t);
    var lower = t.toLowerCase();
    var needle = q.toLowerCase();
    var out = "";
    var i = 0;
    for (;;) {
      var idx = lower.indexOf(needle, i);
      if (idx === -1) { out += esc(t.slice(i)); break; }
      if (idx > i) out += esc(t.slice(i, idx));
      out += "<mark>" + esc(t.slice(idx, idx + needle.length)) + "</mark>";
      i = idx + needle.length;
    }
    return out;
  }

  function formatDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return asciiDigits(iso);
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  /* Strip machine range labels (e.g. 81호~90호 / 71호-80호 / (71-80) / 81~90) from displayed text. */
  function stripRangeLabel(text) {
    var s = String(text || "");
    s = s.replace(/\(?\s*\d{2,3}\s*호\s*[~\-–]\s*\d{2,3}\s*호\s*\)?/g, " ");
    s = s.replace(/\(\s*\d{2,3}\s*(?:호\s*)?[~\-–]\s*\d{2,3}\s*(?:호기?)?\s*\)/g, " ");
    s = s.replace(/(^|[\s(])\d{2,3}\s*[~\-–]\s*\d{2,3}(?=\s*(?:\.xlsx)?\s*$|\s*\))/g, "$1");
    return s.replace(/\s+/g, " ").replace(/\s+\./g, ".").trim();
  }

  function shortSource(source) {
    var s = String(source || "");
    var m = s.match(/^(.+?)(?:실작업표준ING|작업 조건 관리표)\s*(.+?)\s*\.xlsx$/i);
    var name = m ? (m[1] + " " + m[2]) : s.replace(/\.xlsx$/i, "");
    name = stripRangeLabel(name);
    return name.replace(/^[\s\-–~·()]+|[\s\-–~·()]+$/g, "");
  }

  function displaySourceFile(source) {
    return stripRangeLabel(source) || String(source || "");
  }

  function itemImageUrl(file) {
    var f = String(file || "");
    if (f.indexOf("data:") === 0) return f;
    var map = window.__ITEM_IMAGES__ || {};
    return map[f] || "";
  }
  function standardOriginalUrl() {
    return window.__STANDARD_2520431__ || "";
  }

  /* ── storage (per-item keys only; written only on user actions) ── */
  function lsGetRaw(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsGetJSON(key) {
    var raw = lsGetRaw(key);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function lsSetRaw(key, value) {
    try { window.localStorage.setItem(key, value); }
    catch (e) { toast(biText("storage.fail")); return false; }
    /* Live cloud sync: every user edit is queued for Firebase (data/sync.js). */
    try { if (window.__AAITTEM_SYNC__ && window.__AAITTEM_SYNC__.notifyLocalSet) window.__AAITTEM_SYNC__.notifyLocalSet(key, String(value)); } catch (e2) {}
    return true;
  }
  function lsSetJSON(key, value) { return lsSetRaw(key, JSON.stringify(value)); }
  function lsRemove(key) {
    try { window.localStorage.removeItem(key); } catch (e) {}
    try { if (window.__AAITTEM_SYNC__ && window.__AAITTEM_SYNC__.notifyLocalRemove) window.__AAITTEM_SYNC__.notifyLocalRemove(key); } catch (e3) {}
  }
  function lsKeysWithPrefix(prefix) {
    var out = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) out.push(k);
      }
    } catch (e) {}
    return out;
  }

  /* ═══════════════════════════════════════════════════════════════
     ACCESS CONTROL (sw v18, #13181 / #13223 / #13226)
     • App login: ONE shared Company ID + Password, stored only as salted
       SHA-256 hashes in Firebase shinsung_auth_config.json → appLogin.
       (no plaintext ID/password in localStorage, Firebase or the source)
     • Data Center: Owner Master PIN only (4–8 digits → masterHash).
       The old 4-digit Edit PIN tier is gone.
     • 접속 기록 stays 100 % Owner-only inside Data Center.
     ═══════════════════════════════════════════════════════════════ */
  var AUTH_CFG_KEY = "__shinsung_auth_config_v1";
  var DEVICE_NAME_KEY = "__shinsung_device_name_v1";
  var LOGIN_USER_KEY = "__shinsung_login_user_v1";
  var GEMINI_KEY_LOCAL = "__shinsung_gemini_key_v1";
  var GEMINI_SYNC_KEY = "ai_cfg:gemini";
  var AUTH = {
    config: null,
    checking: false,
    resolved: false,
    sessionRole: null,      /* "owner" once the Master PIN is unlocked */
    appLoggedIn: false,     /* in-memory only: company login done in THIS open */
    loginUser: "",
    gateError: "", setupError: "", loginError: "", loginSetupError: "", appMsg: "",
    setupBusy: false, unlockBusy: false, loginBusy: false,
    resolveToken: 0
  };
  var LOG_UI = { entries: [], loading: false, loaded: false };

  function authAppLoginValid(a) {
    return !!(a && typeof a === "object" &&
      typeof a.salt === "string" && a.salt.length >= 8 &&
      typeof a.idHash === "string" && a.idHash.length === 64 &&
      typeof a.passHash === "string" && a.passHash.length === 64);
  }
  /* Accepts the legacy {salt, masterHash, editHash} config untouched and the
     new {salt, masterHash, appLogin} one; ownerHash is treated as masterHash. */
  function authNormalize(c) {
    if (!c || typeof c !== "object" || Array.isArray(c)) return null;
    var out = {};
    if (typeof c.salt === "string") out.salt = c.salt;
    var mh = (typeof c.masterHash === "string" && c.masterHash) ? c.masterHash
           : ((typeof c.ownerHash === "string" && c.ownerHash) ? c.ownerHash : "");
    if (mh) out.masterHash = mh;
    /* legacy 4-digit Edit PIN hash — no longer used, kept untouched so old
       configs and older phones round-trip without losing anything */
    if (typeof c.editHash === "string" && c.editHash.length === 64) out.editHash = c.editHash;
    if (authAppLoginValid(c.appLogin)) out.appLogin = { salt: c.appLogin.salt, idHash: c.appLogin.idHash, passHash: c.appLogin.passHash };
    out.updatedAt = Number(c.updatedAt) || 0;
    if (!(out.updatedAt > 0)) return null;
    var hasMaster = !!(out.masterHash && out.masterHash.length === 64 && typeof out.salt === "string" && out.salt.length >= 8);
    if (out.masterHash && !hasMaster) return null;
    if (!hasMaster && !out.appLogin) return null;
    return out;
  }
  function authConfigValid(c) { return !!authNormalize(c); }
  function authReadLocal() {
    var raw = lsGetRaw(AUTH_CFG_KEY);
    if (!raw) return null;
    try { return authNormalize(JSON.parse(raw)); } catch (e) { return null; }
  }
  function authWriteLocal(cfg) {
    var c = authNormalize(cfg);
    if (!c) return false;
    try { window.localStorage.setItem(AUTH_CFG_KEY, JSON.stringify(c)); return true; } catch (e) { return false; }
  }
  function authIsOwner() { return AUTH.sessionRole === "owner"; }
  function authIsUnlocked() { return AUTH.sessionRole === "owner"; }
  function authTimingSafeEqual(a, b) {
    a = String(a == null ? "" : a);
    b = String(b == null ? "" : b);
    if (a.length !== b.length) return false;
    var d = 0;
    for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  }

  /* ── pure-JS SHA-256 (fallback when crypto.subtle is unavailable) ── */
  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function sha256Rotr(x, n) { return ((x >>> n) | (x << (32 - n))) >>> 0; }
  function sha256Hex(input) {
    var str = String(input == null ? "" : input);
    var bytes = [];
    for (var ci = 0; ci < str.length; ci++) {
      var code = str.charCodeAt(ci);
      if (code < 0x80) bytes.push(code);
      else if (code < 0x800) { bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63)); }
      else if (code < 0xd800 || code > 0xdfff) { bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63)); }
      else {
        var code2 = str.charCodeAt(++ci);
        var cp = 0x10000 + (((code & 0x3ff) << 10) | (code2 & 0x3ff));
        bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      }
    }
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var i = 0; i < 16; i++) {
        var j = off + i * 4;
        w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
      }
      for (var i2 = 16; i2 < 64; i2++) {
        var s0 = sha256Rotr(w[i2 - 15], 7) ^ sha256Rotr(w[i2 - 15], 18) ^ (w[i2 - 15] >>> 3);
        var s1 = sha256Rotr(w[i2 - 2], 17) ^ sha256Rotr(w[i2 - 2], 19) ^ (w[i2 - 2] >>> 10);
        w[i2] = (w[i2 - 16] + s0 + w[i2 - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (var i3 = 0; i3 < 64; i3++) {
        var S1 = sha256Rotr(e, 6) ^ sha256Rotr(e, 11) ^ sha256Rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (hh + S1 + ch + SHA256_K[i3] + w[i3]) >>> 0;
        var S0 = sha256Rotr(a, 2) ^ sha256Rotr(a, 13) ^ sha256Rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        hh = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    var out = "";
    for (var oi = 0; oi < 8; oi++) out += ("00000000" + (h[oi] >>> 0).toString(16)).slice(-8);
    return out;
  }
  function authBytesToHex(buf) {
    var bytes = new Uint8Array(buf);
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += ("0" + bytes[i].toString(16)).slice(-2);
    return out;
  }
  function authRandomSaltHex() {
    var bytes = [];
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        var buf = new Uint8Array(16);
        window.crypto.getRandomValues(buf);
        for (var i = 0; i < buf.length; i++) bytes.push(buf[i]);
      } else {
        for (var j = 0; j < 16; j++) bytes.push(Math.floor(Math.random() * 256));
      }
    } catch (e) {
      for (var k = 0; k < 16; k++) bytes.push(Math.floor(Math.random() * 256));
    }
    var out = "";
    for (var n = 0; n < bytes.length; n++) out += ("0" + bytes[n].toString(16)).slice(-2);
    return out;
  }
  function authHashPin(pin, salt, cb) {
    var input = String(salt == null ? "" : salt) + ":" + String(pin == null ? "" : pin);
    try {
      var c = window.crypto;
      if (c && c.subtle && typeof c.subtle.digest === "function" && typeof window.TextEncoder === "function") {
        var pr = c.subtle.digest("SHA-256", new window.TextEncoder().encode(input));
        if (pr && typeof pr.then === "function") {
          pr.then(function (buf) { cb(authBytesToHex(buf)); }, function () { cb(sha256Hex(input)); });
          return;
        }
      }
    } catch (e) {}
    cb(sha256Hex(input));
  }

  /* ── friendly device label + local optional device nickname ─────── */
  function detectDeviceLabel() {
    try {
      var nav = window.navigator || {};
      var ua = String(nav.userAgent || "");
      var plat = String(nav.platform || "");
      var touch = Number(nav.maxTouchPoints || 0);
      var dev = "Unknown device";
      if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && touch > 1)) dev = "iPad";
      else if (/iPhone|iPod/i.test(ua)) dev = "iPhone";
      else if (/Android/i.test(ua)) dev = "Android";
      else if (/Windows NT/i.test(ua)) dev = "Windows PC";
      else if (/Macintosh|Mac OS X/i.test(ua) || /Mac/i.test(plat)) dev = "MacBook / macOS";
      else if (/Linux/i.test(ua)) dev = "Linux PC";
      var br = "";
      if (/Pickle/i.test(ua)) br = "Pickle";
      else if (/EdgiOS\//i.test(ua) || /Edg\//i.test(ua)) br = "Edge";
      else if (/CriOS\//i.test(ua)) br = "Chrome";
      else if (/FxiOS\//i.test(ua)) br = "Firefox";
      else if (/Chrome\//i.test(ua)) br = "Chrome";
      else if (/Firefox\//i.test(ua)) br = "Firefox";
      else if (/Safari\//i.test(ua) && /Version\//i.test(ua)) br = "Safari";
      return dev + (br ? " · " + br : "");
    } catch (e) { return "Unknown device"; }
  }
  function getDeviceName() {
    var v = lsGetRaw(DEVICE_NAME_KEY);
    return v ? String(v).trim().slice(0, 60) : "";
  }
  function kstTimeText(ms) {
    var d = new Date((Number(ms) || 0) + 9 * 3600 * 1000);
    var p2 = function (n) { return String(n).padStart(2, "0"); };
    return d.getUTCFullYear() + "-" + p2(d.getUTCMonth() + 1) + "-" + p2(d.getUTCDate()) + " " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes());
  }

  /* ── access-log recording (Firebase via sync.js; local cache/queue) ── */
  function recordAccessLog(type, extra) {
    try {
      var api = window.__AAITTEM_SYNC__;
      if (!api || typeof api.appendLog !== "function") return null;
      var e = {
        id: "lg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
        type: type,
        at: Date.now(),
        role: AUTH.sessionRole || (AUTH.appLoggedIn ? "user" : "public"),
        device: detectDeviceLabel()
      };
      var dn = getDeviceName();
      if (dn) e.deviceName = dn;
      if (extra) {
        if (extra.deviceName) e.deviceName = String(extra.deviceName).slice(0, 60);
        if (extra.code) e.code = String(extra.code);
        if (extra.name) e.name = String(extra.name);
        if (extra.which) e.which = String(extra.which);
      }
      api.appendLog(e);
      return e;
    } catch (err) { return null; }
  }
  function initAppOpenLog() {
    try {
      if (window.__SHINSUNG_APP_OPEN_LOGGED__ === true) return;
      window.__SHINSUNG_APP_OPEN_LOGGED__ = true;
      recordAccessLog("app_open", {});
    } catch (e) {}
  }
  function logCategoryOf(type) {
    if (type === "app_open" || type === "app_login" || type === "editor_unlock" || type === "owner_unlock") return "access";
    if (type === "edit_save" || type === "chat_edit" || type === "item_create" || type === "reset_all") return "edit";
    if (type === "print_p1" || type === "print_p2") return "print";
    return "edit";
  }
  function logEventKey(type) {
    if (type === "app_open") return "auth.evAppOpen";
    if (type === "app_login") return "auth.evAppLogin";
    if (type === "chat_edit") return "auth.evChatEdit";
    if (type === "editor_unlock") return "auth.evEditorUnlock";
    if (type === "owner_unlock") return "auth.evOwnerUnlock";
    if (type === "edit_save") return "auth.evEditSave";
    if (type === "item_create") return "auth.evItemCreate";
    if (type === "print_p1") return "auth.evPrintP1";
    if (type === "print_p2") return "auth.evPrintP2";
    if (type === "reset_all") return "auth.evResetAll";
    return "auth.evEditSave";
  }
  function logRowHtml(e) {
    var cat = logCategoryOf(e.type);
    var icon = cat === "access" ? "🔓" : (cat === "print" ? "🖨" : "✎");
    var dn = clean(e.deviceName || "");
    var meta = (dn ? '<span class="log-devname">' + esc(dn) + '</span><span class="log-sep">·</span>' : '') +
      '<span class="log-device">' + esc(e.device || "—") + '</span>';
    var detail = "";
    if (e.code || e.name) {
      detail = '<div class="log-detail">' + (e.code ? '<span class="log-code">' + esc(e.code) + '</span>' : '') +
        (e.name ? '<span class="log-name">' + esc(clean(e.name)) + '</span>' : '') + '</div>';
    }
    return '<li class="log-row log-cat-' + cat + '"><div class="log-top"><span class="log-time">' + esc(kstTimeText(e.at)) +
      '</span><span class="log-badge">' + icon + ' ' + bi(logEventKey(e.type)) + '</span></div>' +
      '<div class="log-meta">' + meta + '</div>' + detail + '</li>';
  }
  function filteredLogs() {
    var f = state.dc.logFilter || "all";
    var list = LOG_UI.entries || [];
    if (f === "all") return list.slice(0, 200);
    return list.filter(function (e) { return logCategoryOf(e.type) === f; }).slice(0, 200);
  }
  function renderLogListHtml() {
    if (LOG_UI.loading && !(LOG_UI.entries && LOG_UI.entries.length)) return '<p class="log-empty">' + bi("auth.logLoading") + '</p>';
    var list = filteredLogs();
    if (!list.length) return '<p class="log-empty">' + bi("auth.logEmpty") + '</p>';
    return '<ol class="log-list">' + list.map(logRowHtml).join("") + '</ol>';
  }
  function updateOwnerLogListDom() {
    var el = $("#owner-log-list");
    if (!el) return;
    el.innerHTML = renderLogListHtml();
    var f = state.dc.logFilter || "all";
    $$("[data-log-filter]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-log-filter") === f ? "true" : "false");
    });
  }
  function refreshAccessLogs(cb) {
    if (!authIsOwner()) { if (cb) cb(); return; }
    var api = window.__AAITTEM_SYNC__;
    LOG_UI.loading = true;
    updateOwnerLogListDom();
    if (!api || typeof api.getLogs !== "function") {
      LOG_UI.loading = false; LOG_UI.loaded = true; LOG_UI.entries = [];
      if (cb) cb(); updateOwnerLogListDom();
      return;
    }
    try {
      api.getLogs(function (entries) {
        LOG_UI.loading = false;
        LOG_UI.loaded = true;
        LOG_UI.entries = Array.isArray(entries) ? entries.slice(0, 200) : [];
        if (cb) cb();
        updateOwnerLogListDom();
      });
    } catch (e) {
      LOG_UI.loading = false; LOG_UI.loaded = true;
      if (cb) cb(); updateOwnerLogListDom();
    }
  }
  function clearOwnerLogs() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var api = window.__AAITTEM_SYNC__;
    var done = function (ok) {
      LOG_UI.entries = []; LOG_UI.loading = false; LOG_UI.loaded = true;
      updateOwnerLogListDom();
      toast(biText(ok ? "auth.logCleared" : "auth.logClearOffline"));
    };
    if (!api || typeof api.clearLogs !== "function") { done(false); return; }
    try { api.clearLogs(done); } catch (e) { done(false); }
  }

  /* ── auth config resolution (local cache + Firebase newest-wins) ── */
  function ensureAuthConfig(cb) {
    var token = ++AUTH.resolveToken;
    var local = authReadLocal();
    if (local) { AUTH.config = local; AUTH.resolved = true; }
    else { AUTH.config = null; AUTH.resolved = false; }
    AUTH.checking = true;
    var finished = false;
    var finish = function (cfg) {
      if (finished || token !== AUTH.resolveToken) return;
      finished = true;
      AUTH.checking = false;
      AUTH.resolved = true;
      if (cfg && authConfigValid(cfg)) {
        var prev = AUTH.config;
        AUTH.config = cfg;
        authWriteLocal(cfg);
        if (AUTH.sessionRole && prev && Number(prev.updatedAt) !== Number(cfg.updatedAt)) {
          AUTH.sessionRole = null;
          AUTH.gateError = "";
        }
      }
      if (cb) cb();
    };
    var api = window.__AAITTEM_SYNC__;
    if (!api || typeof api.resolveAuthConfig !== "function") { finish(AUTH.config); return; }
    var timer = null;
    try { timer = setTimeout(function () { finish(AUTH.config); }, 3500); } catch (e) {}
    try {
      api.resolveAuthConfig(function (cfg) {
        try { if (timer) clearTimeout(timer); } catch (e2) {}
        finish(cfg || AUTH.config);
      });
    } catch (e3) {
      try { if (timer) clearTimeout(timer); } catch (e4) {}
      finish(AUTH.config);
    }
  }
  function persistAuthConfig(next, done) {
    var c = authNormalize(next);
    if (!c) { if (done) done(false); return; }
    AUTH.config = c;
    authWriteLocal(c);
    var api = window.__AAITTEM_SYNC__;
    if (api && typeof api.saveAuthConfig === "function") {
      try { api.saveAuthConfig(AUTH.config, function (ok) { if (done) done(ok); }); return; } catch (e) {}
    }
    if (done) done(false);
  }

  /* ── PIN gate / first-time setup / owner forms ──────────────────── */
  function authCreditHtml() {
    return '<footer class="credit-line dc-credit">Developed by <b class="credit-name">SHAKIL</b> <span class="credit-dot" aria-hidden="true">·</span> <span class="credit-org">신성산업㈜</span></footer>';
  }
  function renderAuthShell(innerHtml) {
    var app = $("#app");
    app.innerHTML = '<main class="page dc-page auth-page">' +
      '<header class="dc-hero auth-hero">' +
        '<div class="dc-hero-top"><button type="button" class="btn-back dc-back" data-action="dc-back">← ' + bi("dc.back") + '</button><span class="spacer"></span>' + refreshBtnHtml() + langPillHtml(true) + '</div>' +
        '<h1>' + bi("dc.title") + '</h1>' +
      '</header>' +
      '<section class="auth-card" id="auth-card">' + innerHtml + '</section>' +
      authCreditHtml() +
    '</main>';
    /* #11763 (IMG_8182) — Enter inside the PIN boxes submits, like tapping 열기 */
    bindEnterKey($("#dc-pin"), handleAuthUnlock);
    bindEnterKey($("#setup-master"), handleAuthSetup);
    bindEnterKey($("#setup-master2"), handleAuthSetup);
  }
  /* Enter / NumpadEnter → run fn (ignore IME composition; no form double-submit). */
  function bindEnterKey(el, fn) {
    if (!el || !el.addEventListener) return;
    el.addEventListener("keydown", function (e) {
      if (!e) return;
      if (e.key !== "Enter" && e.keyCode !== 13) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      fn(e);
    });
  }
  function renderAuthLoading() {
    renderAuthShell('<div class="auth-loading"><span class="auth-spinner" aria-hidden="true"></span><p>' + bi("auth.checking") + '</p></div>');
  }
  function showAuthError(msg, isSetup) {
    if (isSetup) AUTH.setupError = msg || "";
    else AUTH.gateError = msg || "";
    var el = $("#auth-error");
    if (el) {
      el.textContent = msg || "";
      el.hidden = !msg;
      try { el.classList.remove("auth-shake"); void el.offsetWidth; el.classList.add("auth-shake"); } catch (e) {}
    }
  }
  function renderAuthSetup() {
    var inner =
      '<div class="auth-setup-head"><span class="auth-lock-ring" aria-hidden="true">🔐</span><h2 class="auth-card-title">' + bi("auth.setupTitle") + '</h2><p class="auth-card-sub">' + bi("auth.setupSub") + '</p></div>' +
      '<div class="auth-field">' +
        '<label class="auth-label" for="setup-master">' + bi("auth.masterLabel") + '</label>' +
        '<p class="auth-hint">' + bi("auth.masterHint") + '</p>' +
        '<input id="setup-master" class="input auth-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="' + attr(biText("auth.masterLabel")) + '">' +
        '<input id="setup-master2" class="input auth-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="' + attr(biText("auth.confirmLabel")) + '" aria-label="' + attr(biText("auth.masterLabel") + " — " + biText("auth.confirmLabel")) + '">' +
      '</div>' +
      '<p class="form-error auth-error" id="auth-error" role="alert"' + (AUTH.setupError ? '' : ' hidden') + '>' + esc(AUTH.setupError) + '</p>' +
      '<button type="button" class="btn btn-gold btn-block auth-submit" id="auth-setup-btn" data-action="auth-setup">' + bi("auth.createBtn") + '</button>';
    renderAuthShell(inner);
  }
  function renderAuthGate() {
    var inner =
      '<div class="auth-setup-head"><span class="auth-lock-ring" aria-hidden="true">🔒</span><h2 class="auth-card-title">' + bi("auth.unlockTitle") + '</h2><p class="auth-card-sub">' + bi("auth.gateSub") + '</p></div>' +
      '<div class="auth-field">' +
        '<input id="dc-pin" class="input auth-input auth-pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="' + attr(biText("auth.pinPlaceholder")) + '" aria-label="' + attr(biText("auth.pinPlaceholder")) + '">' +
      '</div>' +
      '<p class="form-error auth-error" id="auth-error" role="alert"' + (AUTH.gateError ? '' : ' hidden') + '>' + esc(AUTH.gateError) + '</p>' +
      '<button type="button" class="btn btn-gold btn-block auth-submit" id="auth-unlock-btn" data-action="auth-unlock">' + bi("auth.unlock") + '</button>';
    renderAuthShell(inner);
  }
  /* Master PIN setup — the ONLY Data Center gate in v18 (#13181: the 4-digit
     Edit PIN is gone). An existing appLogin / legacy fields are preserved. */
  function handleAuthSetup() {
    if (AUTH.setupBusy) return;
    var master = String(($("#setup-master") || {}).value || "").trim();
    var master2 = String(($("#setup-master2") || {}).value || "").trim();
    if (!/^[0-9]{4,8}$/.test(master)) { showAuthError(biText("auth.errMaster"), true); return; }
    if (master !== master2) { showAuthError(biText("auth.errMatch"), true); return; }
    AUTH.setupBusy = true;
    showAuthError("", true);
    var existing = authNormalize(AUTH.config) || { updatedAt: 0 };
    var salt = (existing.salt && existing.salt.length >= 8) ? existing.salt : authRandomSaltHex();
    authHashPin(master, salt, function (masterHash) {
      var cfg = Object.assign({}, existing);
      cfg.salt = salt; cfg.masterHash = masterHash;
      cfg.updatedAt = Math.max(Date.now(), Number(existing.updatedAt || 0) + 1);
      persistAuthConfig(cfg, function (ok) {
        AUTH.setupBusy = false;
        AUTH.sessionRole = "owner";
        AUTH.gateError = ""; AUTH.setupError = "";
        ["setup-master", "setup-master2"].forEach(function (id) { var el = $("#" + id); if (el) el.value = ""; });
        recordAccessLog("owner_unlock", {});
        refreshAccessLogs();
        if (state.view === "dataCenter") { render(); try { window.scrollTo(0, 0); } catch (e) {} }
        toast(biText(ok ? "auth.setupDone" : "auth.savedOffline"));
      });
    });
  }
  function handleAuthUnlock() {
    if (AUTH.unlockBusy) return;
    var cfg = authNormalize(AUTH.config);
    if (!cfg || !cfg.masterHash) { if (state.view === "dataCenter") render(); return; }
    var pin = String(($("#dc-pin") || {}).value || "").trim();
    if (!/^[0-9]{4,8}$/.test(pin)) { showAuthError(biText("auth.wrongPin"), false); return; }
    AUTH.unlockBusy = true;
    showAuthError("", false);
    authHashPin(pin, cfg.salt, function (hash) {
      AUTH.unlockBusy = false;
      if (!authTimingSafeEqual(hash, cfg.masterHash)) {
        showAuthError(biText("auth.wrongPin"), false);
        var inp = $("#dc-pin");
        if (inp) { inp.value = ""; try { inp.focus(); } catch (e) {} }
        return;
      }
      AUTH.sessionRole = "owner";
      AUTH.gateError = ""; AUTH.setupError = "";
      state.dc.pane = "items"; state.dc.savedMsg = "";
      recordAccessLog("owner_unlock", {});
      refreshAccessLogs();
      render();
      try { window.scrollTo(0, 0); } catch (e2) {}
    });
  }
  function lockDataCenter() {
    AUTH.sessionRole = null;
    AUTH.gateError = ""; AUTH.setupError = "";
    state.dc.pane = "items";
    state.dc.savedMsg = "";
    state.sheetEdit.on = false;
    closeZoom();
    render();
    try { window.scrollTo(0, 0); } catch (e) {}
  }
  function setOwnerSettingsMsg(msg, isErr) {
    var el = $("#owner-settings-msg");
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
    try { el.className = "auth-error owner-settings-msg " + (isErr ? "is-err" : "is-ok"); } catch (e) {}
  }
  /* Owner Master PIN change (the only PIN left in v18). */
  function handlePinChange(kind) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var cfg = authNormalize(AUTH.config);
    if (!cfg || !cfg.masterHash) return;
    var p1 = String(($("#owner-master-pin") || {}).value || "").trim();
    var p2 = String(($("#owner-master-pin2") || {}).value || "").trim();
    if (!/^[0-9]{4,8}$/.test(p1)) { setOwnerSettingsMsg(biText("auth.errMaster"), true); return; }
    if (p1 !== p2) { setOwnerSettingsMsg(biText("auth.errMatch"), true); return; }
    authHashPin(p1, cfg.salt, function (hash) {
      var next = Object.assign({}, cfg);
      next.masterHash = hash;
      next.updatedAt = Math.max(Date.now(), Number(cfg.updatedAt || 0) + 1);
      persistAuthConfig(next, function (ok) {
        var m = $("#owner-master-pin"); if (m) m.value = "";
        m = $("#owner-master-pin2"); if (m) m.value = "";
        setOwnerSettingsMsg(biText(ok ? "auth.pinSaved" : "auth.savedOffline"), !ok);
        toast(biText(ok ? "auth.pinSaved" : "auth.savedOffline"));
      });
    });
  }
  /* Owner → change the shared Company ID + Password (#13223). Stored as
     salted SHA-256 hashes only; syncs to every device through Firebase. */
  function handleAppLoginChange() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var cfg = authNormalize(AUTH.config) || { updatedAt: Date.now() };
    var idv = String(($("#owner-app-id") || {}).value || "").trim().toLowerCase();
    var p1 = String(($("#owner-app-pass") || {}).value || "").trim();
    var p2 = String(($("#owner-app-pass2") || {}).value || "").trim();
    if (!/^[a-z0-9._-]{2,24}$/.test(idv)) { setOwnerSettingsMsg(biText("gate.errId"), true); return; }
    if (p1.length < 4) { setOwnerSettingsMsg(biText("gate.errPw"), true); return; }
    if (p1 !== p2) { setOwnerSettingsMsg(biText("gate.errMatch"), true); return; }
    var salt = authRandomSaltHex();
    authHashPin("id:" + idv, salt, function (idHash) {
      authHashPin("pw:" + p1, salt, function (passHash) {
        var next = Object.assign({}, cfg);
        next.appLogin = { salt: salt, idHash: idHash, passHash: passHash };
        next.updatedAt = Math.max(Date.now(), Number(cfg.updatedAt || 0) + 1);
        persistAuthConfig(next, function (ok) {
          ["owner-app-id", "owner-app-pass", "owner-app-pass2"].forEach(function (id) { var el = $("#" + id); if (el) el.value = ""; });
          setOwnerSettingsMsg(biText(ok ? "auth.appChanged" : "auth.savedOffline"), !ok);
          toast(biText(ok ? "auth.appChanged" : "auth.savedOffline"));
        });
      });
    });
  }
  /* ── optional free Gemini API key (SHIN-AI upgrade) ──────────────── */
  function aiGeminiKeyGet() {
    try {
      var cy = lsGetJSON(GEMINI_SYNC_KEY);
      if (cy && typeof cy.key === "string" && cy.key.trim()) return { key: cy.key.trim(), sync: true };
    } catch (e) {}
    try {
      var raw = lsGetRaw(GEMINI_KEY_LOCAL);
      if (raw && raw.trim()) return { key: raw.trim(), sync: false };
    } catch (e2) {}
    return { key: "", sync: false };
  }
  function aiGeminiKeySet(key, sync) {
    key = String(key == null ? "" : key).trim();
    try {
      if (!key) {
        lsRemove(GEMINI_KEY_LOCAL);
        lsRemove(GEMINI_SYNC_KEY);
        return true;
      }
      if (sync) { lsSetJSON(GEMINI_SYNC_KEY, { key: key }); lsRemove(GEMINI_KEY_LOCAL); }
      else { lsSetRaw(GEMINI_KEY_LOCAL, key); lsRemove(GEMINI_SYNC_KEY); }
      return true;
    } catch (e) { return false; }
  }
  function handleGeminiKeySave() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var inp = $("#owner-gemini-key");
    var chk = $("#owner-gemini-sync");
    var key = String(inp ? inp.value : "").trim();
    var sync = !!(chk && chk.checked);
    aiGeminiKeySet(key, sync);
    if (inp) inp.value = key;
    setOwnerSettingsMsg(biText(key ? "ai.keySaved" : "ai.keyCleared"), false);
    toast(biText(key ? "ai.keySaved" : "ai.keyCleared"));
  }
  function handleSaveDeviceName() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var input = $("#owner-device-name");
    var val = String(input ? input.value : "").trim().slice(0, 60);
    try {
      if (val) window.localStorage.setItem(DEVICE_NAME_KEY, val);
      else window.localStorage.removeItem(DEVICE_NAME_KEY);
    } catch (e) {}
    if (input) input.value = val;
    setOwnerSettingsMsg(biText("auth.deviceSaved"), false);
    toast(biText("auth.deviceSaved"));
  }
  function renderOwnerLogCardHtml() {
    var f = state.dc.logFilter || "all";
    var filterBtn = function (val, key) {
      return '<button type="button" class="log-filter" data-action="log-filter" data-log-filter="' + val + '" aria-pressed="' + (f === val ? "true" : "false") + '">' + bi(key) + '</button>';
    };
    return '<section class="dc-tool-card owner-log-card" id="owner-logs-card">' +
      '<div class="owner-log-head"><div class="dc-tool-main"><h3>' + bi("auth.logTitle") + '</h3><p>' + bi("auth.logDesc") + '</p></div>' +
      '<button type="button" class="btn btn-ghost dc-tool-btn log-refresh-btn" data-action="owner-logs-refresh">🔄 ' + bi("auth.logRefresh") + '</button></div>' +
      '<div class="log-filters" role="group" aria-label="' + attr(biText("auth.logTitle")) + '">' +
        filterBtn("all", "dc.filterAll") + filterBtn("access", "auth.filterAccess") + filterBtn("edit", "auth.filterEdit") + filterBtn("print", "auth.filterPrint") +
      '</div>' +
      '<div id="owner-log-list" class="owner-log-list" aria-live="polite">' + renderLogListHtml() + '</div>' +
      '<div class="owner-log-foot"><button type="button" class="btn btn-danger dc-tool-btn" data-action="owner-logs-clear">' + bi("auth.logClear") + '</button></div>' +
    '</section>';
  }
  /* Owner settings (Master PIN) — v18: Master PIN + shared Company ID/PW +
     optional Gemini API key + device name. NO 4-digit Edit PIN anywhere. */
  function renderOwnerSettingsHtml() {
    var pinRow = function (id, maxLen, phKey) {
      return '<input id="' + id + '" class="input auth-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="' + maxLen + '" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="' + attr(biText(phKey)) + '">';
    };
    var gk = aiGeminiKeyGet();
    return '<section class="dc-tool-card owner-settings-card" id="owner-settings-card">' +
      '<div class="dc-tool-main"><h3>' + bi("auth.pinSettings") + '</h3><p>' + bi("auth.pinSettingsDesc") + '</p></div>' +
      '<div class="owner-pin-group"><h4 class="owner-subhead">' + bi("auth.changeMaster") + '</h4><p class="auth-hint">' + bi("auth.masterHint") + '</p>' +
        '<div class="owner-pin-row">' + pinRow("owner-master-pin", 8, "auth.newPin") + pinRow("owner-master-pin2", 8, "auth.confirmLabel") +
        '<button type="button" class="btn btn-ghost owner-btn" data-action="change-master-pin">' + bi("auth.savePin") + '</button></div></div>' +
      '<div class="owner-pin-group" id="owner-app-login-group"><h4 class="owner-subhead">' + bi("auth.appGroup") + '</h4>' +
        '<p class="auth-hint">' + bi("auth.pinSettingsDesc") + '</p>' +
        '<div class="owner-pin-row"><input id="owner-app-id" class="input auth-input" type="text" maxlength="24" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" placeholder="' + attr(biText("gate.idLabel")) + '" aria-label="' + attr(biText("gate.idLabel")) + '">' +
        '<input id="owner-app-pass" class="input auth-input" type="password" maxlength="64" autocomplete="new-password" placeholder="' + attr(biText("gate.pwLabel")) + '" aria-label="' + attr(biText("gate.pwLabel")) + '">' +
        '<input id="owner-app-pass2" class="input auth-input" type="password" maxlength="64" autocomplete="new-password" placeholder="' + attr(biText("gate.errMatch")) + '" aria-label="' + attr(biText("gate.pwLabel")) + '">' +
        '<button type="button" class="btn btn-ghost owner-btn" data-action="change-app-login">' + bi("auth.appSave") + '</button></div></div>' +
      '<div class="owner-pin-group" id="owner-gemini-group"><h4 class="owner-subhead">🤖 ' + bi("ai.geminiTitle") + '</h4><p class="auth-hint">' + bi("ai.geminiDesc") + '</p>' +
        '<div class="owner-pin-row"><input id="owner-gemini-key" class="input auth-input" type="password" maxlength="120" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="AIza…" value="' + attr(gk.key) + '" aria-label="' + attr(biText("ai.geminiTitle")) + '">' +
        '<label class="owner-gemini-sync"><input type="checkbox" id="owner-gemini-sync"' + (gk.sync ? " checked" : "") + '> ' + bi("ai.geminiSync") + '</label>' +
        '<button type="button" class="btn btn-ghost owner-btn" data-action="save-gemini-key">' + bi("ai.saveKey") + '</button></div></div>' +
      '<div class="owner-pin-group"><h4 class="owner-subhead">' + bi("auth.deviceName") + '</h4><p class="auth-hint">' + bi("auth.deviceNameDesc") + '</p>' +
        '<div class="owner-pin-row"><input id="owner-device-name" class="input auth-input" type="text" maxlength="60" autocomplete="off" placeholder="' + attr(biText("auth.deviceNamePh")) + '" value="' + attr(getDeviceName()) + '" aria-label="' + attr(biText("auth.deviceName")) + '">' +
        '<button type="button" class="btn btn-ghost owner-btn" data-action="save-device-name">' + bi("auth.saveDevice") + '</button></div></div>' +
      '<p class="auth-error owner-settings-msg" id="owner-settings-msg" role="status" hidden></p>' +
    '</section>';
  }

  /* ── OWNER-ONLY UI LABEL EDITOR (#11583) ────────────────────────
     Lives in Data Center → 백업 · 관리 and is rendered ONLY while the Owner
     (Master PIN) is unlocked (authIsOwner()) — Public & Editor never see it.
     Renames the core Korean tabs, basic-info card heading & fields and the
     sheet buttons; every keystroke updates the live preview. "문구 저장"
     writes label_patch:ko (synced live); "기본값 복원" clears every override
     after a confirmation modal. */
  function labelPreviewText(key) {
    var ov = labelOverride(key);
    return ov != null ? ov : labelDefaultText(key);
  }
  function labelPreviewCardHtml() {
    var pv = function (key, cls) {
      return '<span class="' + cls + '" data-pv="' + attr(key) + '">' + esc(labelPreviewText(key)) + '</span>';
    };
    var fieldHtml = function (key) {
      return '<div class="lbl-pv-field"><span class="lbl-pv-l">' + pv(key, "lbl-pv-t") + '</span><span class="lbl-pv-bar" aria-hidden="true"></span></div>';
    };
    var fields1 = ["ed.code", "ed.name", "ed.car", "ed.rubber", "ed.cv", "ed.client"].map(fieldHtml).join("");
    return '<div class="lbl-pv" aria-hidden="true">' +
      '<div class="lbl-pv-tabs">' + pv("ed.tabBasic", "lbl-pv-tab is-on") + pv("ed.tabP1", "lbl-pv-tab") + pv("ed.tabP2", "lbl-pv-tab") + '</div>' +
      '<div class="lbl-pv-quick"><span class="lbl-pv-preview-btn"><span aria-hidden="true">▤</span> ' + pv("ed.previewBtn", "lbl-pv-t") + '</span></div>' +
      '<div class="lbl-pv-card">' + pv("cs.formMeta", "lbl-pv-card-h") +
        '<div class="lbl-pv-grid">' + fields1 + '</div>' +
        '<div class="lbl-pv-field is-wide"><span class="lbl-pv-l">' + pv("ed.note", "lbl-pv-t") + '</span><span class="lbl-pv-bar is-tall" aria-hidden="true"></span></div>' +
      '</div>' +
      '<div class="lbl-pv-prints"><span class="lbl-pv-print">' + pv("std.printP1", "lbl-pv-t") + '</span><span class="lbl-pv-print">' + pv("std.printP2", "lbl-pv-t") + '</span></div>' +
    '</div>';
  }
  function renderOwnerLabelsHtml() {
    var open = !!state.dc.labelsOpen;
    var groupsHtml = LABEL_GROUPS.map(function (g) {
      var rows = g.items.map(function (key) {
        var def = labelDefaultText(key);
        var cur = labelOverride(key);
        var val = cur != null ? cur : "";
        var changed = cur != null;
        return '<div class="lbl-row' + (changed ? " is-changed" : "") + '" data-lbl-row="' + attr(key) + '">' +
          '<label class="lbl-row-main"><span class="lbl-row-name"><span>' + esc(def) + '</span><span class="lbl-changed" aria-hidden="true">●</span></span>' +
          '<input class="input lbl-input" type="text" maxlength="40" data-label-key="' + attr(key) + '" value="' + attr(val) + '" placeholder="' + attr(def) + '" aria-label="' + attr(biText("lbl.inputAria", { v: def })) + '" autocomplete="off" spellcheck="false"></label>' +
          '<button type="button" class="lbl-row-reset" data-action="label-field-reset" data-label-key="' + attr(key) + '" aria-label="' + attr(biText("lbl.rowReset") + " — " + def) + '" title="' + attr(biText("lbl.rowReset")) + '"' + (changed ? "" : " disabled") + '>↺</button>' +
        '</div>';
      }).join("");
      if (g.fold) {
        /* sw v16 (#12914) — the new editor-form label categories are neat
           collapsible <details> groups; the open state survives re-renders. */
        var foldOpen = state.dc.labelFold ? !!state.dc.labelFold[g.id] : (g.id === "temp");
        return '<details class="lbl-group lbl-fold" data-lbl-group="' + attr(g.id) + '"' + (foldOpen ? " open" : "") + '>' +
          '<summary class="owner-subhead lbl-fold-sum">' + bi(g.titleKey) + '<span class="lbl-fold-n">' + g.items.length + '</span></summary>' + rows + '</details>';
      }
      return '<div class="lbl-group" data-lbl-group="' + attr(g.id) + '"><h4 class="owner-subhead">' + bi(g.titleKey) + '</h4>' + rows + '</div>';
    }).join("");
    return '<section class="dc-tool-card owner-labels-card" id="owner-labels-card">' +
      '<div class="owner-log-head"><div class="dc-tool-main"><h3>✏️ ' + bi("lbl.title") + '</h3><p>' + bi("lbl.desc") + '</p></div>' +
      '<button type="button" class="btn btn-ghost dc-tool-btn log-refresh-btn lbl-toggle" data-action="labels-toggle" aria-expanded="' + (open ? "true" : "false") + '" aria-controls="lbl-editor">' + (open ? "▴ " : "▾ ") + bi(open ? "lbl.close" : "lbl.open") + '</button></div>' +
      '<div class="lbl-editor" id="lbl-editor"' + (open ? "" : " hidden") + '>' +
        '<p class="lbl-pv-cap">' + bi("lbl.preview") + '</p>' +
        labelPreviewCardHtml() +
        '<div class="lbl-groups">' + groupsHtml + '</div>' +
        '<p class="form-hint lbl-hint">' + bi("lbl.hint") + '</p>' +
        '<p class="lbl-msg' + (state.dc.labelErr ? " is-err" : "") + '" id="lbl-msg" role="status"' + (state.dc.labelMsg ? "" : " hidden") + '>' + esc(state.dc.labelMsg || "") + '</p>' +
        '<div class="lbl-actions">' +
          '<button type="button" class="btn btn-gold dc-tool-btn" data-action="labels-save">✓ ' + bi("lbl.save") + '</button>' +
          '<button type="button" class="btn btn-ghost dc-tool-btn" data-action="labels-reset">↺ ' + bi("lbl.reset") + '</button>' +
        '</div>' +
      '</div>' +
    '</section>';
  }
  /* Live preview: mirror every label input into the preview card. */
  function labelPreviewRefresh() {
    var vals = {};
    $$(".lbl-input[data-label-key]").forEach(function (inp) {
      var k = inp.getAttribute("data-label-key");
      var v = String(inp.value == null ? "" : inp.value).trim();
      vals[k] = v || labelDefaultText(k);
    });
    $$("#lbl-editor [data-pv]").forEach(function (el) {
      var k = el.getAttribute("data-pv");
      if (Object.prototype.hasOwnProperty.call(vals, k)) el.textContent = vals[k];
    });
  }
  function labelRowSync(inp) {
    if (!inp || !inp.getAttribute) return;
    var key = inp.getAttribute("data-label-key");
    var v = String(inp.value == null ? "" : inp.value).trim();
    var changed = !!v && v !== labelDefaultText(key);
    var row = inp.closest ? inp.closest(".lbl-row") : null;
    if (row && row.classList) { if (changed) row.classList.add("is-changed"); else row.classList.remove("is-changed"); }
    var btn = row && row.querySelector ? row.querySelector(".lbl-row-reset") : null;
    if (btn) btn.disabled = !changed;
  }
  function labelDraftFromDom() {
    var out = {};
    $$(".lbl-input[data-label-key]").forEach(function (inp) {
      var key = inp.getAttribute("data-label-key");
      if (LABEL_KEYS.indexOf(key) < 0) return;
      var v = String(inp.value == null ? "" : inp.value).trim().slice(0, 40);
      if (!v || v === labelDefaultText(key)) return; /* empty / same as default → original label */
      out[key] = v;
    });
    return out;
  }
  /* Keep only real, known, non-default label overrides, write label_patch:ko
     (or remove it when nothing is left) and refresh the in-memory store. */
  function labelPatchWrite(patch) {
    var out = {};
    Object.keys(patch || {}).forEach(function (k) {
      if (LABEL_KEYS.indexOf(k) < 0) return;
      var v = typeof patch[k] === "string" ? patch[k].trim().slice(0, 40) : "";
      if (!v || v === labelDefaultText(k)) return;
      out[k] = v;
    });
    if (Object.keys(out).length) lsSetJSON(LABEL_PATCH_KEY, out);
    else lsRemove(LABEL_PATCH_KEY);
    labelPatchLoad();
    return out;
  }
  function saveLabelEdits() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    labelPatchWrite(labelDraftFromDom());
    state.dc.labelMsg = biText("lbl.saved");
    state.dc.labelErr = false;
    renderDataCenter();
    toast(biText("lbl.saved"));
    return true;
  }
  function resetAllLabels() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    lsRemove(LABEL_PATCH_KEY);
    labelPatchLoad();
    state.dc.labelMsg = biText("lbl.resetDone");
    state.dc.labelErr = false;
    renderDataCenter();
    toast(biText("lbl.resetDone"));
    return true;
  }
  function resetOneLabel(key) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var target = null;
    $$(".lbl-input[data-label-key]").forEach(function (x) { if (x.getAttribute("data-label-key") === key) target = x; });
    if (!target) return;
    target.value = "";
    labelPreviewRefresh();
    labelRowSync(target);
  }

  /* ═══════════════════════════════════════════════════════════════
     OWNER SHEET CELL EDITOR (#12395 / #12403) — per-cell text + design
     edits for the 성형조건표 (P1) and 체크시트 (P2) sheets.
     Storage (all synced: BACKUP_PREFIXES → Firebase live sync + backup):
       sheet_patch:global:p1 | sheet_patch:global:p2   (전체 공통 — all items)
       sheet_patch:item:<itemId>:p1 | ...:p2           (이 품목만 — this item)
     Each map is { "<cell key>": { text?: "...", st?: { fs, fw, ta, c, bg } } }.
     Strictly Owner-only (Master PIN): Public & Editor views never get the
     ✏️ 편집 pill, never get data-cell-key tags and — with no saved patch —
     the exact same clean HTML as before. ═══════════════════════════════ */
  var SHEET_FS_MIN = 6, SHEET_FS_MAX = 60;
  var SHEET_PATCH_HEX = /^#[0-9a-fA-F]{6}$/;
  function sheetHex(v) { return (typeof v === "string" && SHEET_PATCH_HEX.test(v)) ? v.toLowerCase() : ""; }
  function sheetPatchKeyOf(scope, itemId, sheet) {
    return scope === "global" ? ("sheet_patch:global:" + sheet) : ("sheet_patch:item:" + Number(itemId) + ":" + sheet);
  }
  function sheetPatchSanitizeEntry(e) {
    if (!e || typeof e !== "object" || Array.isArray(e)) return null;
    var out = {};
    if (Object.prototype.hasOwnProperty.call(e, "text") && typeof e.text === "string") out.text = e.text.slice(0, 500);
    var st = e.st;
    if (st && typeof st === "object") {
      var s2 = {};
      var fs = Number(st.fs);
      if (isFinite(fs) && fs >= SHEET_FS_MIN && fs <= SHEET_FS_MAX) s2.fs = Math.round(fs * 10) / 10;
      if (st.fw === 400 || st.fw === 700) s2.fw = st.fw;
      if (st.ta === "left" || st.ta === "center" || st.ta === "right") s2.ta = st.ta;
      var c = sheetHex(st.c); if (c) s2.c = c;
      var bg = sheetHex(st.bg); if (bg) s2.bg = bg;
      if (Object.keys(s2).length) out.st = s2;
    }
    if (!Object.prototype.hasOwnProperty.call(out, "text") && !out.st) return null;
    return out;
  }
  function sheetPatchLoadScope(scope, itemId, sheet) {
    var raw = lsGetJSON(sheetPatchKeyOf(scope, itemId, sheet));
    var out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      var e = sheetPatchSanitizeEntry(raw[k]);
      if (e) out[k] = e;
    });
    return out;
  }
  function sheetPatchMerged(itemId, sheet) {
    var g = sheetPatchLoadScope("global", itemId, sheet);
    var it = (itemId != null) ? sheetPatchLoadScope("item", itemId, sheet) : {};
    var out = {};
    Object.keys(g).forEach(function (k) { out[k] = g[k]; });
    Object.keys(it).forEach(function (k) {
      var cur = out[k] || {};
      var nxt = {};
      if (Object.prototype.hasOwnProperty.call(cur, "text")) nxt.text = cur.text;
      if (Object.prototype.hasOwnProperty.call(it[k], "text")) nxt.text = it[k].text;
      var st = {};
      if (cur.st) Object.keys(cur.st).forEach(function (f) { st[f] = cur.st[f]; });
      if (it[k].st) Object.keys(it[k].st).forEach(function (f) { st[f] = it[k].st[f]; });
      if (Object.keys(st).length) nxt.st = st;
      out[k] = nxt;
    });
    return out;
  }
  function sheetPatchWriteScope(scope, itemId, sheet, map) {
    var out = {};
    Object.keys(map || {}).forEach(function (k) {
      var e = sheetPatchSanitizeEntry(map[k]);
      if (e) out[k] = e;
    });
    var sk = sheetPatchKeyOf(scope, itemId, sheet);
    if (Object.keys(out).length) return lsSetJSON(sk, out);
    lsRemove(sk);
    return true;
  }
  /* Inline CSS for a saved cell patch — !important so the Owner's design
     wins on screen, in the zoom overlay AND in the @media print sheet. */
  function sheetStyleCss(entry) {
    if (!entry || !entry.st) return "";
    var st = entry.st, css = "";
    if (typeof st.fs === "number" && isFinite(st.fs)) css += "font-size:" + st.fs + "px !important;";
    if (st.fw === 400 || st.fw === 700) css += "font-weight:" + st.fw + " !important;";
    if (st.ta === "left" || st.ta === "center" || st.ta === "right") css += "text-align:" + st.ta + " !important;";
    if (sheetHex(st.c)) css += "color:" + st.c + " !important;";
    if (sheetHex(st.bg)) css += "background-color:" + st.bg + " !important;";
    return css;
  }
  function sheetStyleAttr(entry) {
    var css = sheetStyleCss(entry);
    return css ? ' style="' + attr(css) + '"' : "";
  }
  function sheetPatchedText(entry, original) {
    if (entry && Object.prototype.hasOwnProperty.call(entry, "text")) return String(entry.text == null ? "" : entry.text);
    return original == null ? "" : String(original);
  }
  function sheetTextHtml(s) { return esc(s).replace(/\n/g, "<br>"); }
  /* sw v18 (#13181) — ZERO editing outside Data Center: a sheet cell may only
     be edited while the Owner is unlocked AND the sheet is a Data Center editor
     preview (성형조건표 / 체크시트 미리보기 opened from the editor). */
  function inDataCenterEditContext() {
    if (!authIsOwner()) return false;
    if (state.view === "dataCenter" || state.view === "editItem" || state.view === "editCheck" ||
        state.view === "editStandard" || state.view === "newCustom") return true;
    if (state.view === "standard" && state.standard && state.standard.fromEditor) return true;
    if (state.view === "checkSheet" && state.checkSheet && state.checkSheet.from === "editor") return true;
    if (state.view === "previewBoth") return true;
    return false;
  }
  function sheetEditTagOn() {
    return !!(state && state.sheetEdit && state.sheetEdit.on && inDataCenterEditContext());
  }
  /* Data values default to 이 품목만; fixed labels / headings default to 전체 공통. */
  var SHEET_ITEM_SCOPE_RE = /^(?:p1:(?:carVal|procHeadVal|procNoVal|bigProcVal|nameVal|materialVal|processNameVal|codeVal|cycleVal|prodVal|equipVal|cvVal|yearQtyVal|revDateVal|revReasonVal|revConfirmVal|revNoteVal|revNoVal|heatUpper|heatLower|moldTempUpper|moldTempLower|heatMethod|moldTempMethod|meterTotal|meter1|meter2|meter3|meterMethod|chamberTemp|chamberMethod|chargeTime|chargeMethod|sprueTemp|sprueMethod|injectionTime|injectionTimeMethod|cureTime|cureMethod|inj1a|inj1b|inj2a|inj2b|inj3a|inj3b|injectionPressure|injectionPressureMethod|moldOpenTime|moldOpenMethod|gasVent|nozzle|insp[1-4](?:Item|Spec|Method|Cycle|Action)|abnormalBody|importantNote)|p2:(?:carVal|codeVal|nameVal|equipVal|item\d+|spec\d+|method\d+|cycle\d+|sub\d+|checkNote|rule\d))$/;
  function sheetKeyDefaultScope(key) {
    return SHEET_ITEM_SCOPE_RE.test(String(key || "")) ? "item" : "global";
  }
  function sheetEditToggleHtml(sheet) {
    if (!inDataCenterEditContext()) return "";
    var on = !!(state.sheetEdit && state.sheetEdit.on);
    var lab = biText(on ? "se.editOn" : "se.edit");
    return '<button type="button" class="btn btn-ghost sheet-edit-toggle no-print' + (on ? " is-on" : "") + '" data-action="sheet-edit-toggle" data-sheet="' + attr(sheet) + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + attr(lab) + '" title="' + attr(lab) + '"><span class="se-ico" aria-hidden="true">✏️</span><span class="se-txt">' + bi(on ? "se.editOn" : "se.edit") + '</span></button>';
  }
  function toggleSheetEditMode() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    state.sheetEdit.on = !state.sheetEdit.on;
    var y = 0;
    try { y = window.pageYOffset || 0; } catch (e) {}
    closeZoom();
    render();
    try { window.scrollTo(0, y); } catch (e2) {}
    if (state.sheetEdit.on) toast(biText("se.editToast"));
  }
  function sheetRgbToHex(v) {
    var s = String(v == null ? "" : v).trim();
    if (SHEET_PATCH_HEX.test(s)) return s.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return ("#" + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3)).toLowerCase();
    var m = /^rgba?\(([^)]+)\)$/i.exec(s);
    if (!m) return "";
    var p = m[1].split(",").map(function (x) { return parseFloat(x); });
    if (p.length < 3) return "";
    var a = p.length >= 4 ? p[3] : 1;
    if (!isFinite(a) || a <= 0.01) return "";
    var h = function (n) { n = Math.max(0, Math.min(255, Math.round(n))); return ("0" + n.toString(16)).slice(-2); };
    return "#" + h(p[0]) + h(p[1]) + h(p[2]);
  }
  function sheetCellElement(key) {
    try {
      var z = $("#zoom-root");
      if (z && z.querySelector) { var e1 = z.querySelector('[data-cell-key="' + key + '"]'); if (e1) return e1; }
      var a = $("#app");
      if (a && a.querySelector) { var e2 = a.querySelector('[data-cell-key="' + key + '"]'); if (e2) return e2; }
    } catch (e) {}
    return null;
  }
  function sheetElPlainText(el) {
    try {
      var html = String((el && el.innerHTML) || "").replace(/<br\s*\/?>/gi, "\n");
      if (typeof document !== "undefined" && document.createElement) {
        var d = document.createElement("div");
        d.innerHTML = html;
        if (typeof d.textContent === "string") return d.textContent.replace(/\u00a0/g, " ");
      }
    } catch (e) {}
    return String((el && el.textContent) || "");
  }
  function sheetCellInitial(el) {
    var out = { fs: 12, bold: false, align: "center", color: "#111111", bg: "" };
    try {
      var cs = (typeof window.getComputedStyle === "function" && el) ? window.getComputedStyle(el) : null;
      if (!cs) return out;
      var fs = parseFloat(cs.fontSize);
      if (isFinite(fs) && fs > 0) out.fs = Math.round(fs * 10) / 10;
      var fw = parseInt(cs.fontWeight, 10);
      if (!isFinite(fw)) fw = (String(cs.fontWeight) === "bold") ? 700 : 400;
      out.bold = fw >= 600;
      var ta = String(cs.textAlign || "").toLowerCase();
      out.align = (ta === "right" || ta === "end") ? "right" : (ta === "left" || ta === "start") ? "left" : "center";
      out.color = sheetRgbToHex(cs.color) || "#111111";
      out.bg = sheetRgbToHex(cs.backgroundColor) || "";
    } catch (e) {}
    return out;
  }
  var SHEET_EDITOR = null;
  var SHEET_COLOR_PRESETS = ["#111111", "#0e2c57", "#0e5c46", "#c62828", "#ffffff", "#5f6b64"];
  var SHEET_BG_PRESETS = ["#ffffff", "#fff176", "#bae6fd", "#b2dfdb", "#fef3c7", "#f1f5f9", "#fee2e2"];
  function sheetEditorHtml() {
    var E = SHEET_EDITOR;
    if (!E) return "";
    var swCol = SHEET_COLOR_PRESETS.map(function (c) {
      return '<button type="button" class="se-sw' + (String(E.cur.color).toLowerCase() === c ? " is-on" : "") + '" data-se-color="' + c + '" style="background:' + c + '" aria-label="' + c + '" aria-pressed="' + (String(E.cur.color).toLowerCase() === c ? "true" : "false") + '"></button>';
    }).join("");
    var swBg = SHEET_BG_PRESETS.map(function (c) {
      return '<button type="button" class="se-sw' + (String(E.cur.bg).toLowerCase() === c ? " is-on" : "") + '" data-se-bg="' + c + '" style="background:' + c + '" aria-label="' + c + '" aria-pressed="' + (String(E.cur.bg).toLowerCase() === c ? "true" : "false") + '"></button>';
    }).join("");
    var al = function (v, key) {
      return '<button type="button" class="se-seg-btn' + (E.cur.align === v ? " is-on" : "") + '" data-se-align="' + v + '" aria-pressed="' + (E.cur.align === v ? "true" : "false") + '">' + bi(key) + '</button>';
    };
    var fsTxt = (Math.round(Number(E.cur.fs) * 10) / 10) + "px";
    return '<div class="modal-backdrop sheet-ed-backdrop" id="sheet-edit-backdrop">' +
      '<div class="sheet-ed" role="dialog" aria-modal="true" aria-labelledby="sheet-ed-title">' +
        '<div class="sheet-ed-head"><h3 id="sheet-ed-title">✏️ ' + bi("se.title") + '</h3>' +
          '<button type="button" class="sheet-ed-x" id="sheet-ed-close" aria-label="' + attr(biText("se.close")) + '" title="' + attr(biText("se.close")) + '">✕</button></div>' +
        '<div class="sheet-ed-body">' +
          '<div class="sheet-ed-row"><span class="sheet-ed-lbl">' + bi("se.scope") + '</span>' +
            '<div class="se-seg" role="group">' +
              '<button type="button" class="se-seg-btn' + (E.scope === "item" ? " is-on" : "") + '" data-se-scope="item" aria-pressed="' + (E.scope === "item" ? "true" : "false") + '">' + bi("se.scopeItem") + '</button>' +
              '<button type="button" class="se-seg-btn' + (E.scope === "global" ? " is-on" : "") + '" data-se-scope="global" aria-pressed="' + (E.scope === "global" ? "true" : "false") + '">' + bi("se.scopeGlobal") + '</button>' +
            '</div></div>' +
          '<label class="sheet-ed-lbl" for="sheet-ed-text">' + bi("se.text") + '</label>' +
          '<textarea id="sheet-ed-text" class="sheet-ed-textarea" rows="3" maxlength="500" spellcheck="false" autocomplete="off">' + esc(E.cur.text) + '</textarea>' +
          '<div class="sheet-ed-row"><span class="sheet-ed-lbl">' + bi("se.fontSize") + '</span>' +
            '<div class="se-stepper">' +
              '<button type="button" class="se-step-btn" id="sheet-ed-fs-minus" aria-label="-">−</button>' +
              '<span class="se-step-val" id="sheet-ed-fs-val">' + esc(fsTxt) + '</span>' +
              '<button type="button" class="se-step-btn" id="sheet-ed-fs-plus" aria-label="+">+</button>' +
            '</div>' +
            '<button type="button" class="se-bold-btn' + (E.cur.bold ? " is-on" : "") + '" id="sheet-ed-bold" aria-pressed="' + (E.cur.bold ? "true" : "false") + '"><b>B</b> ' + bi("se.bold") + '</button></div>' +
          '<div class="sheet-ed-row"><span class="sheet-ed-lbl">' + bi("se.align") + '</span>' +
            '<div class="se-seg" role="group">' + al("left", "se.alignLeft") + al("center", "se.alignCenter") + al("right", "se.alignRight") + '</div></div>' +
          '<div class="sheet-ed-row"><span class="sheet-ed-lbl">' + bi("se.color") + '</span>' +
            '<div class="sheet-ed-swatches">' + swCol +
              '<input type="color" class="se-color-in" id="sheet-ed-color" value="' + attr(/^#[0-9a-f]{6}$/.test(String(E.cur.color).toLowerCase()) ? E.cur.color : "#111111") + '" aria-label="' + attr(biText("se.color")) + '"></div></div>' +
          '<div class="sheet-ed-row"><span class="sheet-ed-lbl">' + bi("se.bg") + '</span>' +
            '<div class="sheet-ed-swatches">' + swBg +
              '<input type="color" class="se-color-in" id="sheet-ed-bg" value="' + attr(/^#[0-9a-f]{6}$/.test(String(E.cur.bg).toLowerCase()) ? E.cur.bg : "#ffffff") + '" aria-label="' + attr(biText("se.bg")) + '"></div></div>' +
          '<div class="sheet-ed-resets">' +
            '<button type="button" class="btn btn-ghost se-reset-cell" id="sheet-ed-reset-cell">↺ ' + bi("se.resetCell") + '</button>' +
            '<button type="button" class="btn btn-danger se-reset-all" id="sheet-ed-reset-all">' + bi("se.resetAll") + '</button></div>' +
        '</div>' +
        '<div class="sheet-ed-actions">' +
          '<button type="button" class="btn btn-ghost" id="sheet-ed-cancel">' + bi("se.cancel") + '</button>' +
          '<button type="button" class="btn btn-gold" id="sheet-ed-apply">✓ ' + bi("se.apply") + '</button></div>' +
      '</div></div>';
  }
  function closeSheetCellEditor() {
    SHEET_EDITOR = null;
    var root = $("#modal-root");
    if (root) root.innerHTML = "";
    updateTopMask();
  }
  function renderSheetCellEditor() {
    var root = $("#modal-root");
    if (!root || !SHEET_EDITOR) return;
    root.innerHTML = sheetEditorHtml();
    var E = SHEET_EDITOR;
    var textEl = $("#sheet-ed-text");
    if (textEl && textEl.addEventListener) {
      textEl.addEventListener("input", function () { E.cur.text = String(textEl.value == null ? "" : textEl.value); });
    }
    var on = function (sel, fn) { var el = $(sel); if (el && el.addEventListener) el.addEventListener("click", function (e) { if (e && e.preventDefault) e.preventDefault(); fn(e); }); };
    on("#sheet-ed-close", closeSheetCellEditor);
    on("#sheet-ed-cancel", closeSheetCellEditor);
    on("#sheet-ed-apply", applySheetCellEditor);
    on("#sheet-ed-reset-cell", resetSheetCell);
    on("#sheet-ed-reset-all", askResetSheetAll);
    on("#sheet-ed-bold", function () { E.cur.bold = !E.cur.bold; renderSheetCellEditor(); });
    on("#sheet-ed-fs-minus", function () { E.cur.fs = Math.max(SHEET_FS_MIN, Math.round((Number(E.cur.fs) - 1) * 10) / 10); renderSheetCellEditor(); });
    on("#sheet-ed-fs-plus", function () { E.cur.fs = Math.min(SHEET_FS_MAX, Math.round((Number(E.cur.fs) + 1) * 10) / 10); renderSheetCellEditor(); });
    $$("[data-se-scope]").forEach(function (b) { b.addEventListener("click", function () { E.scope = b.getAttribute("data-se-scope") === "global" ? "global" : "item"; renderSheetCellEditor(); }); });
    $$("[data-se-align]").forEach(function (b) { b.addEventListener("click", function () { E.cur.align = b.getAttribute("data-se-align") || "center"; renderSheetCellEditor(); }); });
    $$("[data-se-color]").forEach(function (b) { b.addEventListener("click", function () { E.cur.color = b.getAttribute("data-se-color") || "#111111"; renderSheetCellEditor(); }); });
    $$("[data-se-bg]").forEach(function (b) { b.addEventListener("click", function () { E.cur.bg = b.getAttribute("data-se-bg") || "#ffffff"; renderSheetCellEditor(); }); });
    var ci = $("#sheet-ed-color");
    if (ci && ci.addEventListener) ci.addEventListener("input", function () { E.cur.color = sheetHex(ci.value) || E.cur.color; });
    if (ci && ci.addEventListener) ci.addEventListener("change", function () { E.cur.color = sheetHex(ci.value) || E.cur.color; renderSheetCellEditor(); });
    var bi2 = $("#sheet-ed-bg");
    if (bi2 && bi2.addEventListener) bi2.addEventListener("input", function () { E.cur.bg = sheetHex(bi2.value) || E.cur.bg; });
    if (bi2 && bi2.addEventListener) bi2.addEventListener("change", function () { E.cur.bg = sheetHex(bi2.value) || E.cur.bg; renderSheetCellEditor(); });
    var bd = $("#sheet-edit-backdrop");
    if (bd && bd.addEventListener) bd.addEventListener("click", function (e) { if (e.target && e.target.id === "sheet-edit-backdrop") closeSheetCellEditor(); });
  }
  function openSheetCellEditor(sheet, key) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var itemId = (sheet === "p1") ? (state.standard ? state.standard.id : null) : (state.checkSheet ? state.checkSheet.id : null);
    if (itemId == null) return;
    var el = sheetCellElement(key);
    if (!el) return;
    var init = sheetCellInitial(el);
    var initText = sheetElPlainText(el);
    var g = sheetPatchLoadScope("global", itemId, sheet);
    var it = sheetPatchLoadScope("item", itemId, sheet);
    var scope = it[key] ? "item" : (g[key] ? "global" : sheetKeyDefaultScope(key));
    SHEET_EDITOR = {
      sheet: sheet, key: key, itemId: Number(itemId), scope: scope,
      initText: initText,
      init: { fs: init.fs, bold: init.bold, align: init.align, color: init.color, bg: init.bg },
      cur: { text: initText, fs: init.fs, bold: init.bold, align: init.align, color: init.color, bg: init.bg }
    };
    renderSheetCellEditor();
    updateTopMask();
  }
  function sheetRerenderAfterEdit(sheet) {
    try {
      if (sheet === "p1" && state.view === "standard") refreshSheetDom();
      else if (sheet === "p2" && state.view === "checkSheet") refreshSheetDom();
    } catch (e) {}
  }
  function sheetItemLogInfo(itemId) {
    var it = ITEM_BY_ID.get(Number(itemId));
    return { code: it ? it.code : "", name: it ? clean(it.name) : "" };
  }
  function applySheetCellEditor() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    var E = SHEET_EDITOR;
    if (!E) return false;
    var ta = $("#sheet-ed-text");
    if (ta) E.cur.text = String(ta.value == null ? "" : ta.value);
    var textChanged = (E.cur.text !== E.initText);
    var stChanges = {};
    if (E.cur.fs != null && E.init.fs != null && Math.abs(Number(E.cur.fs) - Number(E.init.fs)) > 0.05) stChanges.fs = Math.round(Number(E.cur.fs) * 10) / 10;
    if (!!E.cur.bold !== !!E.init.bold) stChanges.fw = E.cur.bold ? 700 : 400;
    if (E.cur.align !== E.init.align) stChanges.ta = E.cur.align;
    if (String(E.cur.color || "").toLowerCase() !== String(E.init.color || "").toLowerCase()) stChanges.c = E.cur.color;
    if (String(E.cur.bg || "").toLowerCase() !== String(E.init.bg || "").toLowerCase()) stChanges.bg = E.cur.bg;
    if (!textChanged && !Object.keys(stChanges).length) {
      closeSheetCellEditor();
      toast(biText("se.noChange"));
      return false;
    }
    var existing = sheetPatchLoadScope(E.scope, E.itemId, E.sheet);
    var entry = existing[E.key] ? JSON.parse(JSON.stringify(existing[E.key])) : {};
    if (textChanged) entry.text = E.cur.text;
    if (Object.keys(stChanges).length) entry.st = Object.assign({}, entry.st || {}, stChanges);
    existing[E.key] = entry;
    sheetPatchWriteScope(E.scope, E.itemId, E.sheet, existing);
    var info = sheetItemLogInfo(E.itemId);
    info.which = E.sheet + "|" + E.key + "|" + E.scope;
    recordAccessLog("edit_save", info);
    closeSheetCellEditor();
    sheetRerenderAfterEdit(E.sheet);
    toast(biText("se.saved"));
    return true;
  }
  function resetSheetCell() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    var E = SHEET_EDITOR;
    if (!E) return false;
    var g = sheetPatchLoadScope("global", E.itemId, E.sheet);
    var it = sheetPatchLoadScope("item", E.itemId, E.sheet);
    if (!g[E.key] && !it[E.key]) { toast(biText("se.resetNone")); return false; }
    delete g[E.key]; delete it[E.key];
    sheetPatchWriteScope("global", E.itemId, E.sheet, g);
    sheetPatchWriteScope("item", E.itemId, E.sheet, it);
    var info = sheetItemLogInfo(E.itemId);
    info.which = E.sheet + "|" + E.key + "|reset";
    recordAccessLog("edit_save", info);
    closeSheetCellEditor();
    sheetRerenderAfterEdit(E.sheet);
    toast(biText("se.resetDone"));
    return true;
  }
  function resetSheetAll() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    var E = SHEET_EDITOR;
    if (!E) return false;
    var g = sheetPatchLoadScope("global", E.itemId, E.sheet);
    var it = sheetPatchLoadScope("item", E.itemId, E.sheet);
    if (!Object.keys(g).length && !Object.keys(it).length) { toast(biText("se.resetNone")); closeSheetCellEditor(); return false; }
    sheetPatchWriteScope("global", E.itemId, E.sheet, {});
    sheetPatchWriteScope("item", E.itemId, E.sheet, {});
    var info = sheetItemLogInfo(E.itemId);
    info.which = E.sheet + "|all|reset";
    recordAccessLog("edit_save", info);
    closeSheetCellEditor();
    sheetRerenderAfterEdit(E.sheet);
    toast(biText("se.resetAllDone"));
    return true;
  }
  function askResetSheetAll() {
    var E = SHEET_EDITOR;
    if (!E) return;
    openModal({
      titleHtml: bi("se.resetAll"),
      bodyHtml: '<p>' + bi("se.resetAllBody") + '</p>',
      confirmLabel: biText("se.resetAll"),
      cancelLabel: biText("se.cancel"),
      onConfirm: resetSheetAll
    });
  }

  /* ═══════════════════════════════════════════════════════════════
     OWNER CUSTOM TABLE BUILDER (#12927 / #12932, sw v16)
     Strictly Owner-only (Master PIN): Public and regular Editor PIN users
     never get a builder control — they only see the clean tables the Owner
     created. Storage (all synced: BACKUP_PREFIXES → Firebase live sync +
     backup export/import + 🔄 refresh + pre-print pull):
       custom_tbl:global:<tid>          전체 공통 (every item)
       custom_tbl:item:<itemId>:<tid>   이 품목만 (this item only)
     Each value: { id, title, loc:"p1"|"p2"|"detail", rows:1–12, cols:1–6,
                   header:boolean, hcolor:"#rrggbb"|"", cells:[...], updatedAt }
     Every custom text is escaped with esc() (zero XSS). ═══════════ */
  var CTBL_PREFIX = "custom_tbl:";
  var CTBL_LOCS = ["p1", "p2", "detail"];
  var CTBL_MAX_ROWS = 12, CTBL_MAX_COLS = 6;
  var CTBL_HCOLORS = ["#0e2c57", "#0e5c46", "#99ccff", "#fff176", "#ffd6a5", "#e0e7ff", "#ffffff"];
  var CTBL_UI = null;

  function ctblHex(v) { return (typeof v === "string" && SHEET_PATCH_HEX.test(v)) ? v.toLowerCase() : ""; }
  function ctblTextColor(hex) {
    var h = ctblHex(hex);
    if (!h) return "";
    var r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 140 ? "#ffffff" : "#111111";
  }
  function ctblSeqId() { return "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function ctblKeyOf(scope, itemId, tid) {
    return scope === "global" ? (CTBL_PREFIX + "global:" + tid) : (CTBL_PREFIX + "item:" + Number(itemId) + ":" + tid);
  }
  function ctblParseKey(key) {
    var k = String(key || "");
    if (k.indexOf(CTBL_PREFIX) !== 0) return null;
    var p = k.slice(CTBL_PREFIX.length).split(":");
    if (p[0] === "global" && p[1]) return { scope: "global", itemId: null, tid: p.slice(1).join(":") };
    if (p[0] === "item" && p[1] && p[2] && isFinite(Number(p[1]))) return { scope: "item", itemId: Number(p[1]), tid: p.slice(2).join(":") };
    return null;
  }
  function ctblSanitize(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var rows = Math.max(1, Math.min(CTBL_MAX_ROWS, parseInt(raw.rows, 10) || 1));
    var cols = Math.max(1, Math.min(CTBL_MAX_COLS, parseInt(raw.cols, 10) || 1));
    var src = Array.isArray(raw.cells) ? raw.cells : [];
    var cells = [];
    for (var i = 0; i < rows * cols; i++) cells.push(typeof src[i] === "string" ? src[i].slice(0, 200) : (src[i] == null ? "" : String(src[i]).slice(0, 200)));
    return {
      id: String(raw.id == null ? "" : raw.id).slice(0, 40),
      title: String(raw.title == null ? "" : raw.title).trim().slice(0, 40),
      loc: CTBL_LOCS.indexOf(raw.loc) >= 0 ? raw.loc : "p1",
      rows: rows, cols: cols,
      header: !!raw.header,
      hcolor: ctblHex(raw.hcolor),
      cells: cells,
      updatedAt: String(raw.updatedAt || "")
    };
  }
  function ctblLoadAll() {
    var out = [];
    lsKeysWithPrefix(CTBL_PREFIX).forEach(function (key) {
      var parsed = ctblParseKey(key);
      if (!parsed) return;
      var t = ctblSanitize(lsGetJSON(key));
      if (!t) return;
      out.push({ key: key, scope: parsed.scope, itemId: parsed.itemId, tid: parsed.tid, tbl: t });
    });
    out.sort(function (a, b) {
      if (a.scope !== b.scope) return a.scope === "global" ? -1 : 1;
      var ka = String(a.tbl.updatedAt || a.tid), kb = String(b.tbl.updatedAt || b.tid);
      if (ka !== kb) return ka < kb ? -1 : 1;
      return String(a.key) < String(b.key) ? -1 : (String(a.key) > String(b.key) ? 1 : 0);
    });
    return out;
  }
  function ctblTablesFor(itemId, loc) {
    return ctblLoadAll().filter(function (r) {
      return r.tbl.loc === loc && (r.scope === "global" || (itemId != null && Number(r.itemId) === Number(itemId)));
    });
  }
  function ctblTableHtml(t, key) {
    var rows = t.rows, cols = t.cols, cells = t.cells || [];
    var h = '<table class="ctbl-table"' + (key ? ' data-ctbl-key="' + attr(key) + '"' : '') + '><tbody>';
    for (var r = 0; r < rows; r++) {
      var isHead = !!t.header && r === 0;
      var st = isHead && t.hcolor ? ' style="background:' + attr(t.hcolor) + ';color:' + attr(ctblTextColor(t.hcolor)) + '"' : "";
      h += '<tr' + (isHead ? ' class="ctbl-head-row"' : '') + '>';
      for (var c = 0; c < cols; c++) {
        var txt = String(cells[r * cols + c] == null ? "" : cells[r * cols + c]);
        var tag = isHead ? "th" : "td";
        h += '<' + tag + st + '>' + esc(txt).replace(/\n/g, "<br>") + '</' + tag + '>';
      }
      h += '</tr>';
    }
    return h + '</tbody></table>';
  }
  function ctblRenderHtml(tables, loc) {
    if (!tables || !tables.length) return "";
    var h = '<div class="ctbl-stack ctbl-' + attr(loc) + '" data-ctbl-loc="' + attr(loc) + '">';
    tables.forEach(function (r) {
      var t = r.tbl;
      h += '<div class="ctbl-box"' + (r.key ? ' data-ctbl-key="' + attr(r.key) + '"' : '') + '>' +
        (t.title ? '<div class="ctbl-title">' + esc(t.title) + '</div>' : '') +
        ctblTableHtml(t, r.key) + '</div>';
    });
    return h + '</div>';
  }
  /* Scale the base sheet + its custom tables together so the whole A4 canvas
     (1122×794) still fits on ONE page. With zero custom tables nothing is
     wrapped / scaled — the P1/P2 sheets stay byte-for-byte as before. */
  function applyCtblFit(root) {
    var scope = (root && root.querySelectorAll) ? root : document;
    var nodes = (scope.querySelectorAll) ? scope.querySelectorAll("[data-ctbl-fit]") : [];
    for (var i = 0; i < nodes.length; i++) {
      var fit = nodes[i];
      var loc = fit.getAttribute("data-ctbl-fit");
      var stack = fit.querySelector ? fit.querySelector(".ctbl-stack") : null;
      if (!stack) { fit.style.transform = ""; fit.style.left = ""; continue; }
      var base = loc === "p1" ? 765.53 : 734.35;
      var total = base + (stack.offsetHeight || 0) + 2;
      var s = Math.max(0.45, Math.min(1, A4_CANVAS_H / Math.max(1, total)));
      s = Math.round(s * 10000) / 10000;
      fit.style.transform = "scale(" + s + ")";
      fit.style.left = ((A4_CANVAS_W * (1 - s)) / 2).toFixed(2) + "px";
    }
  }
  function ctblPillHtml(loc, itemId) {
    if (!inDataCenterEditContext()) return "";
    return '<button type="button" class="btn btn-ghost ctbl-pill no-print" data-action="ctbl-open" data-ctbl-loc="' + attr(loc || "p1") + '"' + (itemId != null ? ' data-ctbl-item="' + attr(itemId) + '"' : "") + ' aria-label="' + attr(biText("tbl.new")) + '" title="' + attr(biText("tbl.new")) + '"><span class="cp-ico" aria-hidden="true">＋</span><span class="cp-txt">' + bi("tbl.newShort") + '</span></button>';
  }
  function renderOwnerCtblHtml() {
    if (!authIsOwner()) return "";
    var all = ctblLoadAll();
    var listHtml = all.length ? ('<ul class="ctbl-list-ul">' + all.map(function (r) {
      var t = r.tbl;
      var locKey = t.loc === "p1" ? "tbl.locP1" : t.loc === "p2" ? "tbl.locP2" : "tbl.locDetail";
      var it = r.scope === "item" ? ITEM_BY_ID.get(Number(r.itemId)) : null;
      var scopeTxt = biText(r.scope === "global" ? "tbl.scopeGlobal" : "tbl.scopeItem") + (r.scope === "item" ? " · " + (it ? it.code : ("#" + r.itemId)) : "");
      return '<li class="ctbl-li" data-ctbl-row="' + attr(r.key) + '">' +
        '<div class="ctbl-li-main"><span class="ctbl-li-title">' + esc(t.title || "—") + '</span>' +
        '<span class="ctbl-li-meta">' + esc(biText(locKey)) + ' · ' + esc(scopeTxt) + ' · ' + t.rows + '×' + t.cols + '</span></div>' +
        '<button type="button" class="btn btn-ghost btn-sm ctbl-li-btn" data-action="ctbl-edit" data-ctbl-key="' + attr(r.key) + '">' + biText("tbl.edit") + '</button>' +
        '<button type="button" class="btn btn-danger btn-sm ctbl-li-btn" data-action="ctbl-del-ask" data-ctbl-key="' + attr(r.key) + '">' + biText("tbl.del") + '</button>' +
      '</li>';
    }).join("") + '</ul>') : ('<p class="ctbl-empty">' + bi("tbl.empty") + '</p>');
    return '<section class="dc-tool-card owner-ctbl-card" id="owner-ctbl-card">' +
      '<div class="owner-log-head"><div class="dc-tool-main"><h3>🧩 ' + bi("tbl.title") + '</h3><p>' + bi("tbl.desc") + '</p></div>' +
      '<button type="button" class="btn btn-gold dc-tool-btn" data-action="ctbl-open" data-ctbl-loc="p1">＋ ' + bi("tbl.new") + '</button></div>' +
      '<div id="owner-ctbl-list" class="ctbl-list">' + listHtml + '</div>' +
    '</section>';
  }
  function ctblItemLogInfo(itemId) {
    var it = ITEM_BY_ID.get(Number(itemId));
    return { code: it ? it.code : "", name: it ? clean(it.name) : "" };
  }
  function ctblItemOptionsHtml(selId) {
    var out = '<option value="">—</option>';
    ITEMS.forEach(function (i) {
      out += '<option value="' + i.id + '"' + (Number(selId) === i.id ? " selected" : "") + '>' + esc(i.code + (clean(i.name) ? " · " + clean(i.name) : "")) + '</option>';
    });
    return out;
  }
  function ctblNumOptionsHtml(max, cur) {
    var out = "";
    for (var n = 1; n <= max; n++) out += '<option value="' + n + '"' + (Number(cur) === n ? " selected" : "") + '>' + n + '</option>';
    return out;
  }
  function ctblResizeDraft(d, rows, cols) {
    rows = Math.max(1, Math.min(CTBL_MAX_ROWS, Number(rows) || 1));
    cols = Math.max(1, Math.min(CTBL_MAX_COLS, Number(cols) || 1));
    var next = [];
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var old = (r < d.rows && c < d.cols) ? d.cells[r * d.cols + c] : "";
        next.push(old == null ? "" : old);
      }
    }
    d.rows = rows; d.cols = cols; d.cells = next;
  }
  function ctblCloseModal() {
    CTBL_UI = null;
    var root = $("#modal-root");
    if (root) root.innerHTML = "";
    updateTopMask();
  }
  function openCtblNew(opts) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    opts = opts || {};
    var itemId = opts.itemId != null ? Number(opts.itemId) : null;
    if (!(itemId > 0) || !ITEM_BY_ID.get(itemId)) itemId = null;
    var loc = CTBL_LOCS.indexOf(opts.loc) >= 0 ? opts.loc : "p1";
    var rows = 2, cols = 2, cells = [];
    for (var i = 0; i < rows * cols; i++) cells.push("");
    CTBL_UI = {
      mode: "edit", editingKey: null, editingTid: null,
      ctx: { itemId: itemId, loc: loc },
      draft: { id: "", title: "", loc: loc, scope: itemId ? "item" : "global", itemId: itemId, rows: rows, cols: cols, header: true, hcolor: "#0e2c57", cells: cells },
      err: ""
    };
    renderCtblModal();
  }
  function openCtblEdit(key) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var parsed = ctblParseKey(key);
    var t = ctblSanitize(lsGetJSON(key));
    if (!parsed || !t) { toast(biText("tbl.empty")); return; }
    var ctx = (CTBL_UI && CTBL_UI.ctx) ? CTBL_UI.ctx : { itemId: null, loc: t.loc };
    CTBL_UI = {
      mode: "edit", editingKey: key, editingTid: parsed.tid, ctx: ctx,
      draft: {
        id: t.id, title: t.title, loc: t.loc, scope: parsed.scope,
        itemId: parsed.scope === "item" ? parsed.itemId : (ctx.itemId || null),
        rows: t.rows, cols: t.cols, header: t.header, hcolor: t.hcolor || "#0e2c57", cells: t.cells.slice()
      },
      err: ""
    };
    renderCtblModal();
  }
  function openCtblList(opts) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    opts = opts || {};
    var itemId = opts.itemId != null ? Number(opts.itemId) : null;
    if (!(itemId > 0)) itemId = null;
    CTBL_UI = { mode: "list", ctx: { itemId: itemId, loc: CTBL_LOCS.indexOf(opts.loc) >= 0 ? opts.loc : "p1" }, err: "" };
    renderCtblModal();
  }
  function ctblPreviewHtml() {
    if (!CTBL_UI || CTBL_UI.mode !== "edit") return "";
    return ctblRenderHtml([{ key: "", tbl: CTBL_UI.draft }], "preview");
  }
  function ctblRefreshPreview() {
    var p = $("#ctbl-preview");
    if (p) p.innerHTML = ctblPreviewHtml();
  }
  function ctblModalListHtml() {
    var all = ctblLoadAll();
    if (!all.length) return '<p class="ctbl-empty">' + bi("tbl.empty") + '</p>';
    return '<ul class="ctbl-list-ul">' + all.map(function (r) {
      var t = r.tbl;
      var locKey = t.loc === "p1" ? "tbl.locP1" : t.loc === "p2" ? "tbl.locP2" : "tbl.locDetail";
      var it = r.scope === "item" ? ITEM_BY_ID.get(Number(r.itemId)) : null;
      var scopeTxt = biText(r.scope === "global" ? "tbl.scopeGlobal" : "tbl.scopeItem") + (r.scope === "item" ? " · " + (it ? it.code : ("#" + r.itemId)) : "");
      return '<li class="ctbl-li" data-ctbl-row="' + attr(r.key) + '">' +
        '<div class="ctbl-li-main"><span class="ctbl-li-title">' + esc(t.title || "—") + '</span>' +
        '<span class="ctbl-li-meta">' + esc(biText(locKey)) + ' · ' + esc(scopeTxt) + ' · ' + t.rows + '×' + t.cols + '</span></div>' +
        '<button type="button" class="btn btn-ghost btn-sm ctbl-li-btn" data-action="ctbl-edit" data-ctbl-key="' + attr(r.key) + '">' + biText("tbl.edit") + '</button>' +
        '<button type="button" class="btn btn-danger btn-sm ctbl-li-btn" data-action="ctbl-del-ask" data-ctbl-key="' + attr(r.key) + '">' + biText("tbl.del") + '</button>' +
      '</li>';
    }).join("") + '</ul>';
  }
  function bindCtblModalCommon() {
    var bd = $("#ctbl-backdrop");
    if (bd && bd.addEventListener) bd.addEventListener("click", function (e) { if (e.target && e.target.id === "ctbl-backdrop") ctblCloseModal(); });
    var x = $("#ctbl-close");
    if (x && x.addEventListener) x.addEventListener("click", ctblCloseModal);
    updateTopMask();
  }
  function renderCtblModal() {
    var root = $("#modal-root");
    if (!root || !CTBL_UI) return;
    if (CTBL_UI.mode === "list") {
      root.innerHTML = '<div class="modal-backdrop ctbl-backdrop" id="ctbl-backdrop"><div class="ctbl-modal ctbl-modal-list" role="dialog" aria-modal="true" aria-labelledby="ctbl-modal-title">' +
        '<div class="ctbl-head"><h3 id="ctbl-modal-title">🧩 ' + bi("tbl.title") + '</h3><button type="button" class="ctbl-x" id="ctbl-close" aria-label="' + attr(biText("se.close")) + '">✕</button></div>' +
        '<div class="ctbl-body"><p class="ctbl-desc">' + bi("tbl.desc") + '</p><div id="ctbl-list-box" class="ctbl-list">' + ctblModalListHtml() + '</div></div>' +
        '<div class="ctbl-actions"><button type="button" class="btn btn-gold" id="ctbl-new-btn">＋ ' + bi("tbl.new") + '</button></div></div></div>';
      bindCtblModalCommon();
      var nb = $("#ctbl-new-btn");
      if (nb && nb.addEventListener) nb.addEventListener("click", function () { var ctx = CTBL_UI ? CTBL_UI.ctx : {}; openCtblNew(ctx); });
      return;
    }
    var d = CTBL_UI.draft;
    var editing = !!CTBL_UI.editingKey;
    var titleHtml = editing ? ("✏️ " + bi("tbl.editing")) : ("＋ " + bi("tbl.new"));
    var locOpts = CTBL_LOCS.map(function (v) {
      var key = v === "p1" ? "tbl.locP1" : v === "p2" ? "tbl.locP2" : "tbl.locDetail";
      return '<option value="' + v + '"' + (d.loc === v ? " selected" : "") + '>' + esc(biText(key)) + '</option>';
    }).join("");
    var scopeOpts = '<option value="item"' + (d.scope === "item" ? " selected" : "") + '>' + esc(biText("tbl.scopeItem")) + '</option>' +
      '<option value="global"' + (d.scope === "global" ? " selected" : "") + '>' + esc(biText("tbl.scopeGlobal")) + '</option>';
    var sw = CTBL_HCOLORS.map(function (c) {
      return '<button type="button" class="se-sw' + (String(d.hcolor).toLowerCase() === c ? " is-on" : "") + '" data-ctbl-hcolor="' + c + '" style="background:' + c + '" aria-label="' + c + '" aria-pressed="' + (String(d.hcolor).toLowerCase() === c ? "true" : "false") + '"></button>';
    }).join("");
    var cellsHtml = "";
    for (var r = 0; r < d.rows; r++) {
      for (var c = 0; c < d.cols; c++) {
        var v = d.cells[r * d.cols + c] == null ? "" : d.cells[r * d.cols + c];
        cellsHtml += '<input class="input ctbl-cell" type="text" maxlength="200" autocomplete="off" spellcheck="false" data-ctbl-cell="' + r + ':' + c + '" aria-label="' + attr(biText("tbl.cellAria", { r: r + 1, c: c + 1 })) + '" value="' + attr(v) + '">';
      }
    }
    root.innerHTML = '<div class="modal-backdrop ctbl-backdrop" id="ctbl-backdrop"><div class="ctbl-modal" role="dialog" aria-modal="true" aria-labelledby="ctbl-modal-title">' +
      '<div class="ctbl-head"><h3 id="ctbl-modal-title">' + titleHtml + '</h3><button type="button" class="ctbl-x" id="ctbl-close" aria-label="' + attr(biText("se.close")) + '">✕</button></div>' +
      '<div class="ctbl-body">' +
        '<label class="ctbl-f"><span class="ctbl-l">' + bi("tbl.titleLabel") + '</span><input id="ctbl-title" class="input ctbl-in" type="text" maxlength="40" autocomplete="off" spellcheck="false" placeholder="' + attr(biText("tbl.titlePh")) + '" value="' + attr(d.title) + '"></label>' +
        '<div class="ctbl-f2">' +
          '<label class="ctbl-f"><span class="ctbl-l">' + bi("tbl.loc") + '</span><select id="ctbl-loc" class="ctbl-sel">' + locOpts + '</select></label>' +
          '<label class="ctbl-f"><span class="ctbl-l">' + bi("tbl.scope") + '</span><select id="ctbl-scope" class="ctbl-sel">' + scopeOpts + '</select></label>' +
        '</div>' +
        (d.scope === "item" ? '<label class="ctbl-f" id="ctbl-item-wrap"><span class="ctbl-l">' + bi("tbl.item") + '</span><select id="ctbl-item" class="ctbl-sel">' + ctblItemOptionsHtml(d.itemId) + '</select></label>' : '') +
        '<div class="ctbl-f2">' +
          '<label class="ctbl-f"><span class="ctbl-l">' + bi("tbl.rows") + '</span><select id="ctbl-rows" class="ctbl-sel">' + ctblNumOptionsHtml(CTBL_MAX_ROWS, d.rows) + '</select></label>' +
          '<label class="ctbl-f"><span class="ctbl-l">' + bi("tbl.cols") + '</span><select id="ctbl-cols" class="ctbl-sel">' + ctblNumOptionsHtml(CTBL_MAX_COLS, d.cols) + '</select></label>' +
        '</div>' +
        '<label class="ctbl-check"><input type="checkbox" id="ctbl-header"' + (d.header ? " checked" : "") + '><span>' + bi("tbl.headerOn") + '</span></label>' +
        '<div class="ctbl-f"><span class="ctbl-l">' + bi("tbl.hcolor") + '</span><div class="sheet-ed-swatches">' + sw + '<input type="color" class="se-color-in" id="ctbl-hcolor-in" value="' + attr(/^#[0-9a-f]{6}$/.test(String(d.hcolor).toLowerCase()) ? d.hcolor : "#0e2c57") + '" aria-label="' + attr(biText("tbl.hcolor")) + '"></div></div>' +
        '<p class="ctbl-l ctbl-l-block">' + bi("tbl.cells") + '</p>' +
        '<div class="ctbl-grid-wrap"><div class="ctbl-grid" id="ctbl-grid" style="grid-template-columns:repeat(' + d.cols + ',minmax(0,1fr));min-width:' + (d.cols * 90) + 'px">' + cellsHtml + '</div></div>' +
        '<p class="ctbl-l ctbl-l-block">' + bi("tbl.preview") + '</p>' +
        '<div class="ctbl-preview" id="ctbl-preview">' + ctblPreviewHtml() + '</div>' +
        '<p class="ctbl-err" id="ctbl-err" role="alert"' + (CTBL_UI.err ? "" : " hidden") + '>' + esc(CTBL_UI.err || "") + '</p>' +
      '</div>' +
      '<div class="ctbl-actions">' +
        '<button type="button" class="btn btn-ghost ctbl-act-sm" id="ctbl-list-btn">▤ ' + bi("tbl.back") + '</button>' +
        (editing ? '<button type="button" class="btn btn-ghost ctbl-act-sm" id="ctbl-reset">↺ ' + bi("tbl.reset") + '</button>' +
          '<button type="button" class="btn btn-danger ctbl-act-sm" id="ctbl-del">' + bi("tbl.del") + '</button>' : '') +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn btn-ghost ctbl-act-sm" id="ctbl-cancel">' + bi("se.cancel") + '</button>' +
        '<button type="button" class="btn btn-gold ctbl-act-sm" id="ctbl-save">✓ ' + bi("tbl.save") + '</button>' +
      '</div></div></div>';
    bindCtblModalCommon();
    var on = function (sel, ev, fn) { var el = $(sel); if (el && el.addEventListener) el.addEventListener(ev, fn); };
    on("#ctbl-title", "input", function () { CTBL_UI.draft.title = String($("#ctbl-title").value || "").trim().slice(0, 40); });
    on("#ctbl-loc", "change", function () { CTBL_UI.draft.loc = CTBL_LOCS.indexOf($("#ctbl-loc").value) >= 0 ? $("#ctbl-loc").value : "p1"; });
    on("#ctbl-scope", "change", function () { CTBL_UI.draft.scope = $("#ctbl-scope").value === "global" ? "global" : "item"; CTBL_UI.err = ""; renderCtblModal(); });
    on("#ctbl-item", "change", function () { CTBL_UI.draft.itemId = Number($("#ctbl-item").value) || null; CTBL_UI.err = ""; });
    on("#ctbl-rows", "change", function () { ctblResizeDraft(CTBL_UI.draft, $("#ctbl-rows").value, CTBL_UI.draft.cols); renderCtblModal(); });
    on("#ctbl-cols", "change", function () { ctblResizeDraft(CTBL_UI.draft, CTBL_UI.draft.rows, $("#ctbl-cols").value); renderCtblModal(); });
    on("#ctbl-header", "change", function () { CTBL_UI.draft.header = !!$("#ctbl-header").checked; ctblRefreshPreview(); });
    $$("[data-ctbl-cell]").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var parts = String(inp.getAttribute("data-ctbl-cell") || "").split(":");
        var r = Number(parts[0]), c = Number(parts[1]);
        CTBL_UI.draft.cells[r * CTBL_UI.draft.cols + c] = String(inp.value == null ? "" : inp.value);
        ctblRefreshPreview();
      });
    });
    $$("[data-ctbl-hcolor]").forEach(function (b) {
      b.addEventListener("click", function () { CTBL_UI.draft.hcolor = b.getAttribute("data-ctbl-hcolor") || "#0e2c57"; renderCtblModal(); });
    });
    on("#ctbl-hcolor-in", "change", function () { var h = ctblHex($("#ctbl-hcolor-in").value); if (h) { CTBL_UI.draft.hcolor = h; renderCtblModal(); } });
    on("#ctbl-list-btn", "click", function () { var ctx = CTBL_UI ? CTBL_UI.ctx : {}; openCtblList(ctx); });
    on("#ctbl-cancel", "click", ctblCloseModal);
    on("#ctbl-save", "click", ctblSaveDraft);
    if (editing) {
      on("#ctbl-del", "click", function () { ctblAskDelete(CTBL_UI.editingKey); });
      on("#ctbl-reset", "click", ctblAskReset);
    }
  }
  function ctblSaveDraft() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    if (!CTBL_UI || CTBL_UI.mode !== "edit") return false;
    var d = CTBL_UI.draft;
    var ti = $("#ctbl-title");
    if (ti) d.title = String(ti.value || "").trim().slice(0, 40);
    $$("[data-ctbl-cell]").forEach(function (inp) {
      var parts = String(inp.getAttribute("data-ctbl-cell") || "").split(":");
      var r = Number(parts[0]), c = Number(parts[1]);
      if (d.cells[r * d.cols + c] !== undefined) d.cells[r * d.cols + c] = String(inp.value == null ? "" : inp.value).slice(0, 200);
    });
    var anyCell = d.cells.some(function (x) { return String(x || "").trim() !== ""; });
    if (!d.title && !anyCell) { CTBL_UI.err = biText("tbl.needCell"); renderCtblModal(); return false; }
    if (d.scope === "item" && (!(Number(d.itemId) > 0) || !ITEM_BY_ID.get(Number(d.itemId)))) { CTBL_UI.err = biText("tbl.needItem"); renderCtblModal(); return false; }
    var tid = CTBL_UI.editingTid || ctblSeqId();
    var obj = ctblSanitize({ id: tid, title: d.title, loc: d.loc, rows: d.rows, cols: d.cols, header: d.header, hcolor: d.hcolor, cells: d.cells, updatedAt: new Date().toISOString() });
    var key = ctblKeyOf(d.scope, d.itemId, tid);
    if (CTBL_UI.editingKey && CTBL_UI.editingKey !== key) lsRemove(CTBL_UI.editingKey);
    lsSetJSON(key, obj);
    var info = d.scope === "item" ? ctblItemLogInfo(d.itemId) : {};
    info.which = "ctbl|" + d.loc + "|" + d.scope;
    try { recordAccessLog("edit_save", info); } catch (e) {}
    ctblCloseModal();
    rerenderAfterCtblChange();
    toast(biText("tbl.saved"));
    return true;
  }
  function rerenderAfterCtblChange() {
    if (state.view === "dataCenter") {
      if (state.dc.pane === "backup") renderDataCenter();
      return;
    }
    var y = 0; try { y = window.pageYOffset || 0; } catch (e) {}
    var zkind = ($("#std-zoom") && (state.view === "standard" || state.view === "checkSheet")) ? state.view : "";
    var zval = state.stdZoom.overlay;
    render();
    if (zkind === "standard") { state.stdZoom.overlay = zval || 1; try { openStdZoom(); } catch (e2) {} }
    else if (zkind === "checkSheet") { state.stdZoom.overlay = zval || 1; try { openChkZoom(); } catch (e3) {} }
    try { if (window.scrollTo) window.scrollTo(0, y); } catch (e4) {}
  }
  function ctblDeleteKey(key) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    var parsed = ctblParseKey(key);
    if (!parsed) return false;
    lsRemove(key);
    var info = parsed.scope === "item" ? ctblItemLogInfo(parsed.itemId) : {};
    info.which = "ctbl|del|" + parsed.scope;
    try { recordAccessLog("edit_save", info); } catch (e) {}
    var wasEditingDeleted = !!(CTBL_UI && CTBL_UI.mode === "edit" && CTBL_UI.editingKey === key);
    if (wasEditingDeleted) ctblCloseModal();
    else if (CTBL_UI && CTBL_UI.mode === "list") renderCtblModal();
    rerenderAfterCtblChange();
    toast(biText("tbl.deleted"));
    return true;
  }
  function ctblAskDelete(key) {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var keepUI = CTBL_UI ? JSON.parse(JSON.stringify(CTBL_UI)) : null;
    openModal({
      titleHtml: bi("tbl.delTitle"),
      bodyHtml: '<p>' + bi("tbl.delBody") + '</p>',
      confirmLabel: biText("tbl.del"),
      cancelLabel: biText("dc.importCancel"),
      onConfirm: function () { ctblDeleteKey(key); }
    });
    var cancelBtn = $("#modal-cancel");
    if (cancelBtn && cancelBtn.addEventListener) cancelBtn.addEventListener("click", function () { if (keepUI) { CTBL_UI = keepUI; renderCtblModal(); } });
  }
  function ctblResetDraft() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return false; }
    if (!CTBL_UI || CTBL_UI.mode !== "edit") return false;
    var d = CTBL_UI.draft;
    d.cells = d.cells.map(function () { return ""; });
    renderCtblModal();
    toast(biText("tbl.resetDone"));
    return true;
  }
  function ctblAskReset() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    var keepUI = CTBL_UI ? JSON.parse(JSON.stringify(CTBL_UI)) : null;
    openModal({
      titleHtml: bi("tbl.resetTitle"),
      bodyHtml: '<p>' + bi("tbl.resetBody") + '</p>',
      confirmLabel: biText("tbl.reset"),
      cancelLabel: biText("dc.importCancel"),
      onConfirm: function () { ctblResetDraft(); }
    });
    var cancelBtn = $("#modal-cancel");
    if (cancelBtn && cancelBtn.addEventListener) cancelBtn.addEventListener("click", function () { if (keepUI) { CTBL_UI = keepUI; renderCtblModal(); } });
  }

  /* ── runtime data ─────────────────────────────────────────────── */
  var ITEMS = [];
  var ITEM_BY_ID = new Map();
  var ALL_MACHINE_ROWS = [];
  var SEARCH_TEXT_CACHE = new Map();
  var COUNTERPART_CACHE = new Map();
  var SOURCE_MOLD_BY_ID = new Map();   /* mold number inside the item's source workbook */
  var FAMILY_MOLD_BY_ID = new Map();   /* mold number inside the item's family in that workbook */

  function normalizeItem(raw) {
    return {
      id: Number(raw.id),
      source: raw.source || "",
      sheet: raw.sheet || "",
      code: raw.code || "",
      name: raw.name || "",
      rubber: raw.rubber || "",
      cv: raw.cv || "",
      car: raw.car || "",
      client: raw.client || "",
      grid: Array.isArray(raw.grid) ? raw.grid.map(function (r) { return Array.isArray(r) ? r.slice() : []; }) : [],
      images: Array.isArray(raw.images) ? raw.images.slice() : [],
      note: raw.note || "",
      extraFields: Array.isArray(raw.extraFields) ? raw.extraFields.map(function (f) { return { label: (f && f.label) || "", value: (f && f.value) || "" }; }) : [],
      machines: raw.machines && typeof raw.machines === "object" && !Array.isArray(raw.machines) ? Object.assign({}, raw.machines) : {},
      machineRange: Array.isArray(raw.machineRange) ? raw.machineRange.slice() : [],
      isUserAdded: !!raw.isUserAdded,
      moldNo: raw.moldNo != null && raw.moldNo !== "" && isFinite(Number(raw.moldNo)) ? Number(raw.moldNo) : null,
      updatedAt: raw.updatedAt || ""
    };
  }

  function reloadData() {
    labelPatchLoad(); /* Owner label overrides (label_patch:ko) — #11583 */
    var map = new Map();
    (SEED.items || []).forEach(function (s) { map.set(Number(s.id), normalizeItem(s)); });
    lsKeysWithPrefix("user_items:").forEach(function (key) {
      var raw = lsGetJSON(key);
      if (raw && raw.id != null) map.set(Number(raw.id), normalizeItem(Object.assign({}, raw, { isUserAdded: true })));
    });
    lsKeysWithPrefix("item_patch:").forEach(function (key) {
      var id = Number(key.slice("item_patch:".length));
      var patch = lsGetJSON(key);
      if (!patch || !map.has(id)) return;
      var base = map.get(id);
      var merged = Object.assign({}, base);
      ["code", "name", "rubber", "cv", "car", "client", "sheet", "source", "note", "updatedAt"].forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(patch, k)) merged[k] = patch[k] == null ? "" : patch[k];
      });
      if (Array.isArray(patch.extraFields)) merged.extraFields = patch.extraFields.map(function (f) { return { label: (f && f.label) || "", value: (f && f.value) || "" }; });
      if (patch.machines && typeof patch.machines === "object") merged.machines = Object.assign({}, patch.machines);
      if (Array.isArray(patch.machineRange)) merged.machineRange = patch.machineRange.slice();
      merged._patched = true;
      map.set(id, merged);
    });
    ITEMS = Array.from(map.values()).sort(function (a, b) { return a.id - b.id; });
    ITEM_BY_ID = new Map(ITEMS.map(function (i) { return [i.id, i]; }));
    ALL_MACHINE_ROWS = ITEMS.map(function (i) {
      return { id: i.id, code: i.code, rubber: i.rubber, cv: i.cv, source: i.source, machines: i.machines };
    });
    SEARCH_TEXT_CACHE = new Map();
    COUNTERPART_CACHE = new Map();
    rebuildMoldMaps();
  }

  function searchTextFor(item) {
    var t = SEARCH_TEXT_CACHE.get(item.id);
    if (t != null) return t;
    var parts = [item.source, item.sheet, item.code, item.name, item.rubber, item.cv, item.car, item.client, item.note];
    item.extraFields.forEach(function (f) { parts.push(f.label || "", f.value || ""); });
    item.grid.forEach(function (row) { parts.push((row || []).join(" ")); });
    t = parts.join(" ").toLowerCase();
    SEARCH_TEXT_CACHE.set(item.id, t);
    return t;
  }

  function getStandard(id) {
    var seed = (SEED.standards || {})[String(id)] || null;
    var patch = lsGetJSON("std_patch:" + id);
    var fields = {};
    if (seed && seed.fields) Object.keys(seed.fields).forEach(function (k) { fields[k] = seed.fields[k]; });
    if (patch && patch.fields) Object.keys(patch.fields).forEach(function (k) { fields[k] = patch.fields[k]; });
    return {
      found: !!(seed || patch),
      fields: fields,
      moldPhotoData: (patch && patch.moldPhotoData) || "",
      productPhotoData: (patch && patch.productPhotoData) || ""
    };
  }

  function getStats() {
    var stdCount = 0;
    ITEMS.forEach(function (it) {
      if ((SEED.standards || {})[String(it.id)] || lsGetRaw("std_patch:" + it.id)) stdCount++;
    });
    var photoSet = new Set();
    ITEMS.forEach(function (it) { it.images.forEach(function (f) { photoSet.add(f); }); });
    return { items: ITEMS.length, standards: stdCount, photos: photoSet.size };
  }

  /* ── server logic port: codes, families, molds, estimates ────── */
  function normalizeCode(s) { return String(s || "").toLowerCase().replace(/[-\s]/g, ""); }
  /* Search-only typo key: Korean part numbers often mix up O/0, I/1 and
     lowercase l/1 (e.g. 54560-5HAOA ↔ 54560-5HA0A). Folding them here lets
     a typed 54560-5HA0A find the 54560-5HAOA rows without changing any
     displayed code. */
  function typoKey(s) { return normalizeCode(s).replace(/o/g, "0").replace(/i/g, "1").replace(/l/g, "1"); }

  function familyKey(code) {
    var s = String(code || "").trim().toUpperCase();
    s = s.replace(/\([^)]*\)/g, " ").trim().replace(/\s+/g, " ");
    if (/^V\d/.test(s)) s = s.slice(1);
    s = s.replace(/\s*-\s*\d{1,2}$/, "");
    return normalizeCode(s);
  }

  function baseCodeDisplay(code) {
    var s = String(code || "").trim().replace(/\([^)]*\)/g, " ").trim().replace(/\s+/g, " ");
    if (/^V\d/i.test(s)) s = s.slice(1);
    s = s.replace(/\s*-\s*\d{1,2}$/, "");
    return s.trim();
  }

  function compactVariants(value) {
    var v = String(value || "");
    var compact = normalizeCode(v);
    var noParen = normalizeCode(v.replace(/\([^)]*\)/g, " "));
    return [compact, noParen, compact.replace(/^v(?=\d)/, ""), noParen.replace(/^v(?=\d)/, "")];
  }

  function sourceRange(source) {
    var m = String(source || "").match(/(\d{2})호\s*[~-]\s*(\d{2})호/);
    if (!m || !m[1] || !m[2]) return null;
    return [Number(m[1]), Number(m[2])];
  }
  function inMachineRange(source, machine) {
    if (!machine) return false;
    var r = sourceRange(source);
    return r !== null && machine >= r[0] && machine <= r[1];
  }

  function extractMoldNumber(row) {
    if (row && row.moldNo != null && isFinite(Number(row.moldNo)) && Number(row.moldNo) > 0) {
      return { value: Number(row.moldNo), fromSheet: true };
    }
    var sheet = String(row.sheet || "").trim();
    var patterns = [
      /(\d{1,2})\s*호(?:\s*\(\d+\))?\s*$/,
      /\(\s*(\d{1,2})\s*번\s*\)\s*$/,
      /-\s*(\d{1,2})(?:\s*\([^)]*\))?\s*$/,
      /\(\s*(\d{1,2})\s*\)\s*$/
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = sheet.match(patterns[i]);
      if (m && m[1]) return { value: Number(m[1]), fromSheet: true };
    }
    var codeBeon = String(row.code || "").match(/\(\s*(\d{1,2})\s*번\s*\)/);
    if (codeBeon && codeBeon[1]) return { value: Number(codeBeon[1]), fromSheet: false };
    var suffix = String(row.code || "").replace(/\([^)]*\)/g, " ").trim().match(/-\s*(\d{1,2})\s*$/);
    if (suffix && suffix[1]) return { value: Number(suffix[1]), fromSheet: false };
    return null;
  }

  function assignMoldNumbers(rows) {
    var extracted = rows.map(function (row) { return { row: row, mold: extractMoldNumber(row) }; });
    var assigned = new Map();
    var used = new Set();
    [true, false].forEach(function (fromSheet) {
      extracted.forEach(function (x) {
        if (!x.mold || x.mold.fromSheet !== fromSheet || used.has(x.mold.value)) return;
        assigned.set(x.row.id, x.mold.value);
        used.add(x.mold.value);
      });
    });
    extracted.forEach(function (x) {
      if (assigned.has(x.row.id)) return;
      var n = 1;
      while (used.has(n)) n++;
      assigned.set(x.row.id, n);
      used.add(n);
    });
    return assigned;
  }

  function findCounterparts(all, self) {
    if (self.isUserAdded) return [];
    var selfRange = sourceRange(self.source);
    if (!selfRange) return [];
    var fam = familyKey(self.code);
    if (!fam) return [];
    var family = all.filter(function (r) { return !r.isUserAdded && familyKey(r.code) === fam; });
    var bySource = new Map();
    family.forEach(function (r) {
      var list = bySource.get(r.source) || [];
      list.push(r);
      bySource.set(r.source, list);
    });
    var moldById = new Map();
    bySource.forEach(function (fileRows) {
      assignMoldNumbers(fileRows).forEach(function (mold, id) { moldById.set(id, mold); });
    });
    var selfMold = moldById.get(self.id);
    if (selfMold === undefined) return [];
    return family.filter(function (r) {
      if (r.id === self.id || moldById.get(r.id) !== selfMold) return false;
      var range = sourceRange(r.source);
      return range !== null && (range[1] < selfRange[0] || range[0] > selfRange[1]);
    }).sort(function (a, b) {
      return ((sourceRange(a.source) || [0])[0] - (sourceRange(b.source) || [0])[0]) || (a.id - b.id);
    });
  }

  function getCounterpartsCached(item) {
    if (COUNTERPART_CACHE.has(item.id)) return COUNTERPART_CACHE.get(item.id);
    var c = findCounterparts(ITEMS, item);
    COUNTERPART_CACHE.set(item.id, c);
    return c;
  }

  function mergedMachinesMap(self, counterparts) {
    var out = {};
    counterparts.slice().reverse().forEach(function (c) { Object.assign(out, c); });
    Object.assign(out, self);
    return out;
  }

  function median(values) {
    if (!values.length) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    var hi = sorted[mid];
    if (sorted.length % 2 === 1) return hi;
    var lo = sorted[mid - 1];
    return (lo + hi) / 2;
  }
  function round5(v) { return Math.round(v / 5) * 5; }
  function fmtNum(v) { return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000); }
  function parseCv(cv) {
    var s = String(cv || "");
    var mult = s.match(/(\d+)\s*[×xX]\s*(\d+)/);
    if (mult && mult[1] && mult[2]) return Number(mult[1]) * Number(mult[2]);
    var first = s.match(/\d+/);
    return first ? Number(first[0]) : null;
  }

  function recordedValue(row, machine) {
    var own = row.machines[String(machine)];
    if (own !== undefined) return { value: own, basis: biText("basis.recorded") };
    return null;
  }

  function machineValueFor(row, machine, all) {
    var rec = recordedValue(row, machine);
    if (rec) return { machine: machine, value: rec.value, estimated: false, basis: rec.basis };
    var factor = MACHINE_FACTOR[String(machine)] != null ? MACHINE_FACTOR[String(machine)] : 1;
    var estimate = function (base, basisText) {
      return { machine: machine, value: round5(base * factor), estimated: true, basis: basisText + " · " + biText("basis.factor", { m: machine, f: fmtNum(factor) }) };
    };
    var codeValues = [];
    all.forEach(function (r) {
      if (normalizeCode(r.code) === normalizeCode(row.code)) Object.values(r.machines).forEach(function (v) { codeValues.push(Number(v)); });
    });
    var codeMedian = median(codeValues);
    if (codeMedian !== null) return estimate(codeMedian, biText("basis.sameCode", { med: fmtNum(codeMedian) }));
    var rubber = String(row.rubber || "").trim();
    if (rubber) {
      var sameGroup = all.filter(function (r) { return normalizeCode(r.code) !== normalizeCode(row.code) && String(r.rubber || "").trim() === rubber; });
      var exactCv = sameGroup.filter(function (r) { return String(r.cv || "").trim() === String(row.cv || "").trim() && String(row.cv || "").trim(); });
      var exactValues = [];
      exactCv.forEach(function (r) { Object.values(r.machines).forEach(function (v) { exactValues.push(Number(v)); }); });
      var exactMedian = median(exactValues);
      if (exactMedian !== null) return estimate(exactMedian, biText("basis.sameRubberCv", { rubber: rubber, cv: String(row.cv || "").trim(), med: fmtNum(exactMedian) }));
      var targetCv = parseCv(row.cv);
      if (targetCv) {
        var perCavity = [];
        sameGroup.forEach(function (r) {
          var c = parseCv(r.cv);
          if (!c) return;
          Object.values(r.machines).forEach(function (v) { perCavity.push(Number(v) / c); });
        });
        var perMedian = median(perCavity);
        if (perMedian !== null) return estimate(perMedian * targetCv, biText("basis.perCavity", { rubber: rubber, med: fmtNum(perMedian), cv: targetCv }));
      }
      var rubberValues = [];
      sameGroup.forEach(function (r) { Object.values(r.machines).forEach(function (v) { rubberValues.push(Number(v)); }); });
      var rubberMedian = median(rubberValues);
      if (rubberMedian !== null) return estimate(rubberMedian, biText("basis.sameRubber", { rubber: rubber, med: fmtNum(rubberMedian) }));
    }
    return { machine: machine, value: null, estimated: true, basis: biText("basis.none") };
  }

  function rankOf(row, q) {
    /* Home search matches ONLY the item number (품번/code) and the item
       name (품명/name); rubber, car, client, sheet and source are never
       matched here. */
    if (!q) return 5;
    var nq = normalizeCode(q);
    if (nq) {
      var rc = normalizeCode(row.code);
      if (rc === nq) return 0;
      if (rc.indexOf(nq) >= 0) return 1;
      var tq = typoKey(q);
      if (tq.length >= 4) {
        var tc = typoKey(row.code);
        if (tc === tq) return 0;
        if (tc.indexOf(tq) >= 0) return 1;
      }
    }
    var name = String(row.name || "").toLowerCase();
    if (name.indexOf(q) >= 0) return 2;
    return -1;
  }

  /* ── grid + condition logic port ──────────────────────────────── */
  function isDisplayMarker(v) {
    var t = String(v == null ? "" : v).replace(/\\n/g, " ").trim();
    return /^[가-힣]$/.test(t) || /^[xX]$/.test(t);
  }
  function isConditionMarker(v) {
    return /^[가-힣]$/.test(v) || /^[xX]$/.test(v) || /^\d{4}\s*[-년]/.test(v);
  }

  function gridLayout(grid) {
    if (!Array.isArray(grid)) return null;
    for (var i = 0; i < Math.min(grid.length, 12); i++) {
      var row = grid[i] || [];
      var machineCols = [];
      var standardCol = -1;
      row.forEach(function (cell, c) {
        var s = String(cell == null ? "" : cell).trim();
        var m = s.match(/^(\d{2})\s*호기$/);
        if (m && m[1]) machineCols.push({ machine: Number(m[1]), col: c });
        if (s.indexOf("업체표준") >= 0) standardCol = c;
      });
      if (machineCols.length >= 5) return { headerIdx: i, machineCols: machineCols, standardCol: standardCol };
    }
    return null;
  }

  function cleanMarkerCells(grid) {
    var layout = gridLayout(grid);
    if (!layout) return grid;
    var firstMachineCol = Math.min.apply(null, layout.machineCols.map(function (c) { return c.col; }));
    return grid.map(function (row, i) {
      if (i <= layout.headerIdx + 1) return row;
      return row.map(function (cell, c) { return c >= firstMachineCol && isDisplayMarker(cell) ? "" : cell; });
    });
  }

  function mergeGrids(selfGrid, counterpartGrids) {
    var selfLayout = gridLayout(selfGrid);
    if (!selfLayout) return cleanMarkerCells(selfGrid);
    var counterparts = [];
    counterpartGrids.forEach(function (grid) {
      var layout = gridLayout(grid);
      if (layout) counterparts.push({ grid: grid, layout: layout });
    });
    if (!counterparts.length) return cleanMarkerCells(selfGrid);

    var machineSet = {};
    selfLayout.machineCols.forEach(function (c) { machineSet[c.machine] = true; });
    counterparts.forEach(function (c) { c.layout.machineCols.forEach(function (m) { machineSet[m.machine] = true; }); });
    var machines = Object.keys(machineSet).map(Number).sort(function (a, b) { return a - b; });
    var hasStandard = selfLayout.standardCol >= 0 || counterparts.some(function (c) { return c.layout.standardCol >= 0; });
    var firstMachineCol = hasStandard ? 3 : 2;
    var width = firstMachineCol + machines.length * 3;
    var machineStart = function (machine) { return firstMachineCol + machines.indexOf(machine) * 3; };

    var ownerOf = function (machine) {
      var selfCol = selfLayout.machineCols.filter(function (c) { return c.machine === machine; })[0];
      if (selfCol) return { grid: selfGrid, layout: selfLayout, col: selfCol.col };
      for (var i = 0; i < counterparts.length; i++) {
        var c = counterparts[i];
        var col = c.layout.machineCols.filter(function (m) { return m.machine === machine; })[0];
        if (col) return { grid: c.grid, layout: c.layout, col: col.col };
      }
      return null;
    };

    var fill = function (n, v) { var a = []; for (var i = 0; i < n; i++) a.push(v); return a; };
    var headerRow = fill(width, "");
    headerRow[0] = (selfGrid[selfLayout.headerIdx] || [])[0] || "구     분";
    if (hasStandard) headerRow[2] = "업체표준";
    machines.forEach(function (machine) { headerRow[machineStart(machine)] = machine + "호기"; });

    var subRow = fill(width, "");
    machines.forEach(function (machine) {
      var owner = ownerOf(machine);
      var sub = owner ? (owner.grid[owner.layout.headerIdx + 1] || []) : [];
      for (var k = 0; k < 3; k++) {
        var v = owner ? sub[owner.col + k] : undefined;
        subRow[machineStart(machine) + k] = v != null ? v : ["기존", "변경", "변경"][k];
      }
    });

    var selfBody = selfGrid.slice(selfLayout.headerIdx + 2);
    var counterpartBodies = counterparts.map(function (c) { return c.grid.slice(c.layout.headerIdx + 2); });
    var rowCount = Math.max.apply(null, [selfBody.length].concat(counterpartBodies.map(function (b) { return b.length; })));
    var body = [];
    for (var i = 0; i < rowCount; i++) {
      var merged = fill(width, "");
      var selfRow = selfBody[i];
      var cpRows = counterpartBodies.map(function (b) { return b[i]; });
      merged[0] = (selfRow && selfRow[0]) || (cpRows.filter(function (r) { return r && r[0]; })[0] || [])[0] || "";
      merged[1] = (selfRow && selfRow[1]) || (cpRows.filter(function (r) { return r && r[1]; })[0] || [])[1] || "";
      if (hasStandard) {
        var selfStd = selfLayout.standardCol >= 0 && selfRow ? selfRow[selfLayout.standardCol] : undefined;
        merged[2] = selfStd || counterparts.map(function (c, k) {
          return c.layout.standardCol >= 0 && cpRows[k] ? cpRows[k][c.layout.standardCol] : undefined;
        }).filter(function (v) { return v; })[0] || "";
      }
      machines.forEach(function (machine) {
        var owner = ownerOf(machine);
        if (!owner) return;
        var ownerRow = owner.grid[owner.layout.headerIdx + 2 + i];
        for (var k = 0; k < 3; k++) {
          var cell = ownerRow ? (ownerRow[owner.col + k] != null ? ownerRow[owner.col + k] : "") : "";
          merged[machineStart(machine) + k] = isDisplayMarker(cell) ? "" : cell;
        }
      });
      body.push(merged);
    }
    return selfGrid.slice(0, selfLayout.headerIdx).concat([headerRow, subRow], body);
  }

  /* 2026-12-25 #9576/#9591: the 기계 조건 editor follows the same split as
     the Detail condition table — 사출위치 (6 rows) then 사이드 위치 (5 rows).
     The old "사이드 설정" group (sideRise…sideTime) is removed from the UI
     because 0/353 items carry any value there; its keys stay in
     CONDITION_LEGACY_KEYS so stored cond_patch / JSON backups round-trip
     untouched. */
  var CONDITION_GROUPS = [
    { tk: "cond.g1", title: "사출위치", fields: [
      { key: "rubberInj", label: "고무주입량", k: "cf.rubberInj" }, { key: "emptyShot", label: "공사출량", k: "cf.emptyShot" }, { key: "pos1", label: "1차위치", k: "cf.pos1" },
      { key: "pos2", label: "2차위치", k: "cf.pos2" }, { key: "pos3", label: "3차위치", k: "cf.pos3" }, { key: "holdPos", label: "보압위치", k: "cf.holdPos" }
    ] },
    { tk: "cond.g2", title: "사이드 위치", fields: [
      { key: "risePos", label: "상승위치", k: "cf.risePos" }, { key: "slowRise", label: "저속상승", k: "cf.slowRise" }, { key: "slowDown", label: "저속하강", k: "cf.slowDown" },
      { key: "downPos", label: "하강위치", k: "cf.downPos" }, { key: "gasVentPos", label: "가스빼기위치", k: "cf.gasVentPos" }
    ] },
    /* 2026-12-25 #9871/#10236/#10248 (IMG_8154 / IMG_8155): 기능 설정 holds EXACTLY
       five rows in this order — ① 사출 후 가스 배출 횟수 (gasAfter) ② 사출 중 가스
       배출 1차 횟수 (gasInj1) ③ 사출 중 가스 배출 2차 횟수 (gasInj2) ④ 성형 중
       가스 배출 횟수 (gasMoldFunc) ⑤ 가스배기 압력·속도 (gasPsP | gasPsS, two
       side-by-side % inputs, EMPTY by default — never pre-filled, #9294) at the
       BOTTOM. All four count rows carry the localized 회/times unit chip
       (cf.countUnit, #10248). The separate 가스 배출 횟수 (gasCount) row is
       REMOVED from the UI; gasInj3 (real Excel data, 291 items / 2,225 cells) and
       gasCount stay in CONDITION_HIDDEN_KEYS / the raw grid / cond_patch /
       backups so old saved values and JSON backups never break. */
    { tk: "cond.g3", title: "기능설정", fields: [
      { key: "gasAfter", label: "사출후가스", k: "cf.gasAfter", unitKey: "cf.countUnit" },
      { key: "gasInj1", label: "사출중가스1차", k: "cf.gasInj1", unitKey: "cf.countUnit" },
      { key: "gasInj2", label: "사출중가스2차", k: "cf.gasInj2", unitKey: "cf.countUnit" },
      { key: "gasMoldFunc", label: "성형중가스", k: "cf.gasMold", unitKey: "cf.countUnit" },
      { key: "gasPsP", label: "가스배기압력", k: "cf.gasPsP", pair: "gasps", pairKey: "cf.gasPs" },
      { key: "gasPsS", label: "가스배기속도", k: "cf.gasPsS", pair: "gasps", pairKey: "cf.gasPs" }
    ] },
    { tk: "cond.g4", title: "시간설정", fields: [
      { key: "injTime", label: "사출시간", k: "cf.injTime" }, { key: "holdTime", label: "보압시간", k: "cf.holdTime" }, { key: "chargeTime", label: "차지시간", k: "cf.chargeTime" },
      { key: "moldTime", label: "성형시간", k: "cf.moldTime" }, { key: "gasVentTime", label: "가스빼기시간", k: "cf.gasVentTime" }, { key: "gasMoldTime", label: "성형중가스", k: "cf.gasMoldTime" },
      { key: "vacuumTime", label: "진공시간", k: "cf.vacuumTime" }
    ] },
    { tk: "cond.g5", title: "온도설정", fields: [
      { key: "upperPlate", label: "상열판", k: "cf.upperPlate" }, { key: "lowerPlate", label: "하열판", k: "cf.lowerPlate" }, { key: "chamber", label: "챔버", k: "cf.chamber" },
      { key: "screw", label: "스크류", k: "cf.screw" }, { key: "upperMold", label: "상금형", k: "cf.upperMold" }, { key: "lowerMold", label: "하금형", k: "cf.lowerMold" }
    ] }
  ];
  var CONDITION_KEY_LABEL = {};
  var CONDITION_KEYS = [];
  CONDITION_GROUPS.forEach(function (g) { g.fields.forEach(function (f) { CONDITION_KEYS.push(f.key); CONDITION_KEY_LABEL[f.key] = f.label; }); });
  /* 2026-12-25 #9871: 사출중가스3차 (gasInj3) has real Excel data (291 items /
     2,225 item×machine cells). Its editor row is replaced by 가스배기 압력·속도,
     but it stays in CONDITION_KEYS / CONDITION_FIELDS so the raw Excel grid,
     getCondition() and cond_patch / JSON backups keep it intact. */
  var CONDITION_HIDDEN_KEYS = ["gasInj3", "gasCount"];
  CONDITION_HIDDEN_KEYS.forEach(function (k) { if (CONDITION_KEYS.indexOf(k) < 0) CONDITION_KEYS.push(k); });
  CONDITION_KEY_LABEL.gasInj3 = "사출중가스3차";
  CONDITION_KEY_LABEL.gasCount = "가스배출횟수";
  var CONDITION_FIELDS = CONDITION_KEYS.map(function (k) { return { key: k, label: CONDITION_KEY_LABEL[k] }; });
  /* Legacy side-setting keys (hidden from the editor; kept so existing
     cond_patch values and JSON backups are preserved verbatim). */
  var CONDITION_LEGACY_KEYS = ["sideRise", "sideDown", "sidePos", "sideSpeed", "sideTime"];
  CONDITION_LEGACY_KEYS.forEach(function (k) { CONDITION_KEYS.push(k); });

  /* 2026-12-25 #9482/#9491 — 인젝션 압,속 (압력% | 속도%) from the 350ton
     3000cc INJECTION 진공 M/C screen: 8 fixed rows, 2 cells (압력% | 속도%)
     each, edited per item + machine inside the 기계 조건 editor and stored in
     inj_ps_patch:<itemId> = { "<machine>": { "inj1": {p:"", s:""}, … } }.
     STRICT #9294: every cell starts EMPTY for every item and machine —
     no value is ever copied from the photo or another item. */
  var INJ_PS_ROWS = [
    { key: "inj1", k: "injps.r1" }, { key: "inj2", k: "injps.r2" }, { key: "inj3", k: "injps.r3" },
    { key: "inj4", k: "injps.r4" }, { key: "inj5", k: "injps.r5" }, { key: "inj6", k: "injps.r6" },
    { key: "inj7", k: "injps.r7" }, { key: "inj8", k: "injps.r8" }
  ];
  /* 2026-12-25 #9712 (IMG_8152): the user circled ONLY the top 4 rows — the
     기계 조건 editor card and the Detail 압력·속도 card/panel show EXACTLY
     1차 사출 · 2차 사출 · 3차 사출 · 보압 사출. inj5–inj8 stay in the data model
     (injPsRowsFor / save / dirty check / backup / i18n keys) so any existing
     saved values and backups are kept intact. */
  var INJ_PS_VISIBLE = INJ_PS_ROWS.slice(0, 4);
  function getInjPsData(id) {
    var raw = lsGetJSON("inj_ps_patch:" + id);
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  }
  function injPsRowsFor(data, machine) {
    var out = {};
    var src = (data && data[String(machine)]) || {};
    INJ_PS_ROWS.forEach(function (r) {
      var v = src[r.key] || {};
      out[r.key] = { p: String(v.p == null ? "" : v.p), s: String(v.s == null ? "" : v.s) };
    });
    return out;
  }
  function injPsRowsHaveAny(rows) {
    return INJ_PS_ROWS.some(function (r) {
      var v = rows && rows[r.key];
      return !!(v && (String(v.p == null ? "" : v.p) !== "" || String(v.s == null ? "" : v.s) !== ""));
    });
  }
  function injPsTitleHtml(extra) {
    return bi("injps.title") + ' <span class="injps-sub">(' + biText("injps.colP") + ' | ' + biText("injps.colS") + ')</span>' + (extra || '');
  }
  function injPsCardHtml(machine, rows) {
    var m = machine;
    var head = '<div class="injps-row injps-head-row"><span class="injps-lbl"></span>' +
      '<span class="injps-colh">' + bi("injps.colP") + '</span>' +
      '<span class="injps-colh">' + bi("injps.colS") + '</span></div>';
    var body = INJ_PS_VISIBLE.map(function (r) {
      var v = (rows && rows[r.key]) || { p: "", s: "" };
      var p = String(v.p == null ? "" : v.p), sc = String(v.s == null ? "" : v.s);
      var cell = function (col, val, colKey) {
        return '<span class="injps-cell"><input type="text" class="injps-inp' + (val.indexOf("%") >= 0 ? " has-unit" : "") + '" inputmode="decimal" autocomplete="off" spellcheck="false" data-injps-row="' + r.key + '" data-injps-col="' + col + '" aria-label="' + attr(m + "호기 " + biText(r.k) + " " + biText(colKey)) + '" placeholder="—" value="' + attr(val) + '"><span class="injps-unit" aria-hidden="true">%</span></span>';
      };
      return '<div class="injps-row"><span class="injps-lbl">' + bi(r.k) + '</span>' + cell("p", p, "injps.colP") + cell("s", sc, "injps.colS") + '</div>';
    }).join("");
    return '<div class="cond-group injps-group" id="injps-card">' +
      '<h3 class="injps-h">' + injPsTitleHtml('') + '</h3>' +
      '<div class="injps-grid">' + head + body + '</div></div>';
  }
  /* 2026-12-25 #9628 — read-only Detail card shared by the auto block above the
     fold and the in-fold panel opened by the 압력·속도 toolbar button: 8 fixed
     rows of 인젝션 압,속 (압력% | 속도%) for this item + machine; empty cells
     show "—" (never guessed, #9294). Carries the 입력 / 수정 button that jumps
     straight to this item + machine's 기계 조건 (inj_ps) editor. */
  function injPsHasSaved(id, machine) {
    var m = Number(machine) || 0;
    if (!m) return false;
    return injPsRowsHaveAny(injPsRowsFor(getInjPsData(id), m));
  }
  function injPsReadCardHtml(id, machine, panel) {
    var m = Number(machine) || 0;
    var rows = injPsRowsFor(getInjPsData(id), m);
    var has = injPsRowsHaveAny(rows);
    var head = '<div class="injps-row injps-head-row"><span class="injps-lbl"></span>' +
      '<span class="injps-colh">' + bi("injps.colP") + '</span>' +
      '<span class="injps-colh">' + bi("injps.colS") + '</span></div>';
    var body = INJ_PS_VISIBLE.map(function (r) {
      var v = rows[r.key] || { p: "", s: "" };
      var one = function (x) { var t = String(x == null ? "" : x).trim(); return t === "" ? "—" : t; };
      return '<div class="injps-row"><span class="injps-lbl">' + bi(r.k) + '</span>' +
        '<span class="injps-val">' + esc(one(v.p)) + '</span>' +
        '<span class="injps-val">' + esc(one(v.s)) + '</span></div>';
    }).join("");
    return '<section class="injps-card' + (panel ? " injps-panel" : "") + '" id="' + (panel ? "injps-detail-panel" : "injps-detail") + '">' +
      '<div class="injps-card-top"><h3 class="injps-card-h">' + injPsTitleHtml('<span class="injps-mach">' + esc(m) + '호기</span>') + '</h3>' +
      (inDataCenterEditContext() ? '<button type="button" class="injps-edit-btn" data-action="edit-injps" aria-label="' + attr(biText("injps.editBtnAria")) + '">' + bi("injps.editBtn") + '</button>' : '') + '</div>' +
      (has ? "" : '<p class="injps-empty">' + bi("injps.panelEmpty") + '</p>') +
      '<div class="injps-grid">' + head + body + '</div></section>';
  }
  /* Auto read-only Detail block: shown only when this item + machine has at
     least one saved 인젝션 압,속 value (same as before). */
  function injPsDetailHtml(id, machine) {
    var m = Number(machine) || 0;
    if (!m || !injPsHasSaved(id, m)) return "";
    return injPsReadCardHtml(id, m, false);
  }
  /* In-fold panel toggled by the 압력·속도 button beside 내 호기만 보기: shown
     for every selected item + machine, even when all 16 cells are empty. */
  function injPsPanelHtml(id, machine) {
    var m = Number(machine) || 0;
    if (!m) return "";
    return injPsReadCardHtml(id, m, true);
  }
  /* The 압력·속도 button reads as active whenever this item + machine's
     인젝션 압,속 card is showing (auto block above the fold or opened panel). */
  function injPsCardShown(id, machine) {
    var d = state.detail || {};
    var panelOn = !!(d.psOpen && Number(d.id) === Number(id));
    return panelOn || injPsHasSaved(id, machine);
  }

  /* 2026-12-25 #9871/#10236 — 가스배기 압력·속도 (gasPsP | gasPsS) and the legacy
     가스 배출 횟수 (gasCount) are stored inside the existing cond_patch:<itemId> →
     "<machine>": { gasPsP, gasPsS, gasCount } (already covered by
     BACKUP_PREFIXES, Export/Import, Reset and deleteUserItem). Every cell
     starts EMPTY ("") for every item and machine — never copied from the
     photo or another item (#9294). gasCount is hidden from the editor (#10236);
     its Detail row renders only when a legacy saved value exists. */
  function unitLabel(key) {
    if (key === "cf.pctUnit") return "%";
    if (key === "cf.countUnit") return (uiLang === "ko" ? (K(key) || "회") : (L(key) || K(key) || "회"));
    return "";
  }
  /* 2026-12-25 #10248 — hide the unit chip (%, 회, times …) whenever the typed
     value already carries the unit itself, so the chip never duplicates. */
  function condHasUnit(val, unitKey) {
    var v = String(val == null ? "" : val);
    if (v.indexOf("%") >= 0) return true;
    var u = unitLabel(unitKey || "cf.pctUnit");
    return !!(u && v.indexOf(u) >= 0);
  }
  function gasPsValuesFor(id, machine) {
    var m = Number(machine) || 0;
    if (!m) return { p: "", s: "", c: "" };
    var cond = getCondition(id);
    var f = (cond && cond.byMachine && cond.byMachine[String(m)]) || {};
    return {
      p: String(f.gasPsP == null ? "" : f.gasPsP).trim(),
      s: String(f.gasPsS == null ? "" : f.gasPsS).trim(),
      c: String(f.gasCount == null ? "" : f.gasCount).trim()
    };
  }
  function gasPsHasSaved(id, machine) {
    var v = gasPsValuesFor(id, machine);
    return !!(v.p !== "" || v.s !== "" || v.c !== "");
  }
  function gasPsReadCardHtml(id, machine, panel) {
    var m = Number(machine) || 0;
    var v = gasPsValuesFor(id, m);
    if (v.p === "" && v.s === "" && v.c === "") return "";
    var one = function (x) { return x === "" ? "—" : x; };
    var valCell = function (x, unitKey) {
      return '<span class="gasps-val">' + esc(one(x)) + (x === "" ? "" : '<span class="gasps-u">' + esc(unitLabel(unitKey)) + '</span>') + '</span>';
    };
    return '<section class="gasps-card' + (panel ? " gasps-panel" : "") + '" id="' + (panel ? "gasps-detail-panel" : "gasps-detail") + '">' +
      '<div class="injps-card-top"><h3 class="injps-card-h">' + bi("cf.gasPs") + '<span class="injps-mach">' + esc(m) + '호기</span></h3></div>' +
      '<div class="gasps-pair">' +
        '<div class="gasps-cell"><p class="gasps-k">' + bi("cf.pairP") + '</p>' + valCell(v.p, "cf.pctUnit") + '</div>' +
        '<div class="gasps-cell"><p class="gasps-k">' + bi("cf.pairS") + '</p>' + valCell(v.s, "cf.pctUnit") + '</div>' +
      '</div>' +
      /* #10236 — the separate 가스 배출 횟수 (gasCount) row is gone from the UI; the
         legacy row renders ONLY when an old cond_patch/backup already saved a value. */
      (v.c !== "" ? '<div class="gasps-count"><span class="gasps-k">' + bi("cf.gasCount") + '</span>' + valCell(v.c, "cf.countUnit") + '</div>' : '') +
    '</section>';
  }
  /* Auto read-only Detail block — hidden when all three are empty (#9871). */
  function gasPsDetailHtml(id, machine) {
    var m = Number(machine) || 0;
    if (!m || !gasPsHasSaved(id, m)) return "";
    return gasPsReadCardHtml(id, m, false);
  }
  /* Shown inside the 압력·속도 panel only when this item + machine has values. */
  function gasPsPanelHtml(id, machine) {
    var m = Number(machine) || 0;
    if (!m || !gasPsHasSaved(id, m)) return "";
    return gasPsReadCardHtml(id, m, true);
  }

  function emptyConditionFields() {
    var out = {};
    CONDITION_KEYS.forEach(function (k) { out[k] = ""; });
    return out;
  }

  function extractConditionFromGrid(grid) {
    var byMachine = {};
    var layout = gridLayout(grid);
    if (!layout) return { byMachine: byMachine, sheetMachines: [] };
    var headerIdx = layout.headerIdx;
    var machineCols = layout.machineCols;
    var labelToKey = new Map();
    CONDITION_FIELDS.forEach(function (f) { if (f.label !== "성형중가스") labelToKey.set(f.label, f.key); });
    labelToKey.set("사이드상승위치", "sideRise");
    labelToKey.set("사이드하강위치", "sideDown");
    var gasMoldSeen = 0;
    for (var r = headerIdx + 1; r < grid.length; r++) {
      var row = grid[r] || [];
      var labels = [row[1] || "", row[0] || ""].map(function (s) { return String(s).replace(/\s+/g, ""); });
      var label = labels.filter(function (l) { return l === "성형중가스" || labelToKey.has(l); })[0];
      if (!label) continue;
      var key;
      if (label === "성형중가스") { gasMoldSeen++; key = gasMoldSeen === 1 ? "gasMoldFunc" : "gasMoldTime"; }
      else key = labelToKey.get(label);
      if (!key) continue;
      machineCols.forEach(function (mc, idx) {
        var end = machineCols[idx + 1] ? machineCols[idx + 1].col : mc.col + 3;
        var value = "";
        for (var c = mc.col; c < end; c++) {
          var v = String(row[c] == null ? "" : row[c]).replace(/\\n/g, " ").trim();
          if (!v || isConditionMarker(v)) continue;
          if (key === "rubberInj" && !/^\d+(\.\d+)?$/.test(v)) continue;
          value = v;
        }
        if (!value) return;
        var fields = byMachine[String(mc.machine)] || {};
        fields[key] = value;
        byMachine[String(mc.machine)] = fields;
      });
    }
    return { byMachine: byMachine, sheetMachines: machineCols.map(function (c) { return c.machine; }) };
  }

  function mergedCondition(self, counterparts) {
    var sources = [self].concat(counterparts || []);
    var extracts = sources.map(function (s) { return extractConditionFromGrid(s.grid); });
    var sheetSet = {};
    extracts.forEach(function (e) { e.sheetMachines.forEach(function (m) { sheetSet[m] = true; }); });
    var sheetMachines = Object.keys(sheetSet).map(Number).sort(function (a, b) { return a - b; });
    var mergedMachines = {};
    sources.slice().reverse().forEach(function (s) { Object.assign(mergedMachines, s.machines || {}); });
    var byMachine = {};
    MACHINES.forEach(function (m) {
      var fields = {};
      CONDITION_KEYS.forEach(function (key) {
        var value;
        for (var i = 0; i < sources.length; i++) {
          var saved = sources[i].saved && sources[i].saved[String(m)];
          if (saved && saved[key] !== undefined) { value = saved[key]; break; }
        }
        if (value === undefined) {
          for (var j = 0; j < extracts.length; j++) {
            var ex = extracts[j].byMachine[String(m)];
            if (ex && ex[key] !== undefined) { value = ex[key]; break; }
          }
        }
        if (value === undefined && key === "rubberInj" && mergedMachines[String(m)] !== undefined) value = String(mergedMachines[String(m)]);
        fields[key] = value == null ? "" : String(value);
      });
      byMachine[String(m)] = fields;
    });
    return {
      byMachine: byMachine,
      sheetMachines: sheetMachines,
      savedMachines: MACHINES.filter(function (m) { return sources.some(function (s) { return s.saved && s.saved[String(m)] !== undefined; }); })
    };
  }

  /* ═══════════════════════════════════════════════════════════════
     sw v14 (#12693, IMG_8207) — 기존 | 변경 | 변경 rolling history
     Each machine's 3 Excel columns (기존 | 변경 | 변경) now show the saved
     values and the date (YYYY-MM-DD) each value was saved:
       · save 1 (변경1 empty)             → 변경1 ← v1 (d1)
       · save 2 (변경1 full, 변경2 empty)  → 변경2 ← v2 (d2)
       · save 3+ (both full) → slide: 기준 ← old 변경1 (d1),
         변경1 ← old 변경2 (d2), 변경2 ← new (d3)
     History lives inside the already-synced cond_patch:<itemId>.<machine>
     (.__hist[key] = { base:{v,d}, c1:{v,d}, c2:{v,d} }), so Firebase sync and
     JSON backup carry values + dates to every device. The flat keys stay the
     latest effective values (older backups/readers keep working). seed.js is
     never modified, and no value is ever invented (#9294).
     ═══════════════════════════════════════════════════════════════ */
  function localYmd(d) {
    d = d || new Date();
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function condSlotFilled(s) {
    return !!(s && (String(s.v == null ? "" : s.v) !== "" || String(s.d == null ? "" : s.d) !== ""));
  }
  function condHistSlot(v, d) { return { v: String(v == null ? "" : v), d: String(d == null ? "" : d) }; }
  function condHistClean(h) {
    var src = (h && typeof h === "object") ? h : {};
    return {
      base: condHistSlot(src.base && src.base.v, src.base && src.base.d),
      c1: condHistSlot(src.c1 && src.c1.v, src.c1 && src.c1.d),
      c2: condHistSlot(src.c2 && src.c2.v, src.c2 && src.c2.d)
    };
  }
  /* One new saved value → slide the 3-slot window (기존 | 변경1 | 변경2). */
  function condHistPush(h, newV, dateStr) {
    h = condHistClean(h);
    var v = String(newV == null ? "" : newV);
    if (!condSlotFilled(h.c1)) h.c1 = condHistSlot(v, dateStr);
    else if (!condSlotFilled(h.c2)) h.c2 = condHistSlot(v, dateStr);
    else { h.base = condHistSlot(h.c1.v, h.c1.d); h.c1 = condHistSlot(h.c2.v, h.c2.d); h.c2 = condHistSlot(v, dateStr); }
    return h;
  }
  /* Row → condition key (same label rules as extractConditionFromGrid). */
  function condGridRowKeys(grid, headerIdx) {
    var labelToKey = new Map();
    CONDITION_FIELDS.forEach(function (f) { if (f.label !== "성형중가스") labelToKey.set(f.label, f.key); });
    labelToKey.set("사이드상승위치", "sideRise");
    labelToKey.set("사이드하강위치", "sideDown");
    var keys = [];
    var gasMoldSeen = 0;
    for (var r = headerIdx + 1; r < grid.length; r++) {
      var row = grid[r] || [];
      var labels = [row[1] || "", row[0] || ""].map(function (s) { return String(s).replace(/\s+/g, ""); });
      var label = labels.filter(function (l) { return l === "성형중가스" || labelToKey.has(l); })[0];
      if (!label) { keys[r] = null; continue; }
      if (label === "성형중가스") { gasMoldSeen++; keys[r] = gasMoldSeen === 1 ? "gasMoldFunc" : "gasMoldTime"; }
      else keys[r] = labelToKey.get(label);
    }
    return keys;
  }
  /* Self + counterpart sources with their saved cond_patch (same order as mergedCondition). */
  function condSources(id) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var out = [{ grid: item.grid, saved: lsGetJSON("cond_patch:" + item.id) || {}, machines: item.machines || {} }];
    if (gridLayout(item.grid)) {
      getCounterpartsCached(item).forEach(function (lite) {
        var cp = ITEM_BY_ID.get(lite.id);
        if (!cp || !gridLayout(cp.grid)) return;
        out.push({ grid: cp.grid, saved: lsGetJSON("cond_patch:" + cp.id) || {}, machines: cp.machines || {} });
      });
    }
    return out;
  }
  /* Seed 기준 per machine/key (extractConditionFromGrid over self + counterparts,
     with the same rubberInj machines-map fallback as mergedCondition). */
  function condSeedBaseMap(sources) {
    var extracts = sources.map(function (s) { return extractConditionFromGrid(s.grid).byMachine; });
    var mergedMachines = {};
    sources.slice().reverse().forEach(function (s) { Object.assign(mergedMachines, s.machines || {}); });
    var out = {};
    MACHINES.forEach(function (m) {
      var mk = String(m), row = {};
      CONDITION_KEYS.forEach(function (key) {
        for (var i = 0; i < extracts.length; i++) {
          var ex = extracts[i][mk];
          if (ex && ex[key] !== undefined) { row[key] = String(ex[key]); break; }
        }
        if (row[key] === undefined && key === "rubberInj" && mergedMachines[mk] !== undefined) row[key] = String(mergedMachines[mk]);
        if (row[key] === undefined) row[key] = "";
      });
      out[mk] = row;
    });
    return out;
  }
  /* Merged history map for the Detail table + editor:
     { "<machine>": { "<key>": { base:{v,d}, c1:{v,d}, c2:{v,d} } } }
     Legacy flat cond_patch saves (before v14) count as 변경1 with no date. */
  function condHistoryMap(id) {
    var sources = condSources(id);
    if (!sources) return {};
    var bases = condSeedBaseMap(sources);
    var out = {};
    MACHINES.forEach(function (m) {
      var mk = String(m), row = {};
      CONDITION_KEYS.forEach(function (key) {
        for (var i = 0; i < sources.length; i++) {
          var saved = sources[i].saved && sources[i].saved[mk];
          if (!saved || typeof saved !== "object") continue;
          if (saved.__hist && saved.__hist[key]) { row[key] = condHistClean(saved.__hist[key]); break; }
          if (saved[key] !== undefined) {
            var sv = String(saved[key] == null ? "" : saved[key]).trim();
            var baseV = (bases[mk] && bases[mk][key]) || "";
            if (sv !== baseV) row[key] = { base: condHistSlot(baseV, ""), c1: condHistSlot(sv, ""), c2: condHistSlot("", "") };
            break;
          }
        }
      });
      if (Object.keys(row).length) out[mk] = row;
    });
    return out;
  }
  /* Latest save date among the fields of one machine + slot ("base"|"c1"|"c2"). */
  function condSlotLatestDate(histM, slot) {
    var best = "";
    if (!histM) return best;
    Object.keys(histM).forEach(function (k) {
      var s = histM[k] && histM[k][slot];
      if (s && s.d && String(s.d) > best) best = String(s.d);
    });
    return best;
  }
  /* Date shown beside a field in the 기계 조건 editor — newest dated slot. */
  function condFieldLatestDate(h) {
    if (!h) return "";
    var slots = [h.c2, h.c1, h.base];
    for (var i = 0; i < slots.length; i++) if (slots[i] && slots[i].d) return String(slots[i].d);
    return "";
  }

  function getCondition(id) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return { byMachine: {}, savedMachines: [], sheetMachines: [] };
    var selfSaved = lsGetJSON("cond_patch:" + id) || {};
    var counterparts = [];
    if (gridLayout(item.grid)) {
      getCounterpartsCached(item).forEach(function (lite) {
        var cp = ITEM_BY_ID.get(lite.id);
        if (!cp) return;
        if (!gridLayout(cp.grid)) return;
        counterparts.push({ grid: cp.grid, saved: lsGetJSON("cond_patch:" + cp.id) || {}, machines: cp.machines });
      });
    }
    return mergedCondition({ grid: item.grid, saved: selfSaved, machines: item.machines }, counterparts);
  }

  /* ── full item detail (merged grid + machine table) ───────────── */
  function getItemFull(id) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var grid = item.grid.map(function (r) { return r.slice(); });
    var counterparts = getCounterpartsCached(item);
    var cpEntries = [];
    if (gridLayout(grid)) {
      counterparts.forEach(function (lite) {
        var cp = ITEM_BY_ID.get(lite.id);
        if (!cp) return;
        var cg = cp.grid.map(function (r) { return r.slice(); });
        if (!gridLayout(cg)) return;
        cpEntries.push({ source: cp.source, grid: cg, machines: cp.machines });
      });
    }
    var mergedGrid = mergeGrids(grid, cpEntries.map(function (c) { return c.grid; }));
    var selfRow = {
      id: item.id, code: item.code, rubber: item.rubber, cv: item.cv, source: item.source,
      machines: mergedMachinesMap(item.machines, cpEntries.map(function (c) { return c.machines; }))
    };
    var machineTable = MACHINES.map(function (m) { return machineValueFor(selfRow, m, ALL_MACHINE_ROWS); });
    var mergedLayout = gridLayout(mergedGrid);
    var machineRange = mergedLayout ? mergedLayout.machineCols.map(function (c) { return c.machine; }) : item.machineRange;
    return {
      item: item,
      grid: mergedGrid,
      machineTable: machineTable,
      mergedSource: cpEntries.map(function (c) { return c.source; }).join(" · "),
      machineRange: machineRange
    };
  }

  function selfMergedRow(item) {
    var cps = getCounterpartsCached(item);
    return {
      id: item.id, code: item.code, rubber: item.rubber, cv: item.cv, source: item.source,
      machines: mergedMachinesMap(item.machines, cps.map(function (c) { return c.machines; }))
    };
  }

  /* ── search helpers ───────────────────────────────────────────── */
  function clientList() {
    var counts = new Map();
    ITEMS.forEach(function (it) {
      var c = String(it.client || "").trim();
      if (!c) return;
      counts.set(c, (counts.get(c) || 0) + 1);
    });
    return Array.from(counts.entries()).sort(function (a, b) { return (b[1] - a[1]) || a[0].localeCompare(b[0]); });
  }

  /* Template / summary sheets from the Excel workbooks (호기별고무량,
     사출게이트청소현황, 품목별고무사용량, 양식, 현장양식 — the 21 rows with
     no machine range and no real item code) are kept in the data but are
     not real items, so they stay out of normal Home search, suggestions
     and family lookup. Data Center still lists them untouched. */
  var TEMPLATE_RECORD_RE = /호기별고무량|사출게이트청소현황|품목별고무사용량|현장양식|양식/;
  function isTemplateRecord(it) {
    if (!it || it.isUserAdded) return false;
    var hasRange = !!(it.machineRange && it.machineRange.length);
    var hasPhotos = !!(it.images && it.images.length);
    var code = String(it.code || "").trim();
    var name = String(it.name || "").trim();
    var sheet = String(it.sheet || "").trim();
    /* Blank/template workbook copies (incl. 81~90양식. with a range but
       no code, name, photo or machine data). */
    if (!hasPhotos && (TEMPLATE_RECORD_RE.test(code) || TEMPLATE_RECORD_RE.test(name))) return true;
    /* The empty-range template/summary records (21 rows) — their sheet
       or title is one of the template/summary names. */
    if (!hasRange && !hasPhotos && TEMPLATE_RECORD_RE.test(sheet)) return true;
    return false;
  }
  function searchableItems() {
    return ITEMS.filter(function (it) { return !isTemplateRecord(it); });
  }

  function getSuggestions(query) {
    var q = String(query || "").trim();
    if (q.length < 2) return [];
    var qn = normalizeCode(q);
    var qt = typoKey(q);
    var ql = q.toLowerCase();
    /* A query with digits is an item-number query: only exact code/base
       matches (never names or other fields) may show up, so unrelated
       codes cannot sneak in. Name matching is offered only when the
       query has no digits. */
    var hasDigit = /[0-9]/.test(q);
    var families = new Map();
    searchableItems().forEach(function (it) {
      var fam = familyKey(it.code) || normalizeCode(it.code);
      var f = families.get(fam);
      if (!f) {
        f = { key: fam, base: baseCodeDisplay(it.code), name: clean(it.name), counts: new Map(), codes: [] };
        families.set(fam, f);
      }
      f.counts.set(it.source, (f.counts.get(it.source) || 0) + 1);
      /* Full member codes too (with parenthetical suffixes like
         "V2440331(131-IC6)" / "-2" variants), so a typed full code — incl.
         O↔0 and I↔1 / l↔1 typos — still gets its suggestion. */
      var ck = normalizeCode(it.code);
      if (ck && f.codes.indexOf(ck) < 0) f.codes.push(ck);
    });
    var out = [];
    families.forEach(function (f) {
      var baseN = normalizeCode(f.base);
      var baseT = typoKey(f.base);
      var codeHit = !!(qn && baseN.indexOf(qn) >= 0) || !!(qt.length >= 4 && baseT.indexOf(qt) >= 0);
      if (!codeHit && qn) {
        for (var fi = 0; fi < f.codes.length && !codeHit; fi++) {
          if (f.codes[fi].indexOf(qn) >= 0) codeHit = true;
          else if (qt.length >= 4 && typoKey(f.codes[fi]).indexOf(qt) >= 0) codeHit = true;
        }
      }
      var nameHit = !hasDigit && f.name.toLowerCase().indexOf(ql) >= 0;
      if (!codeHit && !nameHit) return;
      var moldCount = 0;
      f.counts.forEach(function (n) { if (n > moldCount) moldCount = n; });
      out.push({ code: f.base, name: f.name, moldCount: moldCount, key: f.key, codeHit: codeHit });
    });
    out.sort(function (a, b) {
      var sa = (a.key.indexOf(qn) === 0 || (qt.length >= 4 && typoKey(a.key).indexOf(qt) === 0)) ? 0 : 1;
      var sb = (b.key.indexOf(qn) === 0 || (qt.length >= 4 && typoKey(b.key).indexOf(qt) === 0)) ? 0 : 1;
      return (sa - sb) || ((b.codeHit ? 0 : 1) - (a.codeHit ? 0 : 1)) || (b.moldCount - a.moldCount) || a.code.localeCompare(b.code);
    });
    return out.slice(0, 8);
  }

  function findFamilyChoices(query, machine) {
    var q = String(query || "").trim();
    var empty = { choices: [], familySource: "", familyOtherFile: false, familyKey: "" };
    if (!q) return empty;
    var qFam = familyKey(q);
    var qt = typoKey(q);
    var familyRows = [];
    var matchedKey = "";
    var pool = searchableItems();
    if (qFam) {
      familyRows = pool.filter(function (r) {
        var fk = familyKey(r.code);
        return fk === qFam || (qt.length >= 4 && typoKey(fk) === qt);
      });
      if (familyRows.length) matchedKey = familyKey(familyRows[0].code) || qFam;
    }
    if (!familyRows.length) {
      var qc = new Set(compactVariants(q));
      if (qt.length >= 4) qc.add(qt);
      var exact = pool.filter(function (r) {
        return compactVariants(r.code).some(function (c) { return c !== "" && (qc.has(c) || (qt.length >= 4 && typoKey(c) === qt)); });
      });
      if (exact.length) {
        var keys = new Set(exact.map(function (r) { return familyKey(r.code); }));
        familyRows = pool.filter(function (r) { return keys.has(familyKey(r.code)); });
        matchedKey = Array.from(keys).join(",");
      }
    }
    if (!familyRows.length) return empty;

    var bySource = new Map();
    familyRows.forEach(function (r) {
      var list = bySource.get(r.source) || [];
      list.push(r);
      bySource.set(r.source, list);
    });
    var sources = Array.from(bySource.keys());
    var familySource = sources.slice().sort(function (a, b) {
      return ((bySource.get(b) || []).length - (bySource.get(a) || []).length) || a.localeCompare(b);
    })[0] || "";
    var familyOtherFile = machine > 0 && sources.some(function (s) { return sourceRange(s) !== null; }) && !sources.some(function (s) { return inMachineRange(s, machine); });
    /* sw v15 (#12837) — same code, genuinely different molds (e.g. Aa0:
       55499-S2AA0 · id 28 DYNAMIC DEMPER / LX3, MX5,MQ4i vs id 106
       D/DAMPER / TMA PE). When one mold number's rows are the same exact
       code with NO explicit trailing mold number and a different non-empty
       차종 (car), they are separate molds — give each its own number
       (1, 2, …) and a short car/name hint instead of collapsing them. */
    var bucketRows = new Map();
    sources.forEach(function (src) {
      var fileRows = bySource.get(src) || [];
      var fileMolds = assignMoldNumbers(fileRows);
      var score = (inMachineRange(src, machine) ? 100000 : 0) + fileRows.length;
      fileRows.forEach(function (row) {
        var mold = fileMolds.get(row.id);
        if (mold === undefined) return;
        var arr = bucketRows.get(mold);
        if (!arr) { arr = []; bucketRows.set(mold, arr); }
        arr.push({ row: row, score: score });
      });
    });
    var normCar = function (v) {
      return String(v || "").replace(/\([^)]*\)/g, " ").toLowerCase().replace(/[^a-z0-9\uac00-\ud7a3]/g, "");
    };
    var chosen = [];
    var splitBuckets = [];
    var usedNumbers = {};
    bucketRows.forEach(function (entries, mold) {
      var rows = [];
      entries.forEach(function (e) {
        if (!rows.some(function (x) { return Number(x.id) === Number(e.row.id); })) rows.push(e.row);
      });
      var codeSet = {};
      var carSet = {};
      var explicit = false;
      rows.forEach(function (r) {
        codeSet[normalizeCode(r.code) || ("#" + r.id)] = true;
        var c = normCar(r.car);
        if (c) carSet[c] = true;
        if (extractMoldNumber(r)) explicit = true;
      });
      var distinctSameCode = rows.length > 1 && Object.keys(codeSet).length === 1 && Object.keys(carSet).length > 1 && !explicit;
      if (distinctSameCode) {
        splitBuckets.push({ mold: mold, rows: rows.slice().sort(function (a, b) { return a.id - b.id; }) });
      } else {
        var best = null;
        entries.forEach(function (e) { if (!best || e.score > best.score) best = e; });
        if (best) { chosen.push({ row: best.row, moldNumber: mold }); usedNumbers[mold] = true; }
      }
    });
    splitBuckets.sort(function (a, b) { return a.mold - b.mold; }).forEach(function (s) {
      var first = true;
      s.rows.forEach(function (row) {
        var num;
        if (first && !usedNumbers[s.mold]) num = s.mold;
        else { num = 1; while (usedNumbers[num]) num++; }
        usedNumbers[num] = true;
        first = false;
        var hint = clean(row.car) || clean(row.name) || "";
        chosen.push({ row: row, moldNumber: num, hint: hint });
      });
    });
    chosen.sort(function (a, b) { return a.moldNumber - b.moldNumber; });
    var choices = chosen.map(function (c) {
      var outRow = Object.assign({}, c.row, { moldNumber: c.moldNumber });
      if (c.hint) outRow.moldHint = c.hint;
      return outRow;
    });
    return { choices: choices, familySource: familySource, familyOtherFile: familyOtherFile, familyKey: matchedKey };
  }

  function getLiveResults() {
    var h = state.home;
    var q = h.query.trim().toLowerCase();
    var hasQuery = !!q;
    if (!hasQuery && h.machine === null && !h.client) return [];
    var pool = searchableItems();
    var list;
    if (hasQuery) {
      list = pool.map(function (row) { return { row: row, rank: rankOf(row, q) }; }).filter(function (x) { return x.rank >= 0; });
    } else {
      list = pool.map(function (row) { return { row: row, rank: 5 }; });
    }
    if (h.client) list = list.filter(function (x) { return String(x.row.client || "").trim() === h.client; });
    if (h.machine !== null) {
      if (!hasQuery) list = list.filter(function (x) { return x.row.machines[String(h.machine)] !== undefined; });
      else list.forEach(function (x) { x.tier = x.row.machines[String(h.machine)] !== undefined ? 0 : 2; });
    }
    if (hasQuery) {
      list.sort(function (a, b) {
        return (a.rank - b.rank) || ((a.tier || 0) - (b.tier || 0)) || a.row.source.localeCompare(b.row.source) || a.row.code.localeCompare(b.row.code) || (a.row.id - b.row.id);
      });
    } else {
      list.sort(function (a, b) { return a.row.source.localeCompare(b.row.source) || a.row.code.localeCompare(b.row.code) || (a.row.id - b.row.id); });
    }
    return list.map(function (x) { return x.row; });
  }

  /* ── hero mold selector: mold numbers per source file ─────────── */
  function rebuildMoldMaps() {
    SOURCE_MOLD_BY_ID = new Map();
    FAMILY_MOLD_BY_ID = new Map();
    var pool = searchableItems();
    var bySource = new Map();
    var byFamily = new Map();
    pool.forEach(function (it) {
      if (!it.source) return;
      var list = bySource.get(it.source);
      if (!list) { list = []; bySource.set(it.source, list); }
      list.push(it);
      var fk = familyKey(it.code);
      if (!fk) return;
      var key = it.source + "\u0000" + fk;
      var flist = byFamily.get(key);
      if (!flist) { flist = []; byFamily.set(key, flist); }
      flist.push(it);
    });
    bySource.forEach(function (rows) {
      assignMoldNumbers(rows).forEach(function (mold, id) { SOURCE_MOLD_BY_ID.set(id, mold); });
    });
    byFamily.forEach(function (rows) {
      assignMoldNumbers(rows).forEach(function (mold, id) { FAMILY_MOLD_BY_ID.set(id, mold); });
    });
  }
  function sourceMoldOf(item) {
    if (!item) return undefined;
    return SOURCE_MOLD_BY_ID.get(Number(item.id));
  }
  function familyMoldOf(item) {
    if (!item) return undefined;
    return FAMILY_MOLD_BY_ID.get(Number(item.id));
  }
  function sortedMoldSet(set) {
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }
  /* ── 3-step search: mold numbers for machine + query ───────────── */
  /* Mold options for the current machine + query (shown only after
     pressing 검색 with a machine picked).
     - Query resolves to a family -> that family's mold numbers.
     - Partial query matching several families -> union of their molds.
     - Empty query -> every source mold recorded on the picked machine.
     Each mold maps to its candidate item rows; when one mold has more
     than one row, the user picks the item number before OK. */
  function homeMoldPanelState() {
    var h = state.home;
    var machine = h.machine;
    var q = h.query.trim();
    var out = { options: [], map: {}, hints: {}, mode: "source", family: null };
    if (machine === null) return out;
    var map = {};
    var hints = {};
    var mode = "source";
    var fam = null;
    var addChoice = function (c) {
      var n = c.moldNumber == null ? 1 : Number(c.moldNumber);
      if (!isFinite(n)) return;
      var arr = map[n] = map[n] || [];
      var dup = arr.some(function (x) { return Number(x.id) === Number(c.id); });
      if (!dup) arr.push(c);
      if (c.moldHint && !hints[n]) hints[n] = c.moldHint;
    };
    if (q) {
      fam = findFamilyChoices(q, machine);
      if (fam.choices.length) {
        mode = "family";
        fam.choices.forEach(addChoice);
      } else {
        /* partial code / name: merge the families the query suggests */
        getSuggestions(q).forEach(function (s) {
          findFamilyChoices(s.code, machine).choices.forEach(addChoice);
        });
        if (Object.keys(map).length) mode = "family";
      }
    }
    if (!q) {
      searchableItems().forEach(function (it) {
        if (it.machines[String(machine)] === undefined) return;
        var n = sourceMoldOf(it);
        if (n === undefined) return;
        (map[n] = map[n] || []).push(it);
      });
      mode = "machine";
    } else if (mode !== "family") {
      getLiveResults().forEach(function (it) {
        var n = sourceMoldOf(it);
        if (n === undefined) return;
        (map[n] = map[n] || []).push(it);
      });
      mode = "source";
    }
    out.options = Object.keys(map).map(Number).filter(function (n) { return isFinite(n); }).sort(function (a, b) { return a - b; });
    out.map = map;
    out.hints = hints;
    out.mode = mode;
    out.family = fam;
    return out;
  }
  /* Candidates for one mold. Machine-only lists can carry the same item
     code from two source-range files; keep one row per code, preferring
     the file whose range covers the picked machine. */
  function moldCandidateList(ps, n, machine) {
    var arr = (ps && ps.map && ps.map[n]) ? ps.map[n].slice() : [];
    if (!ps || ps.mode !== "machine") return arr;
    var byCode = {};
    var out = [];
    arr.forEach(function (it) {
      var key = normalizeCode(it.code) || ("#" + it.id);
      var prev = byCode[key];
      if (!prev) { byCode[key] = it; out.push(it); return; }
      var prevIn = !!(sourceRange(prev.source) && inMachineRange(prev.source, machine));
      var curIn = !!(sourceRange(it.source) && inMachineRange(it.source, machine));
      if (!prevIn && curIn) {
        byCode[key] = it;
        var idx = out.indexOf(prev);
        if (idx >= 0) out[idx] = it;
      }
    });
    return out;
  }
  /* Kept for tests/debug: mold options for the current machine + query. */
  function homeMoldState() {
    var h = state.home;
    if (h.machine === null) return { visible: false, options: [], mode: "source" };
    var ps = homeMoldPanelState();
    return { visible: true, options: ps.options, mode: ps.mode === "family" ? "family" : "source" };
  }
  /* Drop a picked mold that no longer exists for the current machine/query. */
  function syncHomeMold() {
    var h = state.home;
    if (h.machine === null) {
      h.mold = null;
      h.pickedItemId = null;
      return { visible: false, options: [], mode: "source" };
    }
    var ps = homeMoldPanelState();
    if (h.mold !== null && ps.options.indexOf(h.mold) === -1) { h.mold = null; h.pickedItemId = null; }
    if (h.pickedItemId !== null) {
      var list = h.mold === null ? [] : moldCandidateList(ps, h.mold, h.machine);
      var ok = list.some(function (x) { return Number(x.id) === Number(h.pickedItemId); });
      if (!ok) h.pickedItemId = null;
    }
    return { visible: true, options: ps.options, mode: ps.mode === "family" ? "family" : "source" };
  }
  function filterResultsByMold(list, ms) {
    var h = state.home;
    if (h.mold === null) return list;
    var useFamily = !!(ms && ms.mode === "family");
    return list.filter(function (it) {
      return (useFamily ? familyMoldOf(it) : sourceMoldOf(it)) === h.mold;
    });
  }
  /* Step 2 result: item-number-only labels for a query searched without a machine. */
  function matchCodeLabels(q) {
    if (!q) return [];
    var sug = getSuggestions(q);
    if (sug.length) return sug.map(function (s) { return s.code; });
    var seen = {};
    var out = [];
    getLiveResults().forEach(function (it) {
      var b = baseCodeDisplay(it.code) || String(it.code || "").trim();
      if (!b) return;
      var k = normalizeCode(b);
      if (seen[k]) return;
      seen[k] = true;
      out.push(b);
    });
    return out.slice(0, 30);
  }
  function itemNumberPanelHtml(q, codes) {
    var html = '<div class="item-num-panel" id="item-num-panel">' +
      '<p class="item-num-head">' + bi("home.itemListHead") + '</p>' +
      '<div class="item-num-list" role="group" aria-label="' + attr(biText("home.itemListHead")) + '">';
    codes.forEach(function (code) {
      html += '<button type="button" class="item-num-chip" data-pick-code="' + attr(code) + '" aria-label="' + attr(biText("home.pickCodeAria", { code: code })) + '">' +
        '<span class="suggestion-code">' + highlightHtml(code, q) + '</span></button>';
    });
    html += '</div><p class="step-hint">' + bi("home.itemPanelHint") + '</p></div>';
    return html;
  }
  function moldOkBtnHtml(enabled) {
    return '<button type="button" class="mold-ok-btn" id="mold-ok" data-action="mold-ok"' + (enabled ? '' : ' disabled') + ' aria-label="' + attr(biText("home.okBtn")) + '">' + bi("home.okBtn") + '</button>';
  }
  /* Step 2 result (machine picked) + Step 3: mold chips and the 확인 / OK button. */
  function moldPanelHtml(ps) {
    var h = state.home;
    var q = h.query.trim();
    var n = h.mold;
    var hasMold = n !== null && ps.options.indexOf(n) !== -1;
    var list = hasMold ? moldCandidateList(ps, n, h.machine) : [];
    var picked = null;
    if (hasMold && list.length === 1) picked = list[0];
    else if (hasMold && list.length > 1) {
      picked = list.filter(function (x) { return Number(x.id) === Number(h.pickedItemId); })[0] || null;
    }
    var canOk = !!picked;
    var html = '<div class="mold-panel" id="mold-panel">' +
      '<div class="mold-head"><h2 class="mold-panel-title">' + bi("home.moldTitle") + '</h2>' +
      '<span class="mold-chosen" role="status">' + esc(hasMold ? biText("home.moldChosen", { n: n }) : "") + '</span>' + refreshBtnHtml("rf-mold") + '</div>' +
      '<p class="mold-panel-sub">' + bi("home.machineChosen", { m: h.machine }) + (q ? ' · “' + esc(q) + '”' : '') + '</p>' +
      '<p class="mold-panel-hint">' + bi("home.moldPanelHint") + '</p>';
    if (ps.mode === "family" && ps.family && ps.family.familyOtherFile) {
      html += '<p class="other-file-note">' + bi("home.otherFile", { m: h.machine, src: shortSource(ps.family.familySource) }) + '</p>';
    }
    if (!ps.options.length) {
      return html + '<p class="mold-empty">' + bi("home.moldEmpty") + '</p>' + moldOkBtnHtml(false) + '</div>';
    }
    /* #12998 (IMG_8214) — every mold-choice panel (including Aa0 / 55499-S2AA0)
       now shows the SAME clean compact number-only chips as 2520431: no car-name
       hint text inside the buttons and no wide .has-hints stretch. The mapping
       (1 → id 28 DYNAMIC DEMPER, 2 → id 106 D/DAMPER) stays 100% intact. */
    html += '<div class="mold-chips mold-chips-panel" role="group" aria-label="' + attr(biText("home.moldGridAria")) + '">' +
      ps.options.map(function (m) {
        return '<button type="button" class="mold-chip" data-mold-pick="' + m + '" aria-pressed="' + (n === m ? "true" : "false") + '" aria-label="' + attr(biText("home.moldPickAria", { n: m })) + '">' + m + '</button>';
      }).join("") + '</div>';
    if (hasMold && list.length > 1) {
      html += '<p class="mold-multi-hint">' + bi("home.multiItemHint") + '</p>' +
        '<div class="mold-item-list" role="group" aria-label="' + attr(biText("home.itemListHead")) + '">' +
        list.map(function (it) {
          var on = Number(it.id) === Number(h.pickedItemId);
          var code = clean(it.code) || ("#" + it.id);
          return '<button type="button" class="mold-item-btn" data-pick-mold-item="' + it.id + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + attr(biText("home.pickCodeAria", { code: code })) + '">' + esc(code) + '</button>';
        }).join("") + '</div>';
    }
    return html + moldOkBtnHtml(canOk) + '</div>';
  }
  /* Step 3: 확인 / OK -> open full Detail for the chosen (machine, mold[, item]). */
  function confirmMoldPick() {
    var h = state.home;
    if (!h.submitted || h.machine === null || h.mold === null) return;
    var ps = homeMoldPanelState();
    if (ps.options.indexOf(h.mold) === -1) return;
    var list = moldCandidateList(ps, h.mold, h.machine);
    if (!list.length) return;
    var row = null;
    if (list.length === 1) row = list[0];
    else row = list.filter(function (x) { return Number(x.id) === Number(h.pickedItemId); })[0] || null;
    if (!row) return;
    var note = "";
    if (ps.mode === "family" && ps.family && ps.family.familyOtherFile) {
      note = biText("home.otherFileShort", { m: h.machine, src: shortSource(ps.family.familySource) });
    }
    openDetail(row.id, h.machine, note, h.mold, ps.mode === "family");
  }

  /* ── app state ────────────────────────────────────────────────── */
  var state = {
    view: "home",
    home: { query: "", machine: null, mold: null, pickedItemId: null, needMachine: false, client: "", visible: 40, choices: null, notfound: null, partial: null, suggOpen: false, error: "", submitted: false },
    detail: { id: null, machine: 0, mold: null, note: "", query: "", showAllCols: true, fromChoices: false, psOpen: false },
    standard: { id: null, showOriginal: false, machine: 0 },
    stdZoom: { inline: 1, overlay: 1 },
    dc: { pane: "items", side: "standard", query: "", visible: 60, savedMsg: "", logFilter: "all", labelsOpen: false, labelMsg: "", labelErr: false, labelFold: null },
    editItem: { id: null, returnTo: "dataCenter", returnMachine: 0, returnMold: null, tab: "basic", draft: null, savedMsg: false },
    editStandard: { id: null, returnTo: "dataCenter" },
    checkSheet: { id: null, from: "detail" },
    chkZoom: 1,
    editCheck: { id: null, draft: null },
    newCustom: { machines: [], photo: "", moldPhoto: "" },
    sheetEdit: { on: false }
  };

  /* ── toast / modal / zoom ─────────────────────────────────────── */
  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = asciiDigits(msg);
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2800);
  }

  function openModal(opts) {
    var root = $("#modal-root");
    root.innerHTML = '<div class="modal-backdrop" id="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<h3 id="modal-title">' + (opts.titleHtml || esc(opts.title || "")) + '</h3>' +
      '<div class="modal-body">' + opts.bodyHtml + '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-ghost" id="modal-cancel">' + esc(opts.cancelLabel || biText("dc.cancel")) + '</button>' +
      '<button type="button" class="btn btn-gold" id="modal-confirm">' + esc(opts.confirmLabel || biText("dc.ok")) + '</button></div></div></div>';
    var close = function () { root.innerHTML = ""; updateTopMask(); };
    $("#modal-cancel").addEventListener("click", close);
    $("#modal-confirm").addEventListener("click", function () { close(); opts.onConfirm(); });
    $("#modal-backdrop").addEventListener("click", function (e) { if (e.target.id === "modal-backdrop") close(); });
    updateTopMask();
    $("#modal-confirm").focus();
  }

  /* v11 (#12366 / IMG_8195) — iPhone standalone/PWA top status-bar mask.
     The fixed #sa-top-mask strip (height env(safe-area-inset-top)) paints the
     ACTIVE view's own background so scrolled content never shows as a foggy
     translucent blur behind the clock / Dynamic Island. It stays transparent
     behind the intro splash, an open zoom overlay (#zoom-root) and modal
     dialogs — those paint their own full-screen surface. */
  /* #12445 (IMG_8198 / IMG_8199) — iPhone Safari rubber-band overscroll on the
     dark-navy Home used to expose the light #eef3ee page background above and
     below the hero. On the dark Home we now put `home-dark-bg` on <html> so
     html + body share the dark navy gradient edges (#0c203f top → #07162b
     bottom) and the browser theme-color follows the active screen
     (#0c203f on dark Home, #eef3ee on every light page). */
  function updateHtmlBgTheme() {
    try {
      var de = document.documentElement;
      if (!de) return;
      var hs = $("#home-shell");
      var onHome = !!(hs && hs.className != null && String(hs.className).indexOf("home-shell") >= 0);
      var light = false;
      if (onHome) { try { light = !!(hs.classList && hs.classList.contains && hs.classList.contains("light")); } catch (eL) {} }
      var dark = onHome && !light;
      if (de.classList) {
        if (dark && de.classList.add) de.classList.add("home-dark-bg");
        if (!dark && de.classList.remove) de.classList.remove("home-dark-bg");
      }
      var meta = null;
      try { meta = document.querySelector ? document.querySelector('meta[name="theme-color"]') : null; } catch (eM) {}
      if (meta && typeof meta.setAttribute === "function") meta.setAttribute("content", dark ? "#0c203f" : "#eef3ee");
      var editing = !!(state && state.sheetEdit && state.sheetEdit.on && inDataCenterEditContext() && (state.view === "standard" || state.view === "checkSheet" || state.view === "previewBoth"));
      if (de.classList) {
        if (editing && de.classList.add) de.classList.add("sheet-edit-on");
        if (!editing && de.classList.remove) de.classList.remove("sheet-edit-on");
      }
    } catch (e) {}
  }
  function updateTopMask() {
    var m = $("#sa-top-mask");
    if (!m) return;
    updateHtmlBgTheme();
    var base = "sa-top-mask";
    var zoomEl = $("#zoom-root");
    var zoomOpen = !!(zoomEl && String(zoomEl.innerHTML || "").replace(/\s+/g, "") !== "");
    var mr = $("#modal-root");
    var modalOpen = !!(mr && String(mr.innerHTML || "").indexOf("modal-backdrop") >= 0);
    var intro = null;
    try { intro = document.querySelector ? (document.querySelector("#login-gate") || document.querySelector("#intro-splash")) : null; } catch (eI) {}
    if (zoomOpen || modalOpen || intro) { m.className = base + " is-off"; return; }
    var hs = $("#home-shell");
    if (hs && hs.className != null && String(hs.className).indexOf("home-shell") >= 0) {
      var light = false;
      try { light = !!(hs.classList && hs.classList.contains && hs.classList.contains("light")); } catch (eL) {}
      m.className = base + (light ? " is-home-light" : " is-home-dark");
      return;
    }
    m.className = base + " is-light";
  }
  function setZoomLock(on) {
    try {
      var de = document.documentElement;
      if (!de || !de.classList) return;
      if (on && de.classList.add) de.classList.add("zoom-lock");
      if (!on && de.classList.remove) de.classList.remove("zoom-lock");
    } catch (eZ) {}
  }
  function closeZoom() {
    var z = $("#zoom-root"); if (z) z.innerHTML = "";
    setZoomLock(false);
    updateTopMask();
  }
  /* #12247 — tap the dark backdrop OUTSIDE the sheet (the overlay itself, the
     empty space around a fitted sheet, or the zoom body) to close the zoom
     overlay. Taps on the sheet, the top bar or the zoom toolbar never close
     it, and a drag/scroll (pointer moved > 12px) never counts as a tap. */
  function bindZoomBackdropClose(bd) {
    if (!bd || !bd.addEventListener) return;
    var down = null;
    bd.addEventListener("pointerdown", function (e) {
      down = { x: Number(e.clientX) || 0, y: Number(e.clientY) || 0 };
    });
    bd.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.closest && t.closest(".a4-stage, .zoom-top, .a4-toolbar")) return;
      if (down) {
        var dx = (Number(e.clientX) || 0) - down.x, dy = (Number(e.clientY) || 0) - down.y;
        down = null;
        if (Math.sqrt(dx * dx + dy * dy) > 12) return;
      }
      closeZoom();
    });
  }

  function openPhotoZoom(src, code) {
    var z = $("#zoom-root");
    z.innerHTML = '<div class="zoom-backdrop" id="photo-zoom"><div class="zoom-top"><span class="mono bold">' + esc(code) + '</span>' +
      '<button type="button" class="zoom-close" data-action="close-zoom" aria-label="' + attr(biText("detail.zoomCloseAria")) + '">× ' + esc(biText("detail.zoomClose")) + '</button></div>' +
      '<div class="zoom-body"><img src="' + attr(src) + '" alt="' + attr(biText("detail.zoomAlt", { code: code })) + '"></div></div>';
    var bd = $("#photo-zoom");
    if (bd) bd.addEventListener("click", function (e) { if (e.target.id === "photo-zoom") closeZoom(); });
    setZoomLock(true);
    updateTopMask();
  }

  /* ── navigation ───────────────────────────────────────────────── */
  function goHome() { state.view = "home"; state.detail.id = null; closeZoom(); render(); window.scrollTo(0, 0); }
  function openDataCenter() {
    state.view = "dataCenter";
    state.dc.pane = "items";
    state.dc.side = "standard";
    state.dc.visible = 60;
    state.dc.savedMsg = "";
    state.dc.logFilter = "all";
    state.dc.labelMsg = "";
    state.dc.labelErr = false;
    AUTH.gateError = "";
    AUTH.setupError = "";
    closeZoom();
    if (!authIsOwner()) {
      ensureAuthConfig(function () {
        if (state.view === "dataCenter" && !authIsOwner()) render();
      });
    }
    render();
    window.scrollTo(0, 0);
  }
  function openDetail(id, machine, note, mold, fromChoices) {
    state.detail = {
      id: Number(id), machine: machine || 0, mold: mold == null ? null : mold, note: note || "",
      query: (state.home.query || "").trim(), showAllCols: true, fromChoices: !!fromChoices, psOpen: false
    };
    state.home.suggOpen = false;
    state.view = "detail";
    closeZoom();
    render();
    window.scrollTo(0, 0);
  }
  function backFromDetail() {
    state.view = "home";
    state.detail.id = null;
    /* A 1-mold item skipped the mold panel — going back must not drop the
       user into that unnecessary panel: return to the clean search screen. */
    if (state.home.submitted) {
      try {
        var psBack = homeMoldPanelState();
        if (psBack.options.length <= 1) { state.home.submitted = false; state.home.mold = null; state.home.pickedItemId = null; }
      } catch (e) {}
    }
    render();
    if (state.home.submitted) {
      setTimeout(function () { var el = $("#search-results"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
    } else {
      window.scrollTo(0, 0);
    }
  }
  function openStandard(id, machine) { state.standard = { id: Number(id), showOriginal: false, machine: Number(machine) || 0 }; state.stdZoom.inline = 1; state.stdZoom.overlay = 1; state.view = "standard"; closeZoom(); render(); window.scrollTo(0, 0); }
  function backFromStandard() {
    var st = state.standard || {};
    if (st.fromEditor && st.id != null) {
      var ed = state.editItem;
      ed.id = Number(st.id);
      ed.returnTo = "dataCenter";
      ed.tab = st.editorTab || "basic";
      ed.draft = null;
      ed.savedMsg = true;
      state.view = "editItem";
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (st.fromNew) {
      state.view = "dataCenter";
      state.dc.pane = "items";
      render();
      window.scrollTo(0, 0);
      return;
    }
    state.view = "detail";
    state.detail.id = state.standard.id;
    render();
    window.scrollTo(0, 0);
  }
  function openItemEditor(id, returnTo) {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    if (id == null || !ITEM_BY_ID.get(Number(id))) { openNewCustom(); return; }
    var ed = state.editItem;
    ed.id = Number(id);
    ed.returnMachine = state.detail.machine || 0;
    ed.returnMold = state.detail.mold == null ? null : state.detail.mold;
    ed.returnTo = returnTo || "dataCenter";
    ed.tab = "basic";
    ed.draft = null;
    ed.savedMsg = false;
    state.view = "editItem";
    closeZoom();
    render();
    window.scrollTo(0, 0);
  }
  /* 2026-12-25 #9628 — 입력 / 수정 inside the Detail 인젝션 압,속 card: open
     this item's 기계 조건 (성형조건표 1P → 작업 조건표) editor on the SAME
     active machine and scroll straight to #injps-card (inj_ps section).
     Saves through the existing inj_ps_patch:<itemId> no-duplication path. */
  function openInjPsEditor(id, machine) {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return;
    var m = Math.round(Number(machine)) || 0;
    var backMachine = state.detail.machine || 0;
    var backMold = state.detail.mold == null ? null : state.detail.mold;
    openItemEditor(item.id, "detail");
    var ed = state.editItem;
    ed.returnMachine = backMachine;
    ed.returnMold = backMold;
    ed.tab = "p1";
    if (!ed.draft) ed.draft = buildEditorDraft(item.id);
    if (isValidMachineNo(m)) ed.draft.cond.machine = m;
    render();
    var condDetails = $(".ed-more-cond");
    if (condDetails) condDetails.open = true;
    var card = $("#injps-card");
    if (card && card.scrollIntoView) {
      try { card.scrollIntoView({ block: "start" }); } catch (e) { card.scrollIntoView(); }
    }
  }
  function openStandardEditor(id) {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    state.editStandard = { id: Number(id), returnTo: "dataCenter" };
    state.view = "editStandard";
    render();
    window.scrollTo(0, 0);
  }
  function openCheckSheet(id, from) {
    state.checkSheet = { id: Number(id), from: from === "standard" ? "standard" : "detail" };
    state.chkZoom = 1;
    state.view = "checkSheet";
    closeZoom();
    render();
    window.scrollTo(0, 0);
  }
  function backFromCheck() {
    if (state.checkSheet.from === "standard") {
      state.standard.id = state.checkSheet.id;
      state.view = "standard";
      render();
      window.scrollTo(0, 0);
      return;
    }
    /* 2026-12-26 #12638 — 체크시트 미리보기 opened from the Data Center editor:
       going back returns to that editor on its 체크시트 tab. */
    if (state.checkSheet.from === "editor" && state.editItem && state.editItem.id != null) {
      var ed = state.editItem;
      ed.tab = "p2";
      ed.draft = null;
      ed.savedMsg = true;
      state.view = "editItem";
      render();
      window.scrollTo(0, 0);
      return;
    }
    state.view = "detail";
    state.detail.id = state.checkSheet.id;
    render();
    window.scrollTo(0, 0);
  }
  function openCheckEditor(id) {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    state.editCheck = { id: Number(id), draft: null };
    state.view = "editCheck";
    closeZoom();
    render();
    window.scrollTo(0, 0);
  }
  function openNewCustom() {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    state.newCustom = { machines: [], photo: "", moldPhoto: "" };
    state.view = "newCustom";
    closeZoom();
    render();
    window.scrollTo(0, 0);
  }

  /* ═══════════════════════════════════════════════════════════════
     HOME / SEARCH
     ═══════════════════════════════════════════════════════════════ */
  var homeEls = null;

  function renderHome() {
    var app = $("#app");
    var h = state.home;
    if (h.client) h.client = "";

    app.innerHTML = '<div class="home-shell" id="home-shell"><main class="page home-page">' +
      '<header class="home-hero">' +
        '<div class="home-brand"><div class="home-logo-pill"><img class="home-logo" src="' + attr(window.__SHINSUNG_LOGO__ || "") + '" alt="SHINSUNG" decoding="async"><img class="home-logo home-logo-light" src="' + attr(window.__SHINSUNG_LOGO_LIGHT__ || window.__SHINSUNG_LOGO__ || "") + '" alt="SHINSUNG" decoding="async"></div></div>' +
        '<div class="home-top">' +
          '<div class="hero-head"><h1 class="hero-title">' + bi("app.title") + '</h1><p class="hero-sub">' + bi("app.subtitle") + '</p></div>' +
          '<div class="home-top-actions">' +
            refreshBtnHtml("rf-home") +
            langPillHtml(false) +
            '<button type="button" class="dc-open-btn" data-action="open-dc" aria-label="' + attr(biText("home.dcAria")) + '"><span class="plus" aria-hidden="true">＋</span>' + bi("home.dc") + '</button>' +
          '</div>' +
        '</div>' +
      '</header>' +
      '<form class="search-card" id="search-form" novalidate>' +
        '<label class="search-label" for="item-number">' + bi("home.searchLabel") + '</label>' +
        '<div class="search-wrap">' +
          '<input id="item-number" class="search-input" type="search" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="' + attr(biText("home.searchPlaceholder")) + '" role="combobox" aria-expanded="false" aria-controls="suggestions" aria-label="' + attr(biText("home.searchAria")) + '" value="' + attr(h.query) + '">' +
          /* #13010 (IMG_8215) — crisp circular ✕ clear button inside the right
             edge of the Home search input: hidden while empty, clears the query
             + resets the mold panel and keeps focus ready for the next code. */
          '<button type="button" class="search-clear" id="search-clear" aria-label="' + attr(biText("dc.clearAria")) + '" title="' + attr(biText("dc.clearAria")) + '"' + (String(h.query || "").length ? "" : " hidden") + '><span aria-hidden="true">✕</span></button>' +
          '<div id="suggestions" class="suggestions" role="listbox" aria-label="' + attr(biText("home.suggestHead")) + '" hidden></div>' +
        '</div>' +
        '<div class="machine-head"><p>' + bi("home.machineHead") + ' <span class="gold">' + bi("home.machineRange") + '</span></p><span id="machine-chosen" class="machine-chosen" role="status"></span></div>' +
        '<div class="machine-grid" id="machine-grid" role="group" aria-label="' + attr(biText("home.machineGridAria")) + '">' +
          MACHINES.map(function (m) {
            return '<button type="button" class="machine-btn" data-machine="' + m + '" aria-pressed="' + (h.machine === m ? "true" : "false") + '" aria-label="' + attr(biText("home.machineAria", { m: m })) + '">' + m + '<span class="unit">호기</span></button>';
          }).join("") +
        '</div>' +
        '<div class="mold-picker" id="mold-picker" hidden></div>' +
        '<p class="step-hint" id="step-hint"' + (h.needMachine && h.machine === null ? '' : ' hidden') + '>' + bi("home.pickMachineNext") + '</p>' +
        '<p class="form-error" id="home-error" role="alert"' + (h.error ? "" : " hidden") + '>' + esc(h.error || "") + '</p>' +
        '<button type="submit" class="search-btn" id="search-submit">' + bi("home.searchBtn") + '</button>' +
      '</form>' +
      '<section class="results" id="search-results" hidden></section>' +
      /* #10346 / #10355 — crisp creator credit, Home footer only (never on printed A4 forms) */
      '<footer class="credit-line home-credit">Developed by <b class="credit-name">SHAKIL</b> <span class="credit-dot" aria-hidden="true">·</span> <span class="credit-org">SHINSUNG</span>' +
        (AUTH.appLoggedIn ? ' <span class="credit-dot" aria-hidden="true">·</span> <button type="button" class="home-logout" data-action="app-logout" aria-label="' + attr(biText("gate.logout")) + '">' + esc(biText("gate.logout")) + '</button>' : '') +
      '</footer>' +
      '</main></div>';

    homeEls = {
      shell: $("#home-shell"), form: $("#search-form"), input: $("#item-number"), clear: $("#search-clear"), sugg: $("#suggestions"),
      machineChosen: $("#machine-chosen"), moldPicker: $("#mold-picker"), stepHint: $("#step-hint"), error: $("#home-error"), results: $("#search-results")
    };

    homeEls.form.addEventListener("submit", function (e) { e.preventDefault(); submitHomeSearch(); });
    if (homeEls.clear) homeEls.clear.addEventListener("click", function (e) { if (e && e.preventDefault) e.preventDefault(); clearHomeQuery(); });
    homeEls.input.addEventListener("input", function (e) {
      h.query = e.target.value;
      h.choices = null; h.notfound = null; h.partial = null; h.error = "";
      h.mold = null; h.pickedItemId = null; h.needMachine = false;
      h.visible = 40; h.suggOpen = true; h.submitted = false;
      updateHomeUI();
    });
    homeEls.input.addEventListener("focus", function () { if (h.query.trim().length >= 2) { h.suggOpen = true; updateSuggestions(); } });
    homeEls.input.addEventListener("blur", function () { setTimeout(function () { h.suggOpen = false; updateSuggestions(); }, 160); });
    homeEls.input.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { h.suggOpen = false; updateSuggestions(); return; }
      /* #11763 (IMG_8181) — Enter / NumpadEnter in the search box = tap 검색 */
      if ((e.key === "Enter" || e.keyCode === 13) && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        h.suggOpen = false; updateSuggestions();
        submitHomeSearch();
      }
    });
    homeEls.sugg.addEventListener("mousedown", function (e) { e.preventDefault(); });
    homeEls.sugg.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".suggestion") : null;
      if (!btn) return;
      /* Step 1 result: tapping a suggested item number only fills the
         search box and points the user to the machine grid — the mold
         panel appears after 검색 is pressed with a machine. */
      h.query = btn.getAttribute("data-suggest") || "";
      homeEls.input.value = h.query;
      h.suggOpen = false; h.choices = null; h.notfound = null; h.partial = null; h.visible = 40; h.error = "";
      h.mold = null; h.pickedItemId = null; h.submitted = false; h.needMachine = !!h.query;
      updateHomeUI();
      scrollMachineGrid();
    });

    updateHomeUI();
  }

  /* #11763 (IMG_8181) — desktop Enter anywhere on Home = tap 검색.
     Works after clicking a 71–90호기 tile (focus sits on that tile) or when
     nothing is focused. Never fires mid-intro, inside a modal / zoom / lang
     sheet / suggestion dropdown / step-2 results panel, and leaves every
     other control's own Enter behaviour (links, header buttons, selects) intact. */
  function onHomeEnterKey(e) {
    if (!e || state.view !== "home") return;
    if (e.key !== "Enter" && e.keyCode !== 13) return;
    if (e.isComposing || e.keyCode === 229) return;
    if (e.defaultPrevented) return;
    var root = document.documentElement;
    if (root && root.classList && (root.classList.contains("intro-lock") || root.classList.contains("gate-lock"))) return; /* login gate owns Enter */
    var mr = $("#modal-root"), zr = $("#zoom-root");
    if ((mr && mr.innerHTML && mr.innerHTML.trim()) || (zr && zr.innerHTML && zr.innerHTML.trim())) return;
    if ($("#lang-backdrop")) return;
    var t = e.target;
    if (homeEls && t === homeEls.input) return; /* the search box handles its own Enter */
    var tag = t && t.tagName ? String(t.tagName).toUpperCase() : "";
    if (tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
    if (t && t.closest) {
      if (t.closest("#search-results, #suggestions, #modal-root, #zoom-root, [role='dialog'], [role='listbox']")) return;
      var ctl = t.closest("button, a[href], [role='button']");
      if (ctl) {
        var isMachineTile = !!(ctl.classList && ctl.classList.contains("machine-btn"));
        var isSearchBtn = ctl.id === "search-submit";
        if (!isMachineTile && !isSearchBtn) return; /* keep native Enter for other controls */
      }
    }
    e.preventDefault();
    if (state.home.suggOpen) { state.home.suggOpen = false; updateSuggestions(); }
    submitHomeSearch();
  }

  function updateSuggestions() {
    if (!homeEls) return;
    var h = state.home;
    var q = h.query.trim();
    var box = homeEls.sugg;
    if (!h.suggOpen || q.length < 2) {
      box.hidden = true; box.innerHTML = "";
      homeEls.input.setAttribute("aria-expanded", "false");
      return;
    }
    var list = getSuggestions(q);
    box.hidden = false;
    homeEls.input.setAttribute("aria-expanded", "true");
    var html = '<p class="suggestions-head">' + bi("home.suggestHead") + '</p>';
    if (!list.length) {
      html += '<p class="suggestions-empty">' + bi("home.suggestEmpty") + '</p>';
    } else {
      html += list.map(function (s) {
        /* Only the item number/code is shown in each suggestion row, with the
           match highlighted; clicking still selects the exact item code
           through data-suggest. */
        return '<button type="button" class="suggestion" data-suggest="' + attr(s.code) + '" role="option" aria-selected="' + (q === s.code ? "true" : "false") + '" aria-label="' + attr(s.code) + '">' +
          '<span class="suggestion-code">' + highlightHtml(s.code, q) + '</span>' +
          '</button>';
      }).join("");
    }
    box.innerHTML = html;
  }

  function updateHomeUI() {
    if (!homeEls) return;
    var h = state.home;
    var moldState = syncHomeMold();
    /* Home always stays dark navy — even when the 금형 선택 panel opens
       underneath — so the background never flashes colour when a mold
       number is requested, and the transparent orange S + white SHINSUNG
       logo stays crisp and consistent. */
    homeEls.shell.classList.remove("light");
    $$(".machine-btn", homeEls.shell).forEach(function (b) {
      b.setAttribute("aria-pressed", Number(b.getAttribute("data-machine")) === h.machine ? "true" : "false");
    });
    homeEls.machineChosen.textContent = h.machine !== null ? biText("home.machineChosen", { m: h.machine }) : "";
    /* The hero mold row stays hidden: mold numbers are offered only in
       the Step-2 panel under the card after 검색 is pressed. */
    if (homeEls.moldPicker) {
      homeEls.moldPicker.hidden = true;
      homeEls.moldPicker.innerHTML = "";
    }
    if (homeEls.stepHint) {
      var showHint = !!(h.needMachine && h.machine === null);
      homeEls.stepHint.hidden = !showHint;
      homeEls.stepHint.innerHTML = showHint ? bi("home.pickMachineNext") : "";
    }
    homeEls.error.hidden = !h.error;
    homeEls.error.textContent = h.error || "";
    /* #13010 — the ✕ clear button is visible only while the search box has text. */
    if (homeEls.clear) homeEls.clear.hidden = !String(h.query || "").length;
    updateSuggestions();
    updateHomeResults();
  }

  /* #13010 (IMG_8215) — Home search ✕ clear: empties the box, resets the mold
     panel / step-2 results, keeps the caret in the box for the next code. */
  function clearHomeQuery() {
    var h = state.home;
    h.query = ""; h.mold = null; h.pickedItemId = null; h.needMachine = false;
    h.choices = null; h.notfound = null; h.partial = null; h.error = "";
    h.suggOpen = false; h.submitted = false; h.visible = 40;
    if (homeEls && homeEls.input) homeEls.input.value = "";
    if (homeEls && homeEls.input && homeEls.input.setAttribute) homeEls.input.setAttribute("aria-expanded", "false");
    if (homeEls) updateHomeUI();
    try { if (homeEls && homeEls.input && homeEls.input.focus) homeEls.input.focus(); } catch (e) {}
  }

  function liveValueBadge(item, machine) {
    var mv = machineValueFor(selfMergedRow(item), machine, ALL_MACHINE_ROWS);
    var cls = !mv.estimated ? "recorded" : (mv.value !== null ? "estimate" : "none");
    var val = mv.value === null ? "—" : (mv.estimated ? "≈" + mv.value : String(mv.value));
    return '<span class="live-val ' + cls + '" title="' + attr(mv.basis) + '"><span class="mno">' + machine + '호기</span><span class="mval">' + esc(val) + '</span></span>';
  }

  function updateHomeResults() {
    if (!homeEls) return;
    var h = state.home;
    var sec = homeEls.results;
    /* Nothing appears under the hero card until the user submits 검색
       (button / Enter). Typing or picking a machine alone never opens
       the list or flips the theme. */
    /* No data without BOTH a chosen machine and an entered item number/
       name: while either is missing nothing is shown under the card. */
    if (!h.submitted || h.machine === null || !h.query.trim()) {
      sec.hidden = true; sec.innerHTML = "";
      return;
    }
    /* Step 2b — machine picked: clean mold selection panel only. */
    if (h.notfound) {
      var nf = h.notfound;
      var msg = String(nf.code || "").trim()
        ? bi("home.notFoundWithMachine", { code: nf.code, m: nf.machine })
        : bi("home.notFoundFilter");
      sec.innerHTML = '<div class="message-card"><h2>' + bi("home.notFoundTitle") + '</h2><p>' + msg + '</p></div>';
      sec.hidden = false;
      return;
    }
    var ps = homeMoldPanelState();
    sec.innerHTML = moldPanelHtml(ps);
    sec.hidden = false;
  }

  function scrollHomeResults() {
    setTimeout(function () {
      var el = $(".search-card");
      var res = $("#search-results");
      if (res && !res.hidden) el = res;
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }

  function scrollMachineGrid() {
    setTimeout(function () {
      var el = $("#machine-grid");
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  }

  function scrollItemInput() {
    setTimeout(function () {
      var el = $("#item-number");
      if (!el) return;
      if (el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
      if (el.focus) el.focus();
    }, 60);
  }

  /* Step 3a — tapping an item number in the results panel fills the box
     and scrolls gently to the machine grid (71–90호기). */
  function pickItemCodeIntoSearch(code) {
    var h = state.home;
    h.query = code;
    if (homeEls && homeEls.input) homeEls.input.value = code;
    h.choices = null; h.notfound = null; h.partial = null; h.error = "";
    h.mold = null; h.pickedItemId = null;
    h.submitted = false; h.suggOpen = false; h.needMachine = !!code;
    updateHomeUI();
    scrollMachineGrid();
  }

  function submitHomeSearch() {
    var h = state.home;
    var q = h.query.trim();
    h.error = "";
    h.suggOpen = false;
    h.needMachine = false;
    /* Both an item number/name and a machine (71–90호기) are required:
       검색 never shows any data until BOTH are given. */
    h.choices = null; h.partial = null; h.notfound = null;
    if (!q && h.machine === null) {
      /* Nothing entered yet. */
      h.submitted = false;
      h.pickedItemId = null; h.mold = null;
      h.needMachine = false;
      h.error = biText("home.errEmpty");
      updateHomeUI();
      return;
    }
    if (!q) {
      /* Machine chosen but no item number/name yet — never open the mold
         panel without an item; ask for the item and focus the search box. */
      h.submitted = false;
      h.pickedItemId = null; h.mold = null;
      h.needMachine = false;
      h.error = biText("home.errNeedItem");
      updateHomeUI();
      scrollItemInput();
      return;
    }
    if (h.machine === null) {
      /* Item number/name entered but no machine chosen yet. */
      h.submitted = false;
      h.pickedItemId = null; h.mold = null;
      h.needMachine = true;
      h.error = "";
      updateHomeUI();
      scrollMachineGrid();
      return;
    }
    syncHomeMold();
    /* Machine picked: show the clean mold selection panel (Step 2). */
    var ps = homeMoldPanelState();
    if (q && !ps.options.length) {
      h.notfound = { code: q, machine: h.machine };
      h.choices = null; h.partial = null;
      h.mold = null; h.pickedItemId = null;
      h.submitted = true;
      updateHomeUI();
      scrollHomeResults();
      return;
    }
    /* 1-mold item: when the query resolves to a single unique item +
       mold, skip the mold selection panel and open Detail right away. */
    if (ps.options.length === 1) {
      var soloList = moldCandidateList(ps, ps.options[0], h.machine);
      if (soloList.length === 1) {
        var soloNote = "";
        if (ps.mode === "family" && ps.family && ps.family.familyOtherFile) {
          soloNote = biText("home.otherFileShort", { m: h.machine, src: shortSource(ps.family.familySource) });
        }
        h.notfound = null; h.choices = null; h.partial = null;
        h.mold = ps.options[0];
        h.pickedItemId = soloList[0].id;
        h.submitted = true;
        openDetail(soloList[0].id, h.machine, soloNote, ps.options[0], ps.mode === "family");
        return;
      }
    }
    h.notfound = null; h.choices = null; h.partial = null;
    h.submitted = true;
    updateHomeUI();
    scrollHomeResults();
  }

  /* ═══════════════════════════════════════════════════════════════
     DETAIL VIEW
     ═══════════════════════════════════════════════════════════════ */
  var HEADER_LABELS = new Set(["품번", "품명", "고무", "노즐파이", "차종", "거래처", "C/V"]);
  var CHEOL_STARTERS = new Set(["내철", "외철", "중철", "알"]);
  var CHEOL_ATTRS = new Set(["O", "X", "플라", "알B", "알", "알늄", "단지", "디핑"]);
  function isHeaderLabel(v) { return v.charAt(v.length - 1) === ":" || HEADER_LABELS.has(v.replace(/\s+/g, "")); }
  function isCheolAttr(v) { return CHEOL_ATTRS.has(v) || /^[A-Za-z]\d{5,}$/.test(v) || /CRB|HRB/.test(v); }

  function extractHeaderItems(grid) {
    if (!Array.isArray(grid)) return [];
    var headerIdx = -1;
    for (var r = 0; r < Math.min(grid.length, 10); r++) {
      var row = grid[r] || [];
      if (row.some(function (cell) { var c = clean(cell); return c.replace(/\s+/g, "") === "구분" || c.indexOf("업체표준") >= 0; })) { headerIdx = r; break; }
    }
    if (headerIdx <= 0) return [];
    var items = [];
    var seen = new Set();
    var push = function (item) {
      var key = item.label.replace(/[\s:]+/g, "") + "|" + item.value.replace(/\s+/g, " ").trim();
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };
    for (var ri = 0; ri < headerIdx; ri++) {
      var cells = (grid[ri] || []).map(function (cell) { return clean(cell); });
      var consumed = new Set();
      cells.forEach(function (v, c) {
        if (!v || !isHeaderLabel(v)) return;
        consumed.add(c);
        var value = "";
        for (var n = c + 1; n < cells.length; n++) {
          var nv = cells[n] || "";
          if (!nv) continue;
          if (isHeaderLabel(nv)) break;
          value = nv;
          consumed.add(n);
          break;
        }
        push({ label: v, value: value });
      });
      var tokens = cells.filter(function (v, c) { return v && !consumed.has(c); });
      for (var i = 0; i < tokens.length; i++) {
        var token = tokens[i] || "";
        if (!token) continue;
        if (!CHEOL_STARTERS.has(token) && (/^[xX]$/.test(token) || /^[가-힣]$/.test(token))) continue;
        if (CHEOL_STARTERS.has(token)) {
          var parts = [token];
          while (i + 1 < tokens.length && isCheolAttr(tokens[i + 1] || "")) { i++; parts.push(tokens[i] || ""); }
          push({ label: "", value: parts.join(" ") });
        } else {
          push({ label: "", value: token });
        }
      }
    }
    return items;
  }

  function isMarkerCell(v) { return /^[가-힣]$/.test(v) || /^[xX]$/.test(v); }

  /* 2026-12-25 (#9195): the Excel condition table writes the group label
     (위치설정 / 기능설정 / 시간설정 / 온도설정) in column 0 of the row that
     starts the group. The detail view lifts each group label into its own
     full-width header row with every child directly beneath it. In the
     workbook the row 사출시간 sat above the 시간설정 label (so it looked like
     a 기능설정 row) — it is a time value and is regrouped under 시간설정.
     성형중가스 exists in both 기능설정 and 시간설정 and stays where its row
     was. Cell values are never changed — only which group a row sits under.
     2026-12-25 (#9506/#9518): the single 위치설정 section is split into
     사출위치 (고무주입량 … 보압위치) and 사이드 위치 (상승위치 … 가스빼기위치);
     row order, row count and every cell stay verbatim. */
  var GRID_GROUP_ORDER = ["사출위치", "사이드 위치", "기능설정", "시간설정", "온도설정"];
  var GRID_LEGACY_GROUPS = ["위치설정", "사이드설정"];
  var GRID_ROW_GROUP = {
    "고무주입량": "사출위치", "공사출량": "사출위치", "1차위치": "사출위치", "2차위치": "사출위치",
    "3차위치": "사출위치", "보압위치": "사출위치",
    "상승위치": "사이드 위치", "저속상승": "사이드 위치", "저속하강": "사이드 위치",
    "하강위치": "사이드 위치", "가스빼기위치": "사이드 위치",
    "사출후가스": "기능설정", "사출중가스1차": "기능설정", "사출중가스2차": "기능설정", "사출중가스3차": "기능설정",
    "사출시간": "시간설정", "보압시간": "시간설정", "차지시간": "시간설정", "성형시간": "시간설정",
    "가스빼기시간": "시간설정", "진공시간": "시간설정",
    "상열판": "온도설정", "하열판": "온도설정", "챔버": "온도설정", "스크류": "온도설정",
    "상금형": "온도설정", "하금형": "온도설정"
  };
  var GRID_TWICE_LABELS = { "성형중가스": true }; /* appears in 기능설정 and 시간설정 — keep the row's own section */
  var GRID_HIGHLIGHT_LABELS = ["상금형", "하금형"];
  var GRID_GROUP_NAME_RE = /^[가-힣]+설정$/;
  /* A source-workbook group label (위치설정/사이드설정/기능설정/…) or one of
     the displayed section names (사출위치/사이드 위치/…). */
  function isGridGroupLabel(t) {
    return GRID_GROUP_ORDER.indexOf(t) >= 0 || GRID_LEGACY_GROUPS.indexOf(t) >= 0 || GRID_GROUP_NAME_RE.test(t);
  }

  function buildGridSections(bodyRows) {
    if (!Array.isArray(bodyRows) || bodyRows.length < 4) return null;
    var norm = function (v) { return clean(v).replace(/\s+/g, ""); };
    var isGroupName = function (t) { return isGridGroupLabel(t); };
    var hasGroup = false;
    for (var i = 2; i < bodyRows.length; i++) {
      if (isGridGroupLabel(norm((bodyRows[i] || [])[0]))) { hasGroup = true; break; }
    }
    if (!hasGroup) return null;
    var sections = [], byName = {}, curName = GRID_GROUP_ORDER[0];
    var ensure = function (name) {
      if (!byName[name]) { byName[name] = { name: name, rows: [] }; sections.push(byName[name]); }
      return byName[name];
    };
    for (var r = 2; r < bodyRows.length; r++) {
      var row = bodyRows[r] || [];
      var g0 = norm(row[0]);
      var headerRow = isGroupName(g0);
      if (headerRow) { curName = g0; ensure(curName); if (!norm(row[1])) continue; }
      var label = norm(row[1]);
      var target = curName;
      var canon = label && GRID_ROW_GROUP[label];
      if (canon && !GRID_TWICE_LABELS[label]) target = canon;
      ensure(target).rows.push(row);
    }
    var ordered = GRID_GROUP_ORDER.map(function (n) { return byName[n]; }).filter(Boolean)
      .concat(sections.filter(function (s) { return GRID_GROUP_ORDER.indexOf(s.name) < 0; }));
    return { head: bodyRows.slice(0, 2), sections: ordered.filter(function (s) { return s.rows.length; }) };
  }

  function renderGridTable(grid, query, highlightMachine, showAllCols, itemId) {
    grid = grid || [];
    var maxCols = 0;
    grid.forEach(function (row) { if (row && row.length > maxCols) maxCols = row.length; });
    /* sw v13 (#12522/#12541) — an empty/missing grid no longer returns early:
       the 압력·속도 toolbar + panel below still render whenever a machine is
       selected (highlightMachine), even though there are no columns/rows. */
    var gridEmpty = (!grid.length || maxCols === 0);

    var focusCols = null;
    if (!gridEmpty && highlightMachine > 0) {
      var machineCol = -1, standardCol = -1;
      grid.slice(0, 8).forEach(function (row) {
        row.forEach(function (cell, c) {
          var v = clean(cell);
          if (v === highlightMachine + "호기") machineCol = c;
          if (v.indexOf("업체표준") >= 0) standardCol = c;
        });
      });
      if (machineCol >= 0) {
        var cols = [0, 1];
        if (standardCol > 1) cols.push(standardCol);
        for (var c2 = machineCol; c2 < Math.min(machineCol + 3, maxCols); c2++) if (cols.indexOf(c2) < 0) cols.push(c2);
        focusCols = cols;
      }
    }
    var headerIdx = -1;
    for (var r0 = 0; r0 < Math.min(grid.length, 10); r0++) {
      var row0 = grid[r0] || [];
      if (row0.some(function (cell) { var c = clean(cell); return c.replace(/\s+/g, "") === "구분" || c.indexOf("업체표준") >= 0; })) { headerIdx = r0; break; }
    }
    /* 2026-12-26 #11532 (IMG_8175): the raw header summary box (품 번/품명/
       내철 외철 중철 …) above 내 호기만 보기 / 압력·속도 is no longer rendered in
       전체 표 보기. The sheet header data stays untouched in data/seed.js. */
    var machinesInGrid = [];
    var firstMachineCol = -1;
    if (headerIdx >= 0) {
      (grid[headerIdx] || []).forEach(function (cell, c) {
        var m = clean(cell).match(/^(\d{2})호기$/);
        if (m && m[1]) { machinesInGrid.push(Number(m[1])); if (firstMachineCol < 0) firstMachineCol = c; }
      });
    }
    /* sw v14 (#12693, IMG_8207) — overlay the saved 기존 | 변경1 | 변경2 history
       (cond_patch → __hist) onto the machine columns and collect each slot's
       latest save date for the column-header date row. Only this Detail table
       is overlaid — seed.js, getItemFull() and the standard sheet stay as-is. */
    var colDates = {};
    if (headerIdx >= 0 && itemId) {
      var histMap = condHistoryMap(itemId);
      if (Object.keys(histMap).length) {
        var mcols = [];
        (grid[headerIdx] || []).forEach(function (cell, c) {
          var mm = clean(cell).match(/^(\d{2})호기$/);
          if (mm && mm[1]) mcols.push({ machine: Number(mm[1]), col: c });
        });
        var overlayCols = mcols.filter(function (mc) { return !!histMap[String(mc.machine)]; });
        if (overlayCols.length) {
          grid = grid.map(function (r) { return (r || []).slice(); });
          var rkeys = condGridRowKeys(grid, headerIdx);
          overlayCols.forEach(function (mc) {
            var mh = histMap[String(mc.machine)];
            var bD = "", c1D = "", c2D = "";
            for (var hr = headerIdx + 2; hr < grid.length; hr++) {
              var key = rkeys[hr];
              if (!key) continue;
              var h = mh[key];
              if (!h) continue;
              var row = grid[hr];
              if (h.base && h.base.d) { while (row.length <= mc.col) row.push(""); row[mc.col] = h.base.v; }
              while (row.length <= mc.col + 1) row.push("");
              row[mc.col + 1] = (h.c1 && h.c1.v != null) ? h.c1.v : "";
              while (row.length <= mc.col + 2) row.push("");
              row[mc.col + 2] = (h.c2 && h.c2.v != null) ? h.c2.v : "";
              if (h.base && h.base.d && String(h.base.d) > bD) bD = String(h.base.d);
              if (h.c1 && h.c1.d && String(h.c1.d) > c1D) c1D = String(h.c1.d);
              if (h.c2 && h.c2.d && String(h.c2.d) > c2D) c2D = String(h.c2.d);
            }
            if (bD) colDates[mc.col] = bD;
            if (c1D) colDates[mc.col + 1] = c1D;
            if (c2D) colDates[mc.col + 2] = c2D;
          });
          var grewMax = 0;
          grid.forEach(function (r) { if (r && r.length > grewMax) grewMax = r.length; });
          if (grewMax > maxCols) maxCols = grewMax;
        }
      }
    }
    var bodyRows = (headerIdx > 0 ? grid.slice(headerIdx) : grid).filter(function (row) { return row.some(function (cell) { return clean(cell); }); });
    var wantedCols = focusCols && !showAllCols ? focusCols : Array.from({ length: maxCols }, function (_, c) { return c; });
    var cols = wantedCols.filter(function (c) { return bodyRows.some(function (row) { return clean(row[c] || ""); }); });

    var html = '';
    /* 2026-12-26 #12522/#12541 (IMG_8200/IMG_8201, sw v13) — the 압력·속도 pill
       + 인젝션 압,속 / 가스배기 압력·속도 panel belong to the selected machine
       (highlightMachine), NOT to the focused Excel columns. When that machine
       is outside the item's sheet range (e.g. 2520431 mold 13 @ 82호기 → sheet
       has only 71–80호기) focusCols is null: keep hiding 내 호기만 보기 / 전체
       표 보기 (toggle-grid-cols) but still render the 압력·속도 button + panel. */
    if (focusCols || highlightMachine) {
      var msg = focusCols
        ? (showAllCols
          ? (machinesInGrid.length > 1 ? bi("detail.gridAllRange", { range: Math.min.apply(null, machinesInGrid) + "–" + Math.max.apply(null, machinesInGrid) }) : bi("detail.gridAll"))
          : bi("detail.gridOnly", { m: highlightMachine }))
        : (machinesInGrid.length > 1 ? bi("detail.gridAllRange", { range: Math.min.apply(null, machinesInGrid) + "–" + Math.max.apply(null, machinesInGrid) }) : "");
      /* 2026-12-25 #9628 — 압력·속도 pill sits right beside 내 호기만 보기 and
         toggles the in-fold 인젝션 압,속 panel (active while the card shows). */
      var psOn = injPsCardShown(state.detail.id, highlightMachine);
      html += '<div class="grid-meta">' + (msg ? '<p>' + msg + '</p>' : '') + '<div class="grid-meta-btns">' +
        (focusCols ? '<button type="button" class="grid-toggle" data-action="toggle-grid-cols">' + bi(showAllCols ? "detail.onlyMyMech" : "detail.showAllCols") + '</button>' : '') +
        '<button type="button" class="grid-toggle grid-toggle-ps' + (psOn ? " is-on" : "") + '" data-action="toggle-injps" aria-pressed="' + (psOn ? "true" : "false") + '" aria-label="' + attr(biText("injps.btnAria")) + '">' + bi("injps.btn") + '</button>' +
        '</div></div>';
      if (state.detail.psOpen) html += injPsPanelHtml(state.detail.id, highlightMachine) + gasPsPanelHtml(state.detail.id, highlightMachine);
    }
    if (gridEmpty) return html + '<p class="grid-empty">' + bi("detail.gridEmpty") + '</p>';
    html += '<div class="grid-wrap"><table class="grid-table"><tbody>';
    var normCell = function (v) { return clean(v).replace(/\s+/g, ""); };
    var cellText = function (v) {
      var raw = String(v == null ? "" : v).replace(/\\n/g, "\n").split("\n").map(function (line) { return line.trim().replace(/\s{2,}/g, " "); }).join("\n").trim();
      /* Raw Excel float tails (e.g. 0.00666666666666667 from a stored
         formula) are rounded for display; clean 3-decimal values are kept
         verbatim. */
      if (/^-?\d+\.\d{6,}$/.test(raw)) raw = String(Number(Number(raw).toPrecision(3)));
      return raw;
    };
    var cellHtml = function (row, c, r, tdClass) {
      var raw = cellText(row[c]);
      var value = r >= 2 && firstMachineCol >= 0 && c >= firstMachineCol && isMarkerCell(raw) ? "" : raw;
      return '<td' + (tdClass ? ' class="' + tdClass + '"' : '') + '>' + highlightHtml(value, query) + '</td>';
    };
    var rowHtml = function (row, r, trClass) {
      var out = '<tr class="' + trClass + '">';
      cols.forEach(function (c, ci) {
        var isFocusCol = focusCols !== null && c >= firstMachineCol && focusCols.indexOf(c) >= 0;
        var tdClass = ci === 0 ? "g-first" : (isFocusCol && r >= 2 ? "g-focus" : "");
        out += cellHtml(row, c, r, tdClass);
      });
      return out + '</tr>';
    };
    /* sw v14 (#12693) — date badges under each 기존 / 변경 / 변경 column header
       (latest save date among the rows, YYYY-MM-DD; nothing when no history). */
    var dateRowHtml = function () {
      if (!cols.some(function (c) { return !!colDates[c]; })) return "";
      return '<tr class="g-dates">' + cols.map(function (c, ci) {
        var dt = colDates[c] || "";
        var cls = (ci === 0 ? "g-first " : "") + "g-date-cell" + (dt ? " has-date" : "");
        return '<td class="' + cls + '"' + (dt ? ' aria-label="' + attr(dt) + '"' : '') + '>' +
          (dt ? '<span class="g-date">' + esc(String(dt).slice(0, 5)) + '<br>' + esc(String(dt).slice(5)) + '</span>' : '') + '</td>';
      }).join("") + '</tr>';
    };
    var plan = headerIdx >= 0 ? buildGridSections(bodyRows) : null;
    if (plan) {
      plan.head.forEach(function (row, r) { html += rowHtml(row, r, "g-head"); if (r === 1) html += dateRowHtml(); });
      /* In section mode the group label is its own header row, so the narrow
         group column of the child rows is merged into the item-label cell.
         That label cell is the first cell in its row and stays pinned while
         the machine columns scroll sideways (same sticky mechanics as g-first). */
      var lead = cols.length >= 2 && cols[0] === 0 && cols[1] === 1;
      plan.sections.forEach(function (sec) {
        html += '<tr class="g-group"><td class="g-first g-group-label">' + esc(sec.name) + '</td>' +
          (cols.length > 1 ? '<td class="g-group-fill" colspan="' + (cols.length - 1) + '"></td>' : '') + '</tr>';
        sec.rows.forEach(function (row, i) {
          var label = normCell(row[1]);
          var hl = GRID_HIGHLIGHT_LABELS.indexOf(label) >= 0;
          var trClass = hl ? "g-hl" : (i % 2 === 1 ? "g-alt" : "");
          if (!lead) {
            var cells = row.slice();
            if (cells.length && isGridGroupLabel(normCell(cells[0]))) cells[0] = "";
            html += rowHtml(cells, 2 + i, trClass);
            return;
          }
          /* A few sheets carry a label-less memo row after 하금형 (e.g. "하좌");
             in "내 호기만 보기" its column can be hidden, leaving an empty row.
             Keep it only when something is visible. */
          var visible = !!clean(row[1]);
          for (var cj = 2; !visible && cj < cols.length; cj++) if (cellText(row[cols[cj]])) visible = true;
          if (!visible) return;
          var out = '<tr class="' + trClass + '"><td colspan="2" class="g-first g-label">' + highlightHtml(cellText(row[1]), query) + '</td>';
          for (var ci = 2; ci < cols.length; ci++) {
            var c = cols[ci];
            var isFocusCol = focusCols !== null && c >= firstMachineCol && focusCols.indexOf(c) >= 0;
            out += cellHtml(row, c, 2 + i, isFocusCol ? "g-focus" : "");
          }
          html += out + '</tr>';
        });
      });
    } else {
      bodyRows.forEach(function (row, r) {
        var label = normCell(row[1]);
        var hl = r >= 2 && GRID_HIGHLIGHT_LABELS.indexOf(label) >= 0;
        var trClass = r < 2 ? "g-head" : (hl ? "g-hl" : (r % 2 === 0 ? "" : "g-alt"));
        html += rowHtml(row, r, trClass);
        if (r === 1) html += dateRowHtml();
      });
    }
    html += '</tbody></table></div>';
    return html;
  }

  function focusedMachineBannerHtml(mv) {
    if (!mv.estimated) {
      return '<div class="focus-banner recorded"><p class="focus-k">' + bi("detail.focusRecorded", { m: mv.machine }) + '</p>' +
        '<p class="focus-v"><span class="u">' + bi("detail.focusValue") + '</span> ' + esc(mv.value) + '</p>' +
        (mv.basis !== biText("basis.recorded") ? '<p class="focus-b">' + esc(mv.basis) + '</p>' : '') + '</div>';
    }
    if (mv.value === null) {
      return '<div class="focus-banner none"><p class="focus-k">' + bi("detail.focusNone", { m: mv.machine }) + '</p>' +
        '<p class="focus-v" style="font-family:inherit;font-size:22px">' + bi("detail.focusNoEst") + '</p>' +
        '<p class="focus-b">' + esc(mv.basis) + '</p></div>';
    }
    return '<div class="focus-banner estimate"><p class="focus-k">' + bi("detail.focusNone", { m: mv.machine }) + ' <span class="focus-est-tag">' + esc(biText("detail.focusEstTag")) + '</span></p>' +
      '<p class="focus-v"><span class="u">' + bi("detail.focusEstValue") + '</span> ' + esc(mv.value) + '</p>' +
      '<p class="focus-note">' + bi("detail.focusNote") + '</p>' +
      '<p class="focus-b">' + esc(mv.basis) + '</p></div>';
  }

  function machineTableHtml(table, highlightMachine) {
    return '<details class="fold"><summary><span>' + bi("detail.machinesSummary") + '</span><span class="chev" aria-hidden="true">▾</span></summary>' +
      '<p class="fold-sub"><span class="rec">' + bi("detail.legendRecorded") + '</span><span class="sep"> · </span><span class="est">' + bi("detail.legendEstimate") + '</span></p>' +
      '<div class="machine-cells">' + table.map(function (t) {
        var cls = !t.estimated ? "recorded" : (t.value !== null ? "estimate" : "none");
        var val = t.value === null ? "—" : (t.estimated ? "≈" + t.value : String(t.value));
        return '<div class="mcell ' + cls + (t.machine === highlightMachine ? " ring" : "") + '" title="' + attr(t.basis) + '"><p class="mno">' + t.machine + '호기</p><p class="mval">' + esc(val) + '</p></div>';
      }).join("") + '</div></details>';
  }

  var DOC_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2.5H6a1.5 1.5 0 0 0-1.5 1.5v16A1.5 1.5 0 0 0 6 21.5h12a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 2.5V7a1 1 0 0 0 1 1h4.5"/><path d="M8 12.5h8"/><path d="M8 16h8"/></svg>';
  /* #12021/#12060 — 체크시트 is its own page now: the Detail sheet button
     opens the check sheet view (Page 2 only). */
  var CHK_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8.5 12.3l2.4 2.4 4.7-4.8"/><path d="M8.5 17h7"/></svg>';

  function renderDetail() {
    var app = $("#app");
    var d = state.detail;
    var full = getItemFull(d.id);
    if (!full) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="home">← ' + bi("detail.backNew") + '</button><div class="message-card" style="margin-top:12px">' + bi("detail.notFound") + '</div></main>';
      return;
    }
    var item = full.item;
    var highlightMachine = d.machine;
    /* 2026-12-26 #11532 (IMG_8174): the "시트의 기타 정보" raw-header chip box
       (내철/외철/중철/작업조건관리표/…) is no longer rendered on Detail. The
       original sheet data stays untouched in data/seed.js. */

    var badge;
    if (item.isUserAdded) badge = bi("home.userAdded");
    else if (full.mergedSource && full.machineRange.length > 1) badge = bi("detail.mergedBadge", { min: item.isUserAdded ? Math.min.apply(null, full.machineRange) : 71, max: item.isUserAdded ? Math.max.apply(null, full.machineRange) : 90 });
    else badge = esc(shortSource(item.source));

    var html = '<main class="page">' +
      '<div class="detail-top"><button type="button" class="btn-back" data-action="back-detail">← ' + bi(d.fromChoices ? "detail.backMold" : "detail.backNew") + '</button>' +
      '<div class="detail-top-actions">' + refreshBtnHtml() + langPillHtml(true) + '</div></div>' +
      (d.note ? '<p class="other-file-note">' + esc(d.note) + '</p>' : '') +
      '<section class="detail-card"><div class="detail-hero">' +
        '<div class="detail-head-row"><div class="detail-head-main"><div class="badge-row">' +
          (d.mold != null ? '<span class="mold-badge"><span class="lbl">' + bi("detail.moldNo") + '</span><span class="num">' + esc(d.mold) + '</span></span>' : '') +
          (badge ? '<span class="pill pill-white">' + badge + '</span>' : '') +
          (highlightMachine > 0 ? '<span class="pill pill-white pill-mono">' + esc(biText("detail.searchTag", { code: item.code, m: highlightMachine })) + '</span>' : '') +
        '</div>' +
        '<p class="detail-code">' + esc(item.code) + '</p>' +
        (clean(item.name) ? '<p class="detail-name">' + esc(clean(item.name)) + '</p>' : '') +
        '</div><div class="std-open-wrap">' +
        '<p class="std-open-label">' + bi("detail.stdOpen") + '</p>' +
        '<button type="button" class="std-open-btn" data-action="open-standard" aria-label="' + attr(biText("detail.stdOpenAria")) + '" title="' + attr(K("detail.stdOpen")) + '">' + DOC_ICON_SVG + '</button>' +
        '<p class="std-open-label std-open-label-chk">' + bi("cs.title") + '</p>' +
        '<button type="button" class="std-open-btn chk-open-btn" data-action="open-check" aria-label="' + attr(biText("cs.title") + " — " + biText("detail.stdOpenAria")) + '" title="' + attr(K("cs.title")) + '">' + CHK_ICON_SVG + '</button></div></div>' +
        '<div class="big-boxes">' +
          [{ k: "detail.rubber", v: clean(item.rubber) || "—", mono: true }, { k: "detail.cv", v: clean(item.cv) || "—", mono: true }, { k: "detail.car", v: clean(item.car) || "—", mono: false }, { k: "detail.client", v: clean(item.client) || "—", mono: false }].map(function (f) {
            return '<div class="big-box"><p class="k">' + bi(f.k) + '</p><p class="v' + (f.mono ? " mono" : "") + '">' + esc(f.v) + '</p></div>';
          }).join("") +
        '</div>' +
      '</div>' +
      '<div class="detail-body">' +
        (highlightMachine > 0 ? (function () {
          var mv = full.machineTable.filter(function (t) { return t.machine === highlightMachine; })[0];
          return mv ? focusedMachineBannerHtml(mv) : '';
        })() : '') +
        (item.images.length ? '<div class="detail-photos' + (item.images.length > 1 ? " two" : "") + '">' + item.images.map(function (file, i) {
          return '<button type="button" class="photo-btn" data-zoom-src="' + attr(itemImageUrl(file)) + '" data-zoom-code="' + attr(item.code) + '" aria-label="' + attr(biText("detail.photoAria", { code: item.code, i: i + 1 })) + '"><img src="' + attr(itemImageUrl(file)) + '" alt="' + attr(biText("detail.photoAria", { code: item.code, i: i + 1 })) + '" loading="lazy"></button>';
        }).join("") + '</div><p class="xs muted" style="margin:6px 0 0">' + bi("detail.photoCaption") + '</p>'
          : '<p class="no-photo">' + bi(item.isUserAdded ? "detail.noPhotoNew" : "detail.noPhotoSheet") + '</p>') +
        ((item.note || item.extraFields.length) ? '<div class="note-box"><h3>' + bi("detail.noteTitle") + '</h3>' +
          (item.note ? '<p class="note-text">' + esc(item.note) + '</p>' : '') +
          (item.extraFields.length ? '<dl class="extra-dl">' + item.extraFields.map(function (f) { return '<div><dt>' + esc(f.label || "—") + '</dt><dd>' + esc(f.value || "—") + '</dd></div>'; }).join("") + '</dl>' : '') + '</div>' : '') +
        /* sw v16 (#12927/#12932) — Owner custom Detail table(s) (read-only for
           everyone; cleanly empty when none exist). */
        ctblRenderHtml(ctblTablesFor(item.id, "detail"), "detail") +
        /* #10400 — never render .xls/.xlsx source-file / sheet-name captions in the UI; the
           original source stays untouched inside data/seed.js for traceability only. */
        '<p class="source-foot">' + (item.isUserAdded ? bi("detail.userAddedItem") + ' · ' : '') +
          bi("detail.machineRangeLabel") + ': <span class="mono sv">' + (full.machineRange && full.machineRange.length ? esc(itemUsableRangeLabel(item, full.machineRange)) : esc(biText("detail.emptyRange"))) + '</span>' +
          (item.updatedAt ? ' · ' + esc(biText("detail.lastEdit")) + ': ' + esc(formatDate(item.updatedAt)) : '') + '</p>' +
      '</div></section>' +
      machineTableHtml(full.machineTable, highlightMachine) +
      /* 2026-12-25 #9628 — auto read-only 인젝션 압,속 card (same as before)
         when this item + machine has saved values and the toolbar panel is not
         open; when the 압력·속도 panel is open the in-fold panel shows it. */
      '<div id="injps-auto-slot">' + ((!d.psOpen && injPsHasSaved(item.id, highlightMachine)) ? injPsDetailHtml(item.id, highlightMachine) : "") + '</div>' +
      '<div id="gasps-auto-slot">' + ((!d.psOpen && gasPsHasSaved(item.id, highlightMachine)) ? gasPsDetailHtml(item.id, highlightMachine) : "") + '</div>' +
      /* sw v13 (#12522/#12541) — the grid fold (and its 압력·속도 toolbar) is
         still omitted for a user-added item that has no grid when no machine
         is selected; once a machine is selected it renders with the grid-empty
         note + the 압력·속도 pill for that machine. */
      ((item.isUserAdded && !(item.grid && item.grid.length) && !highlightMachine) ? '' :
        '<details class="fold" id="grid-fold"' + (d.psOpen ? ' open' : '') + '><summary><span>' + bi("detail.fullTable") + '</span><span class="chev" aria-hidden="true">▾</span></summary>' +
        '<div class="fold-body" id="grid-table-slot">' + renderGridTable(full.grid, d.query, highlightMachine, d.showAllCols, d.id) + '</div></details>') +
      '</main>';

    app.innerHTML = html;

    $$(".photo-btn", app).forEach(function (btn) {
      btn.addEventListener("click", function () { openPhotoZoom(btn.getAttribute("data-zoom-src"), btn.getAttribute("data-zoom-code")); });
    });
  }

  /* 2026-12-25 #9628 — refresh the Detail Excel toolbar/panel + auto card in
     place after tapping 압력·속도 (the grid-fold stays open and no full
     re-render is needed), so the 8-row 인젝션 압,속 panel appears right under
     the toolbar for the currently selected item + machine. */
  function syncInjPsDetailUi() {
    var d = state.detail;
    var full = getItemFull(d.id);
    if (!full) return;
    var slot = $("#grid-table-slot");
    if (slot) slot.innerHTML = renderGridTable(full.grid, d.query, d.machine, d.showAllCols, d.id);
    var auto = $("#injps-auto-slot");
    if (auto) auto.innerHTML = (!d.psOpen && injPsHasSaved(d.id, d.machine)) ? injPsDetailHtml(d.id, d.machine) : "";
    var gAuto = $("#gasps-auto-slot");
    if (gAuto) gAuto.innerHTML = (!d.psOpen && gasPsHasSaved(d.id, d.machine)) ? gasPsDetailHtml(d.id, d.machine) : "";
  }

  /* ═══════════════════════════════════════════════════════════════
     STANDARD PRINT PAGE (성형작업표준서 / 성형조건표)
     ═══════════════════════════════════════════════════════════════ */
  var STD_TEMPLATE = {
    distribution: "배포본",
    heatMethod: "자주검사C/S기록",
    moldTempMethod: "공정순회일지기록",
    chamberMethod: "자주검사C/S기록",
    sprueMethod: "자주검사C/S기록",
    cureMethod: "자주검사C/S기록",
    injectionPressureMethod: "자주검사C/S기록",
    meterMethod: "설정치확인",
    chargeMethod: "디지털시계",
    injectionTimeMethod: "계기판",
    insp1Item: "마모리,양부족",
    insp1Spec: "없을것",
    insp1Method: "육안",
    insp1Cycle: "전수/초중종",
    insp1Action: "자주검사C/S기록",
    insp2Item: "사상불량,기포",
    insp2Spec: "없을것",
    insp2Method: "육안",
    insp2Cycle: "전수/초중종",
    insp2Action: "자주검사C/S기록",
    abnormal: "발견즉시\n↓\n관리자통보\n↓\n생산책임자통보\n↓\n이상조치확인"
  };
  var BARE_NUM = /^\d+(\.\d+)?$/;
  /* Steering 2026-12-24 #9034: a bare measurement WITHOUT any tolerance —
     a number alone ("175") or with its unit ("175℃", "360초"). Returns the
     numeric core; "" when the value is empty, already carries a tolerance
     (±) or is not a single measurement (ranges such as
     "165~175 / 155~165℃", text, etc.). */
  var TOL_UNIT_NUM = /^(\d+(?:\.\d+)?)\s*(?:℃|°C|도|초)?$/;
  function tolNum(v) {
    var s = String(v == null ? "" : v).trim();
    if (!s || s.indexOf("±") >= 0) return "";
    var m = TOL_UNIT_NUM.exec(s);
    return m ? m[1] : "";
  }
  /* An explicit tolerance / range already written by a workbook
     (e.g. "170 ± 5℃", "165~175 / 155~165℃"). Kept untouched. */
  function hasExplicitTolerance(v) {
    var s = String(v == null ? "" : v).trim();
    return s.indexOf("±") >= 0 || /[~∼\/]/.test(s);
  }
  function fmtTemp(v) { var n = tolNum(v); return n ? n + " ± 5 ℃" : v; }
  function fmtCure(v) { var n = tolNum(v); return n ? n + " ± 20 초" : v; }
  function fmtPressure(v) { return BARE_NUM.test(String(v).trim()) ? String(v).trim() + " kgf/cm² 이상" : v; }
  function fmtInjTime(v) { return BARE_NUM.test(String(v).trim()) ? String(v).trim() + " 초 ± 20%" : v; }
  function fmtSeconds(v) { return BARE_NUM.test(String(v).trim()) ? String(v).trim() + " 초" : v; }
  /* Clean raw Excel floats such as 654.545455 for display (→ 655, or one
     decimal below 10). Non-numeric text like "450초" or "10 ± 2" is kept. */
  function fmtCleanNum(v) {
    var s = String(v == null ? "" : v).trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return s;
    var dot = s.indexOf(".");
    if (dot < 0) return s;
    if (s.length - dot - 1 <= 2) return s;
    var n = Number(s);
    if (!isFinite(n)) return s;
    return String(Math.abs(n) >= 10 ? Math.round(n) : Math.round(n * 10) / 10);
  }

  function methodHtml(value) {
    var text = String(value == null ? "" : value).replace("설치치확인", "설정치확인").trim();
    if (!text) return "";
    var sub = "";
    if (/기록/.test(text)) sub = L("sl.writeDiarySub");
    else if (/설정치확인/.test(text)) sub = L("sl.checkStdSub");
    return '<span class="s-fw-600">' + esc(text) + '</span>' + (sub && sub !== text ? '<span class="std-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>' : '');
  }

  function lblHtml(key) {
    var ko = K(key), sub = L(key);
    return '<span class="s-fw-800">' + esc(ko) + '</span>' + (sub && sub !== ko ? '<span class="std-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>' : '');
  }
  function subSpan(key) {
    var sub = uiLang === "ko" ? "" : L(key);
    return sub ? '<span class="std-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>' : '';
  }
  function lblBig(key) {
    var ko = K(key), sub = L(key);
    return '<div class="s-fs-31 s-fw-800 s-lh-tight s-track-22">' + esc(ko) + '</div>' +
      (sub && sub !== ko ? '<div class="s-fs-1 s-fw-700 s-lh-tight" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</div>' : '');
  }
  /* Vertical Korean label built from stacked characters. This avoids
     writing-mode line breaks on labels that contain a space (e.g.
     "성형 조건" used to split into two columns and read backwards) and
     keeps every column centred without clipping. */
  function vStack(text, cls) {
    var chars = String(text == null ? "" : text).replace(/\s+/g, "").split("");
    return '<span class="v-stack ' + (cls || "") + '">' + chars.map(function (ch) {
      return '<span class="v-ch">' + esc(ch) + '</span>';
    }).join("") + '</span>';
  }
  function vSub(key) {
    var sub = L(key);
    if (!sub) return "";
    return '<span class="std-vsub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub.replace(/\s+/g, " ").trim()) + '</span>';
  }
  function safetyMarkHtml() {
    var sub = L("sl.safety");
    return '<div class="s-safety"><svg viewBox="0 0 64 48" aria-hidden="true"><path d="M14 36a18 18 0 0 1 36 0Z" fill="#f5f5f5" stroke="#333" stroke-width="2"/><rect x="28" y="10" width="8" height="14" fill="#1a9e4b"/><rect x="24" y="15" width="16" height="5" fill="#1a9e4b"/><rect x="6" y="36" width="52" height="5" rx="2" fill="#e8e8e8" stroke="#333" stroke-width="2"/></svg><div class="s-safety-title">' + esc(K("sl.safety")) + '</div>' +
      (sub && sub !== K("sl.safety") ? '<div class="std-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</div>' : '') + '</div>';
  }

  var SHEET_LOGO_SVG = '<svg viewBox="0 0 120 64" class="s-logo s-block s-mx-auto" aria-hidden="true"><g stroke="#111" stroke-linecap="round"><path d="M6 22h30M2 32h30M6 42h26" fill="none" stroke-width="4"/><text x="40" y="50" font-family="Arial, sans-serif" font-size="44" font-weight="800" font-style="italic" fill="#111" stroke="none">ST</text></g></svg>';

  var SAFETY_MARK_HTML = ""; /* rendered by safetyMarkHtml() per selected language */

  function buildStandardSheet(item, fields, moldPhotoUrl, productPhotoUrl) {
    var hasOwn = function (key) { return Object.prototype.hasOwnProperty.call(fields, key); };
    var v = function (key, fallback) {
      if (hasOwn(key)) return fields[key] == null ? "" : fields[key];
      return Object.prototype.hasOwnProperty.call(STD_TEMPLATE, key) ? STD_TEMPLATE[key] : (fallback == null ? "" : fallback);
    };
    var val = function (key, fallback) {
      var s = v(key, fallback);
      return s == null ? "" : String(s);
    };
    var processName = val("processName", "성형");
    /* v12 (#12395/#12403) — Owner-only Sheet Cell Editor hooks (성형조건표 P1).
       tagOn is true only while the Owner has ✏️ 편집 ON, so Public / Editor and
       every no-patch sheet keep the EXACT same HTML as before. */
    var tagOn = sheetEditTagOn();
    var patches = sheetPatchMerged(item.id, "p1");
    var spData = function (key) {
      var out = "";
      if (tagOn) out += ' data-cell-key="' + attr(key) + '"';
      out += sheetStyleAttr(patches[key]);
      return out;
    };
    var spTxt = function (key, original) { return sheetTextHtml(sheetPatchedText(patches[key], original)); };
    var spLeaf = function (key, html) {
      var e = patches[key] || null;
      if (!tagOn && !e) return html;
      var gt = html.indexOf(">");
      if (gt < 0) return html;
      var open = html.slice(0, gt), rest = html.slice(gt + 1);
      var attrs = (tagOn ? ' data-cell-key="' + attr(key) + '"' : "") + sheetStyleAttr(e);
      if (e && Object.prototype.hasOwnProperty.call(e, "text")) {
        var close = html.lastIndexOf("</");
        if (close > gt) return open + attrs + ">" + sheetTextHtml(String(e.text == null ? "" : e.text)) + html.slice(close);
      }
      return open + attrs + ">" + rest;
    };
    /* 2026-12-25 #9661 (IMG_8150): Page 1 subtitles come ONLY from the
       language the user selected (i18n packs) — the old hardcoded Indonesian
       lines leaked into every non-Korean language. ko → pure Korean only;
       id → Indonesian; bn/en/… → that language's own wording (no subtitle
       when the pack has nothing different from the Korean label). */
    var p1SubText = function (key) {
      var sub = L(key);
      if (!sub || sub === K(key)) return "";
      return sub;
    };
    var p1Sub = function (key) {
      var sub = p1SubText(key);
      return sub ? '<span class="p1-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>' : "";
    };
    var processSub = processName === "성형" ? p1SubText("sl.process") : "";
    var lbl = function (ko, key, cls, ckey) {
      return '<span class="p1-lbl' + (cls ? " " + cls : "") + '"' + (ckey ? spData(ckey) : "") + '>' + (ckey ? spTxt(ckey, ko) : esc(ko)) + '</span>' + (key ? p1Sub(key) : '');
    };
    var methodHtmlP1 = function (raw, ckey) {
      var text = String(raw == null ? "" : raw).replace("설치치확인", "설정치확인").trim();
      var e = ckey ? patches[ckey] : null;
      var hasT = !!(e && Object.prototype.hasOwnProperty.call(e, "text"));
      if (!hasT && !text) return "";
      var show = hasT ? String(e.text == null ? "" : e.text) : text;
      var mkey = hasT ? "" : (/기록/.test(text) ? "sl.writeDiarySub" : (/설정치확인/.test(text) ? "sl.checkStdSub" : ""));
      return '<span class="p1-method-main"' + (ckey ? spData(ckey) : "") + '>' + sheetTextHtml(show) + '</span>' + (mkey ? p1Sub(mkey) : '');
    };
    var vstack = function (text, cls, ckey) {
      var t = ckey ? sheetPatchedText(patches[ckey], text) : text;
      var chars = String(t == null ? "" : t).replace(/\s+/g, "").split("");
      return '<span class="p1-vstack' + (cls ? " " + cls : "") + '"' + (ckey ? spData(ckey) : "") + '>' + chars.map(function (ch) {
        return '<span>' + esc(ch) + '</span>';
      }).join("") + '</span>';
    };
    var photoCell = function (label, url, isMold, ckey) {
      /* Photo boxes: only the real matching photo goes in its own box.
         No mold photo → clean white box (never reuse the product photo). */
      var content = url
        ? '<img class="p1-photo-img" src="' + attr(url) + '" alt="' + attr(label.replace(/\s+/g, "")) + '">'
        : '';
      return '<div class="p1-photo' + (isMold ? ' p1-photo-mold' : ' p1-photo-product') + '">' +
        '<div class="p1-photo-label">' + vstack(label, null, ckey) + '</div>' +
        '<div class="p1-photo-area">' + content + '</div></div>';
    };
    var h = '<div class="p1-frame">';

    /* ── Header: ST logo · 성형조건표 · 결재 / 배포본 ── */
    h += '<div class="p1-head">' +
      '<div class="p1-logo"><img src="' + attr(window.__ST_LOGO_DATA__ || "") + '" alt="ST"></div>' +
      '<div class="p1-title">' + spLeaf("p1:title", '<div class="p1-title-ko">성형조건표</div>') + (p1SubText("sl.title") ? '<div class="p1-title-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(p1SubText("sl.title")) + '</div>' : '') + '</div>' +
      '<div class="p1-approval">' +
        '<div class="p1-appr-side"' + spData("p1:apprSide") + '>' + String(sheetPatchedText(patches["p1:apprSide"], "결재")).replace(/\s+/g, "").split("").map(function (ch) { return '<span>' + esc(ch) + '</span>'; }).join("") + '</div>' +
        '<div class="p1-appr-main">' +
          '<div class="p1-appr-head">' + spLeaf("p1:apprCreate", '<div>작 성</div>') + spLeaf("p1:apprReview", '<div>검 토</div>') + spLeaf("p1:apprApprove", '<div>승 인</div>') + '</div>' +
          '<div class="p1-appr-body">' + spLeaf("p1:distBox", '<div class="p1-dist-box">배 포 본</div>') + '</div>' +
        '</div>' +
      '</div></div>';

    /* ── Metadata block ── */
    h += '<table class="p1-meta"><colgroup>' +
      '<col style="width:6.47%"><col style="width:16.8%"><col style="width:6.46%"><col style="width:17.45%">' +
      '<col style="width:8.17%"><col style="width:13.07%"><col style="width:17.67%"><col style="width:13.91%"></colgroup><tbody>' +
      '<tr class="p1-meta-r1">' +
        '<td>' + lbl("차 종", null, null, "p1:carLabel") + '</td>' + spLeaf("p1:carVal", '<td class="p1-val">' + esc(val("car", clean(item.car))) + '</td>') +
        '<td>' + lbl("공정번호", null, null, "p1:procNoLabel") + '</td><td class="p1-meta-proc-head">' + lbl("공 정 명", "sl.processName", null, "p1:procNameHeadLabel") + '</td>' +
        spLeaf("p1:procHeadVal", '<td colspan="4" class="p1-val"></td>') + '</tr>' +
      '<tr class="p1-meta-r2">' +
        '<td>' + lbl("품명", "sl.name", null, "p1:nameLabel") + '</td>' + spLeaf("p1:nameVal", '<td class="p1-val">' + esc(val("name", clean(item.name))) + '</td>') +
        spLeaf("p1:procNoVal", '<td rowspan="3" class="p1-val p1-procno">' + esc(val("processNo")) + '</td>') +
        '<td rowspan="3" class="p1-big-proc">' + spLeaf("p1:bigProcVal", '<div class="p1-big-proc-ko">' + esc(processName) + '</div>') + (processSub ? '<div class="p1-big-proc-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(processSub) + '</div>' : '') + '</td>' +
        '<td>' + lbl("재질", "sl.material", null, "p1:materialLabel") + '</td>' +
        spLeaf("p1:materialVal", '<td class="p1-val p1-material">' + esc(val("material", clean(item.rubber))) + '</td>') +
        '<td>' + lbl("공정명", "sl.processName", null, "p1:processNameLabel") + '</td>' + spLeaf("p1:processNameVal", '<td class="p1-val">' + esc(processName) + '</td>') + '</tr>' +
      '<tr class="p1-meta-r3">' +
        '<td>' + lbl("품번", "sl.code", null, "p1:codeLabel") + '</td>' + spLeaf("p1:codeVal", '<td class="p1-val p1-code">' + esc(val("code", item.code)) + '</td>') +
        '<td>' + lbl("사이클타임", "sl.cycleTime", null, "p1:cycleLabel") + '</td>' + spLeaf("p1:cycleVal", '<td class="p1-val">' + esc(fmtCleanNum(val("cycleTime"))) + '</td>') +
        '<td>' + lbl("생산수량/Hr", "sl.prodPerHour", null, "p1:prodLabel") + '</td>' + spLeaf("p1:prodVal", '<td class="p1-val">' + esc(fmtCleanNum(val("prodPerHour"))) + '</td>') + '</tr>' +
      '<tr class="p1-meta-r4">' +
        '<td>' + lbl("설비명", "sl.equipment", null, "p1:equipLabel") + '</td>' + spLeaf("p1:equipVal", '<td class="p1-val">' + esc(val("equipment")) + '</td>') +
        '<td>' + lbl("C/V", "sl.cv", null, "p1:cvLabel") + '</td>' + spLeaf("p1:cvVal", '<td class="p1-val">' + esc(val("cv", clean(item.cv))) + '</td>') +
        '<td>' + lbl("년간수량", null, null, "p1:yearQtyLabel") + '</td>' + spLeaf("p1:yearQtyVal", '<td class="p1-val">' + esc(fmtCleanNum(val("yearlyQty"))) + '</td>') + '</tr>' +
      '</tbody></table>';

    /* ── Middle: revision + management + molding table (left) · mold/product photos (right) ── */
    h += '<div class="p1-mid">' +
      '<div class="p1-mid-left">' +
        '<table class="p1-rev"><colgroup><col style="width:6.15%"><col style="width:8.36%"><col style="width:12.37%"><col style="width:47.7%"><col style="width:13.3%"><col style="width:12.12%"></colgroup><tbody>' +
          '<tr class="p1-rev-head">' + spLeaf("p1:revLabel", '<td rowspan="3" class="p1-rev-label"><span>개 정</span><span>관 리</span></td>') + '<td rowspan="3" class="p1-rev-blank"></td>' +
            '<td>' + lbl("개 정 일", null, null, "p1:revDateLabel") + '</td><td>' + lbl("개 정 사 유", null, null, "p1:revReasonLabel") + '</td><td>' + lbl("확 인", null, null, "p1:revConfirmLabel") + '</td><td>' + lbl("비 고", null, null, "p1:revNoteLabel") + '</td></tr>' +
          '<tr class="p1-rev-row">' + spLeaf("p1:revDateVal", '<td class="p1-val">' + esc(val("revisionDate")) + '</td>') + spLeaf("p1:revReasonVal", '<td class="p1-val">' + esc(val("revisionReason")) + '</td>') + spLeaf("p1:revConfirmVal", '<td class="p1-val">' + esc(val("revisionConfirm")) + '</td>') + spLeaf("p1:revNoteVal", '<td class="p1-val">' + esc(val("revisionNote")) + '</td>') + '</tr>' +
          '<tr class="p1-rev-row">' + spLeaf("p1:revNoVal", '<td class="p1-val">' + esc(val("revision")) + '</td>') + '<td class="p1-val"></td><td class="p1-val"></td><td class="p1-val"></td></tr>' +
        '</tbody></table>' +
        '<div class="p1-manage-banner">' + spLeaf("p1:manageBanner", '<span class="p1-manage-ko">관 리 항 목</span>') + (p1SubText("sl.manageItems") ? '<span class="p1-manage-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(p1SubText("sl.manageItems")) + '</span>' : '') + '</div>' +
        '<table class="p1-main"><colgroup><col style="width:6.2%"><col style="width:8.5%"><col style="width:9.2%"><col style="width:12.2%"><col style="width:15.2%"><col style="width:15.4%"><col style="width:7.7%"><col style="width:7.7%"><col style="width:17.4%"></colgroup><tbody>' +
          '<tr class="p1-main-head"><td rowspan="12" class="p1-molding-strip">' + vstack("성형조건", null, "p1:moldingStrip") + (p1SubText("sl.moldingCond") ? '<span class="p1-strip-latin" lang="' + attr(uiLang) + '" dir="auto">' + esc(p1SubText("sl.moldingCond")) + '</span>' : '') + '</td>' +
            '<td colspan="2">' + lbl("항 목", "sl.item", null, "p1:headItem1") + '</td><td>' + lbl("관 리 기 준", "sl.standard", null, "p1:headStd1") + '</td><td>' + lbl("준 수 방 안", "sl.method", null, "p1:headMethod1") + '</td>' +
            '<td>' + lbl("항 목", "sl.item", null, "p1:headItem2") + '</td><td colspan="2">' + lbl("관 리 기 준", "sl.standard", null, "p1:headStd2") + '</td><td>' + lbl("준 수 방 안", "sl.method", null, "p1:headMethod2") + '</td></tr>' +

          '<tr class="p1-mr1"><td rowspan="2" class="p1-item-name">' + lbl("가황", null, "p1-lines", "p1:heatName") + spLeaf("p1:heatWord", '<span class="p1-sub p1-word2">온도</span>') + p1Sub("sl.heatTemp") + '</td>' +
            '<td class="p1-bg-yellow">' + lbl("상금형", "sl.upperMold", null, "p1:upperMold1") + '</td>' + spLeaf("p1:heatUpper", '<td class="p1-val">' + esc(fmtTemp(val("heatUpper"))) + '</td>') +
            '<td rowspan="2">' + methodHtmlP1(val("heatMethod"), "p1:heatMethod") + '</td>' +
            '<td rowspan="4" class="p1-item-name">' + lbl("사출계량치(참고치)", "sl.meterTotal", null, "p1:meterName") + '</td>' +
            spLeaf("p1:meterTotal", '<td colspan="2" class="p1-val">' + esc(val("meterTotal")) + '</td>') + '<td rowspan="4">' + methodHtmlP1(val("meterMethod"), "p1:meterMethod") + '</td></tr>' +
          '<tr class="p1-mr2"><td class="p1-bg-cyan">' + lbl("하금형", "sl.lowerMold", null, "p1:lowerMold1") + '</td>' + spLeaf("p1:heatLower", '<td class="p1-val">' + esc(fmtTemp(val("heatLower"))) + '</td>') +
            spLeaf("p1:meter1", '<td colspan="2" class="p1-val">' + esc(val("meter1")) + '</td>') + '</tr>' +

          '<tr class="p1-mr3"><td rowspan="2" class="p1-item-name">' + lbl("금형실", null, "p1-lines", "p1:moldTempName") + spLeaf("p1:moldTempWord", '<span class="p1-sub p1-word2">측온도</span>') + p1Sub("sl.moldTemp") + '</td>' +
            '<td class="p1-bg-yellow">' + lbl("상금형", "sl.upperMold", null, "p1:upperMold2") + '</td>' + spLeaf("p1:moldTempUpper", '<td class="p1-val">' + esc(fmtTemp(val("moldTempUpper"))) + '</td>') +
            '<td rowspan="2">' + methodHtmlP1(val("moldTempMethod"), "p1:moldTempMethod") + '</td>' +
            spLeaf("p1:meter2", '<td colspan="2" class="p1-val">' + esc(val("meter2")) + '</td>') + '</tr>' +
          '<tr class="p1-mr4"><td class="p1-bg-cyan">' + lbl("하금형", "sl.lowerMold", null, "p1:lowerMold2") + '</td>' + spLeaf("p1:moldTempLower", '<td class="p1-val">' + esc(fmtTemp(val("moldTempLower"))) + '</td>') +
            spLeaf("p1:meter3", '<td colspan="2" class="p1-val">' + esc(val("meter3")) + '</td>') + '</tr>' +

          '<tr class="p1-mr5"><td colspan="2" class="p1-item-name">' + lbl("챔버온도", null, null, "p1:chamberName") + '</td>' + spLeaf("p1:chamberTemp", '<td class="p1-val">' + esc(fmtTemp(val("chamberTemp"))) + '</td>') + '<td>' + methodHtmlP1(val("chamberMethod"), "p1:chamberMethod") + '</td>' +
            '<td>' + lbl("차지시간", null, null, "p1:chargeLabel") + '</td>' + spLeaf("p1:chargeTime", '<td colspan="2" class="p1-val">' + esc(fmtSeconds(val("chargeTime"))) + '</td>') + '<td>' + methodHtmlP1(val("chargeMethod"), "p1:chargeMethod") + '</td></tr>' +

          '<tr class="p1-mr6"><td colspan="2" class="p1-item-name">' + lbl("스크류온도", null, null, "p1:sprueName") + '</td>' + spLeaf("p1:sprueTemp", '<td class="p1-val">' + esc(fmtTemp(val("sprueTemp"))) + '</td>') + '<td>' + methodHtmlP1(val("sprueMethod"), "p1:sprueMethod") + '</td>' +
            '<td>' + lbl("사출시간", null, null, "p1:injTimeLabel") + '</td>' + spLeaf("p1:injectionTime", '<td colspan="2" class="p1-val">' + esc(fmtInjTime(val("injectionTime"))) + '</td>') + '<td>' + methodHtmlP1(val("injectionTimeMethod"), "p1:injectionTimeMethod") + '</td></tr>' +

          '<tr class="p1-mr7"><td colspan="2" class="p1-item-name">' + lbl("가황시간", "sl.cureTime", null, "p1:cureName") + '</td>' + spLeaf("p1:cureTime", '<td class="p1-val">' + esc(fmtCure(val("cureTime"))) + '</td>') + '<td>' + methodHtmlP1(val("cureMethod"), "p1:cureMethod") + '</td>' +
            '<td>' + lbl("사출 1차", null, null, "p1:inj1Label") + '</td>' + spLeaf("p1:inj1a", '<td class="p1-val">' + esc(val("inj1a")) + '</td>') + spLeaf("p1:inj1b", '<td class="p1-val">' + esc(val("inj1b")) + '</td>') + '<td rowspan="3" class="p1-val"></td></tr>' +

          '<tr class="p1-mr8"><td colspan="2" class="p1-item-name">' + lbl("사출메인압력(kgf/㎠)", "sl.injPressure", null, "p1:injPressureName") + '</td>' + spLeaf("p1:injectionPressure", '<td class="p1-val">' + esc(fmtPressure(val("injectionPressure"))) + '</td>') + '<td>' + methodHtmlP1(val("injectionPressureMethod"), "p1:injectionPressureMethod") + '</td>' +
            '<td>' + lbl("사출 2차", null, null, "p1:inj2Label") + '</td>' + spLeaf("p1:inj2a", '<td class="p1-val">' + esc(val("inj2a")) + '</td>') + spLeaf("p1:inj2b", '<td class="p1-val">' + esc(val("inj2b")) + '</td>') + '</tr>' +

          '<tr class="p1-mr9"><td colspan="2" class="p1-item-name">' + lbl("금형개방시간", "sl.moldOpenTime", null, "p1:moldOpenName") + '</td>' + spLeaf("p1:moldOpenTime", '<td class="p1-val">' + esc(val("moldOpenTime")) + '</td>') + '<td>' + methodHtmlP1(val("moldOpenMethod"), "p1:moldOpenMethod") + '</td>' +
            '<td>' + lbl("사출 3차", null, null, "p1:inj3Label") + '</td>' + spLeaf("p1:inj3a", '<td class="p1-val">' + esc(val("inj3a")) + '</td>') + spLeaf("p1:inj3b", '<td class="p1-val">' + esc(val("inj3b")) + '</td>') + '</tr>' +

          '<tr class="p1-mr10"><td colspan="4" class="p1-val"></td><td>' + lbl("사출중 가스빼기", null, null, "p1:gasVentLabel") + '</td>' + spLeaf("p1:gasVent", '<td colspan="2" class="p1-val">' + esc(val("gasVent")) + '</td>') + '<td class="p1-val"></td></tr>' +
          '<tr class="p1-mr11"><td colspan="4" class="p1-val"></td><td>' + lbl("노즐", null, null, "p1:nozzleLabel") + '</td>' + spLeaf("p1:nozzle", '<td colspan="2" class="p1-val">' + esc((function () { var nz = val("nozzle"); return nz ? (/^[ΦφøØ]/.test(nz) ? nz : "Φ " + nz) : "Φ"; })()) + '</td>') + '<td class="p1-val"></td></tr>' +
        '</tbody></table>' +
      '</div>' +
      '<div class="p1-photos">' + photoCell("금형사진", moldPhotoUrl, true, "p1:moldPhotoLabel") + photoCell("제품사진", productPhotoUrl, false, "p1:productPhotoLabel") + '</div>' +
    '</div>';

    /* ── Bottom: 자주검사표준 · safety worker · 이상조치 · 중요항목/주의사항 ── */
    h += '<div class="p1-bottom">' +
      '<div class="p1-selfstrip">' + vstack("자주검사표준", null, "p1:selfInspectStrip") + '</div>' +
      '<table class="p1-insp"><colgroup><col style="width:10.6%"><col style="width:20%"><col style="width:16%"><col style="width:16%"><col style="width:16%"><col style="width:21.4%"></colgroup><tbody>' +
        '<tr class="p1-insp-head"><td>NO</td><td>' + lbl("항 목", null, null, "p1:inspHeadItem") + '</td><td>' + lbl("조건 및 규격", null, null, "p1:inspHeadSpec") + '</td><td>' + lbl("확인방법", null, null, "p1:inspHeadMethod") + '</td><td>' + lbl("주 기", null, null, "p1:inspHeadCycle") + '</td><td>' + lbl("준수 방안", null, null, "p1:inspHeadAction") + '</td></tr>' +
        [1, 2, 3, 4].map(function (n) {
          return '<tr class="p1-insp-row"><td class="p1-insp-no">' + n + '</td>' +
            spLeaf("p1:insp" + n + "Item", '<td class="p1-val">' + esc(val("insp" + n + "Item")) + '</td>') +
            spLeaf("p1:insp" + n + "Spec", '<td class="p1-val">' + esc(val("insp" + n + "Spec")) + '</td>') +
            spLeaf("p1:insp" + n + "Method", '<td class="p1-val">' + esc(val("insp" + n + "Method")) + '</td>') +
            spLeaf("p1:insp" + n + "Cycle", '<td class="p1-val">' + esc(val("insp" + n + "Cycle")) + '</td>') +
            spLeaf("p1:insp" + n + "Action", '<td class="p1-val">' + esc(val("insp" + n + "Action")) + '</td>') + '</tr>';
        }).join("") +
      '</tbody></table>' +
      '<div class="p1-safety">' +
        '<div class="p1-tag p1-tag1">' + spLeaf("p1:tag1", '<span>해당없</span>') + '<i></i></div>' +
        '<div class="p1-tag p1-tag2">' + spLeaf("p1:tag2", '<span>해당없</span>') + '<i></i></div>' +
        '<div class="p1-tag p1-tag3">' + spLeaf("p1:tag3", '<span>해당없</span>') + '<i></i></div>' +
        '<img class="p1-worker" src="' + (window.__SAFETY_WORKER_DATA__ || "").replace(/NaN/g, "&#78;aN") + '" alt="">' +
        spLeaf("p1:warningText", '<div class="p1-warning">작업공정에서 화상의 위험이 있음 필히 장갑을 작용하고 작업을 할것 특히 하절기에 반팔착용 작업을 할경우 화상의 위험이 높아</div>') +
      '</div>' +
      '<div class="p1-abnormal">' + spLeaf("p1:abnormalHead", '<div class="p1-abnormal-head">이 상 조 치</div>') + spLeaf("p1:abnormalBody", '<div class="p1-abnormal-body">' + nl2br(val("abnormal")) + '</div>') + '</div>' +
      '<div class="p1-important-strip"><span class="p1-imp-col">' + vstack("중요항목", null, "p1:impStrip1") + '</span><span class="p1-imp-slash">/</span><span class="p1-imp-col">' + vstack("주의사항", null, "p1:impStrip2") + '</span>' + (p1SubText("sl.important") ? '<span class="p1-imp-latin" lang="' + attr(uiLang) + '" dir="auto">' + esc(p1SubText("sl.important")) + '</span>' : '') + '</div>' +
      spLeaf("p1:importantNote", '<div class="p1-important-note">' + nl2br(val("important")) + '</div>') +
    '</div>';

    if (uiLang !== "ko") {
      h += '<span class="p1-sr-only">' + esc(L("sl.important")) + ' ' + esc(L("sl.safety")) + '</span>';
    }
    h += '</div>';
    /* sw v16 (#12927/#12932) — Owner custom P1 table(s). When none exist the
       returned HTML is byte-for-byte the same P1 sheet as before. */
    var ctblP1 = ctblRenderHtml(ctblTablesFor(item.id, "p1"), "p1");
    if (ctblP1) {
      return '<div class="std-sheet p1-sheet has-ctbl"><div class="p1-fit" data-ctbl-fit="p1">' + h + ctblP1 + '</div></div>';
    }
    return '<div class="std-sheet p1-sheet">' + h + '</div>';
  }

  var PRINTER_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 8V3.5A1.5 1.5 0 0 1 8.5 2h7A1.5 1.5 0 0 1 17 3.5V8"/><path d="M5 8h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2"/><path d="M3 10a2 2 0 0 1 2-2"/><path d="M3 10v6a2 2 0 0 0 2 2h2"/><path d="M7 14h10v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1Z"/><path d="M9.5 17.5h5"/><circle cx="17.8" cy="11.5" r="0.6" fill="#ffffff" stroke="none"/></svg>';

  /* Read-only display prefill for the 성형조건표/성형작업표준서. A value
     saved in the Data Center always wins; only empty fields are filled,
     and only from the item's own Excel grid (row labels are matched
     exactly — nothing is invented). The saved std_patch is never written
     from here. The chosen machine comes from the detail screen when one
     was selected; otherwise the first machine with recorded grid data.
     Fields that the workbook truly does not contain stay blank. */
  function standardGridLabel(row) {
    var cleanCell = function (v) { return String(v == null ? "" : v).replace(/\\n/g, " ").replace(/\s+/g, "").trim(); };
    var l1 = cleanCell(row && row[1]);
    if (l1) return l1;
    var l0 = cleanCell(row && row[0]);
    if (!l0) return "";
    if (/^(사출위치|사이드위치|위치설정|기능설정|시간설정|온도설정|사이드설정|구분)$/.test(l0)) return "";
    return l0;
  }
  function standardGridValid(v) {
    var s = String(v == null ? "" : v).replace(/\\n/g, " ").trim();
    if (!s || s === "." || s === "-") return "";
    if (isDisplayMarker(s) || isConditionMarker(s)) return "";
    return s;
  }
  function standardPrefillFields(item, savedFields, full, machine) {
    var out = {};
    if (savedFields) Object.keys(savedFields).forEach(function (k) { out[k] = savedFields[k] == null ? "" : savedFields[k]; });
    var grid = (full && full.grid && full.grid.length) ? full.grid : (item && item.grid) || [];
    var layout = gridLayout(grid);
    if (!layout) return out;
    var cond = extractConditionFromGrid(grid);
    var dataMachines = Object.keys(cond.byMachine).map(Number).sort(function (a, b) { return a - b; });
    var wanted = Number(machine) || 0;
    var chosen = (wanted && cond.byMachine[String(wanted)]) ? wanted : (dataMachines[0] || wanted || 0);
    var colForMachine = function (m) {
      for (var i = 0; i < layout.machineCols.length; i++) if (layout.machineCols[i].machine === m) return layout.machineCols[i];
      return null;
    };
    var rowByLabel = {};
    for (var r = layout.headerIdx + 1; r < grid.length; r++) {
      var lab = standardGridLabel(grid[r]);
      if (lab && !rowByLabel[lab]) rowByLabel[lab] = grid[r];
    }
    var scanMachine = function (row, mc) {
      if (!mc) return "";
      var end = mc.col + 3;
      for (var c = mc.col; c < end && c < row.length; c++) {
        var val = standardGridValid(row[c]);
        if (val) return val;
      }
      return "";
    };
    var gridValue = function (label) {
      var row = rowByLabel[String(label).replace(/\s+/g, "")];
      if (!row) return "";
      if (layout.standardCol >= 0 && layout.standardCol < row.length) {
        var sv = standardGridValid(row[layout.standardCol]);
        if (sv && !(label === "고무주입량" && !BARE_NUM.test(sv))) return sv;
      }
      var mv = scanMachine(row, colForMachine(chosen));
      if (mv && !(label === "고무주입량" && !BARE_NUM.test(mv))) return mv;
      for (var i = 0; i < layout.machineCols.length; i++) {
        var scan = scanMachine(row, layout.machineCols[i]);
        if (scan && !(label === "고무주입량" && !BARE_NUM.test(scan))) return scan;
      }
      return "";
    };
    var derived = {};
    /* Row-label aliases. Every real Excel grid (332 items) names the screw
       temperature row "스크류" — the old single label "스프루" never matched,
       so 스쿠류온도 came out blank on 54584-A3000 and every other sheet.
       Each field tries its labels in order and takes the first one that
       exists in the grid with a real value; a field whose row is absent or
       blank in the grid stays blank (no value is invented). */
    var map = {
      heatUpper: ["상열판", "상열"],
      heatLower: ["하열판", "하열"],
      moldTempUpper: ["상금형", "금형상"],
      moldTempLower: ["하금형", "금형하"],
      chamberTemp: ["챔버", "챔버온도"],
      sprueTemp: ["스크류", "스쿠류", "스프루", "스크류온도", "스쿠류온도"],
      cureTime: ["성형시간", "가황시간"],
      chargeTime: ["차지시간"],
      injectionTime: ["사출시간"],
      injectionPressure: ["사출메인압력", "메인압력", "사출압력", "압력"],
      moldOpenTime: ["금형개방시간", "개방시간"],
      meterTotal: ["고무주입량"],
      gasVent: ["가스빼기시간"]
    };
    Object.keys(map).forEach(function (key) {
      var labels = map[key];
      for (var li = 0; li < labels.length; li++) {
        var val = gridValue(labels[li]);
        if (val) { derived[key] = val; break; }
      }
    });
    /* 가스빼기시간 is recorded in seconds ("0.5"); write it the way the
       saved standards write it ("0.5 초") for the 사출중 가스빼기 cell. */
    if (derived.gasVent && BARE_NUM.test(String(derived.gasVent).trim())) derived.gasVent = fmtSeconds(derived.gasVent);
    /* Nozzle diameter sits in the header block ("노즐파이: 6파이"). Only
       the cell immediately after the label is read, and only when it looks
       like a diameter — an empty cell must not pull in the next header
       label (e.g. 차종). */
    for (var hr = 0; hr < layout.headerIdx && !derived.nozzle; hr++) {
      var hrow = grid[hr] || [];
      for (var hc = 0; hc < hrow.length; hc++) {
        if (String(hrow[hc] == null ? "" : hrow[hc]).replace(/\s+/g, "").indexOf("노즐") < 0) continue;
        for (var nc = hc + 1; nc < Math.min(hrow.length, hc + 3); nc++) {
          var nv = standardGridValid(hrow[nc]);
          if (!nv) continue;
          if (/^(?:[가-힣A-Za-z]+:)$/.test(nv) || /^(차종|품명|고무|C\/V)$/.test(nv)) break;
          if (/파이|Φ|φ|ø|Ø|mm|\d/.test(nv)) { derived.nozzle = nv; break; }
          break;
        }
        if (derived.nozzle) break;
      }
    }
    /* Equipment name from the 거래처 row's chosen-machine column. The
       counterpart workbook file (71~80 vs 81~90) holds that machine's
       header row, so search the item first and then its counterparts
       before falling back to another recorded machine. */
    var findEquipment = function (m) {
      if (!m) return "";
      var cands = [item];
      var cps = getCounterpartsCached(item);
      for (var ci = 0; ci < cps.length; ci++) {
        var cp = ITEM_BY_ID.get(cps[ci].id);
        if (cp) cands.push(cp);
      }
      for (var k = 0; k < cands.length; k++) {
        var g = (cands[k] && cands[k].grid) || [];
        var lay = gridLayout(g);
        if (!lay) continue;
        var mc = null;
        for (var mi = 0; mi < lay.machineCols.length; mi++) if (lay.machineCols[mi].machine === m) { mc = lay.machineCols[mi]; break; }
        if (!mc) continue;
        for (var rr = 0; rr < lay.headerIdx; rr++) {
          var grow = g[rr] || [];
          if (String(grow[0] == null ? "" : grow[0]).replace(/\s+/g, "").indexOf("거래처") < 0) continue;
          var eqv = standardGridValid(grow[mc.col]);
          if (eqv) return eqv;
        }
      }
      return "";
    };
    /* Active machine → official 설비명 (71–90호기). A custom
       std_patch.fields.equipment saved by the user always wins; the
       auto-filled patch of a new custom item (auto: true) does not. */
    var activeMachine = resolveActiveMachine(item, machine);
    var stdPatch = lsGetJSON("std_patch:" + item.id);
    var customEquip = !!(stdPatch && stdPatch.auto !== true && stdPatch.fields &&
      Object.prototype.hasOwnProperty.call(stdPatch.fields, "equipment") &&
      String(stdPatch.fields.equipment == null ? "" : stdPatch.fields.equipment).trim() !== "");
    var useDynamicEquip = !!(activeMachine && !customEquip && isInjectionEquipContext(item, out));
    var equip = useDynamicEquip ? "" : findEquipment(chosen);
    if (!equip && !useDynamicEquip) {
      for (var ei = 0; ei < dataMachines.length && !equip; ei++) {
        var alt = findEquipment(dataMachines[ei]);
        if (alt) { equip = alt; chosen = dataMachines[ei]; }
      }
    }
    if (useDynamicEquip) {
      out.equipment = machineEquipDisplay(activeMachine);
    } else if (equip) {
      if (chosen && String(equip).indexOf(String(chosen) + "호기") < 0) equip += " (" + chosen + "호기)";
      derived.equipment = equip;
    }
    Object.keys(derived).forEach(function (key) {
      var cur = out[key];
      if (cur == null || String(cur).trim() === "") out[key] = derived[key];
    });
    return out;
  }

  /* sw v15 (#12077/#12851) — real 금형 사진 from the user's own Drive Excel
     workbook (data/mold_images.js, 172 items / 60 distinct photos). Only
     items whose workbook really has a mold photo are in the map; every
     other item stays cleanly empty (#9294). A user-uploaded
     std_patch:<id>.moldPhotoData always wins over this fallback. */
  function driveMoldPhotoFor(item) {
    try {
      var bag = window.__SHINSUNG_MOLD_IMAGES__;
      if (!bag || !bag.items || !bag.photos) return "";
      var id = item && item.id != null ? String(item.id) : "";
      var hash = bag.items[id];
      return hash && bag.photos[hash] ? bag.photos[hash] : "";
    } catch (e) { return ""; }
  }

  function standardContext(id, machine) {
    var full = getItemFull(id);
    var item = full ? full.item : ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var std = getStandard(item.id);
    var compact = (item.code + " " + item.sheet).toUpperCase().replace(/[^A-Z0-9]/g, "");
    var is2520431 = compact.indexOf("2520431") >= 0;
    var itemImage = item.images[0] ? itemImageUrl(item.images[0]) : "";
    /* Whenever no 제품사진 was uploaded in the Data Center, use the
       item's own bundled Excel photo for the 제품 사진 cell. */
    var productPhotoUrl = std.productPhotoData || itemImage;
    var moldPhotoUrl = std.moldPhotoData || driveMoldPhotoFor(item);
    var fields = standardPrefillFields(item, std.fields, full, machine);
    return { item: item, std: std, fields: fields, is2520431: is2520431, sheetHtml: buildStandardSheet(item, fields, moldPhotoUrl, productPhotoUrl) };
  }

  /* ═══════════════════════════════════════════════════════════════
     A4 ZOOM CONTROLS — full-screen overlay only (− · 100% · + ·
     맞춤 · two-finger pinch · Ctrl+wheel · 인쇄 print). The inline
     성형 작업표준서 preview stays a clean 100% A4 sheet: tapping it
     (or 크게 보기) opens the overlay where zoom + print live.
     ═══════════════════════════════════════════════════════════════ */
  var A4_ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  var A4_ZOOM_MIN = 0.5;
  var A4_ZOOM_MAX = 3;
  function stdZoomClamp(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) n = 1;
    return Math.max(A4_ZOOM_MIN, Math.min(A4_ZOOM_MAX, Math.round(n * 100) / 100));
  }
  function zoomLabelHtml(key) {
    var ko = K(key), sub = L(key);
    return '<span class="a4-zko">' + esc(ko) + '</span>' +
      (sub && sub !== ko ? '<span class="a4-zsub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>' : '');
  }
  /* #12048 — slim single-line zoom bar: − | 100% | + | 맞춤 (short labels,
     never wraps on a 390px phone). P2 overlay appends a compact
     "2026년 12월 · 81호기" badge; the P1 overlay never shows month/machine. */
  function stdZoomToolbarHtml(scope, opts) {
    opts = opts || {};
    var badge = opts.badgeHtml || "";
    return '<div class="a4-toolbar ' + scope + ' no-print" role="group" aria-label="A4" data-a4-toolbar="' + scope + '">' +
      '<button type="button" class="a4-zbtn a4-zbtn-ico" data-a4-zoom="out" data-a4-scope="' + scope + '" aria-label="' + attr(biText("std.zoomOut")) + '" title="' + attr(biText("std.zoomOut")) + '"><span class="a4-zico" aria-hidden="true">−</span></button>' +
      '<button type="button" class="a4-zbtn a4-zbtn-pct" data-a4-zoom="reset" data-a4-scope="' + scope + '" aria-label="' + attr(biText("std.zoomReset")) + '" title="' + attr(biText("std.zoomReset")) + '"><span class="a4-zpct" data-a4-pct="' + scope + '">100%</span></button>' +
      '<button type="button" class="a4-zbtn a4-zbtn-ico" data-a4-zoom="in" data-a4-scope="' + scope + '" aria-label="' + attr(biText("std.zoomIn")) + '" title="' + attr(biText("std.zoomIn")) + '"><span class="a4-zico" aria-hidden="true">+</span></button>' +
      '<button type="button" class="a4-zbtn a4-zbtn-fit" data-a4-zoom="fit" data-a4-scope="' + scope + '" aria-label="' + attr(biText("std.zoomFit")) + '" title="' + attr(biText("std.zoomFit")) + '"><span class="a4-zlab">' + bi("std.zoomFit") + '</span></button>' +
      badge +
    '</div>';
  }
  /* Canonical A4 landscape canvas: the sheet is ALWAYS laid out at a fixed
     1122×794 px (exact 297:210) and only uniformly scaled with CSS
     transform: scale(...) inside a stage box — so not a single row or cell
     can ever stretch on any phone, tablet, portrait or landscape. */
  var A4_CANVAS_W = 1122;
  var A4_CANVAS_H = 794;
  var A4_PAIR_GAP = 24; /* dark gap between Page 1 and Page 2 in the overlay */
  /* v11 (#12500) — breathing gutter (top/bottom) inside the overlay fit so the
     fitted A4 sheet never touches Row 1 or the bottom Row 2 thumb toolbar. */
  var A4_OVERLAY_GUTTER_Y = 8;
  function stdSheetWrapHtml(innerHtml, scope) {
    return '<div class="a4-stage" id="a4-stage-' + scope + '">' +
      '<div class="a4-sheet-fit std-container" id="a4-sheet-' + scope + '">' + innerHtml + '</div></div>';
  }
  function stdPreviewInnerHtml(ctx, st) {
    return (st.showOriginal && ctx.is2520431)
      ? '<img class="orig-img" src="' + attr(standardOriginalUrl()) + '" alt="' + attr(biText("std.origAlt")) + '">'
      : ctx.sheetHtml;
  }
  /* #12021 — Page 1 and Page 2 are NEVER stacked: the 성형조건표 overlay is
     strictly ONE 1122×794 A4 sheet (성형조건표 only). The 체크시트 opens in
     its own view / its own overlay (openChkZoom). */
  function stdOverlayPairHtml(ctx, st, check) {
    return stdSheetWrapHtml(stdPreviewInnerHtml(ctx, st), "overlay");
  }
  /* #12048 — compact "YYYY년 M월 · N호기" badge for the 체크시트 (P2) overlay. */
  function chkOverlayBadgeHtml(id, machine) {
    var ym = getCheckYM(id);
    var m = getCheckMachine(id, machine || 0);
    return '<span class="a4-ym-badge" id="chk-ym-badge">' + esc(ym.y + "년 " + ym.m + "월 · " + m + "호기") + '</span>';
  }
  function applyStdZoom(scope) {
    if (scope !== "overlay") scope = "inline";
    var zoom = stdZoomClamp(state.stdZoom[scope] || 1);
    state.stdZoom[scope] = zoom;
    var scrollEl = $(scope === "overlay" ? "#a4-scroll-overlay" : "#print-sheet-slot");
    var fitEl = $("#a4-sheet-" + scope);
    var stageEl = $("#a4-stage-" + scope);
    if (!scrollEl || !fitEl || !stageEl) return;
    /* sw v16 — scale the base sheet + its custom tables together (no-op when
       the sheet has no custom table). */
    try { applyCtblFit(scrollEl); } catch (eCt) {}
    var vw = Number(scrollEl.clientWidth) || 0;
    var vh = Number(scrollEl.clientHeight) || 0;
    var fitS = 0;
    if (scope === "overlay") {
      /* 맞춤 / 100%: fit the whole 1122×794 A4 inside the free screen area. */
      var byW = vw > 0 ? vw / A4_CANVAS_W : 0;
      var byH = vh > 0 ? Math.max(0, vh - A4_OVERLAY_GUTTER_Y * 2) / A4_CANVAS_H : 0;
      if (byW > 0 && byH > 0) fitS = Math.min(byW, byH);
      else fitS = byW || byH || 1;
    } else {
      /* Inline preview is always a 100% width A4 fit. */
      fitS = vw > 0 ? vw / A4_CANVAS_W : 1;
    }
    var s = fitS * zoom;
    var pages = Number(fitEl.getAttribute && fitEl.getAttribute("data-pages")) || 1;
    var canvasH = A4_CANVAS_H * pages + (pages > 1 ? A4_PAIR_GAP * (pages - 1) : 0);
    fitEl.style.transform = "scale(" + s.toFixed(5) + ")";
    stageEl.style.width = (A4_CANVAS_W * s).toFixed(2) + "px";
    stageEl.style.height = (canvasH * s).toFixed(2) + "px";
    if (scrollEl.classList && scrollEl.classList.toggle) scrollEl.classList.toggle("is-zoomed", zoom > 1.001);
    $$('[data-a4-pct="' + scope + '"]').forEach(function (el) { el.textContent = Math.round(zoom * 100) + "%"; });
  }
  function setStdZoom(scope, value) {
    if (scope !== "overlay") scope = "inline";
    state.stdZoom[scope] = stdZoomClamp(value);
    applyStdZoom(scope);
  }
  function stepStdZoom(scope, dir) {
    if (scope !== "overlay") scope = "inline";
    var cur = stdZoomClamp(state.stdZoom[scope] || 1);
    if (dir === "in") {
      for (var i = 0; i < A4_ZOOM_LEVELS.length; i++) {
        if (A4_ZOOM_LEVELS[i] > cur + 0.001) return setStdZoom(scope, A4_ZOOM_LEVELS[i]);
      }
      return setStdZoom(scope, A4_ZOOM_MAX);
    }
    if (dir === "out") {
      for (var j = A4_ZOOM_LEVELS.length - 1; j >= 0; j--) {
        if (A4_ZOOM_LEVELS[j] < cur - 0.001) return setStdZoom(scope, A4_ZOOM_LEVELS[j]);
      }
      return setStdZoom(scope, A4_ZOOM_MIN);
    }
    return setStdZoom(scope, 1);
  }
  function handleA4ZoomAction(scope, action) {
    if (action === "in" || action === "out") stepStdZoom(scope, action);
    else stepStdZoom(scope, "reset");
  }
  function touchDistance(touches) {
    var a = touches[0], b = touches[1];
    var dx = (Number(a && a.clientX) || 0) - (Number(b && b.clientX) || 0);
    var dy = (Number(a && a.clientY) || 0) - (Number(b && b.clientY) || 0);
    return Math.sqrt(dx * dx + dy * dy);
  }
  function bindA4Zoom(scope) {
    if (scope !== "overlay") scope = "inline";
    var scrollEl = $("#a4-scroll-" + scope);
    if (!scrollEl || scrollEl._a4ZoomBound) return;
    scrollEl._a4ZoomBound = true;
    var pinch = null;
    scrollEl.addEventListener("touchstart", function (e) {
      if (e.touches && e.touches.length === 2) {
        pinch = { dist: touchDistance(e.touches), scale: stdZoomClamp(state.stdZoom[scope] || 1) };
      } else {
        pinch = null;
      }
    }, { passive: false });
    scrollEl.addEventListener("touchmove", function (e) {
      if (e.touches && e.touches.length === 2 && pinch) {
        if (e.preventDefault) e.preventDefault();
        var d = touchDistance(e.touches);
        if (pinch.dist > 0 && d > 0) setStdZoom(scope, pinch.scale * (d / pinch.dist));
      }
    }, { passive: false });
    scrollEl.addEventListener("touchend", function (e) {
      if (!e.touches || e.touches.length < 2) pinch = null;
    }, { passive: false });
    scrollEl.addEventListener("touchcancel", function () { pinch = null; }, { passive: false });
    scrollEl.addEventListener("wheel", function (e) {
      if (!e.ctrlKey) return;
      if (e.preventDefault) e.preventDefault();
      var factor = e.deltaY < 0 ? 1.1 : 0.9;
      setStdZoom(scope, (state.stdZoom[scope] || 1) * factor);
    }, { passive: false });
  }
  function bindStdZoomButtons() {
    $$("[data-a4-zoom]").forEach(function (btn) {
      if (btn._a4BtnBound) return;
      btn._a4BtnBound = true;
      btn.addEventListener("click", function (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        handleA4ZoomAction(btn.getAttribute("data-a4-scope") || "inline", btn.getAttribute("data-a4-zoom") || "reset");
      });
    });
  }

  /* Split printing (user #8979): 조건표 인쇄 (Page 1 only) and 체크시트 인쇄
     (Page 2 only) print as separate 1-page A4 landscape sheets. A root class
     hides the other page inside @media print; it is cleared on afterprint
     (with a fallback timer for WebViews that never fire it). */
  function currentPrintCode() {
    var id = null;
    if ((state.view === "standard" || state.view === "previewBoth") && state.standard && state.standard.id != null) id = state.standard.id;
    else if (state.view === "checkSheet" && state.checkSheet && state.checkSheet.id != null) id = state.checkSheet.id;
    else if (state.view === "detail" && state.detail && state.detail.id != null) id = state.detail.id;
    var it = id != null ? ITEM_BY_ID.get(Number(id)) : null;
    return it ? it.code : "";
  }
  function printSplitSheet(which) {
    /* #11967 — pull the latest Firebase data (max ~1.5s, best effort) and
       redraw the open sheet BEFORE the print dialog so the printed
       작업표준서 / 체크시트 always carries the newest edited temperatures. */
    pullBeforePrint(function () {
      var root = document.documentElement;
      var cls = which === "p1" ? "print-only-p1" : "print-only-p2";
      try { root.classList.remove("print-only-p1", "print-only-p2"); root.classList.add(cls); } catch (e) {}
      var done = false;
      var clear = function () {
        if (done) return;
        done = true;
        try { root.classList.remove("print-only-p1", "print-only-p2"); } catch (e) {}
        try { window.removeEventListener("afterprint", clear); } catch (e) {}
      };
      try { window.addEventListener("afterprint", clear); } catch (e) {}
      recordAccessLog(which === "p1" ? "print_p1" : "print_p2", { code: currentPrintCode(), which: which });
      try { window.print(); } catch (e) {}
      setTimeout(clear, 2000);
    });
  }
  function printSplitBtnHtml(btnClass, which) {
    var key = which === "p1" ? "std.printP1" : "std.printP2";
    return '<button type="button" class="' + btnClass + '" data-action="std-print-' + which + '" aria-label="' + attr(biText(key)) + '" title="' + attr(K(key)) + '"><span class="printer-tile">' + PRINTER_ICON_SVG + '</span><span class="txt">' + bi(key) + '</span></button>';
  }

  function renderStandard() {
    var app = $("#app");
    var st = state.standard;
    var ctx = standardContext(st.id, st.machine || 0);
    if (!ctx) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="home">← ' + bi("detail.backNew") + '</button><div class="message-card" style="margin-top:12px">' + bi("detail.notFound") + '</div></main>';
      return;
    }
    var preview = stdSheetWrapHtml(stdPreviewInnerHtml(ctx, st), "inline");
    /* #12021/#12036/#12060 — 성형 작업표준서 shows ONLY Page 1 (성형조건표):
       no stacked 체크시트 underneath, no print hint line, and only the
       조건표 인쇄 button (+ 크게 보기). The 체크시트 has its own view with its
       own 체크시트 인쇄 button. */
    app.innerHTML = '<main class="page">' +
      '<div class="std-page-top"><button type="button" class="btn-back" data-action="std-back">← ' + bi(st.fromEditor ? "ed.back" : (st.fromNew ? "dc.back" : "std.backDetail")) + '</button><span class="spacer"></span>' + langPillHtml(true) + '</div>' +
      '<section class="std-card">' +
        '<div class="std-head"><div class="std-icon-tile">' + DOC_ICON_SVG + '</div><div class="std-head-main"><h2>' + bi("std.title") + '</h2>' +
          '<p>' + esc(ctx.item.code) + (clean(ctx.item.name) ? '<span class="nm"> · ' + esc(clean(ctx.item.name)) + '</span>' : '') + '</p></div></div>' +
        '<div class="std-actions no-print">' +
          refreshBtnHtml() +
          ctblPillHtml("p1", st.id) +
          sheetEditToggleHtml("p1") +
          (ctx.is2520431 ? '<button type="button" class="btn btn-ghost" id="std-orig-btn" data-action="std-toggle-original" aria-label="' + attr(biText(st.showOriginal ? "std.showFormAria" : "std.originalPhotoAria")) + '">' + esc(biText(st.showOriginal ? "std.showForm" : "std.originalPhoto")) + '</button>' : '') +
          '<button type="button" class="btn btn-ghost" data-action="std-zoom" aria-label="' + attr(biText("std.zoomAria")) + '">' + bi("std.zoomView") + '</button>' +
          printSplitBtnHtml("std-print-btn std-print-btn-p1", "p1") +
        '</div>' +
        '<div class="print-sheet" id="print-sheet" role="button" tabindex="0" aria-label="' + attr(biText("std.previewAria")) + '"><div id="print-sheet-slot" class="a4-scroll">' + preview + '</div></div>' +
        '<p class="std-note no-print">' + bi("std.note") + '</p>' +
      '</section></main>';

    var sheetEl = $("#print-sheet");
    sheetEl.addEventListener("click", function (e) {
      /* Owner 편집 모드 ON — tapping a tagged cell opens its cell editor;
         otherwise the sheet tap opens the zoom overlay exactly as before. */
      if (sheetEditTagOn()) {
        var c = (e && e.target && e.target.closest) ? e.target.closest("[data-cell-key]") : null;
        if (c) { openSheetCellEditor("p1", c.getAttribute("data-cell-key")); return; }
        return;
      }
      openStdZoom();
    });
    sheetEl.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openStdZoom(); } });
    /* Inline preview is a fixed 100% A4 fit (no zoom toolbar, no inline
       pinch) — zoom + print live in the full-screen overlay. */
    state.stdZoom.inline = 1;
    applyStdZoom("inline");
  }

  /* 2026-12-26 #12638 (IMG_8203, sw v13) — Data Center editor 시트 미리보기
     from the 기본 · 사진 tab: BOTH sheets together — 성형조건표 (Page 1) on top,
     체크시트 (Page 2) beneath. Each card keeps its own zoom (Page 1 overlay /
     Page 2 overlay) and its own split print button (조건표 인쇄 / 체크시트 인쇄).
     Touched ONLY by the editor preview; worker Detail stays single-page (#12021). */
  function renderPreviewBoth() {
    var app = $("#app");
    var st = state.standard || {};
    var ctx = standardContext(st.id, st.machine || 0);
    var chk = checkContext(st.id);
    if (!ctx && !chk) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="std-back">← ' + bi("ed.back") + '</button><div class="message-card" style="margin-top:12px">' + bi("detail.notFound") + '</div></main>';
      return;
    }
    var preview = ctx ? stdSheetWrapHtml(stdPreviewInnerHtml(ctx, st), "inline") : '';
    var scale = Number(state.chkZoom) || 1;
    var p1Card = ctx ? '<section class="std-card" id="preview-p1-card">' +
        '<div class="std-head"><div class="std-icon-tile">' + DOC_ICON_SVG + '</div><div class="std-head-main"><h2>' + bi("std.title") + '</h2>' +
          '<p>' + esc(ctx.item.code) + (clean(ctx.item.name) ? '<span class="nm"> · ' + esc(clean(ctx.item.name)) + '</span>' : '') + '</p></div></div>' +
        '<div class="std-actions no-print">' +
          refreshBtnHtml() +
          '<button type="button" class="btn btn-ghost" data-action="std-zoom" aria-label="' + attr(biText("std.zoomAria")) + '">' + bi("std.zoomView") + '</button>' +
          printSplitBtnHtml("std-print-btn std-print-btn-p1", "p1") +
        '</div>' +
        '<div class="print-sheet" id="print-sheet" role="button" tabindex="0" aria-label="' + attr(biText("std.previewAria")) + '"><div id="print-sheet-slot" class="a4-scroll">' + preview + '</div></div>' +
        '<p class="std-note no-print">' + bi("std.note") + '</p>' +
      '</section>' : '';
    var p2Card = chk ? '<section class="std-card std-page2" id="preview-p2-card">' +
        '<div class="std-head"><div class="std-icon-tile">' + DOC_ICON_SVG + '</div><div class="std-head-main"><h2>' + bi("cs.title") + '</h2>' +
          '<p>' + esc(chk.item.code) + (clean(chk.item.name) ? '<span class="nm"> · ' + esc(clean(chk.item.name)) + '</span>' : '') + '</p></div></div>' +
        '<div class="std-actions no-print">' +
          refreshBtnHtml() +
          '<button type="button" class="btn btn-ghost" data-action="chk-zoom-view" aria-label="' + attr(biText("std.zoomAria")) + '">' + bi("std.zoomView") + '</button>' +
          printSplitBtnHtml("std-print-btn std-print-btn-p2", "p2") +
        '</div>' +
        '<div class="print-sheet chk-print std-page2-sheet" id="preview-p2-sheet" role="button" tabindex="0" aria-label="' + attr(biText("cs.title") + " — " + biText("std.zoomAria")) + '"><div class="chk-scroll" id="chk-scroll">' +
          '<div class="chk-stage" id="chk-stage"><div class="chk-sheet" id="chk-sheet" style="--chk-zoom:' + scale + '">' + chk.html + '</div></div>' +
        '</div></div>' +
        '<p class="std-note no-print">' + bi("std.note") + '</p>' +
      '</section>' : '';
    app.innerHTML = '<main class="page">' +
      '<div class="std-page-top"><button type="button" class="btn-back" data-action="std-back">← ' + bi("ed.back") + '</button><span class="spacer"></span>' + langPillHtml(true) + '</div>' +
      p1Card + p2Card +
      '</main>';
    if (ctx) {
      var sheetEl = $("#print-sheet");
      if (sheetEl && sheetEl.addEventListener) {
        sheetEl.addEventListener("click", function () { openStdZoom(); });
        sheetEl.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openStdZoom(); } });
      }
      state.stdZoom.inline = 1;
      applyStdZoom("inline");
    }
    if (chk) {
      fitCheckSheets();
      var p2El = $("#preview-p2-sheet");
      if (p2El && p2El.addEventListener) {
        p2El.addEventListener("click", function () { openChkZoom(); });
        p2El.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openChkZoom(); } });
      }
    }
  }

  /* Owner 편집 모드 — in the zoom overlay a tap on a tagged cell opens the
     cell editor (edit OFF → the overlay behaves exactly as before). */
  function bindSheetEditOverlayTap(sheet) {
    var sc = $("#a4-scroll-overlay");
    if (!sc || !sc.addEventListener) return;
    sc.addEventListener("click", function (e) {
      if (!sheetEditTagOn()) return;
      var c = (e && e.target && e.target.closest) ? e.target.closest("[data-cell-key]") : null;
      if (!c) return;
      if (e.stopPropagation) e.stopPropagation();
      openSheetCellEditor(sheet, c.getAttribute("data-cell-key"));
    });
  }
  function openStdZoom() {
    var st = state.standard;
    var ctx = standardContext(st.id, st.machine || 0);
    if (!ctx) return;
    var inner = stdPreviewInnerHtml(ctx, st);
    var z = $("#zoom-root");
    state.stdZoom.overlay = 1;
    /* #12048 — 2 slim rows: (1) code | 🔄 | 조건표 인쇄 | ✕  (2) − 100% + 맞춤.
       #12021 — ONLY Page 1 (성형조건표 is never stacked with 체크시트). */
    /* v11 (#12500) — Row 1 (fixed code | 🔄 | 인쇄 | ✕) airy below the
       Dynamic Island; the sheet scroll area takes the middle; Row 2
       (− 100% + 맞춤) is the LAST child → bottom thumb-zone toolbar. */
    z.innerHTML = '<div class="zoom-backdrop no-print" id="std-zoom" data-zoom-kind="p1">' +
      '<div class="zoom-top zoom-top-slim"><span class="mono bold zoom-code">' + esc(ctx.item.code) + '</span>' +
        '<div class="zoom-top-actions">' +
          refreshBtnHtml() +
          printSplitBtnHtml("zoom-print-btn no-print zoom-print-btn-p1", "p1") +
          '<button type="button" class="zoom-x" data-action="close-zoom" aria-label="' + attr(biText("detail.zoomCloseAria")) + '" title="' + attr(K("detail.zoomClose")) + '">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="zoom-body a4-body">' +
        '<div class="a4-scroll" id="a4-scroll-overlay">' + stdSheetWrapHtml(inner, "overlay") + '</div>' +
        stdZoomToolbarHtml("overlay") +
      '</div></div>';
    var bd = $("#std-zoom");
    bindZoomBackdropClose(bd);
    bindSheetEditOverlayTap("p1");
    bindStdZoomButtons();
    bindA4Zoom("overlay");
    applyStdZoom("overlay");
    setZoomLock(true);
    updateTopMask();
    /* WebViews sometimes report 0×0 on the first synchronous layout pass:
       re-measure on the next frame so 맞춤 always fits the real screen. */
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(function () { applyStdZoom("overlay"); });
    setTimeout(function () { if ($("#a4-scroll-overlay")) applyStdZoom("overlay"); }, 60);
  }

  /* #12021/#12048 — 체크시트 (P2) full-screen overlay: strictly Page 2 only,
     same slim 2-row header (code | 🔄 | 체크시트 인쇄 | ✕  /  − 100% + 맞춤 ·
     "2026년 12월 · 81호기" badge). */
  function openChkZoom() {
    var id = ((state.view === "checkSheet" || state.view === "previewBoth") && state.checkSheet && state.checkSheet.id != null) ? state.checkSheet.id : null;
    if (id == null) return;
    var ctx = checkContext(id);
    if (!ctx) return;
    var m = getCheckMachine(id, 0);
    var z = $("#zoom-root");
    state.stdZoom.overlay = 1;
    z.innerHTML = '<div class="zoom-backdrop no-print" id="std-zoom" data-zoom-kind="p2">' +
      '<div class="zoom-top zoom-top-slim"><span class="mono bold zoom-code">' + esc(ctx.item.code) + '</span>' +
        '<div class="zoom-top-actions">' +
          refreshBtnHtml() +
          '<button type="button" class="zoom-print-btn no-print zoom-print-btn-p2" data-action="std-print" aria-label="' + attr(biText("std.printP2")) + '" title="' + attr(K("std.printP2")) + '"><span class="printer-tile">' + PRINTER_ICON_SVG + '</span><span class="txt">' + bi("std.printP2") + '</span></button>' +
          '<button type="button" class="zoom-x" data-action="close-zoom" aria-label="' + attr(biText("detail.zoomCloseAria")) + '" title="' + attr(K("detail.zoomClose")) + '">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="zoom-body a4-body">' +
        '<div class="a4-scroll" id="a4-scroll-overlay"><div class="a4-stage" id="a4-stage-overlay"><div class="a4-sheet-fit std-container" id="a4-sheet-overlay" data-pages="1"><div class="chk-sheet" id="chk-sheet-overlay">' + ctx.html + '</div></div></div></div>' +
        stdZoomToolbarHtml("overlay", { badgeHtml: chkOverlayBadgeHtml(id, m) }) +
      '</div></div>';
    var bd = $("#std-zoom");
    bindZoomBackdropClose(bd);
    bindSheetEditOverlayTap("p2");
    /* re-render the overlay body if the year/month/machine selector changes
       while the P2 overlay is closed — here it is a static badge only */
    bindStdZoomButtons();
    bindA4Zoom("overlay");
    applyStdZoom("overlay");
    setZoomLock(true);
    updateTopMask();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(function () { applyStdZoom("overlay"); });
    setTimeout(function () { if ($("#a4-scroll-overlay")) applyStdZoom("overlay"); }, 60);
  }

  function updateStdPreview() {
    var st = state.standard;
    var ctx = standardContext(st.id, st.machine || 0);
    if (!ctx) return;
    var slot = $("#print-sheet-slot");
    if (slot) {
      slot.innerHTML = stdSheetWrapHtml(stdPreviewInnerHtml(ctx, st), "inline");
      state.stdZoom.inline = 1;
      applyStdZoom("inline");
    }
    var btn = $("#std-orig-btn");
    if (btn) {
      btn.textContent = biText(st.showOriginal ? "std.showForm" : "std.originalPhoto");
      btn.setAttribute("aria-label", biText(st.showOriginal ? "std.showFormAria" : "std.originalPhotoAria"));
    }
  }

  /* ═══════════════════════════════════════════════════════════════
     LIVE SYNC — Firebase Realtime Database bridge (data/sync.js)
     ═══════════════════════════════════════════════════════════════ */
  var SYNC_UI = { state: "connecting", lastSyncAt: 0, error: "", toastAt: 0 };

  function syncStateEmoji(state) {
    if (state === "live") return "🟢";
    if (state === "offline") return "⚪";
    return "🔄";
  }
  function syncStateKey(state) {
    if (state === "live") return "sync.live";
    if (state === "offline") return "sync.offline";
    if (state === "syncing") return "sync.syncing";
    return "sync.connecting";
  }
  function syncBadgeHtml(state) {
    return '<span class="sync-badge-ico" aria-hidden="true">' + syncStateEmoji(state) + '</span>' + bi(syncStateKey(state));
  }
  function syncTimeText(ms) {
    if (!ms) return "";
    var d = new Date(ms);
    var p = function (n) { return String(n).padStart(2, "0"); };
    return p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  function syncLastHtml() {
    return SYNC_UI.lastSyncAt ? bi("sync.last", { t: syncTimeText(SYNC_UI.lastSyncAt) }) : "";
  }
  function updateSyncIndicator() {
    try {
      if (!$("#dc-sync-card")) return;
      var dot = $("#sync-dot");
      if (dot) dot.setAttribute("data-state", SYNC_UI.state);
      var badge = $("#sync-badge");
      if (badge) { badge.setAttribute("data-state", SYNC_UI.state); badge.innerHTML = syncBadgeHtml(SYNC_UI.state); }
      var last = $("#sync-last");
      if (last) { last.innerHTML = syncLastHtml(); last.hidden = !SYNC_UI.lastSyncAt; }
    } catch (e) {}
  }
  function onSyncStatus(info) {
    if (!info) return;
    SYNC_UI.state = info.status || "connecting";
    if (info.lastSyncAt) SYNC_UI.lastSyncAt = info.lastSyncAt;
    SYNC_UI.error = info.error || "";
    updateSyncIndicator();
  }
  function isEditingView() {
    return state.view === "editItem" || state.view === "editStandard" || state.view === "editCheck" || state.view === "newCustom";
  }
  function isTypingNow() {
    try {
      var ae = document.activeElement;
      if (!ae) return false;
      var tag = String(ae.tagName || "").toUpperCase();
      /* #11967 — a focused <select> on a read-only view (e.g. the 체크시트
         year/month/호기 dropdown) must not block live sync; only editors
         keep their <select> untouched. */
      if (tag === "INPUT" || tag === "TEXTAREA" || ae.isContentEditable === true) return true;
      return isEditingView() && tag === "SELECT";
    } catch (e) { return false; }
  }
  function onSyncRemoteChange() {
    reloadData();
    try {
      if (!isEditingView() && !isTypingNow() && !dcHasUnsavedFormEdits()) {
        if (state.view === "detail" && state.detail.id != null && !ITEM_BY_ID.get(state.detail.id)) {
          state.view = "home"; state.detail.id = null;
        }
        var y = window.pageYOffset || 0;
        var zkind = ($("#std-zoom") && (state.view === "standard" || state.view === "checkSheet")) ? state.view : "";
        var zval = state.stdZoom.overlay;
        render();
        if (zkind === "standard") { state.stdZoom.overlay = zval || 1; try { openStdZoom(); } catch (e4) {} }
        else if (zkind === "checkSheet") { state.stdZoom.overlay = zval || 1; try { openChkZoom(); } catch (e4) {} }
        try { if (window.scrollTo) window.scrollTo(0, y); } catch (e2) {}
      }
    } catch (e3) {}
    var now = introNow();
    if (now - SYNC_UI.toastAt > 1500) {
      SYNC_UI.toastAt = now;
      toast(biText("sync.updated"));
    }
    updateSyncIndicator();
  }
  function initCloudSync() {
    var api = window.__AAITTEM_SYNC__;
    if (!api || typeof api.start !== "function") return;
    api.start({ prefixes: BACKUP_PREFIXES.slice(), onStatus: onSyncStatus, onRemoteChange: onSyncRemoteChange });
  }
  function manualCloudSync() {
    var api = window.__AAITTEM_SYNC__;
    if (!api || typeof api.manualSync !== "function") { toast(biText("sync.fail")); return; }
    toast(biText("sync.syncing"));
    api.manualSync(function (ok) { toast(biText(ok ? "sync.done" : "sync.fail")); });
  }
  function syncTombstoneAll(cb) {
    var api = window.__AAITTEM_SYNC__;
    if (!api || typeof api.tombstoneAll !== "function") { if (cb) cb(false); return; }
    api.tombstoneAll(cb);
  }

  /* ═══════════════════════════════════════════════════════════════
     #11967 / #11980 / #11992 — 🔄 REFRESH (icon-only, PIN-free) +
     live-before-print best-effort sync
     ═══════════════════════════════════════════════════════════════ */
  /* Thin circular refresh arrow — the ONLY thing inside the refresh button
     (user #11992: no visible text label on any page; aria-label/title carry
     the translated name for accessibility and desktop hover). */
  var REFRESH_ICON_SVG = '<svg class="rf-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
  var RF_UI = { busy: false, lastAt: 0, lastPrintPullAt: 0 };
  function refreshBtnHtml(extraClass) {
    var cls = "rf-btn no-print" + (extraClass ? " " + extraClass : "");
    var lab = biText("sync.refreshAria");
    return '<button type="button" class="' + cls + '" data-action="refresh-now" aria-label="' + attr(lab) + '" title="' + attr(lab) + '"' + (RF_UI.busy ? ' aria-busy="true"' : '') + '>' + REFRESH_ICON_SVG + '</button>';
  }
  function setRefreshBusy(on) {
    RF_UI.busy = !!on;
    try {
      $$(".rf-btn").forEach(function (b) {
        if (on) b.classList.add("is-spinning"); else b.classList.remove("is-spinning");
        b.setAttribute("aria-busy", on ? "true" : "false");
      });
    } catch (e) {}
  }
  function softSwUpdate() {
    try {
      if (typeof navigator !== "undefined" && navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === "function") {
        navigator.serviceWorker.getRegistration().then(function (reg) {
          if (reg && typeof reg.update === "function") {
            try { var p = reg.update(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
          }
        }).catch(function () {});
      }
    } catch (e) {}
  }
  /* Unsaved typing that a full re-render would wipe: editor views keep their
     draft in state (DOM inputs are live), Data Center owner forms (pin boxes,
     device name, 화면 문구 inputs) live in the DOM only. */
  function dcHasUnsavedFormEdits() {
    try {
      if (state.view !== "dataCenter") return false;
      var dirty = false;
      $$(".lbl-input[data-label-key]").forEach(function (inp) {
        var k = inp.getAttribute("data-label-key");
        var ov = labelOverride(k);
        var saved = ov != null ? String(ov).trim() : "";
        var cur = String(inp.value == null ? "" : inp.value).trim();
        if (cur !== saved) dirty = true;
      });
      if (dirty) return true;
      var dn = $("#owner-device-name");
      if (dn && String(dn.value || "").trim() !== String(getDeviceName() || "").trim()) return true;
      var pins = ["#owner-app-id", "#owner-app-pass", "#owner-app-pass2", "#owner-master-pin", "#owner-master-pin2"];
      for (var i = 0; i < pins.length; i++) { var el = $(pins[i]); if (el && el.value) return true; }
    } catch (e) {}
    return false;
  }
  function hasUnsavedInputs() {
    return isEditingView() || isTypingNow() || dcHasUnsavedFormEdits();
  }
  /* Re-draw the open 성형조건표 / 체크시트 DOM from freshly reloaded data
     (inline + zoom overlay) without leaving the current view. */
  function refreshSheetDom() {
    if (state.view === "standard") {
      var st = state.standard;
      if (!st || st.id == null) return;
      var ctx = standardContext(st.id, st.machine || 0);
      if (!ctx) return;
      var slot = $("#print-sheet-slot");
      if (slot) {
        slot.innerHTML = stdSheetWrapHtml(stdPreviewInnerHtml(ctx, st), "inline");
        state.stdZoom.inline = 1;
        applyStdZoom("inline");
      }
      if ($("#std-zoom")) {
        var keepZoom = state.stdZoom.overlay || 1;
        openStdZoom();
        setStdZoom("overlay", keepZoom);
      }
    } else if (state.view === "checkSheet") {
      var st2 = state.checkSheet;
      if (!st2 || st2.id == null) return;
      var ctx2 = checkContext(st2.id);
      if (!ctx2) return;
      var sh = $("#chk-sheet");
      if (sh) { sh.innerHTML = ctx2.html; fitCheckSheets(); }
      var badge = $("#chk-ym-badge");
      if (badge) badge.textContent = chkOverlayBadgeHtml(st2.id, 0).replace(/<[^>]+>/g, "");
      if ($("#std-zoom")) {
        var keep2 = state.stdZoom.overlay || 1;
        openChkZoom();
        setStdZoom("overlay", keep2);
      }
    }
  }
  /* After a successful pull: reload in-memory data and redraw the current
     view; returns false (and leaves the screen untouched) when the user has
     unsaved typing / a draft open. */
  function rerenderAfterRefresh() {
    reloadData();
    if (hasUnsavedInputs()) return false;
    var y = 0;
    try { y = window.pageYOffset || 0; } catch (e) {}
    var zkind = ($("#std-zoom") && (state.view === "standard" || state.view === "checkSheet")) ? state.view : "";
    var zval = state.stdZoom.overlay;
    render();
    if (zkind === "standard") { state.stdZoom.overlay = zval || 1; try { openStdZoom(); } catch (e) {} }
    else if (zkind === "checkSheet") { state.stdZoom.overlay = zval || 1; try { openChkZoom(); } catch (e) {} }
    try { if (window.scrollTo) window.scrollTo(0, y); } catch (e2) {}
    return true;
  }
  function isOnlineNow() {
    try { return !(typeof navigator !== "undefined" && navigator.onLine === false); } catch (e) { return true; }
  }
  /* 🔄 Refresh (every page, no PIN): force a Firebase pull → apply → redraw
     current view; softly ask sw.js for an update; crisp toast. */
  function doRefreshNow() {
    softSwUpdate();
    if (RF_UI.busy) return;
    var api = window.__AAITTEM_SYNC__;
    var pull = (api && typeof api.pullNow === "function") ? api.pullNow : null;
    if (!pull || !isOnlineNow()) {
      try { reloadData(); if (!hasUnsavedInputs()) render(); } catch (e) {}
      toast(biText("sync.refreshOffline"));
      return;
    }
    setRefreshBusy(true);
    RF_UI.lastAt = Date.now();
    toast(biText("sync.refreshing"));
    var finished = false;
    var finish = function (ok) {
      if (finished) return; finished = true;
      setRefreshBusy(false);
      if (!ok) {
        try { reloadData(); if (!hasUnsavedInputs()) render(); } catch (e) {}
        toast(biText("sync.refreshOffline"));
        return;
      }
      if (api && typeof api.getStatus === "function") {
        try { var stt = api.getStatus(); if (stt && stt.lastSyncAt) SYNC_UI.lastSyncAt = stt.lastSyncAt; } catch (e) {}
      }
      var drawn = false;
      try { drawn = rerenderAfterRefresh(); } catch (e2) {}
      updateSyncIndicator();
      toast(biText(drawn ? "sync.refreshApplied" : "sync.refreshDraft"));
    };
    var timer = setTimeout(function () { finish(false); }, 12000);
    try {
      pull(10000, function (ok) { clearTimeout(timer); finish(!!ok); });
    } catch (e3) { clearTimeout(timer); finish(false); }
  }
  /* Best-effort pull right before window.print(): 1.5s cap so printing
     never hangs offline/slow; on success the sheet is redrawn with the
     latest saved temperatures before the print dialog opens. */
  function pullBeforePrint(cb) {
    var api = window.__AAITTEM_SYNC__;
    var pull = (api && typeof api.pullNow === "function") ? api.pullNow : null;
    var done = false;
    var fin = function () { if (done) return; done = true; try { cb(); } catch (e) {} };
    if (!pull || !isOnlineNow()) { fin(); return; }
    var hard = setTimeout(fin, 1800);
    try {
      pull(1500, function (ok) {
        clearTimeout(hard);
        if (ok) { try { reloadData(); refreshSheetDom(); } catch (e) {} }
        fin();
      });
    } catch (e) { clearTimeout(hard); fin(); }
  }

  /* ═══════════════════════════════════════════════════════════════
     DATA CENTER
     ═══════════════════════════════════════════════════════════════ */
  function dcFiltered() {
    var dc = state.dc;
    var q = dc.query.trim().toLowerCase();
    if (!q) return ITEMS.slice();
    var compact = q.replace(/[-\s]/g, "");
    var typoQ = typoKey(q);
    return ITEMS.filter(function (i) {
      var hay = [i.code, i.sheet, i.name, i.rubber, i.cv, i.car, i.client, i.source].join(" ").toLowerCase();
      return hay.indexOf(q) >= 0
        || normalizeCode(i.code).indexOf(compact) >= 0
        || normalizeCode(i.sheet).indexOf(compact) >= 0
        || (typoQ.length >= 4 && (typoKey(i.code).indexOf(typoQ) >= 0 || typoKey(i.sheet).indexOf(typoQ) >= 0));
    });
  }

  function renderDataCenter() {
    var app = $("#app");
    if (!authIsOwner()) {
      var acfg = authNormalize(AUTH.config);
      if (!acfg && AUTH.checking) { renderAuthLoading(); return; }
      if (!acfg || !acfg.masterHash) { renderAuthSetup(); return; }
      renderAuthGate(); return;
    }
    var dc = state.dc;
    var pane = dc.pane === "backup" ? "backup" : "items";
    var stats = getStats();
    var tabsHtml = '<nav class="dc-tabs" role="tablist" aria-label="' + attr(biText("dc.tabsAria")) + '">' +
      '<button type="button" class="dc-tab" role="tab" data-dc-pane="items" aria-selected="' + (pane === "items" ? "true" : "false") + '">' + bi("dc.tabItems") + '</button>' +
      '<button type="button" class="dc-tab dc-tab-new" role="tab" data-action="new-custom" aria-selected="false"><span class="dc-plus" aria-hidden="true">＋</span>' + bi("dc.tabNew") + '</button>' +
      '<button type="button" class="dc-tab" role="tab" data-dc-pane="backup" aria-selected="' + (pane === "backup" ? "true" : "false") + '">' + bi("dc.tabBackup") + '</button>' +
      '</nav>';
    var roleBadge = authIsOwner()
      ? '<span class="dc-role-badge owner">👑 ' + bi("auth.roleOwner") + '</span>'
      : '<span class="dc-role-badge editor">✎ ' + bi("auth.roleEditor") + '</span>';
    var lockBtn = '<button type="button" class="dc-lock-btn" data-action="dc-lock">🔒 ' + bi("auth.lock") + '</button>';
    var hero = '<header class="dc-hero">' +
        '<div class="dc-hero-top"><button type="button" class="btn-back dc-back" data-action="dc-back">← ' + bi("dc.back") + '</button><span class="spacer"></span>' + roleBadge + lockBtn + refreshBtnHtml() + langPillHtml(true) + '</div>' +
        '<h1>' + bi("dc.title") + '</h1>' +
        '<p class="dc-hero-sub">' + bi(pane === "backup" ? "dc.subBackup" : "dc.subItems") + '</p>' +
        '<div class="dc-stats-line"><span><b>' + stats.items + '</b>' + bi("dc.statItems") + '</span><span class="dot" aria-hidden="true">·</span><span><b>' + stats.standards + '</b>' + bi("dc.statStandards") + '</span><span class="dot" aria-hidden="true">·</span><span><b>' + stats.photos + '</b>' + bi("dc.statPhotos") + '</span></div>' +
      '</header>';
    var saved = dc.savedMsg ? '<p class="saved-msg dc-saved" role="status">' + esc(dc.savedMsg) + '</p>' : '';
    var body;
    if (pane === "items") {
      body = '<section class="dc-pane" id="dc-pane-items">' +
        '<div class="dc-search-row"><div class="dc-search-wrap">' +
          '<span class="dc-search-ico" aria-hidden="true">⌕</span>' +
          '<input id="dc-search" class="dc-search" type="search" placeholder="' + attr(biText("dc.searchPlaceholder")) + '" value="' + attr(dc.query) + '" autocomplete="off" aria-label="' + attr(biText("dc.searchAria")) + '">' +
          '<button type="button" class="dc-clear" id="dc-clear" aria-label="' + attr(biText("dc.clearAria")) + '"' + (dc.query ? "" : " hidden") + '>×</button>' +
        '</div></div>' +
        '<div class="dc-filter-row" role="group" aria-label="' + attr(biText("dc.tabsAria")) + '">' +
          '<button type="button" class="dc-chip" data-dc-tab="standard" aria-pressed="' + (dc.side === "check" ? "false" : "true") + '">' + bi("dc.filterAll") + '</button>' +
          '<button type="button" class="dc-chip" data-dc-tab="check" aria-pressed="' + (dc.side === "check" ? "true" : "false") + '">' + bi("dc.filterCheck") + '</button>' +
        '</div>' +
        '<div id="dc-list-area"></div>' +
      '</section>';
    } else {
      var logCardHtml = authIsOwner() ? renderOwnerLogCardHtml() : "";
      var ownerTailHtml = "";
      if (authIsOwner()) {
        ownerTailHtml = renderOwnerLabelsHtml() + renderOwnerCtblHtml() + renderOwnerSettingsHtml() +
          '<div class="dc-tool-card dc-tool-danger"><div class="dc-tool-main"><h3>' + bi("dc.resetAll") + '</h3><p>' + bi("dc.resetAllDesc") + '</p></div>' +
          '<button type="button" class="btn btn-danger dc-tool-btn" data-action="reset-all-edits">' + bi("dc.resetAll") + '</button></div>';
      }
      body = '<section class="dc-pane" id="dc-pane-backup">' +
        '<div class="dc-tool-card dc-sync-card" id="dc-sync-card"><div class="dc-tool-main"><h3 class="sync-title"><span class="sync-dot" id="sync-dot" data-state="' + attr(SYNC_UI.state) + '" aria-hidden="true"></span>' + bi("sync.title") + '</h3><p>' + bi("sync.desc") + '</p>' +
          '<p class="sync-status-line"><span class="sync-badge" id="sync-badge" data-state="' + attr(SYNC_UI.state) + '" role="status">' + syncBadgeHtml(SYNC_UI.state) + '</span><span class="sync-last" id="sync-last"' + (SYNC_UI.lastSyncAt ? '' : ' hidden') + '>' + syncLastHtml() + '</span></p></div>' +
          '<button type="button" class="btn btn-ghost dc-tool-btn" data-action="sync-now">🔄 ' + bi("sync.now") + '</button></div>' +
        '<div class="dc-tool-card dc-backup-save-card"><div class="dc-tool-main"><h3>' + bi("dc.export") + '</h3><p>' + bi("dc.exportDesc") + '</p></div>' +
          '<button type="button" class="btn btn-gold dc-tool-btn" data-action="export-backup">⬇ ' + bi("dc.export") + '</button></div>' +
        logCardHtml +
        '<div class="dc-tool-card dc-backup-load-card"><div class="dc-tool-main"><h3>' + bi("dc.import") + '</h3><p>' + bi("dc.importDesc") + '</p></div>' +
          '<button type="button" class="btn btn-ghost dc-tool-btn" data-action="import-backup">⬆ ' + bi("dc.import") + '</button></div>' +
        '<input type="file" id="import-file" accept="application/json,.json" hidden aria-label="' + attr(biText("dc.importFileAria")) + '">' +
        ownerTailHtml +
      '</section>';
    }
    var credit = '<footer class="credit-line dc-credit">Developed by <b class="credit-name">SHAKIL</b> <span class="credit-dot" aria-hidden="true">·</span> <span class="credit-org">신성산업㈜</span></footer>';
    app.innerHTML = '<main class="page dc-page">' + hero + tabsHtml + saved + body + credit + '</main>';

    var search = $("#dc-search");
    if (search && search.addEventListener) {
      search.addEventListener("input", function () {
        dc.query = search.value;
        dc.visible = 60;
        var clearBtn = $("#dc-clear");
        if (clearBtn) clearBtn.hidden = !dc.query;
        renderDcList();
      });
    }
    var importInput = $("#import-file");
    if (importInput && importInput.addEventListener) {
      importInput.addEventListener("change", function () {
        var file = importInput.files && importInput.files[0];
        if (file) handleImportFile(file);
        importInput.value = "";
      });
    }
    /* Owner label editor: live preview on every keystroke (#11583) */
    var lblEditor = $("#lbl-editor");
    if (lblEditor && lblEditor.addEventListener) {
      lblEditor.addEventListener("input", function (e) {
        var t = e && e.target;
        if (t && t.getAttribute && t.getAttribute("data-label-key")) {
          labelPreviewRefresh();
          labelRowSync(t);
        }
      });
      lblEditor.addEventListener("toggle", function (e) {
        var t = e && e.target;
        if (t && t.classList && t.classList.contains("lbl-fold")) {
          state.dc.labelFold = state.dc.labelFold || {};
          state.dc.labelFold[t.getAttribute("data-lbl-group")] = !!t.open;
        }
      }, true);
    }
    /* #11763 — Enter in the owner PIN / device-name boxes runs its own button */
    bindEnterKey($("#owner-app-id"), handleAppLoginChange);
    bindEnterKey($("#owner-app-pass"), handleAppLoginChange);
    bindEnterKey($("#owner-app-pass2"), handleAppLoginChange);
    bindEnterKey($("#owner-gemini-key"), handleGeminiKeySave);
    bindEnterKey($("#owner-master-pin"), function () { handlePinChange("master"); });
    bindEnterKey($("#owner-master-pin2"), function () { handlePinChange("master"); });
    bindEnterKey($("#owner-device-name"), handleSaveDeviceName);
    if (pane === "items") renderDcList();
  }

  /* Compact machine badge for an item card: "81–90호기" for a continuous
     range, "86호기" for a single machine, "75·81호기" for a few. */
  function dcMachineBadgeText(i) {
    var ms = Array.isArray(i.machineRange) && i.machineRange.length ? i.machineRange.slice() : Object.keys(i.machines || {}).map(Number);
    ms = ms.map(Number).filter(function (n) { return isFinite(n) && n > 0; }).sort(function (a, b) { return a - b; });
    if (!ms.length) return "";
    /* 2026-12-26 #12621 (IMG_8202, sw v13) — every Excel item runs on ALL
       71–90호기 machines in the factory; the legacy workbook filename range
       (71–80호기 / 81–90호기) must not read like a restriction. Seed items
       always show 71–90호기; a user-added item keeps its own chosen machines
       (the owner literally picked them). */
    if (!i.isUserAdded) return "71–90호기";
    var uniq = [];
    ms.forEach(function (n) { if (uniq.indexOf(n) < 0) uniq.push(n); });
    var lo = uniq[0], hi = uniq[uniq.length - 1];
    if (uniq.length === 1) return lo + "호기";
    if (uniq.length === hi - lo + 1) return lo + "–" + hi + "호기";
    return uniq.slice(0, 3).join("·") + (uniq.length > 3 ? "…" : "") + "호기";
  }
  /* 2026-12-26 #12621 — the machine range a seed item is usable on: ALL
     71–90호기 (the sheet's legacy half-range is never shown as a limit).
     A user-added item keeps its own chosen machines; an item with no
     machine data at all stays empty (""). */
  function itemUsableRangeLabel(item, range) {
    var rng = Array.isArray(range) ? range.filter(function (n) { return isFinite(Number(n)) && Number(n) > 0; }) : [];
    if (!rng.length) return "";
    if (item && !item.isUserAdded) return "71–90호기";
    var lo = Math.min.apply(null, rng.map(Number)), hi = Math.max.apply(null, rng.map(Number));
    return lo === hi ? lo + "호기" : lo + "–" + hi + "호기";
  }

  function renderDcList() {
    var area = $("#dc-list-area");
    if (!area) return;
    var dc = state.dc;
    var items = dcFiltered();
    if (dc.side === "check") items = items.filter(function (i) { if (i.isUserAdded) return true; var c = getCheckSheet(i.id); return !!(c && !c.auto); });
    var q = dc.query.trim();
    var status = (q ? "“" + esc(q) + "” — " : "") + bi(q ? "dc.listStatusQ" : "dc.listStatusAll", { n: items.length });
    var html = '<p class="dc-list-status" role="status">' + status + '</p>';
    if (!items.length) {
      html += '<div class="message-card">' + bi("dc.none") + '</div>';
    } else {
      html += '<ul class="dc-list">' + items.slice(0, dc.visible).map(function (i) {
        var hasImg = i.images.length && itemImageUrl(i.images[0]);
        var thumb = hasImg ? '<img src="' + attr(itemImageUrl(i.images[0])) + '" alt="" loading="lazy">' : '<span class="thumb-empty">' + bi("home.noPhoto") + '</span>';
        var meta = [clean(i.rubber) && biText("home.rubberMeta") + " " + clean(i.rubber), clean(i.cv) && "C/V " + clean(i.cv), clean(i.car), clean(i.client)].filter(Boolean).join(" · ") || "—";
        var dcTag = i.isUserAdded ? biText("home.userAdded") : shortSource(i.source);
        var mBadge = dcMachineBadgeText(i);
        return '<li><button type="button" class="dc-row" data-dc-item="' + i.id + '" aria-label="' + attr(biText("home.itemAria", { code: i.code, name: clean(i.name) || i.code })) + '">' +
          '<span class="dc-row-thumb' + (hasImg ? "" : " empty") + '">' + thumb + '</span>' +
          '<span class="dc-row-main">' +
            '<span class="dc-row-code">' + esc(i.code) + '</span>' +
            (clean(i.name) ? '<span class="dc-row-name">' + esc(clean(i.name)) + '</span>' : '') +
            '<span class="dc-row-meta">' + esc(meta) + '</span>' +
            '<span class="dc-badges">' + (dcTag ? '<span class="dc-row-tag">' + esc(dcTag) + '</span>' : '') + (mBadge ? '<span class="dc-mbadge">' + esc(mBadge) + '</span>' : '') + '</span>' +
          '</span>' +
          '<span class="dc-row-chev" aria-hidden="true">›</span></button></li>';
      }).join("") + '</ul>';
      if (items.length > dc.visible) {
        html += '<button type="button" class="load-more" data-action="dc-more">' + bi("home.loadMore", { n: items.length - dc.visible }) + '</button>';
      }
    }
    area.innerHTML = html;
  }

  /* ── backup export / import ───────────────────────────────────── */
  var BACKUP_PREFIXES = ["item_patch:", "std_patch:", "cond_patch:", "check_patch:", "check_ym:", "check_machine:", "user_items:", "inj_ps_patch:", "label_patch:", "sheet_patch:", "custom_tbl:", "ai_cfg:"];

  function exportBackup() {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    var keys = {};
    BACKUP_PREFIXES.forEach(function (p) {
      lsKeysWithPrefix(p).forEach(function (k) { var v = lsGetRaw(k); if (v != null) keys[k] = v; });
    });
    var data = { app: "SHINSUNG", kind: "aaittem-saarc-backup", version: 1, exportedAt: new Date().toISOString(), keys: keys };
    var count = Object.keys(keys).length;
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, "0"); };
    var name = "item-search-backup-" + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + ".json";
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 60000);
    toast(biText("dc.exportToast", { n: count }));
  }

  function handleImportFile(file) {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    var reader = new FileReader();
    reader.onerror = function () { toast(biText("dc.importErrRead")); };
    reader.onload = function () {
      var txt = String(reader.result || "");
      var data;
      try { data = JSON.parse(txt); } catch (e) { toast(biText("dc.importErrJson")); return; }
      var entries = null;
      if (data && typeof data === "object" && data.keys && typeof data.keys === "object") {
        entries = data.keys;
      } else if (data && typeof data === "object") {
        entries = {};
        Object.keys(data).forEach(function (k) {
          if (BACKUP_PREFIXES.some(function (p) { return k.indexOf(p) === 0; })) entries[k] = data[k];
        });
      }
      var valid = {};
      if (entries) {
        Object.keys(entries).forEach(function (k) {
          if (!BACKUP_PREFIXES.some(function (p) { return k.indexOf(p) === 0; })) return;
          var s = typeof entries[k] === "string" ? entries[k] : JSON.stringify(entries[k]);
          try { JSON.parse(s); valid[k] = s; } catch (e) {}
        });
      }
      var n = Object.keys(valid).length;
      if (!n) { toast(biText("dc.importErrNone")); return; }
      var when = data && data.exportedAt ? biText("dc.importWhen", { d: String(data.exportedAt).slice(0, 10) }) : "";
      openModal({
        titleHtml: bi("dc.importTitle"),
        bodyHtml: bi("dc.importBody", { n: n }) + (when ? ' <span class="import-when">' + esc(when) + '</span>' : ''),
        confirmLabel: biText("dc.importConfirm"),
        cancelLabel: biText("dc.importCancel"),
        onConfirm: function () {
          Object.keys(valid).forEach(function (k) { lsSetRaw(k, valid[k]); });
          reloadData();
          state.dc.savedMsg = biText("dc.importSaved", { n: n });
          renderDataCenter();
          window.scrollTo(0, 0);
          toast(biText("dc.importToast"));
        }
      });
    };
    reader.readAsText(file);
  }

  /* 백업 · 관리 — 지우기: every saved custom edit key (the same keys the
     JSON backup exports) is removed and the original data comes back. */
  function resetAllCustomEdits() {
    if (!authIsOwner()) { toast(biText("auth.ownerOnly")); return; }
    BACKUP_PREFIXES.forEach(function (p) {
      lsKeysWithPrefix(p).forEach(function (k) { lsRemove(k); });
    });
    /* Only reached after the user confirms "맞춤 수정 모두 지우기" — send delete
       tombstones for every synced key this device knows so the clear reaches all devices. */
    try { syncTombstoneAll(); } catch (eS) {}
    recordAccessLog("reset_all", {});
    reloadData();
    state.dc.pane = "items";
    state.dc.side = "standard";
    state.dc.query = "";
    state.dc.visible = 60;
    state.dc.savedMsg = biText("dc.resetAllDone");
    closeZoom();
    toast(biText("dc.resetAllDone"));
    renderDataCenter();
    window.scrollTo(0, 0);
  }

  /* ═══════════════════════════════════════════════════════════════
     ITEM EDITOR (add new / edit item: fields, 고무량, 작업조건표, note, extras)
     ═══════════════════════════════════════════════════════════════ */
  function nextUserId() {
    var max = 999;
    ITEMS.forEach(function (i) { if (i.id > max) max = i.id; });
    lsKeysWithPrefix("user_items:").forEach(function (k) { var id = Number(k.slice("user_items:".length)); if (id > max) max = id; });
    return max + 1;
  }

  function pickInitialCondMachine(cond) {
    var hasData = function (m) { var f = cond.byMachine[String(m)] || {}; return Object.keys(f).some(function (k) { return f[k] !== ""; }); };
    var fromSheet = (cond.sheetMachines || []).filter(hasData)[0];
    if (fromSheet != null) return fromSheet;
    var any = MACHINES.filter(hasData)[0];
    if (any != null) return any;
    if (cond.savedMachines && cond.savedMachines.length) return cond.savedMachines[0];
    if (cond.sheetMachines && cond.sheetMachines.length) return cond.sheetMachines[0];
    return 71;
  }

  /* ── Unified item editor (기본 · 사진 / 성형조건표 1P / 체크시트 2P) ──
     The editor keeps a draft in memory (state.editItem.draft) so the three
     tabs share one save: nothing is written to localStorage until 저장. */
  var P1_GROUPS = [
    { tk: "cond.g5", fields: [
      { key: "heatUpper", k: "se.heatUpper", unit: "℃" }, { key: "heatLower", k: "se.heatLower", unit: "℃" },
      { key: "moldTempUpper", k: "se.moldTempUpper", unit: "℃" }, { key: "moldTempLower", k: "se.moldTempLower", unit: "℃" },
      { key: "chamberTemp", k: "sl.chamberTemp", unit: "℃" }, { key: "sprueTemp", k: "sl.sprueTemp", unit: "℃" }
    ] },
    { tk: "cond.g4", fields: [
      { key: "cureTime", k: "sl.cureTime", unit: "초" }, { key: "chargeTime", k: "sl.chargeTime", unit: "초" },
      { key: "injectionTime", k: "sl.injTime", unit: "초" }, { key: "moldOpenTime", k: "sl.moldOpenTime", unit: "초" },
      { key: "gasVent", k: "sl.gasVent", unit: "초" }
    ] },
    { tk: "p1.gPress", fields: [
      { key: "injectionPressure", k: "sl.injPressure", unit: "kgf/cm²" }, { key: "nozzle", k: "sl.nozzle", unit: "Φ" }
    ] },
    { tk: "p1.gInfo", fields: [
      { key: "equipment", k: "sl.equipment" }, { key: "material", k: "sl.material" }
    ] }
  ];
  var P1_KEY_SET = (function () {
    var out = {};
    P1_GROUPS.forEach(function (g) { g.fields.forEach(function (f) { out[f.key] = true; }); });
    return out;
  })();

  /* Does the typed value already carry its unit ("170℃", "360초", "Φ6")? */
  function stdFieldHasUnit(val, unit) {
    var s = String(val == null ? "" : val);
    if (!unit) return true;
    if (unit === "℃") return /℃|°C|도/.test(s);
    if (unit === "초") return /초/.test(s);
    if (unit === "kgf/cm²") return /kgf|kg\/cm|이상/.test(s);
    if (unit === "Φ") return /Φ|φ|파이|ø|Ø/i.test(s);
    return s.indexOf(unit) >= 0;
  }

  /* What Page 1 (성형조건표) shows for this item on the active machine —
     saved fields win, then grid-derived values, then template defaults. */
  function buildEditorStdInit(id, machine) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return {};
    var std = getStandard(item.id);
    var full = getItemFull(item.id);
    var eff = standardPrefillFields(item, std.fields, full, machine);
    return initialStandardFields(item, eff);
  }

  function buildEditorDraft(id) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var std = getStandard(item.id);
    var cond = getCondition(item.id);
    var machine = getCheckMachine(item.id, 0);
    var byMachine = {}, savedMachines = (cond.savedMachines || []).slice(), sheetMachines = (cond.sheetMachines || []).slice();
    MACHINES.forEach(function (m) {
      byMachine[String(m)] = Object.assign(emptyConditionFields(), (cond.byMachine && cond.byMachine[String(m)]) || {});
    });
    var injPsData = getInjPsData(item.id);
    var injPsByMachine = {}, injPsSavedMachines = [];
    MACHINES.forEach(function (m) {
      var rows = injPsRowsFor(injPsData, m);
      injPsByMachine[String(m)] = rows;
      if (injPsRowsHaveAny(rows)) injPsSavedMachines.push(m);
    });
    var machineText = {};
    MACHINES.forEach(function (m) {
      machineText[String(m)] = item.machines[String(m)] !== undefined ? String(item.machines[String(m)]) : "";
    });
    var model = effectiveCheckModel(item.id, machine);
    return {
      id: item.id,
      code: item.code, name: clean(item.name), rubber: clean(item.rubber), cv: clean(item.cv),
      car: clean(item.car), client: clean(item.client), sheet: item.sheet, source: item.source,
      note: item.note || "",
      extras: item.extraFields.map(function (f) { return { label: f.label || "", value: f.value || "" }; }),
      machineText: machineText,
      machine: machine,
      stdInit: buildEditorStdInit(item.id, machine),
      stdPending: {},
      photos: { mold: std.moldPhotoData || "", product: std.productPhotoData || "" },
      photosInit: { mold: std.moldPhotoData || "", product: std.productPhotoData || "" },
      cond: { machine: pickInitialCondMachine(cond), byMachine: byMachine, savedMachines: savedMachines, sheetMachines: sheetMachines, dirty: {},
              hist: condHistoryMap(item.id),
              injPs: injPsByMachine, injPsInit: JSON.parse(JSON.stringify(injPsByMachine)), injPsDirty: {}, injPsSavedMachines: injPsSavedMachines },
      check: model ? checkDraftFromModel(model) : null,
      dirty: false
    };
  }

  function markEditorDirty() {
    var ed = state.editItem;
    if (ed && ed.draft) ed.draft.dirty = true;
    if (ed) { ed.savedMsg = false; ed.formError = ""; }
    var pill = $("#ed-dirty");
    if (pill) pill.hidden = false;
    var ok = $("#ed-saved-badge");
    if (ok) ok.hidden = true;
    var fe = $("#form-error");
    if (fe) fe.hidden = true;
  }

  /* Read whatever the active tab currently shows into the draft. */
  function captureEditorDraft() {
    var ed = state.editItem, d = ed.draft;
    if (!d) return;
    var el = function (sel) { try { return document.querySelector(sel); } catch (e) { return null; } };
    var e;
    if ((e = el("#f-code"))) d.code = String(e.value || "").trim();
    if ((e = el("#f-name"))) d.name = String(e.value || "").trim();
    if ((e = el("#f-rubber"))) d.rubber = String(e.value || "").trim();
    if ((e = el("#f-cv"))) d.cv = String(e.value || "").trim();
    if ((e = el("#f-car"))) d.car = String(e.value || "").trim();
    if ((e = el("#f-client"))) d.client = String(e.value || "").trim();
    if ((e = el("#f-sheet"))) d.sheet = String(e.value || "").trim();
    if ((e = el("#f-source"))) d.source = String(e.value || "").trim();
    if ((e = el("#f-note"))) d.note = e.value || "";
    $$("[data-extra-label]").forEach(function (inp) { var i = Number(inp.getAttribute("data-extra-label")); if (d.extras[i]) d.extras[i].label = inp.value; });
    $$("[data-extra-value]").forEach(function (inp) { var i = Number(inp.getAttribute("data-extra-value")); if (d.extras[i]) d.extras[i].value = inp.value; });
    $$("[data-machine-input]").forEach(function (inp) { d.machineText[inp.getAttribute("data-machine-input")] = inp.value; });
    $$("[data-std-key]").forEach(function (inp) {
      var key = inp.getAttribute("data-std-key");
      var base = d.stdInit[key] === undefined ? "" : d.stdInit[key];
      var v = inp.value == null ? "" : String(inp.value);
      if (v !== base) d.stdPending[key] = v;
      else if (Object.prototype.hasOwnProperty.call(d.stdPending, key)) delete d.stdPending[key];
    });
    $$("[data-cond-field]").forEach(function (inp) {
      var m = String(d.cond.machine);
      d.cond.byMachine[m][inp.getAttribute("data-cond-field")] = inp.value;
    });
    if (d.cond.injPs) {
      $$("[data-injps-row]").forEach(function (inp) {
        var mm = String(d.cond.machine), rk = inp.getAttribute("data-injps-row"), col = inp.getAttribute("data-injps-col");
        if (!d.cond.injPs[mm]) d.cond.injPs[mm] = {};
        if (!d.cond.injPs[mm][rk]) d.cond.injPs[mm][rk] = { p: "", s: "" };
        d.cond.injPs[mm][rk][col] = inp.value;
      });
      MACHINES.forEach(function (mm) {
        var k = String(mm);
        var cur = d.cond.injPs[k] || {}, init = (d.cond.injPsInit && d.cond.injPsInit[k]) || {};
        var diff = INJ_PS_ROWS.some(function (r) {
          var a = cur[r.key] || {}, b = init[r.key] || {};
          return String(a.p == null ? "" : a.p) !== String(b.p == null ? "" : b.p) || String(a.s == null ? "" : a.s) !== String(b.s == null ? "" : b.s);
        });
        if (diff) d.cond.injPsDirty[k] = true; else delete d.cond.injPsDirty[k];
      });
    }
    if (d.check) {
      $$(".chk-in").forEach(function (inp) {
        var r = inp.getAttribute("data-chk-r"), c = inp.getAttribute("data-chk-c");
        if (r == null || c == null) return;
        var key = r + "," + c;
        var v = inp.value == null ? "" : String(inp.value);
        if (v !== (d.check.init[key] === undefined ? "" : d.check.init[key])) d.check.pending[key] = v;
        else if (Object.prototype.hasOwnProperty.call(d.check.pending, key)) delete d.check.pending[key];
      });
    }
  }

  function updateUnitChip(inp) {
    if (!inp || !inp.parentNode || !inp.parentNode.querySelector) return;
    var unitEl = inp.parentNode.querySelector(".p1-unit");
    if (!unitEl) return;
    unitEl.hidden = stdFieldHasUnit(inp.value, unitEl.getAttribute("data-unit") || "");
  }

  /* Change the active 71–90호기 machine for Page 1 + Page 2 (keeps unsaved
     edits, refreshes the machine-dependent effective values). */
  function changeEditorMachine(m) {
    var ed = state.editItem, d = ed.draft;
    m = Math.round(Number(m));
    if (!d || !isValidMachineNo(m)) return;
    captureEditorDraft();
    if (!setCheckMachine(ed.id, m)) return;
    var checkPending = d.check ? d.check.pending : {};
    var ymPending = d.check && d.check.ym ? d.check.ym : null;
    var model = effectiveCheckModel(ed.id, m);
    d.machine = m;
    d.stdInit = buildEditorStdInit(ed.id, m);
    d.check = model ? checkDraftFromModel(model) : null;
    if (d.check) {
      d.check.pending = checkPending;
      if (ymPending) d.check.ym = ymPending;
    }
    render();
  }

  /* Save everything in the draft (all three tabs). Writes only to the
     existing persistence keys: item_patch / user_items / cond_patch /
     std_patch / check_patch / check_ym / check_machine. */
  function saveItemEditorDraft(opts) {
    if (!authIsUnlocked()) return false;
    opts = opts || {};
    var ed = state.editItem;
    var d = ed.draft;
    if (!d) return false;
    captureEditorDraft();
    var item = ITEM_BY_ID.get(ed.id);
    if (!item) return false;
    var fail = function (msg, tab) {
      ed.formError = msg;
      ed.savedMsg = false;
      if (tab && ed.tab !== tab) { ed.tab = tab; render(); window.scrollTo(0, 0); }
      var fe = $("#form-error");
      if (fe) { fe.textContent = msg; fe.hidden = false; }
      toast(msg);
      return false;
    };
    ed.formError = "";
    if (!d.code) return fail(biText("ed.errCode"), "basic");

    /* 호기별 고무 주입량 */
    var machines = {};
    for (var i = 0; i < MACHINES.length; i++) {
      var m = MACHINES[i];
      var raw = String(d.machineText[String(m)] || "").trim();
      if (!raw) continue;
      var n = Number(raw);
      if (!isFinite(n) || n <= 0) return fail(biText("ed.errMachine", { m: m }), "basic");
      machines[String(m)] = n;
    }

    /* 작업 조건표 (dirty machines only) */
    var condChanged = {};
    for (var j = 0; j < MACHINES.length; j++) {
      var mj = MACHINES[j], k = String(mj);
      if (!d.cond.dirty[k]) continue;
      var flds = Object.assign(emptyConditionFields(), d.cond.byMachine[k] || {});
      var cleaned = {};
      CONDITION_KEYS.forEach(function (key) { cleaned[key] = String(flds[key] == null ? "" : flds[key]).trim(); });
      var inj = cleaned.rubberInj || "";
      if (inj && (!isFinite(Number(inj)) || Number(inj) <= 0)) {
        d.cond.machine = mj;
        return fail(biText("ed.errCond", { m: mj }), "p1");
      }
      if (inj === "") delete machines[k]; else machines[k] = Number(inj);
      condChanged[k] = cleaned;
    }

    var extraFields = d.extras.map(function (f) { return { label: String(f.label || "").trim(), value: String(f.value || "").trim() }; })
      .filter(function (f) { return f.label || f.value; });
    var nowIso = new Date().toISOString();
    var values = {
      code: d.code,
      name: String(d.name || "").trim(),
      rubber: String(d.rubber || "").trim(),
      cv: String(d.cv || "").trim(),
      car: String(d.car || "").trim(),
      client: String(d.client || "").trim(),
      sheet: String(d.sheet || "").trim(),
      source: String(d.source || "").trim(),
      note: d.note || "",
      extraFields: extraFields,
      machines: machines,
      updatedAt: nowIso
    };
    var savedId = item.id;
    if (item.isUserAdded) {
      var fullUser = Object.assign({}, item, values, {
        grid: item.grid, images: item.images, isUserAdded: true,
        machineRange: Object.keys(machines).map(Number).sort(function (a, b) { return a - b; })
      });
      delete fullUser._patched;
      if (!lsSetJSON("user_items:" + savedId, fullUser)) return false;
    } else {
      var patch = {
        code: values.code, name: values.name, rubber: values.rubber, cv: values.cv, car: values.car, client: values.client,
        sheet: values.sheet, source: values.source, note: values.note, extraFields: values.extraFields,
        machines: values.machines, updatedAt: nowIso
      };
      if (!lsSetJSON("item_patch:" + savedId, patch)) return false;
    }
    if (Object.keys(condChanged).length) {
      var existingCond = lsGetJSON("cond_patch:" + savedId) || {};
      /* sw v14 (#12693): every field whose value actually changed rolls its
         기존 | 변경1 | 변경2 window (condHistPush) and stamps today's date
         (YYYY-MM-DD). prevCond is read BEFORE the write, so it is the value
         the editor showed before this save. */
      var prevCond = getCondition(savedId);
      var prevByM = (prevCond && prevCond.byMachine) || {};
      var today = localYmd(new Date());
      Object.keys(condChanged).forEach(function (mk) {
        var next = condChanged[mk];
        var prev = prevByM[mk] || {};
        var mach = (existingCond[mk] && typeof existingCond[mk] === "object") ? existingCond[mk] : {};
        var hist = (mach.__hist && typeof mach.__hist === "object") ? JSON.parse(JSON.stringify(mach.__hist)) : {};
        CONDITION_KEYS.forEach(function (key) {
          var nv = String(next[key] == null ? "" : next[key]);
          var pv = prev[key] === undefined ? "" : String(prev[key]);
          if (nv === pv) return; /* unchanged field → no new change row */
          var h = hist[key] ? condHistClean(hist[key]) : { base: condHistSlot(pv, ""), c1: condHistSlot("", ""), c2: condHistSlot("", "") };
          hist[key] = condHistPush(h, nv, today);
        });
        if (Object.keys(hist).length) next.__hist = hist;
        existingCond[mk] = next;
      });
      lsSetJSON("cond_patch:" + savedId, existingCond);
    }

    /* 인젝션 압,속 (압력% | 속도%) — per item + machine (dirty machines only) */
    var injDirty = MACHINES.filter(function (mm) { return d.cond.injPsDirty && d.cond.injPsDirty[String(mm)]; });
    if (injDirty.length) {
      var injData = getInjPsData(savedId);
      injDirty.forEach(function (mm) {
        var k = String(mm);
        var rows = (d.cond.injPs && d.cond.injPs[k]) || {};
        var out = {};
        INJ_PS_ROWS.forEach(function (r) {
          var v = rows[r.key] || {};
          var p = String(v.p == null ? "" : v.p).trim();
          var s = String(v.s == null ? "" : v.s).trim();
          if (p !== "" || s !== "") out[r.key] = { p: p, s: s };
        });
        if (Object.keys(out).length) injData[k] = out; else delete injData[k];
      });
      if (Object.keys(injData).length) { if (!lsSetJSON("inj_ps_patch:" + savedId, injData)) return false; }
      else lsRemove("inj_ps_patch:" + savedId);
    }

    /* 성형조건표 (1P) — only the fields actually changed go to std_patch */
    var changedStd = {};
    Object.keys(d.stdPending).forEach(function (key) {
      var cur = d.stdPending[key];
      var base = d.stdInit[key] === undefined ? "" : d.stdInit[key];
      if (String(cur) !== String(base)) changedStd[key] = cur;
    });
    var photosChanged = d.photos.mold !== d.photosInit.mold || d.photos.product !== d.photosInit.product;
    if (Object.keys(changedStd).length || photosChanged) {
      var existingStd = lsGetJSON("std_patch:" + savedId) || {};
      var stdPatch = Object.assign({}, existingStd);
      stdPatch.fields = Object.assign({}, existingStd.fields || {});
      Object.keys(changedStd).forEach(function (key) { stdPatch.fields[key] = changedStd[key]; });
      stdPatch.moldPhotoData = d.photos.mold || "";
      stdPatch.productPhotoData = d.photos.product || "";
      stdPatch.updatedAt = nowIso;
      if (Object.prototype.hasOwnProperty.call(changedStd, "equipment") && stdPatch.auto === true) stdPatch.auto = false;
      if (!lsSetJSON("std_patch:" + savedId, stdPatch)) return false;
    }

    /* 체크시트 (2P) — only the cells actually changed go to check_patch */
    var checkChanged = false;
    if (d.check) {
      var cells = {};
      Object.keys(d.check.pending).forEach(function (key) {
        var v = d.check.pending[key];
        var base = d.check.init[key] === undefined ? "" : d.check.init[key];
        if (String(v) !== String(base)) cells[key] = v;
      });
      var ym = d.check.ym || d.check.model.ym;
      var ymChanged = (Number(ym.y) !== Number(d.check.ym0.y) || Number(ym.m) !== Number(d.check.ym0.m));
      if (ymChanged) setCheckYM(savedId, ym.y, ym.m);
      if (Object.keys(cells).length) {
        var cp = lsGetJSON("check_patch:" + savedId) || {};
        cp.cells = Object.assign({}, (cp.cells && typeof cp.cells === "object") ? cp.cells : {}, cells);
        cp.updatedAt = nowIso;
        if (!lsSetJSON("check_patch:" + savedId, cp)) return false;
        checkChanged = true;
      }
    }

    reloadData();
    recordAccessLog("edit_save", { code: values.code, name: values.name });
    var nextDraft = buildEditorDraft(savedId);
    ed.draft = nextDraft;
    ed.savedMsg = true;
    ed.formError = "";
    state.dc.savedMsg = checkChanged ? biText("cs.saved", { code: values.code }) : biText("ed.savedEdit", { code: values.code });
    state.dc.pane = "items";
    toast(biText("ed.savedToast"));
    return true;
  }

  /* ── tab 1: 기본 · 사진 ─────────────────────────────────────── */
  function editorBasicHtml(item, d) {
    var fld = function (id, labelKey, val, opts) {
      opts = opts || {};
      return '<label class="field ed-field' + (opts.wide ? " wide" : "") + '"><span class="flabel">' + bi(labelKey) + (opts.req ? ' <span class="req">*</span>' : '') + '</span>' +
        '<input id="' + id + '" class="input' + (opts.mono ? " mono-input" : "") + '" type="text" aria-label="' + attr(biText(labelKey)) + '" autocomplete="off" spellcheck="false"' +
        (opts.placeholder ? ' placeholder="' + attr(biText(opts.placeholder)) + '"' : "") + ' value="' + attr(val) + '"></label>';
    };
    var machineInputs = MACHINES.map(function (m) {
      var v = d.machineText[String(m)] || "";
      return '<label class="machine-input-label"><span class="ml">' + m + '호기</span><input type="text" inputmode="decimal" data-machine-input="' + m + '" aria-label="' + attr(biText("ed.machineInputAria", { m: m })) + '" placeholder="—" autocomplete="off" value="' + attr(v) + '"></label>';
    }).join("");
    var extraRows = d.extras.map(function (f, i) {
      return '<div class="extra-row"><input class="input" type="text" data-extra-label="' + i + '" aria-label="' + attr(biText("ed.extraLabelAria", { i: i + 1 })) + '" placeholder="' + attr(biText("ed.extraLabelPh")) + '" autocomplete="off" value="' + attr(f.label) + '">' +
        '<input class="input" type="text" data-extra-value="' + i + '" aria-label="' + attr(biText("ed.extraValueAria", { i: i + 1 })) + '" placeholder="' + attr(biText("ed.extraValuePh")) + '" autocomplete="off" value="' + attr(f.value) + '">' +
        '<button type="button" class="extra-del" data-extra-del="' + i + '" aria-label="' + attr(biText("ed.extraDelAria", { i: i + 1 })) + '">×</button></div>';
    }).join("");
    var prodSrc = d.photos.product || (item.images[0] ? itemImageUrl(item.images[0]) : "");
    var photoCard = function (kind, titleKey, src, canRemove) {
      return '<div class="photo-edit-card" id="photo-card-' + kind + '"><h4>' + bi(titleKey) + '</h4>' +
        '<div id="photo-preview-' + kind + '">' + (src ? '<img src="' + attr(src) + '" alt="' + attr(biText(titleKey)) + '">' : '<p class="photo-none">' + bi("se.noPhoto") + '</p>') + '</div>' +
        '<div class="photo-btns"><label class="file-label">' + bi("se.addPhoto") + '<input type="file" id="std-photo-' + kind + '" accept="image/jpeg,image/png,image/webp" aria-label="' + attr(biText(kind === "mold" ? "se.photoMoldAria" : "se.photoProductAria")) + '"></label>' +
        '<button type="button" class="btn btn-danger btn-sm" id="std-photo-remove-' + kind + '"' + (canRemove ? "" : " hidden") + '>' + bi("se.removePhoto") + '</button></div></div>';
    };
    var delZone = item.isUserAdded ? '<div class="delete-zone"><button type="button" class="btn btn-danger" id="delete-ask" data-action="delete-user-ask">' + bi("ed.deleteAsk") + '</button>' +
        '<div id="delete-confirm" hidden><p class="inline-confirm">' + bi("ed.deleteConfirm") + '</p>' +
        '<div class="row-wrap"><button type="button" class="btn btn-danger" data-action="delete-user-confirm">' + bi("ed.deleteYes") + '</button><button type="button" class="btn btn-ghost" data-action="delete-user-cancel">' + bi("ed.cancel") + '</button></div></div></div>' : "";
    return '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("cs.formMeta") + '</h3>' +
        '<div class="ed-grid">' +
          fld("f-code", "ed.code", d.code, { req: true, mono: true, wide: true, placeholder: "ed.codePlaceholder" }) +
          fld("f-name", "ed.name", d.name, { wide: true }) +
          fld("f-car", "ed.car", d.car) +
          fld("f-rubber", "ed.rubber", d.rubber, { mono: true }) +
          fld("f-cv", "ed.cv", d.cv, { mono: true }) +
          fld("f-client", "ed.client", d.client) +
        '</div>' +
        '<p class="field-error" id="code-error" role="alert" hidden></p>' +
        '<label class="field ed-field" style="margin-top:12px"><span class="flabel">' + bi("ed.note") + '</span><textarea id="f-note" class="textarea" aria-label="' + attr(biText("ed.note")) + '" placeholder="' + attr(biText("ed.notePlaceholder")) + '" rows="2">' + esc(d.note || "") + '</textarea></label>' +
        '<details class="ed-more"><summary>' + bi("ed.extrasTitle") + '</summary>' +
          '<p class="form-hint">' + bi("ed.extrasHint") + '</p><div class="extra-rows" id="extra-rows">' + extraRows + '</div>' +
          '<button type="button" class="add-extra" id="add-extra">＋ ' + bi("ed.extrasAdd") + '</button></details>' +
      '</section>' +
      '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("se.secPhotos") + '</h3>' +
        '<div class="photo-edit-grid">' + photoCard("product", "se.productPhoto", prodSrc, !!d.photos.product) + photoCard("mold", "se.moldPhoto", d.photos.mold || "", !!d.photos.mold) + '</div>' +
        '<p class="field-error" id="photo-error" role="alert" hidden></p>' +
      '</section>' +
      '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("ed.machineSection") + '</h3>' +
        '<p class="form-hint">' + bi("ed.machineHint") + '</p>' +
        '<div class="machine-inputs" id="machine-inputs">' + machineInputs + '</div>' +
        '<p class="field-error" id="machine-error" role="alert" hidden></p>' +
      '</section>' + delZone;
  }

  /* ── tab 2: 성형조건표 (1P) ─────────────────────────────────── */
  function editorP1Html(item, d) {
    var valOf = function (key) {
      var has = Object.prototype.hasOwnProperty.call(d.stdPending, key);
      var v = has ? d.stdPending[key] : (d.stdInit[key] === undefined ? "" : d.stdInit[key]);
      return v == null ? "" : String(v);
    };
    var groupsHtml = P1_GROUPS.map(function (g) {
      return '<div class="p1-group"><h4 class="p1-group-h">' + bi(g.tk) + '</h4><div class="p1-grid">' + g.fields.map(function (f) {
        var val = valOf(f.key);
        var showUnit = f.unit && !stdFieldHasUnit(val, f.unit);
        return '<label class="p1-field"><span class="p1-fl">' + bi(f.k) + '</span>' +
          '<span class="p1-inputwrap"><input type="text" data-std-key="' + f.key + '" aria-label="' + attr(biText(f.k)) + '" autocomplete="off" spellcheck="false" value="' + attr(val) + '">' +
          (f.unit ? '<span class="p1-unit" data-unit="' + attr(f.unit) + '"' + (showUnit ? "" : " hidden") + '>' + esc(f.unit) + '</span>' : '') +
          '</span></label>';
      }).join("") + '</div></div>';
    }).join("");

    var stdInput = function (key, labelKey, wide) {
      return '<label class="std-field' + (wide ? " wide" : "") + '"><span class="sl">' + bi(labelKey) + '</span><input type="text" data-std-key="' + key + '" aria-label="' + attr(biText(labelKey)) + '" autocomplete="off" spellcheck="false" value="' + attr(valOf(key)) + '"></label>';
    };
    /* sw v14 (#12699, IMG_8204) — the 4 approval fields 작성 · 검토 · 승인 ·
       배포본 get their own bordered 결재 · 배포 section card instead of sitting
       loose at the bottom of 기본 정보 · 핵심 정보. Header text comes from
       se.secSign (all 21 language packs). */
    var SIGN_KEYS = ["written", "reviewed", "approved", "distribution"];
    var signCardHtml = function (fields) {
      return '<section class="p1-sign-card" aria-label="' + attr(biText("se.secSign")) + '">' +
        '<h4 class="p1-more-h p1-sign-h">' + bi("se.secSign") + '</h4>' +
        '<div class="std-fields">' + fields.map(function (f) { return stdInput(f.key, f.k, !!f.wide); }).join("") + '</div></section>';
    };
    var moreSections = STD_SECTIONS.map(function (sec) {
      var fields = sec.fields.filter(function (f) { return !P1_KEY_SET[f.key]; });
      if (!fields.length) return "";
      var signFields = fields.filter(function (f) { return SIGN_KEYS.indexOf(f.key) >= 0; });
      var restFields = fields.filter(function (f) { return SIGN_KEYS.indexOf(f.key) < 0; });
      var out = "";
      if (restFields.length) out += '<h4 class="p1-more-h">' + bi(sec.tk) + '</h4><div class="std-fields">' + restFields.map(function (f) { return stdInput(f.key, f.k, !!f.wide); }).join("") + '</div>';
      if (signFields.length) out += signCardHtml(signFields);
      return out;
    }).join("");
    var inspHtml = [1, 2, 3, 4].map(function (n) {
      return '<div class="photo-edit-card" style="margin-top:8px"><p class="xs bold muted" style="margin:0">NO ' + n + '</p><div class="std-fields">' +
        STD_INSPECTION_COLS.map(function (c) { return stdInput("insp" + n + c.suffix, c.k, c.suffix === "Item"); }).join("") + '</div></div>';
    }).join("");
    var moreHtml = '<details class="ed-more ed-more-std"><summary>' + bi("ed.stdMore") + '</summary>' + moreSections +
      '<h4 class="p1-more-h">' + bi("se.secInsp") + '</h4>' + inspHtml +
      '<div class="stack" style="margin-top:12px">' +
        '<label class="std-field"><span class="sl" style="font-size:14px;font-weight:800;color:var(--text)">' + bi("se.abnormal") + ' <span class="muted" style="font-weight:500">' + bi("se.abnormalSub") + '</span></span><textarea data-std-key="abnormal" class="textarea" rows="4" aria-label="' + attr(biText("se.abnormal")) + '">' + esc(valOf("abnormal")) + '</textarea></label>' +
        '<label class="std-field"><span class="sl" style="font-size:14px;font-weight:800;color:var(--text)">' + bi("se.important") + ' <span class="muted" style="font-weight:500">' + bi("se.importantSub") + '</span></span><textarea data-std-key="important" class="textarea" rows="3" aria-label="' + attr(biText("se.important")) + '">' + esc(valOf("important")) + '</textarea></label>' +
      '</div></details>';

    var condHtml = '<details class="ed-more ed-more-cond"><summary>' + bi("ed.condSection") + '</summary>' +
      '<p class="form-hint">' + bi("ed.condHint") + '</p>' +
      '<div class="cond-machine-grid" id="cond-machine-grid" role="group" aria-label="' + attr(biText("ed.condGridAria")) + '"></div>' +
      '<p class="cond-legend">' + bi("ed.condLegend") + '</p>' +
      '<p class="cond-status" id="cond-status" role="status"></p>' +
      '<div id="cond-warning"></div><div id="cond-fields"></div>' +
      '<p class="field-error" id="cond-error" role="alert" hidden></p>' +
    '</details>';

    return '<section class="ed-card ed-p1">' +
      '<p class="ed-p1-note">' + bi("std.note") + '</p>' +
      groupsHtml + moreHtml + condHtml +
    '</section>';
  }

  /* ── tab 3: 체크시트 (2P) — the EFFECTIVE values Page 2 prints ── */
  function editorP2Html(item, d) {
    var cd = d.check;
    if (!cd) return '<section class="ed-card"><p class="form-hint">' + bi("cs.noSheet") + '</p></section>';
    var model = cd.model;
    var f = checkFormFieldsHtml(model);
    var ym = cd.ym || model.ym;
    return '<section class="ed-card chk-form ed-p2card">' +
      '<p class="form-hint ed-p2-note">' + bi("cs.effectiveNote") + '</p>' +
      '<div class="chk-form-section">' +
        '<h3 class="chk-form-h">' + bi("cs.formMeta") + '</h3>' +
        '<div class="chk-form-grid">' +
          '<div class="field chk-form-field chk-form-ym"><span class="flabel">' + bi("cs.ymTitle") + '</span>' +
            '<span class="chk-ym-pill">' +
              '<select id="chk-f-year" class="chk-ym-sel" aria-label="' + attr(biText("cs.yearAria")) + '">' + checkYearOptions(ym.y) + '</select>' +
              '<select id="chk-f-month" class="chk-ym-sel" aria-label="' + attr(biText("cs.monthAria")) + '">' + checkMonthOptions(ym.m) + '</select>' +
            '</span></div>' +
          f.metaHtml +
        '</div>' +
      '</div>' +
      '<div class="chk-form-section">' +
        '<h3 class="chk-form-h">' + bi("cs.formItems") + '</h3>' +
        '<div class="chk-item-list">' + f.cardsHtml + '</div>' +
      '</div>' +
      '<details class="chk-raw-details">' +
        '<summary>' + bi("cs.rawGrid") + '</summary>' +
        '<div class="chk-edit-scroll" id="chk-edit-scroll">' + checkSheetRawHtml(model.check, {}) + '</div>' +
      '</details>' +
      '<div class="ed-reset-row"><button type="button" class="btn btn-ghost btn-sm" data-action="chk-reset">' + bi("cs.reset") + '</button></div>' +
    '</section>';
  }

  /* 2026-12-25 #9871 — one 기계 조건 group's rows. Fields sharing a `pair`
     (gasPsP + gasPsS) merge into one 가스배기 압력·속도 row with two clean
     side-by-side inputs (압력 | 속도, % unit hint); a field with `unitKey`
     gets its unit chip (가스 배출 횟수 · 회). Values come straight from the
     per-machine draft and stay "" until the user types (#9294). */
  function condFieldsInnerHtml(group, vals, m, histM) {
    var out = [];
    var seenPair = {};
    var vOf = function (key) { var v = vals ? vals[key] : ""; return v == null ? "" : String(v); };
    /* sw v14 (#12693) — small save-date badge (YYYY-MM-DD) beside every field
       whose value was changed, using the newest dated slot (변경2 → 변경1 → 기존). */
    var dateBadge = function (key) {
      var d = condFieldLatestDate(histM && histM[key]);
      if (!d) return "";
      return '<span class="cond-date" title="' + attr(biText("detail.lastEdit") + " " + d) + '">' + esc(d) + '</span>';
    };
    group.fields.forEach(function (f) {
      if (f.pair) {
        if (seenPair[f.pair]) return;
        seenPair[f.pair] = true;
        var mates = group.fields.filter(function (x) { return x.pair === f.pair; });
        var pairDate = "";
        mates.forEach(function (mf) { if (!pairDate) pairDate = condFieldLatestDate(histM && histM[mf.key]); });
        var cells = mates.map(function (mf) {
          return '<label class="cond-pair-cell"><span class="cond-pair-h">' + bi(mf.k) + '</span>' +
            '<span class="cond-inp-box"><input type="text" class="' + (condHasUnit(vOf(mf.key), "cf.pctUnit") ? "has-unit" : "") + '" inputmode="decimal" autocomplete="off" spellcheck="false" data-cond-field="' + mf.key + '" data-cond-unit="cf.pctUnit" aria-label="' + attr(m + '호기 ' + biText(mf.k)) + '" placeholder="—" value="' + attr(vOf(mf.key)) + '"><span class="cond-unit" aria-hidden="true">' + esc(unitLabel("cf.pctUnit")) + '</span></span></label>';
        }).join("");
        out.push('<div class="cond-field cond-field-pair" data-cond-pair="' + attr(f.pair) + '"><span class="cl">' + bi(f.pairKey) + (pairDate ? '<span class="cond-date">' + esc(pairDate) + '</span>' : "") + '</span><div class="cond-pair">' + cells + '</div></div>');
        return;
      }
      if (f.unitKey) {
        out.push('<label class="cond-field cond-field-unit"><span class="cl">' + bi(f.k) + dateBadge(f.key) + '</span>' +
          '<span class="cond-inp-box"><input type="text" class="' + (condHasUnit(vOf(f.key), f.unitKey) ? "has-unit" : "") + '" inputmode="numeric" autocomplete="off" spellcheck="false" data-cond-field="' + f.key + '" data-cond-unit="' + f.unitKey + '" aria-label="' + attr(m + '호기 ' + biText(f.k)) + '" placeholder="—" value="' + attr(vOf(f.key)) + '"><span class="cond-unit" aria-hidden="true">' + esc(unitLabel(f.unitKey)) + '</span></span></label>');
        return;
      }
      out.push('<label class="cond-field"><span class="cl">' + bi(f.k) + dateBadge(f.key) + '</span><input type="text" data-cond-field="' + f.key + '" aria-label="' + attr(m + '호기 ' + biText(f.k)) + '" placeholder="—" autocomplete="off" value="' + attr(vOf(f.key)) + '"></label>');
    });
    return out.join("");
  }

  /* ── 호기별 작업 조건표 editor (cond_patch) inside the 1P tab ─── */
  function bindEditorCond(d, onDirty) {
    var grid = $("#cond-machine-grid"), fields = $("#cond-fields"), status = $("#cond-status"), warning = $("#cond-warning"), err = $("#cond-error");
    if (!grid || !fields) return;
    var cond = d.cond;
    var hasCondData = function (m) {
      var f = cond.byMachine[String(m)] || {};
      return Object.keys(f).some(function (k) { return String(f[k] || "") !== ""; });
    };
    var readInputs = function () {
      var m = String(cond.machine);
      $$("[data-cond-field]", fields).forEach(function (inp) {
        cond.byMachine[m][inp.getAttribute("data-cond-field")] = inp.value;
      });
      if (cond.injPs) {
        $$("[data-injps-row]", fields).forEach(function (inp) {
          var rk = inp.getAttribute("data-injps-row"), col = inp.getAttribute("data-injps-col");
          if (!cond.injPs[m]) cond.injPs[m] = {};
          if (!cond.injPs[m][rk]) cond.injPs[m][rk] = { p: "", s: "" };
          cond.injPs[m][rk][col] = inp.value;
        });
      }
    };
    var renderButtons = function () {
      grid.innerHTML = MACHINES.map(function (m) {
        var selected = m === cond.machine;
        var saved = cond.savedMachines.indexOf(m) >= 0 || (cond.injPsSavedMachines || []).indexOf(m) >= 0 || !!cond.dirty[String(m)] || !!(cond.injPsDirty && cond.injPsDirty[String(m)]);
        var data = hasCondData(m);
        return '<button type="button" class="cond-machine-btn ' + (data ? "has-data" : "no-data") + '" data-cond-machine="' + m + '" aria-pressed="' + (selected ? "true" : "false") + '" aria-label="' + attr(biText(data ? "ed.condMachineAriaHas" : "ed.condMachineAriaNo", { m: m })) + '">' + m + '호기' +
          (saved ? '<span class="dot saved" aria-hidden="true"></span>' : '') +
          (data ? '<span class="dot data" aria-hidden="true"></span>' : '') + '</button>';
      }).join("");
      $$(".cond-machine-btn", grid).forEach(function (btn) {
        btn.addEventListener("click", function () {
          var next = Number(btn.getAttribute("data-cond-machine"));
          if (next === cond.machine) return;
          readInputs();
          cond.machine = next;
          if (err) { err.hidden = true; err.textContent = ""; }
          renderButtons(); renderFields();
        });
      });
    };
    var renderFields = function () {
      var m = cond.machine, mKey = String(m);
      var data = hasCondData(m);
      var saved = cond.savedMachines.indexOf(m) >= 0;
      if (status) status.textContent = biText(cond.dirty[mKey] ? "ed.condStatusDirty" : saved ? "ed.condStatusSaved" : data ? "ed.condStatusSheet" : "ed.condStatusNone", { m: m });
      if (warning) warning.innerHTML = !data ? '<p class="cond-warning">' + bi("ed.condWarn", { m: m }) + '</p>' : "";
      fields.innerHTML = CONDITION_GROUPS.map(function (group) {
        var gHtml = '<div class="cond-group"><h3>' + bi(group.tk) + '</h3><div class="cond-fields">' + condFieldsInnerHtml(group, cond.byMachine[mKey] || {}, m, (cond.hist && cond.hist[mKey]) || {}) + '</div></div>';
        /* 인젝션 압,속 (압력% | 속도%) card sits right below 위치 설정 */
        if (group.tk === "cond.g1") gHtml += injPsCardHtml(m, (cond.injPs && cond.injPs[mKey]) || null);
        return gHtml;
      }).join("");
      $$("[data-cond-field]", fields).forEach(function (inp) {
        inp.addEventListener("input", function () {
          var key = inp.getAttribute("data-cond-field");
          cond.byMachine[mKey][key] = inp.value;
          cond.dirty[mKey] = true;
          if (inp.classList) inp.classList.toggle("has-unit", condHasUnit(inp.value, inp.getAttribute("data-cond-unit") || "cf.pctUnit"));
          if (key === "rubberInj") {
            d.machineText[mKey] = inp.value;
            var mInput = document.querySelector('[data-machine-input="' + m + '"]');
            if (mInput) mInput.value = inp.value;
          }
          if (status) status.textContent = biText("ed.condStatusDirty", { m: m });
          if (onDirty) onDirty();
          renderButtons();
        });
      });
      $$("[data-injps-row]", fields).forEach(function (inp) {
        inp.addEventListener("input", function () {
          var rk = inp.getAttribute("data-injps-row"), col = inp.getAttribute("data-injps-col");
          if (!cond.injPs[mKey]) cond.injPs[mKey] = {};
          if (!cond.injPs[mKey][rk]) cond.injPs[mKey][rk] = { p: "", s: "" };
          cond.injPs[mKey][rk][col] = inp.value;
          cond.injPsDirty[mKey] = true;
          inp.classList.toggle("has-unit", String(inp.value || "").indexOf("%") >= 0);
          if (status) status.textContent = biText("ed.condStatusDirty", { m: m });
          if (onDirty) onDirty();
          renderButtons();
        });
      });
    };
    renderButtons();
    renderFields();
  }

  function renderItemEditorView() {
    var app = $("#app");
    var ed = state.editItem;
    var item = ed.id == null ? null : ITEM_BY_ID.get(Number(ed.id));
    if (!item) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="editor-cancel">← ' + bi("ed.back") + '</button><div class="message-card" style="margin-top:12px">' + bi("ed.notFound") + '</div></main>';
      return;
    }
    if (!ed.draft || ed.draft.id !== item.id) {
      ed.draft = buildEditorDraft(item.id);
      ed.savedMsg = false;
      ed.formError = "";
    }
    var d = ed.draft;
    var tab = ed.tab === "p1" || ed.tab === "p2" ? ed.tab : "basic";
    ed.tab = tab;

    var tabsHtml = '<div class="ed-tabs" role="tablist" aria-label="' + attr(biText("ed.tabsAria")) + '">' +
      [["basic", "ed.tabBasic"], ["p1", "ed.tabP1"], ["p2", "ed.tabP2"]].map(function (t) {
        return '<button type="button" class="ed-tab" role="tab" data-ed-tab="' + t[0] + '" aria-selected="' + (tab === t[0] ? "true" : "false") + '">' + bi(t[1]) + '</button>';
      }).join("") + '</div>';

    var body = tab === "p1" ? editorP1Html(item, d) : (tab === "p2" ? editorP2Html(item, d) : editorBasicHtml(item, d));

    var machSel = '<label class="ed-mach-sel-l" for="ed-machine-sel">' + bi("ed.machineSelect") + '</label>' +
      '<span class="ed-mach-wrap"><select id="ed-machine-sel" class="ed-machine-sel" data-ed-machine aria-label="' + attr(biText("ed.machineSelect")) + '">' + checkMachineOptions(d.machine) + '</select></span>';
    var quickbar = '<div class="ed-quickbar">' + (tab === "basic" ? '<span class="spacer"></span>' : machSel + '<span class="spacer"></span>') +
      '<button type="button" class="ed-preview-btn" data-action="editor-preview">▤ ' + bi("ed.previewBtn") + '</button></div>';

    app.innerHTML = '<main class="page ed-page">' +
      '<div class="ed-top">' +
        '<button type="button" class="btn-back ed-back" data-action="editor-cancel">← ' + bi(ed.returnTo === "detail" ? "ed.back" : "dc.back") + '</button>' +
        '<div class="ed-top-main"><p class="ed-code">' + esc(item.code) + '</p>' + (clean(item.name) ? '<p class="ed-name">' + esc(clean(item.name)) + '</p>' : '') + '</div>' +
        refreshBtnHtml("rf-ed") +
        '<div class="ed-state-col">' +
          '<span class="ed-dirty" id="ed-dirty"' + (d.dirty ? "" : " hidden") + '>● ' + bi("ed.unsaved") + '</span>' +
          '<span class="ed-saved" id="ed-saved-badge"' + (ed.savedMsg && !d.dirty ? "" : " hidden") + '>' + bi("ed.savedBadge") + '</span>' +
        '</div>' +
      '</div>' +
      tabsHtml + quickbar +
      '<div id="ed-body">' + body + '</div>' +
      '<p class="form-error-box" id="form-error" role="alert"' + (ed.formError ? "" : " hidden") + '>' + esc(ed.formError || "") + '</p>' +
      '<div class="sticky-actions ed-sticky">' +
        '<button type="button" class="btn btn-ghost" data-action="editor-cancel">' + bi("ed.cancel") + '</button>' +
        '<button type="button" class="btn btn-gold" id="save-item">' + bi("ed.save") + '</button>' +
      '</div>' +
      '</main>';

    var bodyEl = $("#ed-body");
    if (bodyEl) {
      $$("input, textarea, select", bodyEl).forEach(function (el) {
        el.addEventListener("input", function () {
          markEditorDirty();
          if (el.getAttribute("data-std-key")) updateUnitChip(el);
        });
        el.addEventListener("change", function () { markEditorDirty(); });
      });
    }

    /* active machine select (1P / 2P quickbar) */
    var edMach = $("#ed-machine-sel");
    if (edMach && edMach.addEventListener) {
      edMach.addEventListener("change", function () { changeEditorMachine(edMach.value); });
    }

    /* year / month selects (2P) */
    var fy = $("#chk-f-year"), fm = $("#chk-f-month");
    if (fy && fy.addEventListener && d.check) {
      fy.addEventListener("change", function () {
        var cur = d.check.ym || d.check.model.ym;
        d.check.ym = { y: Number(fy.value), m: cur.m };
        markEditorDirty();
      });
    }
    if (fm && fm.addEventListener && d.check) {
      fm.addEventListener("change", function () {
        var cur = d.check.ym || d.check.model.ym;
        d.check.ym = { y: cur.y, m: Number(fm.value) };
        markEditorDirty();
      });
    }

    if (tab === "p1") bindEditorCond(d, markEditorDirty);

    if (tab === "basic") {
      $$('input[type="file"][id^="std-photo-"]').forEach(function (input) {
        input.addEventListener("change", function () {
          var kind = input.id === "std-photo-mold" ? "mold" : "product";
          var file = input.files && input.files[0];
          var photoError = $("#photo-error");
          if (photoError) { photoError.hidden = true; photoError.textContent = ""; }
          input.value = "";
          if (!file) return;
          if (["image/jpeg", "image/png", "image/webp"].indexOf(file.type) < 0) {
            if (photoError) { photoError.textContent = biText("se.errType"); photoError.hidden = false; }
            return;
          }
          compressImageFile(file, 1400, 0.82).then(function (dataUrl) {
            captureEditorDraft();
            d.photos[kind] = dataUrl;
            markEditorDirty();
            render();
            toast(biText("se.photoAdded"));
          }).catch(function () {
            if (photoError) { photoError.textContent = biText("se.errRead"); photoError.hidden = false; }
          });
        });
      });
      var rmMold = $("#std-photo-remove-mold"), rmProd = $("#std-photo-remove-product");
      if (rmMold && rmMold.addEventListener) rmMold.addEventListener("click", function () { captureEditorDraft(); d.photos.mold = ""; markEditorDirty(); render(); });
      if (rmProd && rmProd.addEventListener) rmProd.addEventListener("click", function () { captureEditorDraft(); d.photos.product = ""; markEditorDirty(); render(); });
      var addExtra = $("#add-extra");
      if (addExtra && addExtra.addEventListener) addExtra.addEventListener("click", function () { captureEditorDraft(); d.extras.push({ label: "", value: "" }); markEditorDirty(); render(); });
      $$("[data-extra-del]").forEach(function (btn) {
        btn.addEventListener("click", function () { captureEditorDraft(); d.extras.splice(Number(btn.getAttribute("data-extra-del")), 1); markEditorDirty(); render(); });
      });
    }

    var saveBtn = $("#save-item");
    if (saveBtn && saveBtn.addEventListener) {
      saveBtn.addEventListener("click", function () {
        if (saveItemEditorDraft()) { render(); window.scrollTo(0, 0); }
      });
    }
  }

  function deleteUserItem(id) {
    if (!authIsUnlocked()) { openDataCenter(); return; }
    lsRemove("user_items:" + id);
    lsRemove("cond_patch:" + id);
    lsRemove("inj_ps_patch:" + id);
    lsRemove("std_patch:" + id);
    lsRemove("item_patch:" + id);
    lsRemove("check_patch:" + id);
    reloadData();
    state.dc.savedMsg = biText("ed.deleted");
    state.view = "dataCenter";
    closeZoom();
    render();
    window.scrollTo(0, 0);
    toast(biText("ed.deleted"));
  }

  /* ═══════════════════════════════════════════════════════════════
     STANDARD EDITOR (성형작업표준서 form)
     ═══════════════════════════════════════════════════════════════ */
  var STD_SECTIONS = [
    { tk: "se.sec1", fields: [
      { key: "car", k: "sl.car" }, { key: "name", k: "sl.name" }, { key: "code", k: "sl.code", wide: true },
      { key: "equipment", k: "sl.equipment" }, { key: "processNo", k: "sl.processNo" }, { key: "processName", k: "sl.processName" },
      { key: "material", k: "sl.material" }, { key: "cycleTime", k: "sl.cycleTime" }, { key: "prodPerHour", k: "sl.prodPerHour" },
      { key: "cv", k: "sl.cv" }, { key: "yearlyQty", k: "sl.yearlyQty" }, { key: "written", k: "sl.written" },
      { key: "reviewed", k: "sl.reviewed" }, { key: "approved", k: "sl.approved" }, { key: "distribution", k: "sl.distribution" }
    ] },
    { tk: "se.sec2", fields: [
      { key: "revision", k: "sl.revision" }, { key: "revisionDate", k: "sl.revisionDate" }, { key: "revisionReason", k: "sl.revisionReason", wide: true },
      { key: "revisionConfirm", k: "sl.confirm" }, { key: "revisionNote", k: "sl.note" }
    ] },
    { tk: "se.sec3", fields: [
      { key: "heatUpper", k: "se.heatUpper" }, { key: "heatLower", k: "se.heatLower" }, { key: "heatMethod", k: "se.heatMethod" },
      { key: "moldTempUpper", k: "se.moldTempUpper" }, { key: "moldTempLower", k: "se.moldTempLower" }, { key: "moldTempMethod", k: "se.moldTempMethod" },
      { key: "chamberTemp", k: "sl.chamberTemp" }, { key: "chamberMethod", k: "se.chamberMethod" }, { key: "sprueTemp", k: "sl.sprueTemp" },
      { key: "sprueMethod", k: "se.sprueMethod" }, { key: "cureTime", k: "sl.cureTime" }, { key: "cureMethod", k: "se.cureMethod" },
      { key: "injectionPressure", k: "sl.injPressure" }, { key: "injectionPressureMethod", k: "se.injPressureMethod" },
      { key: "moldOpenTime", k: "sl.moldOpenTime" }, { key: "moldOpenMethod", k: "se.moldOpenMethod" }
    ] },
    { tk: "se.sec4", fields: [
      { key: "meterTotal", k: "sl.meterTotal" }, { key: "meter1", k: "se.meter1" }, { key: "meter2", k: "se.meter2" },
      { key: "meter3", k: "se.meter3" }, { key: "meterMethod", k: "se.meterMethod" }, { key: "chargeTime", k: "sl.chargeTime" },
      { key: "chargeMethod", k: "se.chargeMethod" }, { key: "injectionTime", k: "sl.injTime" }, { key: "injectionTimeMethod", k: "se.injTimeMethod" },
      { key: "inj1a", k: "se.inj1a" }, { key: "inj1b", k: "se.inj1b" }, { key: "inj2a", k: "se.inj2a" },
      { key: "inj2b", k: "se.inj2b" }, { key: "inj3a", k: "se.inj3a" }, { key: "inj3b", k: "se.inj3b" },
      { key: "gasVent", k: "sl.gasVent" }, { key: "nozzle", k: "sl.nozzle" }
    ] }
  ];
  var STD_INSPECTION_COLS = [
    { suffix: "Item", k: "sl.item" }, { suffix: "Spec", k: "sl.condSpec" }, { suffix: "Method", k: "sl.checkMethod" },
    { suffix: "Cycle", k: "sl.cycle" }, { suffix: "Action", k: "sl.action" }
  ];
  var STD_ALL_KEYS = [];
  STD_SECTIONS.forEach(function (s) { s.fields.forEach(function (f) { STD_ALL_KEYS.push(f.key); }); });
  [1, 2, 3, 4].forEach(function (n) { STD_INSPECTION_COLS.forEach(function (c) { STD_ALL_KEYS.push("insp" + n + c.suffix); }); });
  STD_ALL_KEYS.push("abnormal", "important");

  function compressImageFile(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error("read")); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error("image")); };
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width;
            var h = img.naturalHeight || img.height;
            var scale = Math.min(1, maxDim / Math.max(w, h));
            w = Math.max(1, Math.round(w * scale));
            h = Math.max(1, Math.round(h * scale));
            var canvas = document.createElement("canvas");
            canvas.width = w; canvas.height = h;
            var ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", quality));
          } catch (e) { reject(e); }
        };
        img.src = String(fr.result || "");
      };
      fr.readAsDataURL(file);
    });
  }

  /* Same values the print sheet shows: a saved field (even blank) wins,
     otherwise the sheet's printed template, otherwise the item's own
     car/name/code/rubber/C/V. Prefilling these in the editor means a plain
     save never blanks out the sheet's template texts by accident. */
  function initialStandardFields(item, fields) {
    var fallbacks = {
      car: clean(item.car), name: clean(item.name), code: item.code,
      material: clean(item.rubber), cv: clean(item.cv), processName: "성형"
    };
    var out = {};
    STD_ALL_KEYS.forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(fields, key)) out[key] = fields[key] == null ? "" : fields[key];
      else if (Object.prototype.hasOwnProperty.call(STD_TEMPLATE, key)) out[key] = STD_TEMPLATE[key];
      else out[key] = fallbacks[key] != null ? fallbacks[key] : "";
    });
    return out;
  }

  function renderStandardEditor() {
    var app = $("#app");
    var id = state.editStandard.id;
    var item = ITEM_BY_ID.get(id);
    if (!item) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="std-editor-cancel">← ' + bi("ed.back") + '</button><div class="message-card" style="margin-top:12px">' + bi("ed.notFound") + '</div></main>';
      return;
    }
    var std = getStandard(id);
    var values = initialStandardFields(item, std.fields);
    var photos = { mold: std.moldPhotoData || "", product: std.productPhotoData || "" };

    var fieldHtml = function (f) {
      var val = values[f.key] != null ? values[f.key] : "";
      return '<label class="std-field' + (f.wide ? " wide" : "") + '"><span class="sl">' + bi(f.k) + '</span><input id="std-' + f.key + '" type="text" data-std-key="' + f.key + '" aria-label="' + attr(biText(f.k)) + '" autocomplete="off" value="' + attr(val) + '"></label>';
    };

    var html = '<main class="page"><div class="detail-top"><button type="button" class="btn-back" data-action="std-editor-cancel">← ' + bi("ed.cancel") + '</button><span class="spacer"></span>' + refreshBtnHtml() + '</div>' +
      '<section class="form-card">' +
        '<h2>' + bi("std.title") + ' <span class="mono" style="font-size:16px">' + esc(item.code) + '</span></h2>' +
        (clean(item.name) ? '<p class="form-sub">' + esc(clean(item.name)) + '</p>' : '') +
        '<p class="form-sub">' + bi("se.sub") + '</p>' +
        STD_SECTIONS.map(function (section) {
          return '<h3 class="std-section-title">' + bi(section.tk) + '</h3><div class="std-fields">' + section.fields.map(fieldHtml).join("") + '</div>';
        }).join("") +

        '<h3 class="std-section-title">' + bi("se.secPhotos") + '</h3>' +
        '<div class="photo-edit-grid">' +
          '<div class="photo-edit-card" id="photo-card-mold"><h4>' + bi("se.moldPhoto") + '</h4><div id="photo-preview-mold"></div>' +
            '<div class="photo-btns"><label class="file-label">' + bi("se.addPhoto") + '<input type="file" id="std-photo-mold" accept="image/jpeg,image/png,image/webp" aria-label="' + attr(biText("se.photoMoldAria")) + '"></label>' +
            '<button type="button" class="btn btn-danger btn-sm" id="std-photo-remove-mold" hidden>' + bi("se.removePhoto") + '</button></div></div>' +
          '<div class="photo-edit-card" id="photo-card-product"><h4>' + bi("se.productPhoto") + '</h4><div id="photo-preview-product"></div>' +
            '<div class="photo-btns"><label class="file-label">' + bi("se.addPhoto") + '<input type="file" id="std-photo-product" accept="image/jpeg,image/png,image/webp" aria-label="' + attr(biText("se.photoProductAria")) + '"></label>' +
            '<button type="button" class="btn btn-danger btn-sm" id="std-photo-remove-product" hidden>' + bi("se.removePhoto") + '</button></div></div>' +
        '</div>' +
        '<p class="field-error" id="photo-error" role="alert" hidden></p>' +

        '<h3 class="std-section-title">' + bi("se.secInsp") + '</h3>' +
        [1, 2, 3, 4].map(function (n) {
          return '<div class="photo-edit-card" style="margin-top:8px"><p class="xs bold muted" style="margin:0">NO ' + n + '</p><div class="std-fields">' +
            STD_INSPECTION_COLS.map(function (c) {
              return fieldHtml({ key: "insp" + n + c.suffix, k: c.k, wide: c.suffix === "Item" });
            }).join("") + '</div></div>';
        }).join("") +

        '<div class="stack" style="margin-top:14px">' +
          '<label class="std-field"><span class="sl" style="font-size:14px;font-weight:800;color:var(--text)">' + bi("se.abnormal") + ' <span class="muted" style="font-weight:500">' + bi("se.abnormalSub") + '</span></span><textarea id="std-abnormal" data-std-key="abnormal" aria-label="' + attr(biText("se.abnormal")) + '" rows="5" class="textarea">' + esc(values.abnormal) + '</textarea></label>' +
          '<label class="std-field"><span class="sl" style="font-size:14px;font-weight:800;color:var(--text)">' + bi("se.important") + ' <span class="muted" style="font-weight:500">' + bi("se.importantSub") + '</span></span><textarea id="std-important" data-std-key="important" aria-label="' + attr(biText("se.important")) + '" rows="4" class="textarea">' + esc(values.important) + '</textarea></label>' +
        '</div>' +
        '<p class="form-error-box" id="std-error" role="alert" hidden></p>' +
        '<div class="sticky-actions"><button type="button" class="btn btn-gold" id="save-standard">' + bi("ed.save") + '</button><button type="button" class="btn btn-ghost" data-action="std-editor-cancel">' + bi("ed.cancel") + '</button></div>' +
      '</section></main>';

    app.innerHTML = html;

    function renderPhoto(kind) {
      var preview = $("#photo-preview-" + kind);
      var removeBtn = $("#std-photo-remove-" + kind);
      var label = biText(kind === "mold" ? "se.moldPhoto" : "se.productPhoto");
      if (photos[kind]) {
        preview.innerHTML = '<img src="' + attr(photos[kind]) + '" alt="' + attr(label) + '">';
        removeBtn.hidden = false;
      } else {
        preview.innerHTML = '<p class="photo-none">' + bi("se.noPhoto") + '</p>';
        removeBtn.hidden = true;
      }
    }
    renderPhoto("mold"); renderPhoto("product");
    $("#std-photo-remove-mold").addEventListener("click", function () { photos.mold = ""; renderPhoto("mold"); });
    $("#std-photo-remove-product").addEventListener("click", function () { photos.product = ""; renderPhoto("product"); });

    $$('input[type="file"][id^="std-photo-"]', app).forEach(function (input) {
      input.addEventListener("change", function () {
        var kind = input.id === "std-photo-mold" ? "mold" : "product";
        var file = input.files && input.files[0];
        var photoError = $("#photo-error");
        photoError.hidden = true; photoError.textContent = "";
        input.value = "";
        if (!file) return;
        if (["image/jpeg", "image/png", "image/webp"].indexOf(file.type) < 0) {
          photoError.textContent = biText("se.errType");
          photoError.hidden = false;
          return;
        }
        compressImageFile(file, 1400, 0.82).then(function (dataUrl) {
          photos[kind] = dataUrl;
          renderPhoto(kind);
          toast(biText("se.photoAdded"));
        }).catch(function () {
          photoError.textContent = biText("se.errRead");
          photoError.hidden = false;
        });
      });
    });

    $("#save-standard").addEventListener("click", function () {
      var out = {};
      STD_ALL_KEYS.forEach(function (key) {
        var el = document.querySelector('[data-std-key="' + key + '"]');
        out[key] = el ? el.value : "";
      });
      var patch = { fields: out, moldPhotoData: photos.mold || "", productPhotoData: photos.product || "", updatedAt: new Date().toISOString() };
      if (!lsSetJSON("std_patch:" + id, patch)) return;
      recordAccessLog("edit_save", { code: item.code, name: clean(item.name) });
      toast(biText("ed.savedToast"));
      state.dc.savedMsg = biText("se.saved", { code: item.code });
      state.view = "dataCenter";
      render();
      window.scrollTo(0, 0);
    });
  }


  /* ═══════════════════════════════════════════════════════════════
     CHECK SHEET (체크시트) — the exact Excel sheet grid (merged cells kept)
     ═══════════════════════════════════════════════════════════════ */
  /* ── Auto-generated 체크시트 for items that have no separate Drive check workbook.
     Uses only the item's own real values (standard fields / Excel-grid prefill);
     genuinely missing values stay blank. ── */
  function autoCheckSheet(id, machine) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var t = SEED.checkTemplate;
    if (!t || !t.g) return null;
    var g = t.g.map(function (r) { return r.slice(); });
    var full = getItemFull(id);
    var std = getStandard(id);
    /* The active 71–90호기 machine — the exact same machine the 성형조건표
       (Page 1) is built with (callers pass st.machine / the sheet selector /
       the search machine). Passing it into standardPrefillFields keeps
       Page 2 identical to Page 1 instead of always falling back to the
       first recorded machine (autoCheckSheet previously passed hardcoded 0). */
    var f = standardPrefillFields(item, std.fields, full, machine || 0);
    var setc = function (r, c, v) {
      while (g.length <= r) g.push([]);
      while ((g[r] || []).length <= c) g[r].push("");
      g[r][c] = v == null ? "" : String(v);
    };
    var now = new Date();
    var ym = now.getFullYear() + "년" + (now.getMonth() + 1);
    var car = clean(f.car) || clean(item.car);
    var code = clean(f.code) || clean(item.code);
    var name = clean(f.name) || clean(item.name);
    var material = clean(f.material) || clean(item.rubber);
    var eq = clean(f.equipment);
    setc(0, 2, ym);
    setc(0, 20, car);
    setc(1, 20, code);
    setc(2, 20, name);
    setc(3, 20, eq);
    /* Steering 2026-12-24 #9034: the auto sheet's 규격 cells carry the same
       tolerance format as Page 1 (175 ± 5 ℃ / 360 ± 20 초); an explicit ±
       or range is kept untouched by fmtTemp/fmtCure. */
    setc(5, 3, fmtTemp(clean(f.heatUpper)));
    setc(8, 3, fmtTemp(clean(f.heatLower)));
    setc(11, 3, fmtCure(clean(f.cureTime)));
    setc(14, 3, fmtPressure(clean(f.injectionPressure)));
    setc(17, 3, material);
    setc(20, 3, clean(f.insp6Item) || "마모리,양부족미가류, 과가류 없을것");
    [5, 8, 11, 14, 17, 20].forEach(function (r) { setc(r, 5, "3회/일"); });
    /* Auto sheets match the PDF's exact six inspection rows — omit the
       template's generic rows 8/9 unless the user actually patches them. */
    g[23] = []; g[24] = [];
    return {
      id: Number(id), name: "자주", grid: g, merges: (t.m || []).map(function (x) { return x.slice(); }),
      patched: false, auto: true,
      meta: { car: car, code: code, name: name, equipment: eq }
    };
  }

  /* ── Page 2 월/년 (year & month) ────────────────────────────────
     Defaults to TODAY's year and month (never a stale Excel header such
     as 2022년 7) and can be changed from the Page 2 picker, the zoom
     overlay toolbar and the Data Center 체크시트 form. Saved per item as
     check_ym:<id> so it survives reloads, print and JSON backup. */
  function currentCheckYM() {
    var now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1 };
  }
  function getCheckYM(id) {
    var saved = lsGetJSON("check_ym:" + id);
    if (saved && isFinite(Number(saved.y)) && isFinite(Number(saved.m))) {
      var y = Math.round(Number(saved.y)), m = Math.round(Number(saved.m));
      if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) return { y: y, m: m };
    }
    return currentCheckYM();
  }
  function checkYMText(id) {
    var v = getCheckYM(id);
    return v.y + "년 " + v.m;
  }
  function setCheckYM(id, y, m) {
    y = Math.round(Number(y)); m = Math.round(Number(m));
    if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12)) return;
    lsSetJSON("check_ym:" + id, { y: y, m: m, updatedAt: new Date().toISOString() });
  }
  function checkYearOptions(sel) {
    var out = "";
    for (var yy = sel - 2; yy <= sel + 3; yy++) out += '<option value="' + yy + '"' + (yy === sel ? " selected" : "") + '>' + yy + '년</option>';
    return out;
  }
  function checkMonthOptions(sel) {
    var out = "";
    for (var mm = 1; mm <= 12; mm++) out += '<option value="' + mm + '"' + (mm === sel ? " selected" : "") + '>' + mm + '월</option>';
    return out;
  }
  function checkMachineOptions(sel) {
    var out = "";
    for (var m = 71; m <= 90; m++) out += '<option value="' + m + '"' + (Number(sel) === m ? " selected" : "") + '>' + m + '호기</option>';
    return out;
  }
  /* ── Active machine (71–90호기) chosen on the check sheet ──
     Defaults to the machine selected during search (state.detail.machine /
     state.home.machine) — or the item's own machine — and can be changed
     from the 71–90호기 dropdown beside YYYY년 / MM월. Saved per item as
     check_machine:<id> so it survives reloads, print and JSON backup. */
  function getCheckMachine(id, preferred) {
    var item = ITEM_BY_ID.get(Number(id));
    return resolveActiveMachine(item, preferred || 0);
  }
  function setCheckMachine(id, m) {
    id = Number(id);
    m = Math.round(Number(m));
    if (!isFinite(id) || !isValidMachineNo(m)) return false;
    if (!lsSetJSON("check_machine:" + id, { m: m, updatedAt: new Date().toISOString() })) return false;
    if (state.standard && Number(state.standard.id) === id) state.standard.machine = m;
    if (state.detail && Number(state.detail.id) === id) state.detail.machine = m;
    return true;
  }
  /* Compact native <select> trio — YYYY년 / MM월 / 71–90호기 (hidden in print). */
  function checkYMSelectHtml(id, scope, preferredMachine) {
    var v = getCheckYM(id);
    var sc = attr(scope);
    var machine = getCheckMachine(id, preferredMachine || 0);
    return '<span class="chk-ym-pill" data-chk-ym-pill="' + sc + '">' +
      '<select class="chk-ym-sel" data-chk-ym-year="' + Number(id) + '" data-chk-ym-scope="' + sc + '" aria-label="' + attr(biText("cs.yearAria")) + '">' + checkYearOptions(v.y) + '</select>' +
      '<select class="chk-ym-sel" data-chk-ym-month="' + Number(id) + '" data-chk-ym-scope="' + sc + '" aria-label="' + attr(biText("cs.monthAria")) + '">' + checkMonthOptions(v.m) + '</select>' +
      '<select class="chk-ym-sel chk-machine-sel" data-chk-machine="' + Number(id) + '" data-chk-machine-scope="' + sc + '" aria-label="' + attr(biText("home.machineHead")) + '">' + checkMachineOptions(machine) + '</select>' +
      '</span>';
  }
  /* Sync every Page 2 title on screen to the saved year/month. */
  function refreshCheckYMTitles() {
    var st = state.standard || {};
    var id = state.view === "checkSheet" && state.checkSheet ? state.checkSheet.id : st.id;
    if (id == null) return;
    var txt = checkYMText(id);
    $$(".p2-year").forEach(function (el) { el.textContent = txt; });
  }
  /* Re-render both sheets of the standard view (inline + overlay) after the
     machine dropdown changed, keeping the current zoom of the overlay. */
  function syncCheckMachineUI(id, m) {
    id = Number(id);
    $$("select[data-chk-machine]").forEach(function (sel) {
      if (Number(sel.getAttribute("data-chk-machine")) === id) {
        try { sel.value = String(m); } catch (e) {}
      }
    });
    if (state.view === "standard" && Number(state.standard.id) === id) {
      var st = state.standard;
      st.machine = m;
      var ctx = standardContext(st.id, st.machine || 0);
      if (ctx) {
        var slot = $("#print-sheet-slot");
        if (slot) {
          slot.innerHTML = stdSheetWrapHtml(stdPreviewInnerHtml(ctx, st), "inline");
          state.stdZoom.inline = 1;
          applyStdZoom("inline");
        }
      }
      if ($("#std-zoom")) {
        var keepZoom = state.stdZoom.overlay || 1;
        openStdZoom();
        setStdZoom("overlay", keepZoom);
      }
    } else if (state.view === "checkSheet" && state.checkSheet && Number(state.checkSheet.id) === id) {
      var ctx2 = checkContext(id, m);
      if (ctx2) {
        var sh = $("#chk-sheet");
        if (sh) sh.innerHTML = ctx2.html;
        fitCheckSheets();
        var badge = $("#chk-ym-badge");
        if (badge) badge.textContent = getCheckYM(id).y + "년 " + getCheckYM(id).m + "월 · " + m + "호기";
        if ($("#std-zoom")) {
          var keep2 = state.stdZoom.overlay || 1;
          openChkZoom();
          setStdZoom("overlay", keep2);
        }
      }
    }
  }
  /* Listen to every year/month/machine <select> inside root. */
  function bindCheckYMSelects(root) {
    if (!root || !root.querySelectorAll) return;
    var sels = root.querySelectorAll("select[data-chk-ym-year], select[data-chk-ym-month]");
    for (var i = 0; i < sels.length; i++) {
      (function (sel) {
        if (sel._chkYMBound) return;
        sel._chkYMBound = true;
        sel.addEventListener("change", function () {
          var id = Number(sel.getAttribute("data-chk-ym-year") || sel.getAttribute("data-chk-ym-month"));
          var scope = sel.getAttribute("data-chk-ym-scope") || "";
          var pill = sel.parentNode;
          var yEl = pill && pill.querySelector ? pill.querySelector('select[data-chk-ym-year]') : null;
          var mEl = pill && pill.querySelector ? pill.querySelector('select[data-chk-ym-month]') : null;
          if (!yEl || !mEl) return;
          setCheckYM(id, yEl.value, mEl.value);
          refreshCheckYMTitles();
        });
      })(sels[i]);
    }
    var msels = root.querySelectorAll("select[data-chk-machine]");
    for (var j = 0; j < msels.length; j++) {
      (function (sel) {
        if (sel._chkMachineBound) return;
        sel._chkMachineBound = true;
        sel.addEventListener("change", function () {
          var id = Number(sel.getAttribute("data-chk-machine"));
          var m = Number(sel.value);
          if (!setCheckMachine(id, m)) return;
          syncCheckMachineUI(id, m);
        });
      })(msels[j]);
    }
  }
  function getCheckSheet(id, machine) {
    var seed = (SEED.standards || {})[String(id)] || null;
    var base = seed && seed.check ? seed.check : null;
    var patch = lsGetJSON("check_patch:" + id);
    var grid = null, merges = null, sheetName = "자주", isAuto = false, meta = null;
    if (patch && patch.grid && patch.grid.length) {
      grid = patch.grid; merges = patch.merges || []; sheetName = patch.sheet || sheetName;
    } else if (base) {
      grid = base.g; merges = base.m; sheetName = base.s || sheetName;
    } else {
      var aut = autoCheckSheet(id, machine);
      if (!aut) return null;
      grid = aut.grid; merges = aut.merges; sheetName = aut.name; isAuto = true; meta = aut.meta;
    }
    var g = grid.map(function (r) { return Array.isArray(r) ? r.slice() : []; });
    var m = (merges || []).map(function (x) { return x.slice(); });
    if (patch && patch.cells) {
      Object.keys(patch.cells).forEach(function (key) {
        var parts = String(key).split(",");
        var r = Number(parts[0]), c = Number(parts[1]);
        if (!isFinite(r) || !isFinite(c) || r < 0 || c < 0) return;
        while (g.length <= r) g.push([]);
        while ((g[r] || []).length <= c) g[r].push("");
        g[r][c] = patch.cells[key] == null ? "" : String(patch.cells[key]);
      });
    }
    return { id: Number(id), name: sheetName, grid: g, merges: m, patched: !!(patch && patch.cells && Object.keys(patch.cells).length), auto: isAuto, meta: meta };
  }

  function checkBaseGrid(id, machine) {
    var seed = (SEED.standards || {})[String(id)] || null;
    var patch = lsGetJSON("check_patch:" + id);
    if (patch && patch.grid && patch.grid.length) return patch.grid;
    if (seed && seed.check) return seed.check.g;
    var aut = autoCheckSheet(id, machine);
    return aut ? aut.grid : null;
  }

  function nl2br(v) { return esc(v).replace(/\n/g, "<br>"); }

  /* The editable raw-Excel grid (used by the Data Center check editor). */
  function checkSheetRawHtml(check, opts) {
    opts = opts || {};
    var g = check.grid || [], merges = check.merges || [];
    var span = {}, covered = {};
    merges.forEach(function (m) {
      var r = m[0], c = m[1], rs = Math.max(1, m[2] || 1), cs = Math.max(1, m[3] || 1);
      span[r + "," + c] = [rs, cs];
      for (var i = 0; i < rs; i++) for (var j = 0; j < cs; j++) if (i || j) covered[(r + i) + "," + (c + j)] = 1;
    });
    var rows = g.length, cols = 0;
    g.forEach(function (r) { cols = Math.max(cols, (r || []).length); });
    merges.forEach(function (m) { cols = Math.max(cols, (m[1] || 0) + (m[3] || 1)); });
    var html = '<table class="chk-table"><tbody>';
    for (var r = 0; r < rows; r++) {
      html += '<tr>';
      for (var c = 0; c < cols; c++) {
        var k = r + "," + c;
        if (covered[k]) continue;
        var sp = span[k] || [1, 1];
        var txt = (g[r] && g[r][c] != null) ? String(g[r][c]) : "";
        var cls = "chk-td" + (r <= 4 ? " chk-top" : "") + (txt ? " chk-has" : "");
        var attrs = sp[0] > 1 ? ' rowspan="' + sp[0] + '"' : "";
        if (sp[1] > 1) attrs += ' colspan="' + sp[1] + '"';
        if (opts.edit) {
          html += '<td class="' + cls + ' chk-edit-td"' + attrs + '><textarea class="chk-in" data-chk-r="' + r + '" data-chk-c="' + c + '" rows="' + Math.min(4, Math.max(1, Math.ceil((txt.length || 1) / 14))) + '" aria-label="' + attr(biText("cs.title") + " " + (r + 1) + "-" + (c + 1)) + '">' + esc(txt) + '</textarea></td>';
        } else {
          html += '<td class="' + cls + '"' + attrs + '>' + (txt ? nl2br(txt) : "") + '</td>';
        }
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    return html;
  }

  /* Where the 설비명 value cell sits in a check grid (same lookup as
     checkFormModel.findMeta, falling back to row 3 / column 20 — the
     template layout). Used to tell whether the user explicitly saved a
     check_patch override for that cell. */
  function findEquipCellPos(grid) {
    for (var r = 0; r < Math.min(5, grid.length); r++) {
      var row = grid[r] || [];
      for (var c = 0; c < row.length; c++) {
        var t = String(row[c] == null ? "" : row[c]).replace(/\s+/g, " ").trim();
        if (t.indexOf("설비명") < 0) continue;
        for (var c2 = c + 1; c2 < Math.min(row.length, c + 7); c2++) {
          var vv = String(row[c2] == null ? "" : row[c2]).replace(/\s+/g, " ").trim();
          if (vv) return { r: r, c: c2 };
        }
        return { r: r, c: Math.min(c + 4, Math.max(0, (row.length || 21) - 1)) };
      }
    }
    return { r: 3, c: 20 };
  }

  /* Semantic, pixel-faithful PDF Page 2 (월 공정 자주 검사 체크 시트).
     Reads the item's real check grid (or auto-generated values) and places
     them into the exact reference layout; extra real rows are preserved. */
  /* Effective values actually rendered on Page 2 (체크시트): the header
     meta, the 6 inspection blocks (with the Page 1 sync, the ± tolerance
     formats and the official active-machine 설비명) and the exact grid
     cell each value was read from. Both checkSheetHtml() and the Data
     Center 체크시트 editor read this — so what the editor shows is exactly
     what the sheet prints (never a stale raw workbook value), and an edit
     is saved into the very cell the renderer reads back. */
  function checkEffective(check, machine) {
    var g = check.grid || [];
    var cell = function (r, c) { return (g[r] && g[r][c] != null) ? String(g[r][c]).replace(/\r/g, "") : ""; };
    var cc = function (r, c) { return cell(r, c).replace(/\s+/g, " ").trim(); };

    /* Locate the 31-day header row and the first day column. */
    var headerRow = 4, dayCol = 8, foundDay = false;
    for (var hr = 0; hr < Math.min(g.length, 12) && !foundDay; hr++) {
      var hrow = g[hr] || [];
      for (var hc = 0; hc + 1 < hrow.length; hc++) {
        if (cc(hr, hc) === "1" && cc(hr, hc + 1) === "2") { headerRow = hr; dayCol = hc; foundDay = true; break; }
      }
    }

    var findHeaderPos = function (re, fallback, fallbackRow) {
      for (var r = 0; r < Math.min(5, g.length); r++) {
        var row = g[r] || [];
        for (var c = 0; c < row.length; c++) {
          var t = String(row[c] == null ? "" : row[c]).replace(/\s+/g, " ").trim();
          if (!re.test(t)) continue;
          for (var c2 = c + 1; c2 < Math.min(row.length, c + 7); c2++) {
            var vv = String(row[c2] == null ? "" : row[c2]).replace(/\s+/g, " ").trim();
            if (vv) return { r: r, c: c2, v: vv };
          }
          return { r: r, c: Math.min(c + 4, Math.max(0, (row.length || 21) - 1)), v: fallback || "" };
        }
      }
      return { r: fallbackRow, c: 20, v: fallback || "" };
    };
    var meta = check.meta || {};
    var carP = findHeaderPos(/차종/, meta.car || "", 0);
    var codeP = findHeaderPos(/품번/, meta.code || "", 1);
    var nameP = findHeaderPos(/품명/, meta.name || "", 2);
    var equipP = findHeaderPos(/설비명/, meta.equipment || "", 3);
    var car = carP.v, code = codeP.v, name = nameP.v, equipment = equipP.v;
    /* Official 설비명 of the active machine (71–90호기) — exact same value
       as Page 1. A cell the user explicitly saved in check_patch always
       wins; so does a swaging standard's own equipment name. */
    (function () {
      var eqItem = ITEM_BY_ID.get(Number(check.id));
      if (!eqItem || !isInjectionEquipContext(eqItem)) return;
      var eqPos = findEquipCellPos(g);
      var cp = lsGetJSON("check_patch:" + check.id);
      var ck = eqPos.r + "," + eqPos.c;
      var overridden = !!(cp && cp.cells && Object.prototype.hasOwnProperty.call(cp.cells, ck) &&
        String(cp.cells[ck] == null ? "" : cp.cells[ck]).trim() !== "");
      var m = resolveActiveMachine(eqItem, machine || 0);
      if (m && !overridden) equipment = machineEquipDisplay(m);
      equipP = { r: eqPos.r, c: eqPos.c, v: equipment };
    })();

    /* Month/year: TODAY's year & month by default (the old Excel header
       2022년 7 is never shown); the Page 2 picker / overlay toolbar /
       Data Center form can change and persist it. */
    var ym = checkYMText(check.id);

    /* Collect item blocks: each starts with a numeric NO + item label. */
    var checkRow = -1;
    for (var cr = headerRow + 1; cr < g.length; cr++) {
      var crow = g[cr] || [];
      for (var ck = 0; ck < crow.length; ck++) {
        if (String(crow[ck] == null ? "" : crow[ck]).toUpperCase().indexOf("CHECK") >= 0) { checkRow = cr; break; }
      }
      if (checkRow >= 0) break;
    }
    var blocks = [], cur = null;
    var endRow = checkRow >= 0 ? checkRow : g.length;
    for (var r = headerRow + 1; r < endRow; r++) {
      var row = g[r] || [];
      var num = cc(r, 1), lab = String(cell(r, 2)).replace(/\s+/g, " ").trim();
      if (/^\d+$/.test(num) && lab) {
        cur = { num: num, label: lab, spec: cell(r, 3).trim(), specRow: cell(r, 3).trim() ? r : -1, startRow: r,
          method: cell(r, 4).trim(), methodRow: cell(r, 4).trim() ? r : -1,
          cycle: cell(r, 5).trim(), cycleRow: cell(r, 5).trim() ? r : -1, rows: [] };
        blocks.push(cur);
      }
      if (!cur) continue;
      if (!cur.spec && cell(r, 3).trim()) { cur.spec = cell(r, 3).trim(); cur.specRow = r; }
      if (!cur.method && cell(r, 4).trim()) { cur.method = cell(r, 4).trim(); cur.methodRow = r; }
      if (!cur.cycle && cell(r, 5).trim()) { cur.cycle = cell(r, 5).trim(); cur.cycleRow = r; }
      var dvals = [];
      for (var d = 0; d < 31; d++) dvals.push(cc(r, dayCol + d));
      cur.rows.push({ sub: cc(r, 7), dvals: dvals });
    }
    var std = {}, extraBlocks = [];
    blocks.forEach(function (b) {
      var n = Number(b.num);
      if (n >= 1 && n <= 6 && !std[b.num]) std[b.num] = b;
      else extraBlocks.push(b);
    });

    var sf = (SEED.standards && SEED.standards[String(check.id)] && SEED.standards[String(check.id)].fields) || {};
    /* 2026-12-25 #9661: Page 2 block subtitles follow ONLY the selected
       language (i18n packs) — never hardcoded Indonesian. ko → "" (Korean
       only), id → Indonesian, bn/en/… → that language's own wording. */
    var p2LblSub = function (key) {
      var s = L(key);
      return (s && s !== K(key)) ? s : "";
    };
    var stdMeta = [
      { ko: "금형온도(상열)", sub: p2LblSub("sl.upperMold"), spec: clean(sf.heatUpper), method: "계기판", cycle: "3회/일" },
      { ko: "금형온도(하열)", sub: p2LblSub("sl.lowerMold"), spec: clean(sf.heatLower) || clean(sf.moldTempLower), method: "계기판", cycle: "3회/일" },
      { ko: "가황시간", sub: p2LblSub("sl.cureTime"), spec: clean(sf.cureTime), method: "계기판", cycle: "3회/일" },
      { ko: "메인압력", sub: p2LblSub("sl.injPressure"), spec: clean(sf.injectionPressure), method: "계기판", cycle: "3회/일" },
      { ko: "고무재질", sub: p2LblSub("sl.material"), spec: clean(sf.material) || clean(sf.rubber), method: "식별표", cycle: "3회/일" },
      { ko: "외관검사", sub: "", spec: clean(sf.insp6Item) || "마모리,양부족미가류, 과가류 없을것", method: "육  안", cycle: "3회/일" }
    ];
    /* Page 1 ↔ Page 2 consistency (active 71–90호기 machine): the 5 spec
       rows — 금형온도(상열), 금형온도(하열), 가황시간, 메인압력, 고무재질 —
       show the exact same values as the 성형조건표 (Page 1) prefill for the
       selected machine. Only fields Page 1 actually has a value for are
       synced (a Page 1 blank never erases real workbook check data), and a
       spec cell the user explicitly saved in check_patch always wins. */
    var syncedSpec = (function () {
      var eqItem = ITEM_BY_ID.get(Number(check.id));
      if (!eqItem) return null;
      var sstd = getStandard(check.id);
      var sfull = getItemFull(check.id);
      var pf = standardPrefillFields(eqItem, sstd.fields, sfull, machine || 0);
      var mat = Object.prototype.hasOwnProperty.call(pf, "material")
        ? String(pf.material == null ? "" : pf.material).trim()
        : String(eqItem.rubber || "").trim();
      return [clean(pf.heatUpper), clean(pf.heatLower), clean(pf.cureTime), clean(pf.injectionPressure), mat];
    })();
    var cpCells = (function () {
      var cp = lsGetJSON("check_patch:" + check.id);
      return (cp && cp.cells && typeof cp.cells === "object") ? cp.cells : {};
    })();
    /* Prefer the exact real values written in the workbook's check grid. */
    var stdBlocks = [];
    for (var n = 1; n <= 6; n++) {
      var b = std[n] || null, m = stdMeta[n - 1];
      var rows = [];
      if (b) {
        var subs = ["초", "중", "종"];
        for (var i = 0; i < 3; i++) {
          var br = b.rows[i] || b.rows[b.rows.length - 1] || { dvals: [] };
          rows.push({ sub: subs[i], dvals: br.dvals || [] });
        }
      } else {
        rows = [{ sub: "초", dvals: [] }, { sub: "중", dvals: [] }, { sub: "종", dvals: [] }];
      }
      var specVal = (b && b.spec) || m.spec || "";
      /* A 규격 cell the user explicitly saved in check_patch always wins —
         it is neither synced from Page 1 nor tolerance-formatted. */
      var specPatched = false;
      if (b) {
        var pr0 = b.startRow != null ? b.startRow : 0;
        var pr1 = pr0 + Math.max(0, (b.rows ? b.rows.length : 1) - 1);
        for (var pr = pr0; pr <= pr1 && !specPatched; pr++) {
          if (Object.prototype.hasOwnProperty.call(cpCells, pr + ",3")) specPatched = true;
        }
        if (b.specRow >= 0 && Object.prototype.hasOwnProperty.call(cpCells, b.specRow + ",3")) specPatched = true;
      }
      if (syncedSpec && n <= 5) {
        var syncVal = syncedSpec[n - 1];
        /* Steering 2026-12-24 #9034: an explicit workbook tolerance
           ("± 3", "± 10", "± 30") or range in the three tolerance rows
           stays exactly as written — Page 1's bare value never replaces
           it and no default ± is added on top. */
        var wbExplicit = n <= 3 && !check.auto && hasExplicitTolerance(b && b.spec);
        if (syncVal && !specPatched && !wbExplicit) specVal = syncVal;
      }
      /* Steering 2026-12-24 #9034 (IMG_8132 V2330940: "+- 5 kno nai"):
         Page 2 규격 shows the same tolerance format as Page 1 —
         금형온도(상열/하열) → "175 ± 5 ℃", 가황시간 → "360 ± 20 초",
         메인압력 → "160 kgf/cm² 이상" (#9072) — whenever the value is a
         bare number (optionally with its unit); explicit custom text is
         left as written by fmtTemp/fmtCure/fmtPressure. */
      if (!specPatched) {
        if (n <= 2) specVal = fmtTemp(specVal);
        else if (n === 3) specVal = fmtCure(specVal);
        else if (n === 4) specVal = fmtPressure(specVal);
      }
      var baseRow = b ? b.startRow : (5 + (n - 1) * 3);
      var specR = (b && b.specRow >= 0) ? b.specRow : baseRow;
      var methodR = (b && b.methodRow >= 0) ? b.methodRow : baseRow;
      var cycleR = (b && b.cycleRow >= 0) ? b.cycleRow : baseRow;
      stdBlocks.push({
        num: String(n), ko: m.ko, sub: m.sub,
        spec: specVal,
        method: (b && b.method) || m.method,
        cycle: (b && b.cycle) || m.cycle,
        cells: { spec: { r: specR, c: 3 }, method: { r: methodR, c: 4 }, cycle: { r: cycleR, c: 5 } },
        rows: rows
      });
    }
    return {
      headerRow: headerRow, dayCol: dayCol, checkRow: checkRow,
      car: car, code: code, name: name, equipment: equipment, ym: ym,
      pos: { car: carP, code: codeP, name: nameP, equip: equipP },
      blocks: stdBlocks, std: std, extraBlocks: extraBlocks
    };
  }

  function checkSheetHtml(check, opts) {
    opts = opts || {};
    if (opts.edit) return checkSheetRawHtml(check, opts);
    var g = check.grid || [];
    var cell = function (r, c) { return (g[r] && g[r][c] != null) ? String(g[r][c]).replace(/\r/g, "") : ""; };
    var cc = function (r, c) { return cell(r, c).replace(/\s+/g, " ").trim(); };
    var eff = checkEffective(check, opts && opts.machine ? opts.machine : 0);
    var headerRow = eff.headerRow, dayCol = eff.dayCol, checkRow = eff.checkRow;
    var car = eff.car, code = eff.code, name = eff.name, equipment = eff.equipment;
    var ym = eff.ym;
    var stdBlocks = eff.blocks;

    /* v12 (#12395/#12403) — Owner-only Sheet Cell Editor hooks (체크시트 P2).
       tagOn is true only while the Owner has ✏️ 편집 ON; with no saved patch
       the HTML is byte-for-byte the same as before. */
    var p2TagOn = sheetEditTagOn();
    var p2Patches = sheetPatchMerged(check.id, "p2");
    var p2Data = function (key) {
      var out = "";
      if (p2TagOn) out += ' data-cell-key="' + attr(key) + '"';
      out += sheetStyleAttr(p2Patches[key]);
      return out;
    };
    var p2Txt = function (key, original) { return sheetTextHtml(sheetPatchedText(p2Patches[key], original)); };
    var p2Leaf = function (key, html) {
      var e = p2Patches[key] || null;
      if (!p2TagOn && !e) return html;
      var gt = html.indexOf(">");
      if (gt < 0) return html;
      var open = html.slice(0, gt), rest = html.slice(gt + 1);
      var attrs = (p2TagOn ? ' data-cell-key="' + attr(key) + '"' : "") + sheetStyleAttr(e);
      if (e && Object.prototype.hasOwnProperty.call(e, "text")) {
        var close = html.lastIndexOf("</");
        if (close > gt) return open + attrs + ">" + sheetTextHtml(String(e.text == null ? "" : e.text)) + html.slice(close);
      }
      return open + attrs + ">" + rest;
    };
    var p2VStack = function (key, text) {
      var t = sheetPatchedText(p2Patches[key], text);
      var chars = String(t == null ? "" : t).replace(/\s+/g, "").split("");
      return '<span class="v-stack ' + (key ? p2Data(key) : "") + '">' + chars.map(function (ch) {
        return '<span class="v-ch">' + esc(ch) + '</span>';
      }).join("") + '</span>';
    };

    /* Steering 2026-12-24 #8536: the rendered Page 2 follows the reference
       PDF layout exactly - ONLY the 6 main rows (1-6, each with 초/중/종).
       Rows after 1..6 (run-in-rubber, hardness, DIM'S, etc.) stay untouched in
       seed.js / the grid data, but are not drawn on the check sheet. */
    var totalSub = 18;
    var subPct = (80.38 / totalSub);
    /* Explicit px row heights inside the fixed 473.24px #p2-main table of
       the 1122×794 canvas: never container units and never percentage
       heights on <tr>/<td> (iOS WKWebView mis-resolves those and the rows
       stretch away from the page). */
    var P2_MAIN_H = 473.24;
    var p2RowH = function (pct) { return (pct / 100 * P2_MAIN_H).toFixed(2) + "px"; };
    var dayHead = "";
    for (var dd = 1; dd <= 31; dd++) dayHead += "<td>" + dd + "</td>";

    var h = '<div class="p2-frame">';
    /* 2026-12-25 #9661 (IMG_8150): Page 2 fixed labels take their subtitle
       ONLY from the selected language's i18n pack (ko → pure Korean). */
    var p2Sub = function (key) {
      var s = L(key);
      return (s && s !== K(key)) ? s : "";
    };
    var p2InfoLabel = function (ko, key) {
      var sub = p2Sub(key);
      return esc(ko) + (sub ? '<span class="p2-ksub" lang="' + attr(uiLang) + '" dir="auto">' + esc(sub) + '</span>' : '');
    };
    /* Header: title · legend · info · approval */
    h += '<div class="p2-titlebox"><div class="p2-titleline"><span class="p2-year">' + esc(ym) + '</span>' + p2Leaf("p2:title", '<span class="p2-title">월 공정 자주 검사 체크 시트</span>') + '</div>' +
      (p2Sub("cs.title") ? '<div class="p2-subtitle" lang="' + attr(uiLang) + '" dir="auto">' + esc(p2Sub("cs.title")) + '</div>' : '') + '</div>';
    h += p2Leaf("p2:legendStrip", '<div class="p2-legend-strip"><span>범</span><span>례</span></div>');
    h += '<table class="p2-legend"><colgroup><col style="width:30%"><col style="width:70%"></colgroup><tbody>' +
      '<tr>' + p2Leaf("p2:legendH1", '<td>구분</td>') + p2Leaf("p2:legendH2", '<td>시작시간</td>') + '</tr>' +
      '<tr>' + p2Leaf("p2:legendR1a", '<td>초품</td>') + p2Leaf("p2:legendR1b", '<td>08:20~</td>') + '</tr>' +
      '<tr>' + p2Leaf("p2:legendR2a", '<td>중품</td>') + p2Leaf("p2:legendR2b", '<td>13:20~</td>') + '</tr>' +
      '<tr>' + p2Leaf("p2:legendR3a", '<td>종품</td>') + p2Leaf("p2:legendR3b", '<td>19:20~</td>') + '</tr></tbody></table>';
    h += '<table class="p2-info"><colgroup><col style="width:32.8%"><col style="width:67.2%"></colgroup><tbody>' +
      '<tr>' + p2Leaf("p2:carLabel", '<td class="k">' + p2InfoLabel("차종", "sl.car") + '</td>') + p2Leaf("p2:carVal", '<td class="v">' + esc(car) + '</td>') + '</tr>' +
      '<tr>' + p2Leaf("p2:codeLabel", '<td class="k">' + p2InfoLabel("품번", "sl.code") + '</td>') + p2Leaf("p2:codeVal", '<td class="v">' + esc(code) + '</td>') + '</tr>' +
      '<tr>' + p2Leaf("p2:nameLabel", '<td class="k">' + p2InfoLabel("품명", "sl.name") + '</td>') + p2Leaf("p2:nameVal", '<td class="v">' + esc(name) + '</td>') + '</tr>' +
      '<tr>' + p2Leaf("p2:equipLabel", '<td class="k">' + p2InfoLabel("설비명", "sl.equipment") + '</td>') + p2Leaf("p2:equipVal", '<td class="v">' + esc(equipment) + '</td>') + '</tr></tbody></table>';
    h += '<table class="p2-sign"><colgroup><col style="width:33.33%"><col style="width:33.33%"><col style="width:33.34%"></colgroup><tbody>' +
      '<tr>' + p2Leaf("p2:sign1", '<td>담당</td>') + p2Leaf("p2:sign2", '<td>검토</td>') + p2Leaf("p2:sign3", '<td>승인</td>') + '</tr><tr><td></td><td></td><td></td></tr></tbody></table>';

    /* Main 31-day grid */
    h += '<table class="chk-table" id="p2-main"><colgroup>' +
      '<col style="width:1.897%"><col style="width:2.033%"><col style="width:7.763%"><col style="width:10.858%">' +
      '<col style="width:4.436%"><col style="width:5.347%"><col style="width:2.095%">';
    for (var dc = 0; dc < 31; dc++) h += '<col style="width:2.111%">';
    h += '</colgroup><tbody>';
    h += '<tr class="p2-thead" style="height:' + p2RowH(6.47) + '">' + p2Leaf("p2:headGroup", '<td colspan="2">구분</td>') + p2Leaf("p2:headItem", '<td>점검항목</td>') + p2Leaf("p2:headSpec", '<td>규 격</td>') + p2Leaf("p2:headMethod", '<td>점검방법</td>') + p2Leaf("p2:headCycle", '<td>점검주기</td>') + '<td></td>' + dayHead + '</tr>';

    var dayCells = function (vals) {
      var out = "";
      for (var d = 0; d < 31; d++) {
        var dv = vals[d] || "";
        var flat = String(dv).replace(/\r/g, "").replace(/\n/g, " ").replace(/\s+/g, " ").trim();
        var longDay = flat.length > 5;
        out += '<td' + (longDay ? ' class="p2-day-long" title="' + attr(flat) + '"' : '') + '>' +
          (longDay ? '<span class="p2-day-clip">' + esc(flat) + '</span>' : esc(flat)) + '</td>';
      }
      return out;
    };
    var blockNo = 0, subNo = 0;
    var addGroup = function (label, blocksToRender, groupKey) {
      var total = 0;
      blocksToRender.forEach(function (b) { total += b.rows.length; });
      var first = true;
      blocksToRender.forEach(function (b) {
        /* 2026-12-26 #11478: the 6 standard 점검항목 blocks are recognised by
           their Korean label (b.ko). b.sub is empty whenever 한국어 is the
           selected language (and always for row 6 외관검사), so checking
           b.sub blanked every 점검항목 under uiLang === "ko". */
        var isStd = !!b.ko;
        blockNo++;
        var bk = "p2:item" + blockNo, sk = "p2:spec" + blockNo, mk = "p2:method" + blockNo, ck = "p2:cycle" + blockNo;
        b.rows.forEach(function (rr, idx) {
          var tr = '<tr class="p2-r" style="height:' + p2RowH(subPct) + '">';
          if (first) tr += '<td rowspan="' + total + '" class="p2-group">' + p2VStack(groupKey, label) + '</td>';
          first = false;
          if (idx === 0) {
            tr += '<td rowspan="' + b.rows.length + '" class="p2-no">' + esc(b.num) + '</td>';
            if (isStd) tr += '<td rowspan="' + b.rows.length + '" class="p2-item">' + p2Leaf(bk, '<span class="p2-ko">' + esc(b.ko || b.label || "") + '</span>') + (b.sub ? '<span class="p2-ensub" lang="' + attr(uiLang) + '" dir="auto">' + esc(b.sub) + '</span>' : '') + '</td>';
            else tr += '<td rowspan="' + b.rows.length + '" class="p2-item">' + p2Leaf(bk, '<span class="p2-ko">' + esc(b.label || b.ko || "") + '</span>') + '</td>';
            tr += p2Leaf(sk, '<td rowspan="' + b.rows.length + '" class="p2-spec">' + esc(b.spec || "") + '</td>');
            tr += p2Leaf(mk, '<td rowspan="' + b.rows.length + '" class="p2-method">' + esc(b.method || "") + '</td>');
            tr += p2Leaf(ck, '<td rowspan="' + b.rows.length + '" class="p2-cycle">' + esc(b.cycle || "") + '</td>');
          }
          subNo++;
          tr += p2Leaf("p2:sub" + subNo, '<td class="p2-sub">' + esc(rr.sub || "") + '</td>') + dayCells(rr.dvals || []) + '</tr>';
          h += tr;
        });
      });
    };
    addGroup("조건관리", stdBlocks.slice(0, 4), "p2:group1");
    addGroup("자주검사", stdBlocks.slice(4, 6), "p2:group2");

    /* CHECK 기호 + 점검자/관리자 */
    var noteRaw = "";
    if (checkRow >= 0) {
      noteRaw = cell(checkRow, 3);
      if (!noteRaw.trim()) {
        var nrow = g[checkRow] || [];
        for (var nc = 0; nc < nrow.length; nc++) {
          var nv = String(nrow[nc] == null ? "" : nrow[nc]);
          if (nv.indexOf("양") >= 0 && nv.indexOf("호") >= 0) { noteRaw = nv; break; }
        }
      }
    }
    if (!noteRaw.trim()) noteRaw = "양  호 : ○\n불  량 : X\n칫  수 : 숫자기록";
    var inspectorVals = [];
    var mgrVals = [];
    if (checkRow >= 0) {
      for (var idc = 0; idc < 31; idc++) inspectorVals.push(cc(checkRow, dayCol + idc));
      var mrow = g[checkRow + 1] || [];
      for (var mdc = 0; mdc < 31; mdc++) mgrVals.push(cc(checkRow + 1, dayCol + mdc));
    }
    h += '<tr class="p2-check1" style="height:' + p2RowH(4.85) + '">' + p2Leaf("p2:checkLabel", '<td colspan="3" rowspan="2" class="p2-check-label">CHECK 기호</td>') +
      p2Leaf("p2:checkNote", '<td rowspan="2" class="p2-check-note">' + nl2br(noteRaw.trim()) + '</td>') +
      '<td rowspan="2" class="p2-check-hwrap">' + p2VStack("p2:checkConfirm", "확인") + '</td>' +
      p2Leaf("p2:checkInspector", '<td class="p2-check-who">점검자</td>') + '<td></td>' + dayCells(inspectorVals) + '</tr>';
    var mgrGroup = function (a, b) {
      var vals = [];
      for (var k = a; k <= b; k++) if (mgrVals[k]) vals.push(mgrVals[k]);
      return vals.join(" ");
    };
    h += '<tr class="p2-check2" style="height:' + p2RowH(8.30) + '">' + p2Leaf("p2:checkManager", '<td class="p2-check-who">관리자</td>') +
      '<td colspan="8">' + esc(mgrGroup(0, 6)) + '</td><td colspan="7">' + esc(mgrGroup(7, 13)) + '</td>' +
      '<td colspan="7">' + esc(mgrGroup(14, 20)) + '</td><td colspan="7">' + esc(mgrGroup(21, 27)) + '</td>' +
      '<td colspan="3">' + esc(mgrGroup(28, 30)) + '</td></tr>';
    h += '</tbody></table>';

    /* Bottom: rules + problem/action table; footer */
    h += '<div class="p2-bottom"><div class="p2-rules">' +
      p2Leaf("p2:rule1", '<p>1.점검주기는 초,중,종품에 따라 실시한다.</p>') +
      p2Leaf("p2:rule2", '<p>2.작업자는 검사대상제품을 검사대기BOX에 보관검서토록한다</p>') +
      p2Leaf("p2:rule3", '<p>3.문제발생시 담당에게 필히 연락하고 조치 결과는 문제점조치사항란에 기록관리한다.</p>') +
      p2Leaf("p2:rule4", '<p>4.작업자는 검사항목에 준하여 검사을 하고 흑색볼펜으로 싸인한다</p>') +
      p2Leaf("p2:rule5", '<p>5.공정순회담당자는 매일2회 항목에 준하여 검사유,무를 점검하여야 하며 관리자는 주간단위로 점검 확인한다.</p>') +
      '</div><table class="p2-issues"><colgroup><col style="width:4.5%"><col style="width:28.6%"><col style="width:47.5%"><col style="width:19.4%"></colgroup><tbody>' +
      '<tr class="p2-issue-head"><td>NO</td>' + p2Leaf("p2:issueH1", '<td>문제점</td>') + p2Leaf("p2:issueH2", '<td>조치 사항</td>') + p2Leaf("p2:issueH3", '<td>조치 일자</td>') + '</tr>' +
      '<tr><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td></tr>' +
      '<tr><td></td><td></td><td></td><td></td></tr><tr><td></td><td></td><td></td><td></td></tr>' +
      '</tbody></table></div>';
    h += p2Leaf("p2:footer", '<div class="p2-footer">신성산업㈜</div>');
    h += '</div>';
    /* sw v16 (#12927/#12932) — Owner custom P2 table(s). With none saved the
       returned HTML is byte-for-byte the same 체크시트 as before. */
    var ctblP2 = ctblRenderHtml(ctblTablesFor(check.id, "p2"), "p2");
    if (ctblP2) {
      return '<div class="p2-fit" data-ctbl-fit="p2">' + h + ctblP2 + '</div>';
    }
    return h;
  }

  function checkContext(id, machine) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var m = getCheckMachine(id, machine || 0);
    var check = getCheckSheet(id, m);
    if (!check) return null;
    return { item: item, check: check, html: checkSheetHtml(check, { machine: m }) };
  }

  var CHK_ZOOM_MIN = 0.5, CHK_ZOOM_MAX = 3;
  /* Every 체크시트 (Page 2 / standalone) is the SAME fixed 1122×794 px A4
     landscape canvas as Page 1. It is only uniformly scaled with CSS
     transform: scale(...) into a stage box sized to width × zoom, so rows
     and cells keep the exact 297:210 A4 proportion at every zoom level. */
  function applyChkScale(frame) {
    if (!frame || !frame.querySelector) return;
    var stage = frame.querySelector(".chk-stage");
    var sheet = frame.querySelector(".chk-sheet");
    if (!stage || !sheet || !stage.style || !sheet.style) return;
    var zoom = 1;
    if (sheet.style.getPropertyValue) zoom = Number(sheet.style.getPropertyValue("--chk-zoom")) || 1;
    zoom = Math.max(CHK_ZOOM_MIN, Math.min(CHK_ZOOM_MAX, zoom));
    var vw = Number(frame.clientWidth) || 0;
    /* Width-fit: the A4 sheet is always exactly as wide as the available
       box, and zoom multiplies on top of that. */
    var fit = vw > 0 ? vw / A4_CANVAS_W : 1;
    var s = fit * zoom;
    sheet.style.transform = "scale(" + s.toFixed(5) + ")";
    stage.style.width = (A4_CANVAS_W * s).toFixed(2) + "px";
    stage.style.height = (A4_CANVAS_H * s).toFixed(2) + "px";
  }
  function fitCheckSheets() {
    $$(".chk-scroll").forEach(function (frame) { try { applyCtblFit(frame); } catch (eCt) {} applyChkScale(frame); });
  }
  function setChkZoom(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) n = 1;
    state.chkZoom = Math.max(CHK_ZOOM_MIN, Math.min(CHK_ZOOM_MAX, Math.round(n * 100) / 100));
    var sh = $("#chk-sheet"), pct = $("#chk-zoom-pct");
    if (sh && sh.style && sh.style.setProperty) sh.style.setProperty("--chk-zoom", String(state.chkZoom));
    if (pct) pct.textContent = Math.round(state.chkZoom * 100) + "%";
    fitCheckSheets();
  }

  function renderCheckSheet() {
    var app = $("#app");
    var st = state.checkSheet;
    var ctx = checkContext(st.id);
    if (!ctx) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="home">← ' + bi("detail.backNew") + '</button><div class="message-card" style="margin-top:12px">' + bi("cs.noSheet") + '</div></main>';
      return;
    }
    var scale = Number(state.chkZoom) || 1;
    app.innerHTML = '<main class="page">' +
      '<div class="std-page-top"><button type="button" class="btn-back" data-action="chk-back">← ' + bi(st.from === "editor" ? "ed.back" : "std.backDetail") + '</button><span class="spacer"></span>' + langPillHtml(true) + '</div>' +
      '<section class="std-card">' +
        '<div class="std-head"><div class="std-icon-tile">' + DOC_ICON_SVG + '</div><div class="std-head-main"><h2>' + bi("cs.title") + '</h2>' +
          '<p>' + esc(ctx.item.code) + (clean(ctx.item.name) ? '<span class="nm"> · ' + esc(clean(ctx.item.name)) + '</span>' : '') + '</p></div></div>' +
        '<div class="std-actions no-print">' +
          refreshBtnHtml() +
          ctblPillHtml("p2", st.id) +
          sheetEditToggleHtml("p2") +
          '<button type="button" class="btn btn-ghost" data-action="chk-zoom-view" aria-label="' + attr(biText("std.zoomAria")) + '">' + bi("std.zoomView") + '</button>' +
          '<button type="button" class="std-print-btn std-print-btn-p2" data-action="std-print" aria-label="' + attr(biText("std.printP2")) + '" title="' + attr(K("std.printP2")) + '"><span class="printer-tile">' + PRINTER_ICON_SVG + '</span><span class="txt">' + bi("std.printP2") + '</span></button>' +
        '</div>' +
        '<div class="chk-ym-bar no-print" role="group" aria-label="' + attr(biText("cs.ymTitle")) + '">' +
          '<span class="chk-ym-bar-label">' + bi("cs.ymTitle") + '</span>' + checkYMSelectHtml(st.id, "view") +
        '</div>' +
        '<div class="print-sheet chk-print" id="print-sheet" role="button" tabindex="0" aria-label="' + attr(biText("cs.title") + " — " + biText("std.zoomAria")) + '"><div class="chk-scroll" id="chk-scroll">' +
          '<div class="chk-stage" id="chk-stage"><div class="chk-sheet" id="chk-sheet" style="--chk-zoom:' + scale + '">' + ctx.html + '</div></div>' +
        '</div></div>' +
        '<p class="std-note no-print">' + bi("std.note") + '</p>' +
      '</section></main>';
    fitCheckSheets();
    bindCheckYMSelects(app);
    var chkSheetEl = $("#print-sheet");
    if (chkSheetEl && chkSheetEl.addEventListener) {
      chkSheetEl.addEventListener("click", function (e) {
        if (sheetEditTagOn()) {
          var c = (e && e.target && e.target.closest) ? e.target.closest("[data-cell-key]") : null;
          if (c) { openSheetCellEditor("p2", c.getAttribute("data-cell-key")); return; }
          return;
        }
        openChkZoom();
      });
      chkSheetEl.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openChkZoom(); } });
    }
  }

  /* Effective 체크시트 model — exactly what Page 2 prints for this item on
     its active machine (원본 그리드 → Page 1 동기화 → ±5℃/±20초/kgf/cm² 이상
     → 공식 설비명), with the grid cell each value lives in so an edit is
     saved where checkSheetHtml reads it back. */
  function effectiveCheckModel(id, machine) {
    var item = ITEM_BY_ID.get(Number(id));
    if (!item) return null;
    var m = getCheckMachine(id, machine || 0);
    var check = getCheckSheet(id, m);
    if (!check) return null;
    var eff = checkEffective(check, m);
    var meta = [
      { key: "car", labelKey: "cs.fCar", r: eff.pos.car.r, c: eff.pos.car.c, v: eff.car },
      { key: "code", labelKey: "cs.fCode", r: eff.pos.code.r, c: eff.pos.code.c, v: eff.code, mono: true },
      { key: "name", labelKey: "cs.fName", r: eff.pos.name.r, c: eff.pos.name.c, v: eff.name },
      { key: "equip", labelKey: "cs.fEquip", r: eff.pos.equip.r, c: eff.pos.equip.c, v: eff.equipment }
    ];
    var items = eff.blocks.map(function (b) {
      return {
        num: b.num, ko: b.ko, sub: b.sub,
        spec: b.spec, specR: b.cells.spec.r, specC: b.cells.spec.c,
        method: b.method, methodR: b.cells.method.r, methodC: b.cells.method.c,
        cycle: b.cycle, cycleR: b.cells.cycle.r, cycleC: b.cells.cycle.c
      };
    });
    return { id: Number(id), machine: m, check: check, ym: getCheckYM(id), meta: meta, items: items };
  }

  function checkDraftFromModel(model) {
    var init = {};
    var put = function (r, c, v) { init[r + "," + c] = String(v == null ? "" : v); };
    model.meta.forEach(function (f) { put(f.r, f.c, f.v); });
    model.items.forEach(function (it) {
      put(it.specR, it.specC, it.spec);
      put(it.methodR, it.methodC, it.method);
      put(it.cycleR, it.cycleC, it.cycle);
    });
    return {
      model: model, init: init, pending: {},
      ym: { y: model.ym.y, m: model.ym.m },
      ym0: { y: model.ym.y, m: model.ym.m },
      machine0: model.machine, dirty: false
    };
  }

  function checkFormFieldsHtml(model) {
    var metaHtml = model.meta.map(function (f) {
      return checkFormFieldHtml({ r: f.r, c: f.c, v: f.v }, f.labelKey, null, f.mono ? "mono-input" : "");
    }).join("");
    var cardsHtml = model.items.map(function (it) {
      return '<div class="chk-item-card">' +
        '<div class="chk-item-head"><span class="chk-item-no">' + esc(it.num) + '</span>' +
          '<span class="chk-item-name">' + esc(it.ko) + (it.sub ? '<span class="chk-item-sub" lang="' + attr(uiLang) + '" dir="auto">' + esc(it.sub) + '</span>' : '') + '</span></div>' +
        '<div class="chk-item-fields">' +
          checkFormFieldHtml({ r: it.specR, c: it.specC, v: it.spec }, "cs.fSpec", it.ko + " " + biText("cs.fSpec"), "chk-form-spec") +
          checkFormFieldHtml({ r: it.methodR, c: it.methodC, v: it.method }, "cs.fMethod", it.ko + " " + biText("cs.fMethod")) +
          checkFormFieldHtml({ r: it.cycleR, c: it.cycleC, v: it.cycle }, "cs.fCycle", it.ko + " " + biText("cs.fCycle")) +
        '</div></div>';
    }).join("");
    return { metaHtml: metaHtml, cardsHtml: cardsHtml };
  }

  function resetCheckEdits(id) {
    lsRemove("check_ym:" + id);
    lsRemove("check_machine:" + id);
    var patch = lsGetJSON("check_patch:" + id);
    if (patch && patch.grid) {
      patch.cells = {};
      patch.updatedAt = new Date().toISOString();
      lsSetJSON("check_patch:" + id, patch);
    } else {
      lsRemove("check_patch:" + id);
    }
    if (state.view === "editItem") {
      state.editItem.draft = null;
      state.editItem.tab = "p2";
      state.editItem.savedMsg = false;
    }
    toast(biText("cs.resetDone"));
    render();
    window.scrollTo(0, 0);
  }

  function saveCheckEdits() {
    if (!authIsUnlocked()) return;
    var id = state.editCheck.id;
    var item = ITEM_BY_ID.get(id);
    var cd = state.editCheck.draft;
    if (!item || !cd) return;
    var cells = {};
    $$(".chk-in").forEach(function (el) {
      var r = el.getAttribute("data-chk-r"), c = el.getAttribute("data-chk-c");
      if (r == null || c == null) return;
      var key = r + "," + c;
      var v = el.value == null ? "" : String(el.value);
      var base = cd.init[key] === undefined ? "" : cd.init[key];
      if (v !== base) cells[key] = v;
    });
    var fyEl = $("#chk-f-year"), fmEl = $("#chk-f-month");
    if (fyEl && fmEl) setCheckYM(id, fyEl.value, fmEl.value);
    var patch = lsGetJSON("check_patch:" + id) || {};
    patch.cells = Object.assign({}, (patch.cells && typeof patch.cells === "object") ? patch.cells : {}, cells);
    patch.updatedAt = new Date().toISOString();
    if (!lsSetJSON("check_patch:" + id, patch)) return;
    recordAccessLog("edit_save", { code: item.code, name: clean(item.name) });
    toast(biText("ed.savedToast"));
    state.dc.savedMsg = biText("cs.saved", { code: item.code });
    state.dc.pane = "items";
    state.dc.side = "standard";
    state.dc.query = "";
    state.view = "dataCenter";
    render();
    window.scrollTo(0, 0);
  }

  /* One clean labeled field inside the 체크시트 form (multi-line values get
     a small textarea so newlines survive round-trip). */
  function checkFormFieldHtml(f, labelKey, ariaText, cls) {
    var val = String(f.v == null ? "" : f.v);
    var multi = val.indexOf("\n") >= 0;
    var common = ' class="chk-in chk-form-in' + (cls ? " " + cls : "") + '" data-chk-r="' + f.r + '" data-chk-c="' + f.c + '" aria-label="' + attr(ariaText || biText(labelKey)) + '"';
    var control = multi
      ? '<textarea' + common + ' rows="2" autocomplete="off" spellcheck="false">' + esc(val) + '</textarea>'
      : '<input' + common + ' type="text" autocomplete="off" spellcheck="false" value="' + attr(val) + '">';
    return '<label class="field chk-form-field"><span class="flabel">' + bi(labelKey) + '</span>' + control + '</label>';
  }

  function renderCheckEditor() {
    var app = $("#app");
    var id = state.editCheck.id;
    var item = ITEM_BY_ID.get(id);
    var model = item ? effectiveCheckModel(id, 0) : null;
    if (!item || !model) {
      app.innerHTML = '<main class="page"><button type="button" class="btn-back" data-action="chk-edit-back">← ' + bi("ed.back") + '</button><div class="message-card" style="margin-top:12px">' + bi("cs.noSheet") + '</div></main>';
      return;
    }
    var cd = checkDraftFromModel(model);
    state.editCheck.draft = cd;
    var f = checkFormFieldsHtml(model);
    var ym = model.ym;
    app.innerHTML = '<main class="page">' +
      '<div class="detail-top"><button type="button" class="btn-back" data-action="chk-edit-back">← ' + bi("ed.cancel") + '</button><span class="spacer"></span>' + refreshBtnHtml() + '</div>' +
      '<section class="form-card chk-edit-card chk-form">' +
        '<h2>' + bi("cs.title") + ' <span class="mono" style="font-size:16px">' + esc(item.code) + '</span></h2>' +
        (clean(item.name) ? '<p class="form-sub">' + esc(clean(item.name)) + '</p>' : '') +
        '<p class="form-sub">' + bi("cs.editSub") + '</p>' +
        '<p class="form-hint">' + bi("cs.effectiveNote") + '</p>' +

        '<div class="chk-form-section">' +
          '<h3 class="chk-form-h">' + bi("cs.formMeta") + '</h3>' +
          '<div class="chk-form-grid">' +
            '<div class="field chk-form-field chk-form-ym"><span class="flabel">' + bi("cs.ymTitle") + '</span>' +
              '<span class="chk-ym-pill">' +
                '<select id="chk-f-year" class="chk-ym-sel" aria-label="' + attr(biText("cs.yearAria")) + '">' + checkYearOptions(ym.y) + '</select>' +
                '<select id="chk-f-month" class="chk-ym-sel" aria-label="' + attr(biText("cs.monthAria")) + '">' + checkMonthOptions(ym.m) + '</select>' +
              '</span></div>' +
            f.metaHtml +
          '</div>' +
        '</div>' +

        '<div class="chk-form-section">' +
          '<h3 class="chk-form-h">' + bi("cs.formItems") + '</h3>' +
          '<div class="chk-item-list">' + f.cardsHtml + '</div>' +
        '</div>' +

        '<details class="chk-raw-details">' +
          '<summary>' + bi("cs.rawGrid") + '</summary>' +
          '<div class="chk-edit-scroll" id="chk-edit-scroll">' + checkSheetRawHtml(model.check, {}) + '</div>' +
        '</details>' +

        '<p class="form-error-box" id="chk-error" role="alert" hidden></p>' +
        '<div class="sticky-actions">' +
          '<button type="button" class="btn btn-gold" id="chk-save">' + bi("ed.save") + '</button>' +
          '<button type="button" class="btn btn-ghost" data-action="chk-reset">' + bi("cs.reset") + '</button>' +
          '<button type="button" class="btn btn-ghost" data-action="chk-edit-back">' + bi("ed.cancel") + '</button>' +
        '</div>' +
      '</section>' +
      (item.isUserAdded ? '<div class="delete-zone"><button type="button" class="btn btn-danger" id="chk-delete-ask" data-action="chk-delete-ask">' + bi("ed.deleteAsk") + '</button>' +
        '<div id="chk-delete-confirm" hidden><p class="inline-confirm">' + bi("ed.deleteConfirm") + '</p>' +
        '<div class="row-wrap"><button type="button" class="btn btn-danger" data-action="chk-delete-yes">' + bi("ed.deleteYes") + '</button><button type="button" class="btn btn-ghost" data-action="chk-delete-cancel">' + bi("ed.cancel") + '</button></div></div></div>' : '') +
      '</main>';
    var saveBtn = $("#chk-save");
    if (saveBtn) saveBtn.addEventListener("click", saveCheckEdits);
  }

  /* ═══════════════════════════════════════════════════════════════
     NEW CUSTOM ITEM (+ 신규 품목 추가) — auto 작업표준서 + 체크시트
     ═══════════════════════════════════════════════════════════════ */
  var CUSTOM_COND_FIELDS = [
    { key: "heatUpper", k: "ni.heatUpper" }, { key: "heatLower", k: "ni.heatLower" },
    { key: "moldTempUpper", k: "ni.moldTempUpper" }, { key: "moldTempLower", k: "ni.moldTempLower" },
    { key: "chamberTemp", k: "sl.chamberTemp" }, { key: "sprueTemp", k: "sl.sprueTemp" },
    { key: "nozzle", k: "sl.nozzle" }, { key: "cureTime", k: "sl.cureTime" },
    { key: "injectionPressure", k: "sl.injPressure" },
    { key: "chargeTime", k: "sl.chargeTime" }, { key: "injectionTime", k: "sl.injTime" },
    { key: "meterTotal", k: "sl.meterTotal" }, { key: "moldOpenTime", k: "sl.moldOpenTime" }
  ];

  function buildCustomCheckPatch(item, cond, nowIso) {
    var t = SEED.checkTemplate;
    if (!t || !t.g) return null;
    var g = t.g.map(function (r) { return r.slice(); });
    var merges = (t.m || []).map(function (x) { return x.slice(); });
    var setc = function (r, c, v) {
      while (g.length <= r) g.push([]);
      while ((g[r] || []).length <= c) g[r].push("");
      g[r][c] = v == null ? "" : String(v);
    };
    var equip = "INJ (" + (item.machineRange || []).join(", ") + "호기)";
    setc(0, 20, cond.car || "");
    setc(1, 20, item.code);
    setc(2, 20, item.name);
    setc(3, 20, equip);
    setc(5, 3, cond.heatUpper || "");
    setc(8, 3, cond.heatLower || "");
    setc(11, 3, cond.cureTime || "");
    setc(14, 3, cond.injectionPressure || "");
    setc(17, 3, cond.material || "");
    return { sheet: t.s || "자주", grid: g, merges: merges, cells: {}, updatedAt: nowIso };
  }

  /* 8 main visible condition fields → 2 columns × 4 rows on a phone. The
     remaining 5 (injectionPressure, chargeTime, injectionTime, meterTotal,
     moldOpenTime) fall automatically into the <details> 추가 조건 (펼치기). */
  var NC_MAIN_COND = [
    { key: "heatUpper", k: "ni.heatUpper", unit: "℃" },
    { key: "heatLower", k: "ni.heatLower", unit: "℃" },
    { key: "moldTempUpper", k: "ni.moldTempUpper", unit: "℃" },
    { key: "moldTempLower", k: "ni.moldTempLower", unit: "℃" },
    { key: "chamberTemp", k: "sl.chamberTemp", unit: "℃" },
    { key: "sprueTemp", k: "sl.sprueTemp", unit: "℃" },
    { key: "nozzle", k: "sl.nozzle", unit: "Φ" },
    { key: "cureTime", k: "sl.cureTime", unit: "초" }
  ];
  var NC_MAIN_KEYS = {};
  NC_MAIN_COND.forEach(function (f) { NC_MAIN_KEYS[f.key] = true; });

  function renderNewCustomItem() {
    var app = $("#app");
    var nc = state.newCustom;
    if (!nc || !nc.machines) state.newCustom = { machines: [], photo: "", moldPhoto: "" };
    nc = state.newCustom;
    var tabsHtml = '<nav class="dc-tabs" role="tablist" aria-label="' + attr(biText("dc.tabsAria")) + '">' +
      '<button type="button" class="dc-tab" role="tab" data-dc-pane="items" aria-selected="false">' + bi("dc.tabItems") + '</button>' +
      '<button type="button" class="dc-tab dc-tab-new" role="tab" aria-selected="true"><span class="dc-plus" aria-hidden="true">＋</span>' + bi("dc.tabNew") + '</button>' +
      '<button type="button" class="dc-tab" role="tab" data-dc-pane="backup" aria-selected="false">' + bi("dc.tabBackup") + '</button>' +
      '</nav>';
    var ncField = function (id, labelKey, opts) {
      opts = opts || {};
      return '<label class="field ed-field' + (opts.wide ? " wide" : "") + '"><span class="flabel">' + bi(labelKey) + (opts.req ? ' <span class="req">*</span>' : '') + '</span>' +
        '<input id="' + id + '" class="input' + (opts.mono ? " mono-input" : "") + '" type="text" aria-label="' + attr(biText(labelKey)) + '" autocomplete="off" spellcheck="false"' +
        (opts.inputmode ? ' inputmode="' + opts.inputmode + '"' : "") + (opts.placeholder ? ' placeholder="' + attr(opts.placeholder) + '"' : "") + '></label>';
    };
    var condInput = function (f) {
      var showUnit = !!f.unit;
      return '<label class="p1-field"><span class="p1-fl">' + bi(f.k) + '</span>' +
        '<span class="p1-inputwrap"><input type="text" data-nc-cond="' + f.key + '" aria-label="' + attr(biText(f.k)) + '" autocomplete="off" spellcheck="false">' +
        (f.unit ? '<span class="p1-unit" data-unit="' + attr(f.unit) + '">' + esc(f.unit) + '</span>' : '') +
        '</span></label>';
    };
    var mainCondHtml = NC_MAIN_COND.map(condInput).join("");
    var moreCondHtml = CUSTOM_COND_FIELDS.filter(function (f) { return !NC_MAIN_KEYS[f.key]; }).map(function (f) {
      return '<label class="cond-field"><span class="cl">' + bi(f.k) + '</span><input type="text" data-nc-cond="' + f.key + '" aria-label="' + attr(biText(f.k)) + '" autocomplete="off" placeholder="—"></label>';
    }).join("");

    var html = '<main class="page dc-new-page">' +
      '<header class="dc-hero">' +
        '<div class="dc-hero-top"><button type="button" class="btn-back dc-back" data-action="custom-cancel">← ' + bi("dc.back") + '</button><span class="spacer"></span>' + refreshBtnHtml() + langPillHtml(true) + '</div>' +
        '<h1>' + bi("ni.title") + '</h1>' +
        '<p class="dc-hero-sub">' + bi("ni.sub") + '</p>' +
      '</header>' + tabsHtml +
      '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("cs.formMeta") + '</h3>' +
        '<div class="ed-grid">' +
          ncField("nc-code", "ed.code", { req: true, mono: true, wide: true, placeholder: biText("ed.codePlaceholder") }) +
          ncField("nc-name", "ed.name", { req: true, wide: true }) +
          ncField("nc-car", "ed.car", {}) +
          ncField("nc-rubber", "ed.rubber", { mono: true }) +
          ncField("nc-mold", "ni.moldLabel", { mono: true, inputmode: "numeric", placeholder: "1" }) +
        '</div>' +
        '<p class="form-hint">' + bi("ni.moldHint") + '</p>' +
      '</section>' +
      '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("ni.machineSection") + '</h3>' +
        '<p class="form-hint">' + bi("ni.machineHint") + '</p>' +
        '<div class="machine-grid nc-machine-grid" id="nc-machines" role="group" aria-label="' + attr(biText("ni.machineSection")) + '">' +
          MACHINES.map(function (m) {
            var on = nc.machines.indexOf(m) >= 0;
            return '<button type="button" class="machine-btn nc-machine-btn" data-nc-machine="' + m + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + attr(biText("home.machineAria", { m: m })) + '">' + m + '<span class="unit">호기</span></button>';
          }).join("") +
        '</div>' +
      '</section>' +
      '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("ni.condSection") + '</h3>' +
        '<div class="p1-grid nc-cond-main" id="nc-cond">' + mainCondHtml + '</div>' +
        '<details class="ed-more"><summary>' + bi("ni.moreCond") + '</summary><div class="cond-fields">' + moreCondHtml + '</div></details>' +
      '</section>' +
      '<section class="ed-card">' +
        '<h3 class="ed-card-h">' + bi("se.secPhotos") + '</h3>' +
        '<div class="photo-edit-grid">' +
          '<div class="photo-edit-card" id="nc-photo-card-product"><h4>' + bi("se.productPhoto") + '</h4><div id="nc-photo-preview-product"></div>' +
            '<div class="photo-btns"><label class="file-label">' + bi("se.addPhoto") + '<input type="file" id="nc-photo" accept="image/jpeg,image/png,image/webp" aria-label="' + attr(biText("se.photoProductAria")) + '"></label>' +
            '<button type="button" class="btn btn-danger btn-sm" id="nc-photo-remove" hidden>' + bi("se.removePhoto") + '</button></div></div>' +
          '<div class="photo-edit-card" id="nc-photo-card-mold"><h4>' + bi("se.moldPhoto") + '</h4><div id="nc-photo-preview-mold"></div>' +
            '<div class="photo-btns"><label class="file-label">' + bi("se.addPhoto") + '<input type="file" id="nc-photo-mold" accept="image/jpeg,image/png,image/webp" aria-label="' + attr(biText("se.photoMoldAria")) + '"></label>' +
            '<button type="button" class="btn btn-danger btn-sm" id="nc-photo-remove-mold" hidden>' + bi("se.removePhoto") + '</button></div></div>' +
        '</div>' +
        '<p class="field-error" id="nc-photo-error" role="alert" hidden></p>' +
      '</section>' +
      '<p class="form-error-box" id="nc-error" role="alert" hidden></p>' +
      '<div class="sticky-actions ed-sticky"><button type="button" class="btn btn-ghost" data-action="custom-cancel">' + bi("ed.cancel") + '</button><button type="button" class="btn btn-gold" id="nc-save">' + bi("ed.save") + '</button></div>' +
      '</main>';
    app.innerHTML = html;

    var ncPhotoKey = function (kind) { return kind === "mold" ? "moldPhoto" : "photo"; };
    var renderPreview = function (kind) {
      kind = kind || "product";
      var key = ncPhotoKey(kind);
      var prev = $("#nc-photo-preview-" + kind), rm = $("#nc-photo-remove" + (kind === "mold" ? "-mold" : ""));
      if (!prev) return;
      if (nc[key]) {
        prev.innerHTML = '<img src="' + attr(nc[key]) + '" alt="' + attr(biText(kind === "mold" ? "se.moldPhoto" : "se.productPhoto")) + '">';
        if (rm) rm.hidden = false;
      } else {
        prev.innerHTML = '<p class="photo-none">' + bi("se.noPhoto") + '</p>';
        if (rm) rm.hidden = true;
      }
    };
    renderPreview("product");
    renderPreview("mold");

    $$("[data-nc-machine]", app).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var m = Number(btn.getAttribute("data-nc-machine"));
        var i = nc.machines.indexOf(m);
        if (i >= 0) nc.machines.splice(i, 1); else nc.machines.push(m);
        if (nc.machines.indexOf(m) >= 0) btn.setAttribute("aria-pressed", "true");
        else btn.setAttribute("aria-pressed", "false");
        btn.classList.toggle("active", nc.machines.indexOf(m) >= 0);
      });
    });
    $$("[data-nc-cond]", app).forEach(function (inp) {
      inp.addEventListener("input", function () {
        var unitEl = inp.parentNode && inp.parentNode.querySelector ? inp.parentNode.querySelector(".p1-unit") : null;
        if (unitEl) unitEl.hidden = stdFieldHasUnit(inp.value, unitEl.getAttribute("data-unit") || "");
      });
    });
    var bindNcPhoto = function (inputId, kind) {
      var photoInput = $("#" + inputId);
      if (!photoInput || !photoInput.addEventListener) return;
      photoInput.addEventListener("change", function () {
        var file = photoInput.files && photoInput.files[0];
        var err = $("#nc-photo-error");
        if (err) { err.hidden = true; err.textContent = ""; }
        if (!file) return;
        if (["image/jpeg", "image/png", "image/webp"].indexOf(file.type) < 0) {
          if (err) { err.textContent = biText("se.errType"); err.hidden = false; }
          return;
        }
        compressImageFile(file, 1200, 0.82).then(function (dataUrl) {
          nc[ncPhotoKey(kind)] = dataUrl; renderPreview(kind); toast(biText("se.photoAdded"));
        }).catch(function () {
          if (err) { err.textContent = biText("se.errRead"); err.hidden = false; }
        });
      });
    };
    bindNcPhoto("nc-photo", "product");
    bindNcPhoto("nc-photo-mold", "mold");
    var rmBtn = $("#nc-photo-remove");
    if (rmBtn && rmBtn.addEventListener) rmBtn.addEventListener("click", function () { nc.photo = ""; renderPreview("product"); });
    var rmMoldBtn = $("#nc-photo-remove-mold");
    if (rmMoldBtn && rmMoldBtn.addEventListener) rmMoldBtn.addEventListener("click", function () { nc.moldPhoto = ""; renderPreview("mold"); });

    var saveBtn = $("#nc-save");
    if (saveBtn && saveBtn.addEventListener) saveBtn.addEventListener("click", function () {
      var code = String(($("#nc-code") || {}).value || "").trim();
      var name = String(($("#nc-name") || {}).value || "").trim();
      var car = String(($("#nc-car") || {}).value || "").trim();
      var rubber = String(($("#nc-rubber") || {}).value || "").trim();
      var err = $("#nc-error");
      if (err) { err.hidden = true; err.textContent = ""; }
      if (!code) { if (err) { err.textContent = biText("ed.errCode"); err.hidden = false; } var ce = $("#nc-code"); if (ce && ce.focus) ce.focus(); return; }
      if (!name) { if (err) { err.textContent = biText("ni.errName"); err.hidden = false; } var ne = $("#nc-name"); if (ne && ne.focus) ne.focus(); return; }
      if (!nc.machines.length) { if (err) { err.textContent = biText("ni.errMachine"); err.hidden = false; } return; }
      var moldRaw = String((($("#nc-mold") || {}).value) || "").trim();
      var moldNo = 1;
      if (moldRaw) {
        var mn = Number(moldRaw.replace(/[^0-9]/g, ""));
        if (isFinite(mn) && mn > 0) moldNo = Math.round(mn);
      }
      var cond = {};
      $$("[data-nc-cond]", app).forEach(function (inp) {
        var key = inp.getAttribute("data-nc-cond");
        var v = String(inp.value == null ? "" : inp.value).trim();
        if (v) cond[key] = v;
      });
      var mlist = nc.machines.slice().sort(function (a, b) { return a - b; });
      var machines = {};
      var meterNum = cond.meterTotal != null ? Number(String(cond.meterTotal).replace(/[^0-9.]/g, "")) : NaN;
      if (isFinite(meterNum) && meterNum > 0) mlist.forEach(function (m) { machines[String(m)] = meterNum; });
      var nowIso = new Date().toISOString();
      var id = nextUserId();
      var photo = nc.photo || "";
      var moldPhoto = nc.moldPhoto || "";
      var item = {
        id: id, code: code, name: name, rubber: rubber, cv: "", car: car, client: "",
        sheet: code, source: "직접 추가 " + code, note: "", extraFields: [],
        machines: machines, machineRange: mlist, grid: [], images: photo ? [photo] : [],
        isUserAdded: true, moldNo: moldNo, updatedAt: nowIso
      };
      if (!lsSetJSON("user_items:" + id, item)) return;
      /* 작업표준서 — auto-filled into the standard A4 template (std_patch) */
      var f = {
        code: code, name: name, processName: "성형",
        equipment: "INJ (" + mlist.join(", ") + "호기)", car: car, material: rubber, cv: ""
      };
      CUSTOM_COND_FIELDS.forEach(function (cf) { if (cond[cf.key]) f[cf.key] = cond[cf.key]; });
      lsSetJSON("std_patch:" + id, { fields: f, moldPhotoData: moldPhoto, productPhotoData: photo, updatedAt: nowIso, auto: true });
      /* 체크시트 — auto-filled from the standard check sheet template (check_patch) */
      var cp = buildCustomCheckPatch(item, { car: car, material: rubber, heatUpper: cond.heatUpper || "", heatLower: cond.heatLower || "", cureTime: cond.cureTime || "", injectionPressure: cond.injectionPressure || "" }, nowIso);
      if (cp) lsSetJSON("check_patch:" + id, cp);
      reloadData();
      recordAccessLog("item_create", { code: code, name: name });
      toast(biText("ni.saved"));
      state.dc.savedMsg = biText("ni.saved");
      state.dc.pane = "items";
      state.dc.side = "standard";
      state.dc.query = "";
      state.newCustom = { machines: [], photo: "", moldPhoto: "" };
      /* Jump straight to the preview: Page 1 (성형조건표) + Page 2 (체크시트) */
      state.standard = { id: id, showOriginal: false, machine: mlist[0], fromNew: true };
      state.stdZoom.inline = 1;
      state.stdZoom.overlay = 1;
      state.view = "standard";
      closeZoom();
      render();
      window.scrollTo(0, 0);
    });
  }

  /* ═══════════════════════════════════════════════════════════════
     GLOBAL EVENT DELEGATION
     ═══════════════════════════════════════════════════════════════ */
  document.addEventListener("click", function (e) {
    var target = e.target;
    if (!target || !target.closest) return;

    var langPick = target.closest("[data-lang-pick]");
    if (langPick) {
      pickLang(langPick.getAttribute("data-lang-pick"));
      return;
    }

    var machineBtn = target.closest("[data-machine]");
    if (machineBtn) {
      var m = Number(machineBtn.getAttribute("data-machine"));
      var h = state.home;
      h.machine = h.machine === m ? null : m;
      h.mold = null; h.pickedItemId = null; h.needMachine = false;
      h.choices = null; h.notfound = null; h.partial = null; h.error = "";
      h.visible = 40;
      h.submitted = false;
      updateHomeUI();
      return;
    }

    /* Step 1: tapping a suggested item number fills the search box and
       points to the machine grid. */
    var pickCodeBtn = target.closest("[data-pick-code]");
    if (pickCodeBtn) {
      pickItemCodeIntoSearch(pickCodeBtn.getAttribute("data-pick-code") || "");
      return;
    }

    /* Step 2: mold chip — only selects/highlights the mold; it never
       opens Detail by itself. The 확인 / OK button does that. */
    var moldChip = target.closest("[data-mold-pick]");
    if (moldChip) {
      var hm = state.home;
      var rawMold = moldChip.getAttribute("data-mold-pick");
      if (rawMold === null || rawMold === "") return;
      var pick = Number(rawMold);
      if (!isFinite(pick)) return;
      hm.mold = pick;
      hm.pickedItemId = null;
      hm.error = "";
      updateHomeUI();
      return;
    }

    /* Step 3 (multiple items share the mold): select the item number. */
    var moldItemBtn = target.closest("[data-pick-mold-item]");
    if (moldItemBtn) {
      var hm2 = state.home;
      var pickId = Number(moldItemBtn.getAttribute("data-pick-mold-item"));
      hm2.pickedItemId = pickId;
      updateHomeUI();
      return;
    }

    var openItemBtn = target.closest("[data-open-item]");
    if (openItemBtn) {
      openDetail(Number(openItemBtn.getAttribute("data-open-item")), state.home.machine === null ? 0 : state.home.machine, "", state.home.mold, false);
      return;
    }

    var moldBtn = target.closest("[data-choose-mold]");
    if (moldBtn && state.home.choices) {
      var id = Number(moldBtn.getAttribute("data-choose-mold"));
      var chosen = (state.home.choices.choices || []).filter(function (c) { return c.id === id; })[0];
      if (chosen) openDetail(chosen.id, state.home.choices.machine || 0, "", chosen.moldNumber || 1, true);
      return;
    }

    var dcTabBtn = target.closest("[data-dc-tab]");
    if (dcTabBtn) {
      var tabVal = dcTabBtn.getAttribute("data-dc-tab");
      state.dc.side = tabVal === "check" ? "check" : "standard";
      state.dc.pane = "items";
      state.dc.savedMsg = "";
      state.dc.query = "";
      state.dc.visible = 60;
      renderDataCenter();
      return;
    }

    /* Data Center top tabs (품목 수정 / 백업 · 관리) */
    var dcPaneBtn = target.closest("[data-dc-pane]");
    if (dcPaneBtn) {
      state.dc.pane = dcPaneBtn.getAttribute("data-dc-pane") === "backup" ? "backup" : "items";
      state.dc.savedMsg = "";
      state.view = "dataCenter";
      closeZoom();
      render();
      window.scrollTo(0, 0);
      return;
    }

    /* Unified item editor tabs (기본 · 사진 / 성형조건표 1P / 체크시트 2P) */
    var edTabBtn = target.closest("[data-ed-tab]");
    if (edTabBtn) {
      captureEditorDraft();
      state.editItem.tab = edTabBtn.getAttribute("data-ed-tab");
      render();
      window.scrollTo(0, 0);
      return;
    }

    var chkZoomBtn = target.closest("[data-chk-zoom]");
    if (chkZoomBtn) {
      var zAct = chkZoomBtn.getAttribute("data-chk-zoom");
      if (zAct === "in") setChkZoom((Number(state.chkZoom) || 1) * 1.25);
      else if (zAct === "out") setChkZoom((Number(state.chkZoom) || 1) / 1.25);
      else setChkZoom(1);
      return;
    }

    var dcItem = target.closest("[data-dc-item]");
    if (dcItem) {
      openItemEditor(Number(dcItem.getAttribute("data-dc-item")), "dataCenter");
      return;
    }

    var actionEl = target.closest("[data-action]");
    if (!actionEl) return;
    var action = actionEl.getAttribute("data-action");

    switch (action) {
      case "open-lang": openLangSheet(); break;
      case "mold-ok": confirmMoldPick(); break;
      case "close-lang": closeLangSheet(); break;
      case "close-zoom": closeZoom(); break;
      case "open-dc": openDataCenter(); break;
      case "dc-back": goHome(); break;
      case "auth-setup": handleAuthSetup(); break;
      case "auth-unlock": handleAuthUnlock(); break;
      case "dc-lock": lockDataCenter(); break;
      case "change-master-pin": handlePinChange("master"); break;
      case "change-app-login": handleAppLoginChange(); break;
      case "save-gemini-key": handleGeminiKeySave(); break;
      case "save-device-name": handleSaveDeviceName(); break;
      /* sw v18 — login gate (Company ID + Password) + logout + SHIN-AI chat */
      case "gate-submit": handleGateSubmit(); break;
      case "gate-retry": AUTH.resolved = false; AUTH.checking = true; renderGateCard(true); ensureAuthConfig(function () { renderGateCard(true); }); break;
      case "gate-sound": toggleGateSound(); break;
      case "app-logout": appLogout(); break;
      case "ai-toggle": toggleAiChat(); break;
      case "ai-close": toggleAiChat(false); break;
      case "ai-send": aiChatSend(); break;
      case "ai-chip": aiChipClick(actionEl); break;
      case "ai-edit-confirm": aiEditConfirm(actionEl.getAttribute("data-ai-edit")); break;
      case "ai-edit-cancel": aiEditCancel(); break;
      case "ai-clear": aiChatClear(); break;
      case "owner-logs-refresh": refreshAccessLogs(); break;
      case "log-filter":
        state.dc.logFilter = actionEl.getAttribute("data-log-filter") || "all";
        updateOwnerLogListDom();
        break;
      case "owner-logs-clear":
        if (!authIsOwner()) { toast(biText("auth.ownerOnly")); break; }
        openModal({
          titleHtml: bi("auth.logClearTitle"),
          bodyHtml: bi("auth.logClearBody"),
          confirmLabel: biText("auth.logClearConfirm"),
          cancelLabel: biText("dc.importCancel"),
          onConfirm: clearOwnerLogs
        });
        break;
      /* Owner-only UI Label Editor (#11583) — exists only under the Master PIN */
      case "labels-toggle":
        if (!authIsOwner()) { toast(biText("auth.ownerOnly")); break; }
        (function () {
          var wasOpen = actionEl.getAttribute("aria-expanded") === "true";
          var box = $("#lbl-editor");
          state.dc.labelsOpen = !wasOpen;
          if (box) box.hidden = wasOpen;
          actionEl.setAttribute("aria-expanded", wasOpen ? "false" : "true");
          actionEl.innerHTML = (wasOpen ? "▾ " : "▴ ") + bi(wasOpen ? "lbl.open" : "lbl.close");
        })();
        break;
      case "sheet-edit-toggle": toggleSheetEditMode(); break;
      case "labels-save": saveLabelEdits(); break;
      case "labels-reset":
        if (!authIsOwner()) { toast(biText("auth.ownerOnly")); break; }
        if (!Object.keys(LABEL_PATCH).length) { toast(biText("lbl.resetNone")); break; }
        openModal({
          titleHtml: bi("lbl.reset"),
          bodyHtml: bi("lbl.resetBody"),
          confirmLabel: biText("lbl.resetYes"),
          cancelLabel: biText("dc.importCancel"),
          onConfirm: resetAllLabels
        });
        break;
      case "label-field-reset": resetOneLabel(actionEl.getAttribute("data-label-key") || ""); break;
      /* sw v16 — Owner-only Custom Table Builder (#12927/#12932) */
      case "ctbl-open":
        if (!authIsOwner()) { toast(biText("auth.ownerOnly")); break; }
        openCtblNew({ loc: actionEl.getAttribute("data-ctbl-loc") || "p1", itemId: actionEl.getAttribute("data-ctbl-item") });
        break;
      case "ctbl-edit": openCtblEdit(actionEl.getAttribute("data-ctbl-key") || ""); break;
      case "ctbl-del-ask": ctblAskDelete(actionEl.getAttribute("data-ctbl-key") || ""); break;
      case "back-detail": backFromDetail(); break;
      case "home": goHome(); break;
      case "edit-item": openItemEditor(state.detail.id, "detail"); break;
      case "open-standard": openStandard(state.detail.id, state.detail.machine); break;
      case "open-check": openCheckSheet(state.detail.id); break;
      case "chk-back": backFromCheck(); break;
      case "chk-edit-back": state.view = "dataCenter"; state.dc.pane = "items"; state.dc.side = "standard"; render(); window.scrollTo(0, 0); break;
      case "chk-reset": resetCheckEdits(state.view === "editItem" ? state.editItem.id : state.editCheck.id); break;
      case "chk-delete-ask":
        (function () { var a = $("#chk-delete-ask"); var b = $("#chk-delete-confirm"); if (a) a.hidden = true; if (b) b.hidden = false; })();
        break;
      case "chk-delete-cancel":
        (function () { var a = $("#chk-delete-ask"); var b = $("#chk-delete-confirm"); if (a) a.hidden = false; if (b) b.hidden = true; })();
        break;
      case "chk-delete-yes": if (state.editCheck.id != null) deleteUserItem(state.editCheck.id); break;
      case "new-custom": openNewCustom(); break;
      case "custom-cancel": state.view = "dataCenter"; state.dc.pane = "items"; render(); window.scrollTo(0, 0); break;
      case "std-back": backFromStandard(); break;
      case "std-print":
        pullBeforePrint(function () {
          if (state.view === "checkSheet") recordAccessLog("print_p2", { code: currentPrintCode(), which: "p2" });
          window.print();
        });
        break;
      case "refresh-now": doRefreshNow(); break;
      case "std-print-p1": printSplitSheet("p1"); break;
      case "std-print-p2": printSplitSheet("p2"); break;
      case "std-zoom": openStdZoom(); break;
      case "chk-zoom-view": openChkZoom(); break;
      case "std-toggle-original": state.standard.showOriginal = !state.standard.showOriginal; updateStdPreview(); break;
      case "toggle-grid-cols":
        state.detail.showAllCols = !state.detail.showAllCols;
        (function () {
          var full = getItemFull(state.detail.id);
          if (!full) return;
          var slot = $("#grid-table-slot");
          if (slot) slot.innerHTML = renderGridTable(full.grid, state.detail.query, state.detail.machine, state.detail.showAllCols, state.detail.id);
        })();
        break;
      /* 2026-12-25 #9628 — 압력·속도 toolbar button: open/close the 8-row
         인젝션 압,속 panel right below the Excel toolbar for this item + machine. */
      case "toggle-injps":
        state.detail.psOpen = !state.detail.psOpen;
        syncInjPsDetailUi();
        (function () {
          var panel = $("#injps-detail-panel");
          if (panel && panel.scrollIntoView) { try { panel.scrollIntoView({ block: "nearest" }); } catch (e) {} }
        })();
        break;
      case "edit-injps":
        openInjPsEditor(state.detail.id, state.detail.machine);
        break;
      case "more-results":
        state.home.visible += 40;
        updateHomeResults();
        break;
      case "dc-more":
        state.dc.visible += 60;
        renderDcList();
        break;
      case "dc-clear":
        state.dc.query = ""; state.dc.visible = 60;
        (function () {
          var inp = $("#dc-search");
          if (inp) { inp.value = ""; inp.focus(); }
          var clearBtn = $("#dc-clear");
          if (clearBtn) clearBtn.hidden = true;
          renderDcList();
        })();
        break;
      case "dc-add": openItemEditor(null, "dataCenter"); break;
      case "export-backup": exportBackup(); break;
      case "sync-now": manualCloudSync(); break;
      case "import-backup":
        (function () { var inp = $("#import-file"); if (inp) inp.click(); })();
        break;
      case "editor-preview":
        (function () {
          var ed = state.editItem;
          if (!ed.draft || ed.id == null) return;
          captureEditorDraft();
          var tab = ed.tab;
          if (!saveItemEditorDraft({ preview: true })) return;
          var m = ed.draft ? ed.draft.machine : getCheckMachine(ed.id, 0);
          state.standard = { id: Number(ed.id), showOriginal: false, machine: m || 0, fromEditor: true, editorTab: tab || "basic" };
          state.stdZoom.inline = 1;
          state.stdZoom.overlay = 1;
          /* 2026-12-26 #12638 (IMG_8203, sw v13) — the Data Center editor's
             시트 미리보기 follows the active tab: 기본 · 사진 → BOTH sheets
             (성형조건표 + 체크시트), 성형조건표 → ONLY Page 1, 체크시트 →
             ONLY Page 2. Worker Detail view keeps its strict single-page split. */
          if (tab === "p2") {
            state.checkSheet = { id: Number(ed.id), from: "editor" };
            state.chkZoom = 1;
            state.view = "checkSheet";
          } else if (tab === "p1") {
            state.view = "standard";
          } else {
            state.checkSheet = { id: Number(ed.id), from: "editor" };
            state.chkZoom = 1;
            state.view = "previewBoth";
          }
          closeZoom();
          render();
          window.scrollTo(0, 0);
        })();
        break;
      case "editor-cancel":
        if (state.editItem.returnTo === "detail" && state.detail.id != null) {
          state.view = "detail";
        } else {
          state.view = "dataCenter";
          state.dc.pane = "items";
        }
        closeZoom();
        render();
        window.scrollTo(0, 0);
        break;
      case "reset-all-edits":
        if (!authIsOwner()) { toast(biText("auth.ownerOnly")); break; }
        openModal({
          titleHtml: bi("dc.resetAllTitle"),
          bodyHtml: bi("dc.resetAllBody"),
          confirmLabel: biText("dc.resetAllConfirm"),
          cancelLabel: biText("dc.importCancel"),
          onConfirm: resetAllCustomEdits
        });
        break;
      case "std-editor-cancel":
        state.view = "dataCenter";
        state.dc.pane = "items";
        render();
        window.scrollTo(0, 0);
        break;
      case "delete-user-ask":
        (function () {
          var ask = $("#delete-ask"); var box = $("#delete-confirm");
          if (ask) ask.hidden = true;
          if (box) box.hidden = false;
        })();
        break;
      case "delete-user-cancel":
        (function () {
          var ask = $("#delete-ask"); var box = $("#delete-confirm");
          if (ask) ask.hidden = false;
          if (box) box.hidden = true;
        })();
        break;
      case "delete-user-confirm":
        if (state.editItem.id != null) deleteUserItem(state.editItem.id);
        break;
      default: break;
    }
  });

  /* ═══════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════ */
  function render() {
    closeZoom();
    if (!authIsOwner()) state.sheetEdit.on = false;
    switch (state.view) {
      case "home": renderHome(); break;
      case "detail": renderDetail(); break;
      case "standard": renderStandard(); break;
      case "previewBoth": renderPreviewBoth(); break;
      case "dataCenter": renderDataCenter(); break;
      case "editItem": renderItemEditorView(); break;
      case "editStandard": renderStandardEditor(); break;
      case "checkSheet": renderCheckSheet(); break;
      case "editCheck": renderCheckEditor(); break;
      case "newCustom": renderNewCustomItem(); break;
      default: renderHome();
    }
    updateTopMask();
  }

  /* ═══════════════════════════════════════════════════════════════
     LOGIN GATE — sw v20 (#13602 / #13605 / #13627 / #13639 / #13651)
     • Portrait phones play intro_v20_mobile.mp4 (9:16 full-screen cover) and
       landscape desktop/PC plays intro_v18.mp4 (16:9 cover), both looping forever;
       muted + playsinline + autoplay, with a small circular 🔊 toggle.
     • After 6.0 s a compact dark frosted-glass Login card fades in over the
       looping video (Company ID + Password + optional name/device label so
       the Owner's 접속 기록 shows who logged in). Until a valid ID + Password
       is submitted the video never stops — there is no skip / auto-dismiss.
     • First time (no appLogin hash in shinsung_auth_config.json yet): the card
       becomes 최초 설정 → create the shared ID + Password (salted
       SHA-256 hashes, synced to every device through Firebase).
     • On success the gate cross-dissolves straight into the Home screen.
     • Pickle's sandboxed WebView fallback: an inline data:image poster
       (window.__SHINSUNG_INTRO_POSTER__ in data/intro.js) replaces the video
       if the relative .mp4 path cannot start.
     ═══════════════════════════════════════════════════════════════ */
  var GATE_VIDEO_FALLBACK = "intro_v18.mp4";          /* desktop / landscape 16:9 */
  var GATE_POSTER_FALLBACK = "intro_v18_poster.jpg";
  var GATE_VIDEO_MOBILE = "intro_v20_mobile.mp4";     /* portrait phone 9:16 */
  var GATE_POSTER_MOBILE = "intro_v20_mobile_poster.jpg";
  var GATE_CARD_DELAY_MS = 6000;   /* sw v20 — the login card fades in after 6.0 s */
  var GATE_FADE_MS = 650;
  var GATE = { el: null, video: null, card: null, soundBtn: null, poster: null, timer: null, muted: true, cardShown: false, leaving: false, mode: "", idVal: "", videoStarted: false, mqBound: false };
  var introAudioRef = null;
  var introSoundRef = null;

  function introNow() {
    try { if (window.performance && typeof window.performance.now === "function") return window.performance.now(); } catch (e3) {}
    return Date.now();
  }
  function introMemoryDone() {
    try { return window.__SHINSUNG_INTRO_DONE__ === true; } catch (e) { return false; }
  }
  function introMarkDone() {
    try { window.__SHINSUNG_INTRO_DONE__ = true; } catch (e) {}
  }
  function introSoundLabel() {
    var t = uiLang === "ko" ? K("intro.sound") : L("intro.sound");
    return t || K("intro.sound") || "Sound";
  }
  /* #12270 — iPhone Silent Mode (🔕) mutes media unless the page audio session
     is "playback". Must run before play() / AudioContext. Guarded no-op. */
  function introEnablePlaybackSession() {
    try {
      if (typeof navigator !== "undefined" && navigator && navigator.audioSession &&
          navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (eAS) {}
  }
  function gateIsPortrait() {
    try {
      if (window.matchMedia) {
        var mq = window.matchMedia("(orientation: portrait)");
        if (mq) return !!mq.matches;
      }
    } catch (e) {}
    return (window.innerHeight || 0) > (window.innerWidth || 0);
  }
  function gateVideoSrc() {
    var port = gateIsPortrait();
    try {
      var v = port ? window.__SHINSUNG_INTRO_VIDEO_PORTRAIT__ : window.__SHINSUNG_INTRO_VIDEO_LANDSCAPE__;
      if (typeof v === "string" && v) return v;
    } catch (e) {}
    return port ? GATE_VIDEO_MOBILE : GATE_VIDEO_FALLBACK;
  }
  function gatePosterSrc() {
    return gateIsPortrait() ? GATE_POSTER_MOBILE : GATE_POSTER_FALLBACK;
  }
  function gateInlinePosterSrc() {
    var port = gateIsPortrait();
    try {
      var p = port ? window.__SHINSUNG_INTRO_POSTER_MOBILE__ : window.__SHINSUNG_INTRO_POSTER__;
      if (typeof p === "string" && p.indexOf("data:image/") === 0) return p;
    } catch (e) {}
    if (port) {
      try {
        var p2 = window.__SHINSUNG_INTRO_POSTER__;
        if (typeof p2 === "string" && p2.indexOf("data:image/") === 0) return p2;
      } catch (e2) {}
    }
    return "";
  }
  function gateSwapMedia(src, pSrc) {
    var v = GATE.video;
    if (!v) return;
    var cur = "";
    try {
      var sEl0 = v.querySelector ? v.querySelector("source") : null;
      cur = sEl0 ? (sEl0.getAttribute("src") || "") : (v.getAttribute("src") || "");
    } catch (e0) {}
    if (GATE.poster) {
      try { GATE.poster.dataset.inline = ""; } catch (eP0) {}
      try { GATE.poster.src = pSrc; } catch (eP1) {}
    }
    if (cur === src) {
      try { v.setAttribute("poster", pSrc); } catch (eP2) {}
      return;
    }
    var tPrev = 0;
    try { tPrev = v.currentTime || 0; } catch (e1) {}
    GATE.videoStarted = false;
    try { v.pause(); } catch (e2) {}
    try { v.style.display = ""; } catch (e3) {}
    try { if (GATE.poster) GATE.poster.hidden = true; } catch (e4) {}
    try { if (GATE.soundBtn) GATE.soundBtn.hidden = false; } catch (e5) {}
    try { v.setAttribute("poster", pSrc); } catch (e6) {}
    var sEl = v.querySelector ? v.querySelector("source") : null;
    if (sEl) sEl.setAttribute("src", src); else v.setAttribute("src", src);
    try { v.muted = GATE.muted; } catch (e7) {}
    var onMeta = function () {
      try { v.removeEventListener("loadedmetadata", onMeta); } catch (e8) {}
      try { if (tPrev > 0 && isFinite(v.duration) && tPrev < v.duration - 0.05) v.currentTime = tPrev; } catch (e9) {}
      try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e10) {}
    };
    try { v.addEventListener("loadedmetadata", onMeta); } catch (e11) {}
    try { v.load(); } catch (e12) {}
    try { var p1 = v.play(); if (p1 && p1.catch) p1.catch(function () {}); } catch (e13) {}
    try {
      setTimeout(function () { if (GATE.el && GATE.video === v && !GATE.videoStarted) showGatePoster(); }, 2400);
    } catch (e14) {}
  }
  function syncGateMedia() {
    if (!GATE.el || GATE.leaving) return;
    gateSwapMedia(gateVideoSrc(), gatePosterSrc());
  }
  function attachGateOrientationWatch() {
    if (GATE.mqBound) return;
    GATE.mqBound = true;
    try {
      var mq = window.matchMedia ? window.matchMedia("(orientation: portrait)") : null;
      if (mq) {
        if (mq.addEventListener) mq.addEventListener("change", syncGateMedia);
        else if (mq.addListener) mq.addListener(syncGateMedia);
      }
      window.addEventListener("resize", syncGateMedia);
    } catch (e) {}
  }
  function introArtSrc() { return gatePosterSrc(); }
  function introAudioSrc() { return ""; }
  function introSplashAllowed() {
    /* #10090 — in-memory ONLY: every fresh app open shows the video + login */
    return !introMemoryDone() && !AUTH.appLoggedIn;
  }
  function gateMode() {
    var cfg = authNormalize(AUTH.config);
    if (!cfg && (AUTH.checking || !AUTH.resolved)) return "loading";
    if (cfg && authAppLoginValid(cfg.appLogin)) return "login";
    /* offline + no local config: the company may already have a login on Firebase,
       so NEVER offer first-time setup here (it would overwrite the shared login) */
    if (!cfg && typeof navigator !== "undefined" && navigator && navigator.onLine === false) return "offline";
    return "setup";
  }
  function gateCardInnerHtml(mode) {
    var savedUser = "";
    try { savedUser = window.localStorage.getItem(LOGIN_USER_KEY) || ""; } catch (e) {}
    if (mode === "loading") {
      return '<div class="gate-loading"><span class="auth-spinner" aria-hidden="true"></span><p>' + esc(biText("gate.checking")) + '</p></div>';
    }
    if (mode === "offline") {
      return '<div class="gate-head"><span class="gate-badge" aria-hidden="true">📡</span><h2>' + esc(biText("gate.offlineTitle")) + '</h2><p>' + esc(biText("gate.offline")) + '</p></div>' +
        '<button type="button" class="gate-submit" id="gate-retry" data-action="gate-retry">' + esc(biText("gate.retry")) + '</button>';
    }
    if (mode === "setup") {
      return '<div class="gate-head"><span class="gate-badge" aria-hidden="true">🔐</span><h2>' + esc(biText("gate.setupTitle")) + '</h2><p>' + esc(biText("gate.setupSub")) + '</p></div>' +
        '<label class="gate-field"><span>' + esc(biText("gate.idLabel")) + '</span><input id="gate-id" class="gate-input" type="text" maxlength="24" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="shinsung" value="' + attr(GATE.idVal || "") + '"></label>' +
        '<label class="gate-field"><span>' + esc(biText("gate.pwLabel")) + '</span><input id="gate-password" class="gate-input" type="password" maxlength="64" autocomplete="new-password" placeholder="••••••"></label>' +
        '<label class="gate-field"><span>' + esc(biText("auth.confirmLabel")) + '</span><input id="gate-pw2" class="gate-input" type="password" maxlength="64" autocomplete="new-password" placeholder="••••••"></label>' +
        '<p class="gate-err" id="gate-error" role="alert" hidden></p>' +
        '<button type="button" class="gate-submit" id="gate-submit" data-action="gate-submit">' + esc(biText("gate.setupBtn")) + '</button>';
    }
    return '<div class="gate-head"><span class="gate-badge" aria-hidden="true">🔐</span><h2>' + esc(biText("gate.title")) + '</h2><p>' + esc(biText("gate.sub")) + '</p></div>' +
      '<label class="gate-field"><span>' + esc(biText("gate.idLabel")) + '</span><input id="gate-id" class="gate-input" type="text" maxlength="24" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="ID"></label>' +
      '<label class="gate-field"><span>' + esc(biText("gate.pwLabel")) + '</span><input id="gate-password" class="gate-input" type="password" maxlength="64" autocomplete="current-password" placeholder="••••••"></label>' +
      '<label class="gate-field gate-field-name"><span>' + esc(biText("gate.nameLabel")) + '</span><input id="gate-name" class="gate-input" type="text" maxlength="60" autocomplete="off" value="' + attr(savedUser) + '" placeholder="' + attr(biText("gate.namePh")) + '"></label>' +
      '<p class="gate-err" id="gate-error" role="alert" hidden></p>' +
      '<button type="button" class="gate-submit" id="gate-submit" data-action="gate-submit">' + esc(biText("gate.loginBtn")) + '</button>';
  }
  function renderGateCard(force) {
    if (!GATE.card) return;
    var mode = gateMode();
    if (!force && GATE.mode === mode) return;
    try { var curId = GATE.card.querySelector("#gate-id"); if (curId && curId.value) GATE.idVal = String(curId.value).trim().toLowerCase(); } catch (e0) {}
    GATE.mode = mode;
    GATE.card.innerHTML = gateCardInnerHtml(mode);
    var inputs = GATE.card.querySelectorAll ? GATE.card.querySelectorAll("input") : [];
    for (var i = 0; i < inputs.length; i++) bindEnterKey(inputs[i], handleGateSubmit);
  }
  function showGatePoster() {
    if (!GATE.el) return;
    GATE.videoStarted = false;
    try { if (GATE.video) GATE.video.style.display = "none"; } catch (e) {}
    try { if (GATE.poster) GATE.poster.hidden = false; } catch (e2) {}
    /* no video → no sound to toggle (e.g. Pickle mini-app sandbox without .mp4) */
    try { if (GATE.soundBtn) GATE.soundBtn.hidden = true; } catch (e3) {}
  }
  function showGateCard() {
    if (!GATE.el || GATE.cardShown) return;
    GATE.cardShown = true;
    renderGateCard(true);
    var c = GATE.card;
    if (c) { c.hidden = false; try { c.classList.add("is-in"); } catch (e) {} }
    try {
      var first = c && c.querySelector("#gate-id");
      if (first && window.matchMedia && window.matchMedia("(pointer: fine)").matches) first.focus();
    } catch (e2) {}
  }
  function toggleGateSound() {
    var v = GATE.video;
    if (!v) return;
    introEnablePlaybackSession();
    GATE.muted = !GATE.muted;
    try { v.muted = GATE.muted; } catch (e) {}
    if (!GATE.muted) { try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e2) {} }
    var btn = GATE.soundBtn;
    if (btn) {
      try { btn.setAttribute("aria-pressed", GATE.muted ? "false" : "true"); btn.classList.toggle("is-on", !GATE.muted); } catch (e3) {}
      var ico = btn.querySelector ? btn.querySelector(".gate-sound-ico") : null;
      if (ico) ico.textContent = GATE.muted ? "🔇" : "🔊";
    }
  }
  function openLoginGate() {
    if (GATE.el) return GATE.el;
    if (!introSplashAllowed()) return null;
    var host = document.body;
    if (!host || !host.appendChild) return null;
    var vSrc = gateVideoSrc(), pSrc = gatePosterSrc();
    var el = document.createElement("div");
    el.id = "login-gate";
    el.className = "login-gate";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "SHINSUNG");
    el.innerHTML =
      '<video id="gate-video" class="gate-video" autoplay loop muted playsinline preload="auto" poster="' + attr(pSrc) + '" aria-hidden="true">' +
        '<source src="' + attr(vSrc) + '" type="video/mp4">' +
      '</video>' +
      '<img id="gate-poster" class="gate-poster" src="' + attr(pSrc) + '" alt="" aria-hidden="true" draggable="false" hidden>' +
      '<div class="gate-shade" aria-hidden="true"></div>' +
      '<button type="button" id="gate-sound" class="gate-sound" data-action="gate-sound" aria-label="' + attr(introSoundLabel()) + '" title="' + attr(introSoundLabel()) + '" aria-pressed="false"><span class="gate-sound-ico" aria-hidden="true">🔇</span></button>' +
      '<div id="gate-card" class="gate-card" hidden>' + gateCardInnerHtml("loading") + '</div>' +
      '<p class="gate-credit credit-line">Developed by <b class="credit-name">SHAKIL</b> <span class="credit-dot" aria-hidden="true">·</span> <span class="credit-org">신성산업㈜</span></p>';
    host.appendChild(el);
    GATE.el = el; GATE.muted = true; GATE.cardShown = false; GATE.leaving = false; GATE.mode = "loading"; GATE.videoStarted = false;
    GATE.video = el.querySelector("#gate-video");
    GATE.card = el.querySelector("#gate-card");
    GATE.soundBtn = el.querySelector("#gate-sound");
    GATE.poster = el.querySelector("#gate-poster");
    try {
      GATE.poster.addEventListener("error", function () {
        if (!GATE.poster || GATE.poster.dataset.inline === "1") return;
        var ip = gateInlinePosterSrc();
        if (ip) { GATE.poster.dataset.inline = "1"; GATE.poster.src = ip; }
      });
    } catch (ePoster) {}
    attachGateOrientationWatch();
    var root = document.documentElement;
    if (root && root.classList && root.classList.add) root.classList.add("gate-lock");
    introEnablePlaybackSession();
    var v = GATE.video;
    if (v) {
      try { v.muted = true; } catch (eM) {}
      v.addEventListener("loadeddata", function () { GATE.videoStarted = true; });
      v.addEventListener("playing", function () { GATE.videoStarted = true; });
      v.addEventListener("error", showGatePoster);
      var srcEl = v.querySelector ? v.querySelector("source") : null;
      if (srcEl) srcEl.addEventListener("error", showGatePoster);
      try { var p1 = v.play(); if (p1 && p1.catch) p1.catch(function () {}); } catch (eP) {}
      setTimeout(function () { if (GATE.el === el && !GATE.videoStarted) showGatePoster(); }, 2400);
    }
    el.addEventListener("click", function (e) {
      var t = e && e.target;
      if (!t || !t.closest) return;
      if (t.closest("#gate-card") || t.closest("#gate-sound")) return;
      if (t.closest("#gate-video")) toggleGateSound();
    });
    GATE.timer = setTimeout(function () { GATE.timer = null; showGateCard(); }, GATE_CARD_DELAY_MS);
    renderGateCard(true);
    ensureAuthConfig(function () { renderGateCard(false); });
    try {
      window.addEventListener("online", function () {
        if (GATE.el && GATE.mode === "offline") {
          AUTH.resolved = false; AUTH.checking = true; renderGateCard(true);
          ensureAuthConfig(function () { renderGateCard(true); });
        }
      });
    } catch (eOn) {}
    updateTopMask();
    return el;
  }
  function closeLoginGate() {
    if (!GATE.el || GATE.leaving) return;
    GATE.leaving = true;
    introMarkDone();
    if (GATE.timer) { clearTimeout(GATE.timer); GATE.timer = null; }
    var el = GATE.el;
    try { el.classList.add("is-leaving"); } catch (e) {}
    try { if (GATE.video) GATE.video.pause(); } catch (e2) {}
    try {
      var root = document.documentElement;
      if (root && root.classList) root.classList.remove("gate-lock");
    } catch (e3) {}
    setTimeout(function () {
      try { if (el.parentNode) el.parentNode.removeChild(el); } catch (e4) {}
      GATE.el = null; GATE.video = null; GATE.card = null; GATE.soundBtn = null; GATE.poster = null;
      GATE.muted = true; GATE.cardShown = false; GATE.leaving = false; GATE.mode = ""; GATE.idVal = "";
      updateTopMask();
    }, GATE_FADE_MS);
  }
  function gateLoginSuccess(idv, label) {
    AUTH.appLoggedIn = true;
    AUTH.loginUser = label || idv;
    try {
      if (label) window.localStorage.setItem(LOGIN_USER_KEY, label);
      else window.localStorage.removeItem(LOGIN_USER_KEY);
    } catch (e) {}
    recordAccessLog("app_login", { name: label || idv });
    closeLoginGate();
    /* refresh the Home footer so the tiny 로그아웃 link appears right away */
    try { if (state.view === "home") render(); } catch (eR) {}
  }
  function handleGateSubmit() {
    if (AUTH.loginBusy || GATE.leaving) return;
    var cfg = authNormalize(AUTH.config);
    var hasApp = !!(cfg && authAppLoginValid(cfg.appLogin));
    var errEl = $("#gate-error");
    var setErr = function (msg) {
      if (!errEl) return;
      errEl.textContent = msg || "";
      errEl.hidden = !msg;
      try { errEl.classList.remove("gate-shake"); void errEl.offsetWidth; errEl.classList.add("gate-shake"); } catch (e) {}
    };
    var idv = String(($("#gate-id") || {}).value || "").trim().toLowerCase();
    var pw = String(($("#gate-password") || {}).value || "");
    var label = String(($("#gate-name") || {}).value || "").trim().slice(0, 60);
    if (!hasApp) {
      var pw2 = String(($("#gate-pw2") || {}).value || "");
      if (!/^[a-z0-9._-]{2,24}$/.test(idv)) { setErr(biText("gate.errId")); return; }
      if (pw.length < 4) { setErr(biText("gate.errPw")); return; }
      if (pw !== pw2) { setErr(biText("gate.errMatch")); return; }
      AUTH.loginBusy = true;
      var salt = authRandomSaltHex();
      authHashPin("id:" + idv, salt, function (idHash) {
        authHashPin("pw:" + pw, salt, function (passHash) {
          var base = cfg || { updatedAt: 0 };
          var next = Object.assign({}, base);
          next.appLogin = { salt: salt, idHash: idHash, passHash: passHash };
          next.updatedAt = Math.max(Date.now(), Number(base.updatedAt || 0) + 1);
          persistAuthConfig(next, function (ok) {
            AUTH.loginBusy = false;
            if (!ok) toast(biText("auth.savedOffline"));
            gateLoginSuccess(idv, label);
          });
        });
      });
      return;
    }
    if (!idv || !pw) { setErr(biText("gate.errEmpty")); return; }
    AUTH.loginBusy = true;
    var a = cfg.appLogin;
    authHashPin("id:" + idv, a.salt, function (idHash) {
      authHashPin("pw:" + pw, a.salt, function (passHash) {
        AUTH.loginBusy = false;
        if (!authTimingSafeEqual(idHash, a.idHash) || !authTimingSafeEqual(passHash, a.passHash)) {
          setErr(biText("gate.errWrong"));
          var inp = $("#gate-password");
          if (inp) { inp.value = ""; try { inp.focus(); } catch (e) {} }
          return;
        }
        gateLoginSuccess(idv, label);
      });
    });
  }
  function appLogout() {
    AUTH.appLoggedIn = false;
    AUTH.sessionRole = null;
    AUTH.loginUser = "";
    state.sheetEdit.on = false;
    closeZoom();
    goHome();
    try { window.__SHINSUNG_INTRO_DONE__ = false; } catch (e) {}
    if (GATE.el) { try { GATE.el.classList.remove("is-leaving"); } catch (e2) {} }
    openLoginGate();
  }
  /* initIntroSplash() is kept as the boot entry point (sw v18 login gate). */
  function initIntroSplash() {
    return openLoginGate();
  }

  /* ═══════════════════════════════════════════════════════════════
     SHIN-AI — built-in multilingual AI chat box
     (#13208 / #13213 / #13252 "SHIN-AI" / #13385 + #13397 mascot)
     • Floating 🤖 mascot button (bottom-right, safe-area aware, hidden in print)
       opening a SHIN-AI chat drawer.
     • All 21 i18n languages + auto-detect Korean / Bangla / English / Roman
       Banglish (and the other scripts' own ranges).
     • Free built-in Smart Engine (no API key): any of the 353 items and
       71–90호기 — 고무주입량, 가황시간, 차지시간, 사출시간, 금형개방시간, 온도,
       압력, 노즐, 설비명, 재질, 금형 사진 count, Aa0 mold count, last updated
       time, total item count — with a chip to jump straight to the sheet.
     • STRICT edit boundary (#13181): inside Data Center (Master PIN unlocked)
       natural edit commands show a before → after card and, on Confirm, save
       through the existing patch/Firebase sync (+ chat_edit log). Outside
       Data Center edits are politely refused — ZERO edits happen there.
     • Optional free Gemini API key (Owner settings) upgrades open questions
       to any language in the world; empty by default, zero hardcoded key.
     ═══════════════════════════════════════════════════════════════ */
  var AI_MASCOT_SRC = "shin_ai_mascot.jpg";
  var AI_UI = { open: false, msgs: [], busy: false, pending: null, seq: 0, inited: false };
  var AI_PHR = {
    ko: { none: "기록 없음", askMachine: "호기를 알려주세요 (71–90호기)", askItem: "아이템 번호를 알려주세요", total: "전체 아이템", photos: "금형 사진 있는 아이템", molds: "몰드", editPreview: "변경 확인", parseFail: "질문을 이해하지 못했어요. 예: 2520431 82호기 가황시간", same: "모든 몰드 동일", moldAsk: "몇 번 몰드인지 알려주세요 (예: 1호)", needMold: "몰드 번호를 함께 적어 주세요 (예: 2520431 1호 82호기 가황시간 350)" },
    bn: { none: "রেকর্ড নেই", askMachine: "হোগি (মেশিন) বলুন (71–90호기)", askItem: "আইটেম নম্বর বলুন", total: "মোট আইটেম", photos: "মোল্ড ফটো আছে যেসব আইটেমে", molds: "মোল্ড", editPreview: "পরিবর্তন নিশ্চিত করুন", parseFail: "প্রশ্ন বুঝতে পারিনি। যেমন: 2520431 82호기 가황시간", same: "সব মোল্ডে একই", moldAsk: "কোন নম্বর মোল্ড বলুন (যেমন: 1호)", needMold: "মোল্ড নম্বরটাও লিখুন (যেমন: 2520431 1호 82호기 가황시간 350)" },
    en: { none: "No record", askMachine: "Which machine? (71–90호기)", askItem: "Please give the item number", total: "Total items", photos: "Items with mold photo", molds: "Molds", editPreview: "Confirm change", parseFail: "I could not understand. Example: 2520431 82호기 가황시간", same: "same for all molds", moldAsk: "Which mold number? (e.g. 1호)", needMold: "Add the mold number too (e.g. 2520431 1호 82호기 가황시간 350)" },
    id: { none: "Belum ada data", askMachine: "Sebutkan mesinnya (71–90호기)", askItem: "Sebutkan nomor item", total: "Total item", photos: "Item dengan foto cetakan", molds: "Cetakan", editPreview: "Konfirmasi perubahan", parseFail: "Saya tidak paham. Contoh: 2520431 82호기 가황시간", same: "sama untuk semua cetakan", moldAsk: "Nomor cetakan berapa? (mis. 1호)", needMold: "Tulis juga nomor cetakan (mis. 2520431 1호 82호기 가황시간 350)" },
    vi: { none: "Chưa có dữ liệu", askMachine: "Cho biết máy nào (71–90호기)", askItem: "Hãy cho biết mã hàng", total: "Tổng số mặt hàng", photos: "Mặt hàng có ảnh khuôn", molds: "Khuôn", editPreview: "Xác nhận thay đổi", parseFail: "Tôi không hiểu. Ví dụ: 2520431 82호기 가황시간", same: "giống nhau mọi khuôn", moldAsk: "Số khuôn nào? (vd. 1호)", needMold: "Ghi thêm số khuôn (vd. 2520431 1호 82호기 가황시간 350)" },
    th: { none: "ไม่มีข้อมูล", askMachine: "ระบุเครื่อง (71–90호기)", askItem: "ระบุรหัสสินค้า", total: "สินค้าทั้งหมด", photos: "สินค้าที่มีรูปแม่พิมพ์", molds: "แม่พิมพ์", editPreview: "ยืนยันการเปลี่ยนแปลง", parseFail: "ไม่เข้าใจคำถาม ตัวอย่าง: 2520431 82호기 가황시간", same: "เท่ากันทุกแม่พิมพ์", moldAsk: "แม่พิมพ์เบอร์อะไร (เช่น 1호)", needMold: "ระบุเบอร์แม่พิมพ์ด้วย (เช่น 2520431 1호 82호기 가황시간 350)" },
    tl: { none: "Walang record", askMachine: "Sabihin ang machine (71–90호기)", askItem: "Ibigay ang item number", total: "Kabuuang item", photos: "Items na may mold photo", molds: "Molds", editPreview: "Kumpirmahin ang pagbabago", parseFail: "Hindi ko naintindihan. Hal.: 2520431 82호기 가황시간", same: "pareho sa lahat ng mold", moldAsk: "Anong mold number? (hal. 1호)", needMold: "Isama ang mold number (hal. 2520431 1호 82호기 가황시간 350)" },
    ne: { none: "रेकर्ड छैन", askMachine: "मेसिन बताउनुहोस् (71–90호기)", askItem: "आइटम नम्बर दिनुहोस्", total: "कुल आइटम", photos: "मोल्ड फोटो भएका आइटम", molds: "मोल्ड", editPreview: "परिवर्तन पुष्टि गर्नुहोस्", parseFail: "प्रश्न बुझिन। जस्तै: 2520431 82호기 가황시간", same: "सबै मोल्डमा उही", moldAsk: "कुन मोल्ड नम्बर? (जस्तै 1호)", needMold: "मोल्ड नम्बर पनि लेख्नुहोस् (जस्तै 2520431 1호 82호기 가황시간 350)" },
    km: { none: "គ្មានទិន្នន័យ", askMachine: "ប្រាប់ម៉ាស៊ីន (71–90호기)", askItem: "ប្រាប់លេខទំនិញ", total: "ទំនិញសរុប", photos: "ទំនិញដែលមានរូបពុម្ព", molds: "ពុម្ព", editPreview: "បញ្ជាក់ការផ្លាស់ប្តូរ", parseFail: "ខ្ញុំមិនយល់។ ឧ.: 2520431 82호기 가황시간", same: "ដូចគ្នាគ្រប់ពុម្ព", moldAsk: "ពុម្ពលេខប៉ុន្មាន? (ឧ. 1호)", needMold: "សូមប្រាប់លេខពុម្ពផង (ឧ. 2520431 1호 82호기 가황시간 350)" },
    my: { none: "မှတ်တမ်းမရှိပါ", askMachine: "မစ်ရှင်း အမှတ် ပြောပါ (71–90호기)", askItem: "ပစ္စည်းနံပါတ် ပြောပါ", total: "ပစ္စည်းစုစုပေါင်း", photos: "မှိုဓာတ်ပုံရှိသော ပစ္စည်းများ", molds: "မှို", editPreview: "ပြောင်းလဲမှု အတည်ပြုပါ", parseFail: "နားမလည်ပါ။ ဥပမာ: 2520431 82호기 가황시간", same: "မှိုအားလုံး တူညီသည်", moldAsk: "မှိုအမှတ် ဘယ်ဟာ? (ဥပမာ 1호)", needMold: "မှိုအမှတ်ပါ ထည့်ပေးပါ (ဥပမာ 2520431 1호 82호기 가황시간 350)" },
    si: { none: "වාර්තා නැත", askMachine: "යන්ත්‍රය කියන්න (71–90호기)", askItem: "භාණ්ඩ අංකය කියන්න", total: "මුළු භාණ්ඩ", photos: "අච්චු ඡායාරූප ඇති භාණ්ඩ", molds: "අච්චු", editPreview: "වෙනස්කම තහවුරු කරන්න", parseFail: "මට තේරුණේ නැත. උදා: 2520431 82호기 가황시간", same: "සියලු අච්චුවලට සමානයි", moldAsk: "අච්චු අංකය කුමක්ද? (උදා. 1호)", needMold: "අච්චු අංකයත් ලියන්න (උදා. 2520431 1호 82호기 가황시간 350)" },
    ur: { none: "ریکارڈ نہیں", askMachine: "مشین بتائیں (71–90호기)", askItem: "آئٹم نمبر بتائیں", total: "کل آئٹمز", photos: "مولڈ تصویر والے آئٹمز", molds: "مولڈ", editPreview: "تبدیلی کی تصدیق کریں", parseFail: "سمجھ نہیں آیا۔ مثلاً: 2520431 82호기 가황시간", same: "تمام مولڈ میں یکساں", moldAsk: "مولڈ نمبر کون سا ہے؟ (مثلاً 1호)", needMold: "مولڈ نمبر بھی لکھیں (مثلاً 2520431 1호 82호기 가황시간 350)" },
    zh: { none: "暂无记录", askMachine: "请说几号机 (71–90호기)", askItem: "请说品番", total: "全部品项", photos: "有模具照片的品项", molds: "模具", editPreview: "确认更改", parseFail: "没听懂。例如：2520431 82호기 가황시간", same: "所有模具相同", moldAsk: "模具号是多少？(例如 1호)", needMold: "请同时写上模具号 (例如 2520431 1호 82호기 가황시간 350)" },
    ru: { none: "Нет данных", askMachine: "Укажите машину (71–90호기)", askItem: "Укажите номер изделия", total: "Всего изделий", photos: "Изделия с фото пресс-формы", molds: "Пресс-форма", editPreview: "Подтвердить изменение", parseFail: "Не понял. Пример: 2520431 82호기 가황시간", same: "одинаково для всех форм", moldAsk: "Какой номер формы? (напр. 1호)", needMold: "Укажите и номер формы (напр. 2520431 1호 82호기 가황시간 350)" },
    uz: { none: "Yozuv yo'q", askMachine: "Mashinani ayting (71–90호기)", askItem: "Buyum raqamini ayting", total: "Jami buyum", photos: "Qolip rasmi bor buyumlar", molds: "Qolip", editPreview: "O'zgarishni tasdiqlash", parseFail: "Tushunmadim. Masalan: 2520431 82호기 가황시간", same: "barcha qoliplarda bir xil", moldAsk: "Qolip raqami nechchi? (mas. 1호)", needMold: "Qolip raqamini ham yozing (mas. 2520431 1호 82호기 가황시간 350)" },
    kk: { none: "Жазба жоқ", askMachine: "Машинаны айтыңыз (71–90호기)", askItem: "Бұйым нөмірін айтыңыз", total: "Барлық бұйым", photos: "Қалып суреті бар бұйымдар", molds: "Қалып", editPreview: "Өзгерісті растау", parseFail: "Түсінбедім. Мысалы: 2520431 82호기 가황시간", same: "барлық қалыпта бірдей", moldAsk: "Қалып нөмірі қанша? (мыс. 1호)", needMold: "Қалып нөмірін де жазыңыз (мыс. 2520431 1호 82호기 가황시간 350)" },
    ky: { none: "Жазу жок", askMachine: "Машинаны айтыңыз (71–90호기)", askItem: "Буюм номерин айтыңыз", total: "Бардык буюм", photos: "Калып сүрөтү бар буюмдар", molds: "Калып", editPreview: "Өзгөрүүнү ырастоо", parseFail: "Түшүнбөдүм. Мис.: 2520431 82호기 가황시간", same: "бардык калыпта бирдей", moldAsk: "Калып номери канча? (мис. 1호)", needMold: "Калып номерин да жазыңыз (мис. 2520431 1호 82호기 가황시간 350)" },
    tg: { none: "Сабт нест", askMachine: "Мошинро гӯед (71–90호기)", askItem: "Рақами маҳсулотро гӯед", total: "Ҳамагӣ маҳсулот", photos: "Маҳсулоти сурати қолабдор", molds: "Қолаб", editPreview: "Тасдиқи тағйирот", parseFail: "Нафаҳмидам. Масалан: 2520431 82호기 가황시간", same: "дар ҳамаи қолабҳо якхела", moldAsk: "Рақами қолаб чист? (мас. 1호)", needMold: "Рақами қолабро низ нависед (мас. 2520431 1호 82호기 가황시간 350)" },
    lo: { none: "ບໍ່ມີຂໍ້ມູນ", askMachine: "ບອກເຄື່ອງຈັກ (71–90호기)", askItem: "ບອກເລກສິນຄ້າ", total: "ສິນຄ້າທັງໝົດ", photos: "ສິນຄ້າທີ່ມີຮູບແມ່ພິມ", molds: "ແມ່ພິມ", editPreview: "ຢືນຢັນການປ່ຽນແປງ", parseFail: "ບໍ່ເຂົ້າໃຈ. ເຊັ່ນ: 2520431 82호기 가황시간", same: "ຄືກັນທຸກແມ່ພິມ", moldAsk: "ແມ່ພິມເບີຫຍັງ? (ເຊັ່ນ 1호)", needMold: "ຂຽນເບີແມ່ພິມນຳ (ເຊັ່ນ 2520431 1호 82호기 가황시간 350)" },
    mn: { none: "Бичлэг байхгүй", askMachine: "Машинаа хэлнэ үү (71–90호기)", askItem: "Бүтээгдэхүүний дугаарыг хэлнэ үү", total: "Нийт бүтээгдэхүүн", photos: "Хэвний зурагтай бүтээгдэхүүн", molds: "Хэв", editPreview: "Өөрчлөлтийг баталгаажуулах", parseFail: "Ойлгосонгүй. Жишээ: 2520431 82호기 가황시간", same: "бүх хэвэд ижил", moldAsk: "Хэвний дугаар хэд вэ? (жишээ 1호)", needMold: "Хэвний дугаарыг мөн бичнэ үү (жишээ 2520431 1호 82호기 가황시간 350)" },
    tet: { none: "Lai iha rejistu", askMachine: "Fó hatene mákina (71–90호기)", askItem: "Fó hatene number item", total: "Item tomak", photos: "Item ho foto mold", molds: "Mold", editPreview: "Konfirma mudansa", parseFail: "Ha'u la komprende. Ezemplu: 2520431 82호기 가황시간", same: "hanesan iha mold hotu", moldAsk: "Mold number hira? (ez. 1호)", needMold: "Hakerek mós mold number (ez. 2520431 1호 82호기 가황시간 350)" }
  };

  function aiPhrases(lang) { return AI_PHR[lang] || AI_PHR.en; }
  function aiPackLabel(lang, key) {
    var p = packOf(lang) || {};
    var v = p[key];
    if (v == null || v === "") v = packOf("ko")[key] || "";
    return String(v);
  }
  /* Auto-detect the message language (Korean / Bangla / English / Roman Banglish
     + the other scripts of the 21 packs). */
  var AI_BANGLISH_RE = /\b(koto|kemon|kivabe|korbo|korte|kore|koren|bolo|bolen|amar|apnar|hobe|hoy|ache|ase|nai|koy|koyta|kotota|kon|konti|kothay|khojo|dekhao|bujhte|bujh|chai|likhe|likhen|seta|eta|oita|mashin|gucate|guchate|guchan|guchiye|moldgulo|dam|kotha|proyojon|lagbe|kemon|hoyni|koredey|daw|dao)\b/i;
  var AI_EN_QUESTION_RE = /\b(what|how|which|who|where|when|why|is|are|the|of|for|and|please|show|tell|give|count|total|list|many|much|time|temp|temperature|pressure|nozzle|equipment|material|cure|charge|injection|mold|machine|number|value)\b/i;
  function aiDetectLang(text) {
    var t = String(text || "");
    var hasHangul = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(t);
    /* other writing systems win over Hangul (workers often type the Korean
       field name from the sheet next to their own language) */
    if (/[\u0980-\u09FF]/.test(t)) return "bn";
    if (/[\u0E00-\u0E7F]/.test(t)) return "th";
    if (/[\u1780-\u17FF]/.test(t)) return "km";
    if (/[\u1000-\u109F]/.test(t)) return "my";
    if (/[\u0D80-\u0DFF]/.test(t)) return "si";
    if (/[\u0600-\u06FF]/.test(t)) return "ur";
    if (/[\u4E00-\u9FFF]/.test(t)) return "zh";
    if (/[\u0400-\u04FF]/.test(t)) {
      if (/[қғңұүһ]/i.test(t)) return "kk";
      if (/[өүң]/i.test(t)) return "ky";
      if (/[ғӣқӯҳҷ]/i.test(t)) return "tg";
      return "ru";
    }
    if (/[\u0E80-\u0EFF]/.test(t)) return "lo";
    if (/[\u0900-\u097F]/.test(t)) return "ne";
    /* Latin script */
    if (/[ăâđêôơư]/i.test(t) || /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(t)) return "vi";
    if (AI_BANGLISH_RE.test(t)) return "bn";
    if (/\b(berapa|bagaimana|tolong|saya|apa yang|berapa banyak|mesin|suhu|tekanan|semua|jumlah)\b/i.test(t)) return "id";
    if (/\b(ha'u|ninia|ita|favor|husu|sira|hotu|la iha|o'ba)\b/i.test(t)) return "tet";
    if (/\b(ilang|paano|magkano|sino|saan|ang mga|kabuuang)\b/i.test(t)) return "tl";
    if (/\b(qanday|necha|qancha|bormi|qayerda)\b/i.test(t)) return "uz";
    if (hasHangul) {
      if (/[A-Za-z]/.test(t) && AI_EN_QUESTION_RE.test(t) && !/호기|아이템/.test(t.replace(/호기/g, ""))) return "en";
      if (/[A-Za-z]/.test(t) && AI_EN_QUESTION_RE.test(t)) return "en";
      return "ko";
    }
    return "";
  }
  function aiReplyLang(text) {
    var d = aiDetectLang(text);
    if (d && PACKS[d]) return d;
    if (uiLang && uiLang !== "ko" && PACKS[uiLang]) return uiLang;
    return "en";
  }
  function aiItemIndex() {
    var m = {};
    ITEMS.forEach(function (it) {
      [it.code, it.sheet].forEach(function (raw) {
        var k = normalizeCode(raw);
        if (!k) return;
        var arr = m[k] || (m[k] = []);
        if (arr.indexOf(it) < 0) arr.push(it);
      });
      var fk = familyKey(it.code);
      if (fk) { var arr2 = m[fk] || (m[fk] = []); if (arr2.indexOf(it) < 0) arr2.push(it); }
    });
    return m;
  }
  function aiFindMachine(q) {
    var s = String(q || "");
    var m = /(?:^|[^0-9])(\d{1,2})\s*호\s*기/.exec(s);
    if (m && isValidMachineNo(Number(m[1]))) return Number(m[1]);
    m = /(?:호기|hogi|machine|mashin|মেশিন|मेसिन|машин[аы]?|เครื่อง|mesin|máquina)\s*[:#]?\s*(\d{1,2})/i.exec(s);
    if (m && isValidMachineNo(Number(m[1]))) return Number(m[1]);
    var all = s.match(/(?:^|[^0-9])(\d{2})(?:[^0-9]|$)/g) || [];
    for (var i = 0; i < all.length; i++) {
      var n = Number(String(all[i]).replace(/[^0-9]/g, ""));
      if (isValidMachineNo(n)) return n;
    }
    return 0;
  }
  function aiFindCode(q) {
    var toks = String(q || "").replace(/[()\[\],;:!?"']/g, " ").split(/\s+/).filter(Boolean);
    var idx = aiItemIndex();
    var best = null;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (!t || !/[A-Za-z0-9]/.test(t)) continue;
      if (/^\d{2}$/.test(t) && isValidMachineNo(Number(t))) continue;
      var nt = normalizeCode(t);
      if (nt.length < 4) continue;
      var rows = idx[nt] || null;
      if (!rows) {
        var tt = typoKey(t);
        if (tt.length >= 5) {
          var keys = Object.keys(idx);
          for (var k = 0; k < keys.length; k++) {
            if (typoKey(keys[k]) === tt) { rows = idx[keys[k]]; break; }
          }
        }
      }
      if (!rows || !rows.length) continue;
      if (!best || rows.length > best.rows.length) best = { raw: t, rows: rows.slice() };
    }
    return best;
  }
  var AI_FIELDS = [
    { id: "rubberInj", kind: "cond", key: "rubberInj", k: "cf.rubberInj", al: ["고무주입량", "고무 주입량", "주입량", "rubber injection", "rubber injection amount", "rubberinj", "rubber amount", "gomu", "রাবার ইনজেকশন", "রাবার পরিমাণ", "রাবার", "ইনজেকশন"] },
    { id: "cureTime", kind: "p1", key: "cureTime", k: "sl.cureTime", al: ["가황시간", "성형시간", "cure time", "curetime", "curing time", "cure", "ভালকানাইজেশন", "ভালকানাইজেশন সময়", "কিউর টাইম", "কিউর", "গরম করার সময়", "পাকানোর সময়"] },
    { id: "chargeTime", kind: "p1", key: "chargeTime", k: "sl.chargeTime", al: ["차지시간", "charge time", "chargetime", "চার্জ টাইম", "চার্জ সময়", "চার্জ"] },
    { id: "injectionTime", kind: "p1", key: "injectionTime", k: "sl.injTime", al: ["사출시간", "injection time", "injectiontime", "inj time", "ইনজেকশন টাইম", "ইনজেকশন সময়"] },
    { id: "moldOpenTime", kind: "p1", key: "moldOpenTime", k: "sl.moldOpenTime", al: ["금형개방시간", "개방시간", "mold open time", "moldopen", "mold open", "মোল্ড ওপেন টাইম", "মোল্ড খোলার সময়"] },
    { id: "gasVent", kind: "p1", key: "gasVent", k: "sl.gasVent", al: ["가스빼기시간", "가스 배출", "gas vent", "gasvent"] },
    { id: "heatUpper", kind: "p1", key: "heatUpper", k: "se.heatUpper", al: ["상열판", "heat upper", "upper heat", "upperplate"] },
    { id: "heatLower", kind: "p1", key: "heatLower", k: "se.heatLower", al: ["하열판", "heat lower", "lower heat", "lowerplate"] },
    { id: "moldTempUpper", kind: "p1", key: "moldTempUpper", k: "se.moldTempUpper", al: ["상금형", "금형상", "mold temp upper", "upper mold"] },
    { id: "moldTempLower", kind: "p1", key: "moldTempLower", k: "se.moldTempLower", al: ["하금형", "금형하", "mold temp lower", "lower mold"] },
    { id: "chamberTemp", kind: "p1", key: "chamberTemp", k: "sl.chamberTemp", al: ["챔버", "chamber"] },
    { id: "sprueTemp", kind: "p1", key: "sprueTemp", k: "sl.sprueTemp", al: ["스크류", "스쿠류", "스프루", "screw", "sprue"] },
    { id: "injectionPressure", kind: "p1", key: "injectionPressure", k: "sl.injPressure", al: ["사출메인압력", "메인압력", "사출압력", "injection pressure", "main pressure", "injectionpressure"] },
    { id: "nozzle", kind: "p1", key: "nozzle", k: "sl.nozzle", al: ["노즐", "노즐파이", "nozzle", "নজল", "নোজল"] },
    { id: "equipment", kind: "p1", key: "equipment", k: "sl.equipment", al: ["설비명", "설비", "장비명", "장비", "equipment", "মেশিনের নাম", "যন্ত্রপাতি", "যন্ত্রের নাম"] },
    { id: "material", kind: "p1", key: "material", k: "sl.material", al: ["재질", "고무재질", "material", "rubber material", "রাবার ম্যাটেরিয়াল", "মেটেরিয়াল"] }
  ];
  var AI_TEMP_IDS = ["heatUpper", "heatLower", "moldTempUpper", "moldTempLower", "chamberTemp", "sprueTemp"];
  function aiFieldById(id) { for (var i = 0; i < AI_FIELDS.length; i++) if (AI_FIELDS[i].id === id) return AI_FIELDS[i]; return null; }
  function aiMatchFields(q) {
    var s = " " + String(q || "").toLowerCase() + " ";
    var hits = [];
    AI_FIELDS.forEach(function (f) {
      for (var i = 0; i < f.al.length; i++) {
        var a = f.al[i].toLowerCase();
        if (a.length >= 2 && s.indexOf(a) >= 0) { hits.push(f); return; }
      }
    });
    if (hits.length) return hits;
    if (/온도|temperature|তাপমাত্রা|tampar|temp/i.test(s)) {
      return AI_TEMP_IDS.map(aiFieldById).filter(Boolean);
    }
    if (/압력|pressure|চাপ/.test(s)) return [aiFieldById("injectionPressure")];
    return [];
  }
  function aiValueOf(itemId, field, machine) {
    if (field.kind === "p1") {
      var vals = buildEditorStdInit(itemId, machine);
      var v = vals[field.key];
      return v == null ? "" : String(v).trim();
    }
    if (field.kind === "cond") {
      var cond = getCondition(itemId);
      var m = machine ? machine : pickInitialCondMachine(cond);
      var row = (cond.byMachine && cond.byMachine[String(m)]) || {};
      var v2 = row[field.key];
      return v2 == null ? "" : String(v2).trim();
    }
    return "";
  }
  function aiMachineFits(it, machine) {
    if (!machine) return true;
    if (inMachineRange(it.source, machine)) return true;
    if (Array.isArray(it.machineRange) && it.machineRange.indexOf(machine) >= 0) return true;
    return false;
  }
  function aiMoldNumOf(c) {
    if (c && c.moldNumber != null) return Number(c.moldNumber);
    return Number(familyMoldOf(c) || sourceMoldOf(c) || 0);
  }
  function aiFindMoldToken(q) {
    var s2 = String(q || "").replace(/\d{1,2}\s*호\s*기/g, " ");
    var m = /(?:^|[^0-9])(\d{1,2})\s*(?:호|번|번\s*몰드|번째)?(?!\s*기)/.exec(s2);
    if (!m) return 0;
    var n = Number(m[1]);
    return (n >= 1 && n <= 40) ? n : 0;
  }
  function aiClassify(q, machine) {
    var codeHit = aiFindCode(q);
    var rows = codeHit ? codeHit.rows : [];
    if (rows.length && machine) {
      var filtered = rows.filter(function (it) { return aiMachineFits(it, machine); });
      if (filtered.length) rows = filtered;
    }
    var fam = codeHit ? findFamilyChoices(codeHit.raw, machine) : null;
    var choices = (fam && fam.choices && fam.choices.length) ? fam.choices : null;
    if (choices && machine) {
      var fch = choices.filter(function (c) { return aiMachineFits(c, machine); });
      if (fch.length) choices = fch;
    }
    var mold = aiFindMoldToken(q);
    if (choices && mold && choices.length > 1) {
      var mc = choices.filter(function (c) { return aiMoldNumOf(c) === mold; });
      if (mc.length) choices = mc;
    }
    return { codeHit: codeHit, rows: rows, choices: choices, machine: machine, mold: mold };
  }
  function aiShortItemName(it) {
    var n = clean(it.name || "");
    return n;
  }
  function aiMoldText(c) {
    var n = c.moldNumber != null ? c.moldNumber : (familyMoldOf(c) || sourceMoldOf(c) || 1);
    return n + "호";
  }
  function aiChipOpenHtml(act, itemId, machine, label, mold) {
    return '<button type="button" class="ai-chip" data-action="ai-chip" data-ai-act="' + attr(act) + '" data-ai-item="' + attr(itemId) + '" data-ai-machine="' + attr(machine || 0) + '"' + (mold != null ? ' data-ai-mold="' + attr(mold) + '"' : '') + '>' + esc(label) + '</button>';
  }
  function aiBuildValueCard(cls, fields, machine, lang) {
    var P = aiPhrases(lang);
    var items = cls.choices ? cls.choices.map(function (c) { return { id: Number(c.id), mold: aiMoldText(c), code: c.code, name: c.name }; })
      : cls.rows.map(function (it) { return { id: it.id, mold: (familyMoldOf(it) || sourceMoldOf(it) || 1) + "호", code: it.code, name: it.name }; });
    if (!items.length) return null;
    var head = '';
    var lines = '';
    var chips = "";
    var machineTxt = machine ? (machine + "호기") : "";
    if (items.length === 1) {
      var it0 = items[0];
      head = '<div class="ai-card-head"><b class="ai-code">' + esc(it0.code) + '</b>' + (it0.name ? ' <span class="ai-name">' + esc(clean(it0.name)) + '</span>' : '') + (machineTxt ? ' <span class="ai-mach">' + esc(machineTxt) + '</span>' : '') + '</div>';
      fields.forEach(function (f) {
        var v = aiValueOf(it0.id, f, machine);
        lines += '<li class="ai-li"><span class="ai-k">' + esc(aiPackLabel(lang, f.k)) + '</span><span class="ai-v' + (v ? '' : ' is-none') + '">' + esc(v || P.none) + '</span></li>';
      });
      chips += aiChipOpenHtml("open-p1", it0.id, machine, "📄 " + aiPackLabel(lang, "std.title"), it0.mold);
      chips += aiChipOpenHtml("open-p2", it0.id, machine, "✅ " + aiPackLabel(lang, "cs.title"), it0.mold);
      chips += aiChipOpenHtml("open-detail", it0.id, machine, "🔎 " + aiPackLabel(lang, "detail.fullTable"), it0.mold);
    } else {
      head = '<div class="ai-card-head"><b class="ai-code">' + esc(clean(cls.codeHit.raw)) + '</b>' + (machineTxt ? ' <span class="ai-mach">' + esc(machineTxt) + '</span>' : '') + ' <span class="ai-mach">' + esc(items.length + " × " + P.molds) + '</span></div>';
      fields.forEach(function (f) {
        var vals = items.map(function (it) { return aiValueOf(it.id, f, machine); });
        var uniq = [];
        vals.forEach(function (v) { if (uniq.indexOf(v) < 0) uniq.push(v); });
        if (uniq.length === 1) {
          lines += '<li class="ai-li"><span class="ai-k">' + esc(aiPackLabel(lang, f.k)) + '</span><span class="ai-v' + (uniq[0] ? '' : ' is-none') + '">' + esc(uniq[0] || P.none) + ' <small class="ai-same">(' + esc(P.same) + ')</small></span></li>';
        } else {
          lines += '<li class="ai-li ai-li-multi"><span class="ai-k">' + esc(aiPackLabel(lang, f.k)) + '</span><span class="ai-v">' +
            items.map(function (it, i2) { return '<span class="ai-mv"><b>' + esc(it.mold) + '</b> ' + esc(vals[i2] || P.none) + '</span>'; }).join("") + '</span></li>';
        }
      });
      items.slice(0, 8).forEach(function (it) {
        chips += aiChipOpenHtml("open-detail", it.id, machine, "🔎 " + it.mold, it.mold);
      });
    }
    return { html: '<div class="ai-card">' + head + '<ul class="ai-list">' + lines + '</ul>' + (chips ? '<div class="ai-chips">' + chips + '</div>' : '') + '</div>', chips: [] };
  }
  function aiSpecialAnswer(q, cls, lang) {
    var P = aiPhrases(lang);
    var s = " " + String(q || "").toLowerCase() + " ";
    var machine = cls.machine;
    /* total item count */
    if (/전체\s*아이템|아이템\s*수|총\s*아이템|몇\s*개\s*아이템|total item|item count|how many item|কতটি আইটেম|মোট আইটেম|total item|jumlah item|jumlah total/.test(s) || /아이템.*몇/.test(s)) {
      return { html: '<div class="ai-card"><ul class="ai-list"><li class="ai-li"><span class="ai-k">' + esc(P.total) + '</span><span class="ai-v">' + ITEMS.length + '</span></li></ul></div>' };
    }
    /* mold photo count */
    if (/금형\s*사진|금형사진|mold photo|mold image|মোল্ড ফটো|মোল্ড ছবি|foto mold|foto cetakan/.test(s)) {
      var withPhoto = ITEMS.filter(function (it) { return !!(driveMoldPhotoFor(it) || (getStandard(it.id).moldPhotoData)); }).length;
      return { html: '<div class="ai-card"><ul class="ai-list"><li class="ai-li"><span class="ai-k">' + esc(P.photos) + '</span><span class="ai-v">' + withPhoto + ' / ' + ITEMS.length + '</span></li></ul></div>' };
    }
    /* last updated */
    if (/마지막\s*수정|최근\s*수정|업데이트|updated|last edit|last update|সর্বশেষ|শেষ আপডেট/.test(s)) {
      var last = "";
      ITEMS.forEach(function (it) { if (it.updatedAt && String(it.updatedAt) > last) last = String(it.updatedAt); });
      var txt = last ? formatDate(last) : P.none;
      return { html: '<div class="ai-card"><ul class="ai-list"><li class="ai-li"><span class="ai-k">' + esc(aiPackLabel(lang, "detail.lastEdit")) + '</span><span class="ai-v">' + esc(txt) + '</span></li></ul></div>' };
    }
    /* 71–90호기 equipment list */
    if (/호기\s*목록|설비\s*목록|machine list|호기별/.test(s)) {
      var rows = MACHINES.map(function (m) { return '<li class="ai-li"><span class="ai-k">' + m + '호기</span><span class="ai-v">' + esc(machineEquipDisplay(m)) + '</span></li>'; }).join("");
      return { html: '<div class="ai-card"><div class="ai-card-head"><b class="ai-code">71–90호기</b></div><ul class="ai-list">' + rows + '</ul></div>' };
    }
    /* Aa0 / mold count for a code */
    if (cls.codeHit && /(몇\s*(개|가지|호|번)?\s*(몰드|금형|호기)|몰드\s*(몇|수|개수)|금형\s*(몇|수|개수)|mold\s*(count|number)|how many\s*(mold|mould)|মোল্ড\s*(কয়টা|কতটি|কত)|কয়টা\s*মোল্ড|কতটি\s*মোল্ড)/i.test(s)) {
      var fam = findFamilyChoices(cls.codeHit.raw, machine || 0);
      var ch = (fam && fam.choices) || [];
      if (ch.length) {
        var chips = ch.slice(0, 10).map(function (c) { return aiChipOpenHtml("open-detail", c.id, machine, "🔎 " + aiMoldText(c), c.moldNumber); }).join("");
        return { html: '<div class="ai-card"><div class="ai-card-head"><b class="ai-code">' + esc(clean(cls.codeHit.raw)) + '</b> <span class="ai-mach">' + ch.length + ' × ' + esc(P.molds) + '</span></div><div class="ai-chips">' + chips + '</div></div>' };
      }
    }
    /* equipment / material without a code is not answerable */
    return null;
  }
  function aiFindEdit(q) {
    var fields = aiMatchFields(q);
    if (fields.length !== 1) return null;
    var f = fields[0];
    var machine = aiFindMachine(q);
    var codeHit = aiFindCode(q);
    if (!codeHit) return null;
    /* strip the code token + machine token, look for the new value */
    var rest = String(q).replace(/[()\[\],;:!?"']/g, " ");
    if (codeHit.raw) rest = rest.split(codeHit.raw).join(" ");
    rest = rest.replace(/\d{1,2}\s*호\s*기/g, " ").replace(/(?:호기|hogi|machine|mashin|মেশিন)\s*[:#]?\s*\d{1,2}/gi, " ");
    var al = f.al.slice().sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < al.length; i++) {
      var idx = rest.toLowerCase().indexOf(al[i].toLowerCase());
      if (idx >= 0) { rest = rest.slice(0, idx) + " " + rest.slice(idx + al[i].length); break; }
    }
    if (/온도|temperature|তাপমাত্রা/i.test(rest)) rest = rest.replace(/온도|temperature|তাপমাত্রা/gi, " ");
    if (/압력|pressure|চাপ/i.test(rest)) rest = rest.replace(/압력|pressure|চাপ/gi, " ");
    /* a mold number written as "1호" / "2번" is the target mold, not the value */
    var moldTok = /(?:^|\s)(\d{1,2})\s*(?:호|번)(?!\s*기)/.exec(String(q).replace(/\d{1,2}\s*호\s*기/g, " "));
    var moldNum = moldTok ? Number(moldTok[1]) : 0;
    rest = rest.replace(/(?:^|\s)\d{1,2}\s*(?:호|번)(?!\s*기)/g, " ");
    var vm = /(-?\d+(?:\.\d+)?)/.exec(rest);
    if (!vm) return null;
    /* a standalone 71–90 number counts as the machine, not a value */
    var val = vm[1];
    if (isValidMachineNo(Number(val)) && !machine) return null;
    if (String(val) === String(machine) && rest.replace(val, "").trim() === "") return null;
    return { field: f, machine: machine, codeHit: codeHit, value: val, key: f.key, kind: f.kind, mold: moldNum, label: aiPackLabel(curReplyLang || "ko", f.k) };
  }
  var curReplyLang = "ko";
  function aiResolveEditTargets(edit, q) {
    var cls = aiClassify(q, edit.machine);
    var choices = cls.choices || [];
    if (!choices.length) choices = cls.rows.map(function (it) { return Object.assign({}, it, { id: it.id }); });
    if (!choices.length) return { err: "noitem" };
    if (choices.length === 1) return { target: choices[0], all: choices };
    var want = Number(edit.mold) || 0;
    if (want) {
      for (var i = 0; i < choices.length; i++) {
        if (aiMoldNumOf(choices[i]) === want) return { target: choices[i], all: choices };
      }
    }
    return { err: "ambiguous", all: choices };
  }
  function aiHandle(text) {
    var lang = aiReplyLang(text);
    curReplyLang = lang;
    var P = aiPhrases(lang);
    var q = String(text || "").trim();
    var machine = aiFindMachine(q);
    var cls = aiClassify(q, machine);
    var edit = aiFindEdit(q);
    if (edit) {
      var res = aiResolveEditTargets(edit, q);
      if (res.err === "ambiguous") return { html: '<div class="ai-note">⚠️ ' + esc(P.needMold) + '</div>' };
      if (res.err === "noitem") return { html: '<div class="ai-note">' + esc(P.askItem) + '</div>' };
      var tgt = res.target;
      var m = edit.machine || tgt.machine || 71;
      var before = aiValueOf(tgt.id, edit.field, m) || P.none;
      var label = aiPackLabel(lang, edit.field.k);
      if (!inDataCenterEditContext()) {
        return { html: '<div class="ai-note ai-refuse">🔒 ' + esc(biText("ai.needDc")) + '</div>' + aiBuildValueCard(Object.assign({}, cls, { choices: [tgt], rows: [] }), [edit.field], m, lang).html };
      }
      var tok = "e" + (++AI_UI.seq) + "_" + Date.now();
      AI_UI.pending = { token: tok, id: tgt.id, code: tgt.code, machine: m, key: edit.key, kind: edit.kind, value: String(edit.value), label: label, before: before };
      return { html: '<div class="ai-edit-card" data-ai-edit-card="' + attr(tok) + '">' +
        '<div class="ai-card-head"><b>✏️ ' + esc(P.editPreview) + '</b> <span class="ai-code">' + esc(tgt.code) + '</span> <span class="ai-mach">' + esc(m + "호기") + '</span></div>' +
        '<div class="ai-edit-line"><span class="ai-k">' + esc(label) + '</span> <span class="ai-before">' + esc(before) + '</span> <span class="ai-arrow" aria-hidden="true">→</span> <span class="ai-after">' + esc(edit.value) + '</span></div>' +
        '<div class="ai-chips"><button type="button" class="ai-chip ai-chip-ok" data-action="ai-edit-confirm" data-ai-edit="' + attr(tok) + '">' + esc(biText("ai.confirmBtn")) + '</button>' +
        '<button type="button" class="ai-chip ai-chip-cancel" data-action="ai-edit-cancel">' + esc(biText("ai.cancelBtn")) + '</button></div></div>' };
    }
    var fields = aiMatchFields(q);
    if (cls.codeHit && fields.length) {
      var card = aiBuildValueCard(cls, fields, machine, lang);
      if (card) {
        var extra = "";
        if (!machine && fields.length && cls.rows.length > 1) extra = '<div class="ai-note ai-tip">💡 ' + esc(P.askMachine) + '</div>';
        return { html: (extra ? "" : "") + card.html };
      }
    }
    var sp = aiSpecialAnswer(q, cls, lang);
    if (sp) return sp;
    if (cls.codeHit) {
      var f2 = AI_FIELDS.filter(function (f) { return f.kind === "p1" && ["cureTime", "chargeTime", "injectionTime", "moldOpenTime", "heatUpper", "heatLower"].indexOf(f.id) >= 0; }).slice(0, 5);
      var card2 = aiBuildValueCard(cls, f2, machine, lang);
      if (card2) return { html: card2.html + '<div class="ai-note ai-tip">💡 ' + esc(P.parseFail) + '</div>' };
    }
    return { html: '<div class="ai-note">' + esc(P.parseFail) + '</div>', unanswered: q };
  }
  function aiApplyEdit(pend, lang) {
    var P = aiPhrases(lang);
    if (!authIsOwner() || !inDataCenterEditContext()) return { ok: false, html: '<div class="ai-note ai-refuse">🔒 ' + esc(biText("ai.needDc")) + '</div>' };
    if (state.view === "editItem") return { ok: false, html: '<div class="ai-note">⚠️ ' + esc(biText("ed.back")) + '</div>' };
    var item = ITEM_BY_ID.get(Number(pend.id));
    if (!item) return { ok: false, html: '<div class="ai-note">' + esc(P.askItem) + '</div>' };
    var prevEdit = state.editItem, prevView = state.view;
    var ed = { id: item.id, returnTo: "dataCenter", returnMachine: 0, returnMold: null, tab: "p1", draft: buildEditorDraft(item.id), savedMsg: false };
    state.editItem = ed;
    var d = ed.draft;
    var m = Number(pend.machine) || d.machine || 71;
    if (!isValidMachineNo(m)) m = 71;
    var checkPending = d.check ? d.check.pending : {};
    var ymPending = d.check && d.check.ym ? d.check.ym : null;
    var model = effectiveCheckModel(item.id, m);
    d.machine = m;
    d.stdInit = buildEditorStdInit(item.id, m);
    d.check = model ? checkDraftFromModel(model) : null;
    if (d.check) { d.check.pending = checkPending; if (ymPending) d.check.ym = ymPending; }
    if (pend.kind === "p1") {
      d.stdPending[pend.key] = String(pend.value);
    } else if (pend.kind === "cond") {
      d.cond.machine = m;
      if (!d.cond.byMachine[String(m)]) d.cond.byMachine[String(m)] = emptyConditionFields();
      d.cond.byMachine[String(m)][pend.key] = String(pend.value);
      d.cond.dirty[String(m)] = true;
    }
    var ok = false;
    try { ok = saveItemEditorDraft(); } catch (e) { ok = false; }
    state.editItem = prevEdit;
    state.view = prevView;
    if (!ok) return { ok: false, html: '<div class="ai-note">⚠️ ' + esc(ed.formError || P.parseFail) + '</div>' };
    try { recordAccessLog("chat_edit", { code: item.code, name: pend.label + " → " + pend.value, which: String(m) }); } catch (e2) {}
    try { if (state.view === "dataCenter") render(); } catch (e3) {}
    return { ok: true, html: '<div class="ai-note ai-ok-note">✓ ' + esc(biText("ai.applied")) + ' — <b>' + esc(item.code) + '</b> · ' + esc(m + "호기") + ' · ' + esc(pend.label) + ' → ' + esc(pend.value) + '</div>' };
  }
  function aiEditConfirm(token) {
    var pend = AI_UI.pending;
    if (!pend || pend.token !== token) return;
    AI_UI.pending = null;
    var lang = AI_UI.lastLang || "en";
    var out = aiApplyEdit(pend, lang);
    AI_UI.msgs.push({ who: "bot", html: out.html, chips: [] });
    aiRenderMsgs();
  }
  function aiEditCancel() {
    AI_UI.pending = null;
    AI_UI.msgs.push({ who: "bot", html: '<div class="ai-note">' + esc(biText("ai.cancelled")) + '</div>', chips: [] });
    aiRenderMsgs();
  }
  /* ── SHIN-AI drawer DOM ────────────────────────────────────────── */
  function aiMsgHtml(m) {
    if (m.who === "user") return '<div class="ai-msg ai-msg-user"><div class="ai-bubble">' + esc(m.text) + '</div></div>';
    return '<div class="ai-msg ai-msg-bot"><div class="ai-avatar" aria-hidden="true"><img src="' + attr(AI_MASCOT_SRC) + '" alt=""></div><div class="ai-bubble">' + (m.html || "") + (m.chips && m.chips.length ? '<div class="ai-chips">' + m.chips.join("") + '</div>' : '') + '</div></div>';
  }
  function aiGreeting() {
    return { who: "bot", html: '<p class="ai-greet-text">' + esc(biText("ai.greet")) + '</p>', chips: [] };
  }
  function aiRenderMsgs() {
    var box = $("#ai-msgs");
    if (!box) return;
    box.innerHTML = AI_UI.msgs.map(aiMsgHtml).join("");
    try { box.scrollTop = box.scrollHeight; } catch (e) {}
  }
  function aiSetBusyClass() {
    var r = $("#ai-root");
    if (!r) return;
    if (r.classList) r.classList.toggle("is-thinking", !!AI_UI.busy);
  }
  function initAiChat() {
    if (AI_UI.inited) return;
    var host = document.body;
    if (!host || !host.appendChild) return;
    var root = $("#ai-root");
    if (!root) { root = document.createElement("div"); root.id = "ai-root"; root.className = "ai-root no-print"; host.appendChild(root); }
    if (!AI_UI.msgs.length) AI_UI.msgs = [aiGreeting()];
    root.innerHTML =
      '<button type="button" id="ai-fab" class="ai-fab no-print" data-action="ai-toggle" aria-label="' + attr(biText("ai.open")) + '" title="' + attr(biText("ai.open")) + '">' +
        '<span class="ai-fab-badge"><span class="ai-fab-ring" aria-hidden="true"></span><img class="ai-fab-img" src="' + attr(AI_MASCOT_SRC) + '" alt="" draggable="false"></span>' +
        '<span class="ai-fab-label">SHIN-AI</span>' +
      '</button>' +
      '<section id="ai-panel" class="ai-panel no-print" role="dialog" aria-label="SHIN-AI">' +
        '<header class="ai-head">' +
          '<span class="ai-head-avatar"><span class="ai-head-ring" aria-hidden="true"></span><img src="' + attr(AI_MASCOT_SRC) + '" alt="" draggable="false"></span>' +
          '<div class="ai-head-main"><h3 class="ai-title">SHIN-AI</h3><p class="ai-sub">SHINSUNG AI</p></div>' +
          '<button type="button" class="ai-icon-btn" data-action="ai-clear" aria-label="' + attr(biText("ai.clear")) + '" title="' + attr(biText("ai.clear")) + '">🧹</button>' +
          '<button type="button" class="ai-icon-btn ai-close-btn" data-action="ai-close" aria-label="' + attr(biText("ai.close")) + '" title="' + attr(biText("ai.close")) + '">✕</button>' +
        '</header>' +
        '<div id="ai-msgs" class="ai-msgs" aria-live="polite"></div>' +
        '<form id="ai-form" class="ai-form" autocomplete="off">' +
          '<input id="ai-input" class="ai-input" type="text" maxlength="240" enterkeyhint="send" placeholder="' + attr(biText("ai.placeholder")) + '" aria-label="' + attr(biText("ai.placeholder")) + '">' +
          '<button type="submit" class="ai-send" id="ai-send" aria-label="' + attr(biText("ai.send")) + '" title="' + attr(biText("ai.send")) + '">➤</button>' +
        '</form>' +
      '</section>';
    AI_UI.inited = true;
    var f = $("#ai-form");
    if (f && f.addEventListener) f.addEventListener("submit", function (e) { if (e && e.preventDefault) e.preventDefault(); aiChatSend(); });
    aiRenderMsgs();
    aiSetBusyClass();
  }
  function aiRefreshLabels() {
    if (!AI_UI.inited) return;
    var root = $("#ai-root");
    if (!root) return;
    var fab = $("#ai-fab"); if (fab) { fab.setAttribute("aria-label", biText("ai.open")); fab.setAttribute("title", biText("ai.open")); }
    var inp = $("#ai-input"); if (inp) { inp.setAttribute("placeholder", biText("ai.placeholder")); inp.setAttribute("aria-label", biText("ai.placeholder")); }
    var closeBtn = root.querySelector(".ai-close-btn"); if (closeBtn) closeBtn.setAttribute("aria-label", biText("ai.close"));
    var clearBtn = root.querySelector('[data-action="ai-clear"]'); if (clearBtn) clearBtn.setAttribute("aria-label", biText("ai.clear"));
    var sendBtn = $("#ai-send"); if (sendBtn) sendBtn.setAttribute("aria-label", biText("ai.send"));
  }
  function toggleAiChat(force) {
    if (!AI_UI.inited) initAiChat();
    AI_UI.open = (force === undefined) ? !AI_UI.open : !!force;
    var root = $("#ai-root");
    if (root && root.classList) root.classList.toggle("is-open", AI_UI.open);
    var panel = $("#ai-panel");
    if (panel && panel.classList) panel.classList.toggle("is-open", AI_UI.open);
    if (panel && panel.setAttribute) panel.setAttribute("aria-hidden", AI_UI.open ? "false" : "true");
    if (AI_UI.open) {
      aiRefreshLabels();
      aiRenderMsgs();
      try { var inp = $("#ai-input"); if (inp && window.matchMedia && window.matchMedia("(pointer: fine)").matches) inp.focus(); } catch (e) {}
    }
  }
  function aiChatClear() {
    AI_UI.msgs = [aiGreeting()];
    AI_UI.pending = null;
    aiRenderMsgs();
  }
  function aiChatSend(text) {
    var inp = $("#ai-input");
    var q = String(text == null ? (inp ? inp.value : "") : text).trim();
    if (!q) return;
    if (inp && text == null) inp.value = "";
    AI_UI.msgs.push({ who: "user", text: q });
    aiRenderMsgs();
    AI_UI.busy = true; aiSetBusyClass();
    AI_UI.lastLang = aiReplyLang(q);
    var out;
    try { out = aiHandle(q); } catch (e) { out = { html: '<div class="ai-note">' + esc(aiPhrases(AI_UI.lastLang).parseFail) + '</div>' }; }
    AI_UI.busy = false; aiSetBusyClass();
    AI_UI.msgs.push({ who: "bot", html: out.html || "", chips: out.chips || [] });
    aiRenderMsgs();
    if (out.unanswered) {
      var gk = aiGeminiKeyGet().key;
      if (gk) aiGeminiAnswer(out.unanswered, AI_UI.lastLang);
    }
  }
  function aiGeminiAnswer(q, lang) {
    var gk = aiGeminiKeyGet().key;
    if (!gk) return;
    AI_UI.busy = true; aiSetBusyClass();
    var code = aiFindCode(q);
    var machine = aiFindMachine(q);
    var ctx = "You are SHIN-AI, the built-in assistant of the SHINSUNG molding-factory item search app (신성산업, 353 items, machines 71–90호기: " +
      MACHINES.map(function (m) { return m + "=" + machineEquipDisplay(m); }).join(", ") + "). " +
      "Answer briefly and clearly in the same language as the user's message. " +
      "App edits are only possible inside Data Center (Master PIN); outside it, tell the user edits need Data Center (Master PIN).";
    if (code && code.rows.length) {
      var it = code.rows[0];
      ctx += " Item " + it.code + " (" + clean(it.name) + ", rubber " + clean(it.rubber) + ", C/V " + clean(it.cv) + ", car " + clean(it.car) + ")" + (machine ? " at " + machine + "호기" : "") + ": " +
        AI_FIELDS.slice(0, 12).map(function (f) { return aiPackLabel("ko", f.k) + "=" + (aiValueOf(it.id, f, machine) || "-"); }).join("; ");
    }
    var fail = function () {
      AI_UI.busy = false; aiSetBusyClass();
      if (AI_UI.geminiFailedFor !== q) { AI_UI.geminiFailedFor = q; }
    };
    try {
      var url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(gk);
      var body = { contents: [{ role: "user", parts: [{ text: ctx + "\n\nUser: " + q }] }], generationConfig: { temperature: 0.4, maxOutputTokens: 512 } };
      var settled = false;
      var to = setTimeout(function () { if (!settled) { settled = true; fail(); } }, 14000);
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (settled) return; settled = true; clearTimeout(to);
          var t = j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text;
          AI_UI.busy = false; aiSetBusyClass();
          if (typeof t === "string" && t.trim()) {
            AI_UI.msgs.push({ who: "bot", html: '<div class="ai-gemini">✨ ' + esc(t.trim()).replace(/\n/g, "<br>") + '</div>', chips: [] });
            aiRenderMsgs();
          }
        }, function () { if (settled) return; settled = true; clearTimeout(to); fail(); });
    } catch (e) { fail(); }
  }
  function aiChipClick(el) {
    if (!el) return;
    var act = el.getAttribute("data-ai-act");
    if (act === "ask") { aiChatSend(el.getAttribute("data-ai-ask") || ""); return; }
    var itemId = Number(el.getAttribute("data-ai-item"));
    if (!itemId && itemId !== 0) return;
    var machine = Number(el.getAttribute("data-ai-machine")) || 0;
    var moldRaw = el.getAttribute("data-ai-mold");
    var mold = null;
    if (moldRaw != null && moldRaw !== "") { var mm = /(\d+)/.exec(moldRaw); mold = mm ? Number(mm[1]) : null; }
    toggleAiChat(false);
    if (act === "open-p1") openStandard(itemId, machine);
    else if (act === "open-p2") openCheckSheet(itemId);
    else openDetail(itemId, machine, "", mold, false);
  }

  reloadData();
  render();
  /* #11052 — Firebase realtime sync starts after the first offline render. */
  try { initCloudSync(); } catch (eSync) {}
  try { initAppOpenLog(); } catch (eLog) {}
  /* sw v18 (#13181) — Home is rendered underneath; the 30s video + login gate overlays it.
     SHIN-AI chat box (floating mascot button) initialises before the gate. */
  try { initAiChat(); } catch (eAi) {}
  try { initIntroSplash(); } catch (e) {}

  /* Keep the fitted A4 sheet inside the viewport after rotation/resize. */
  window.addEventListener("resize", function () {
    applyStdZoom("inline");
    if ($("#a4-scroll-overlay")) applyStdZoom("overlay");
    fitCheckSheets();
  });
  /* #11763 — desktop Enter anywhere on Home = 검색 (search box, machine tiles, page body). */
  try { if (document.addEventListener) document.addEventListener("keydown", onHomeEnterKey); } catch (eHomeKey) {}

  /* Read-only hooks for the offline verification script (no UI effect). */
  window.__AAITTEM_DEBUG__ = {
    state: state,
    getItems: function () { return ITEMS; },
    reloadData: reloadData,
    getItemFull: getItemFull,
    selfMergedRow: selfMergedRow,
    findFamilyChoices: findFamilyChoices,
    getSuggestions: getSuggestions,
    getLiveResults: getLiveResults,
    getCondition: getCondition,
    condHistoryMap: condHistoryMap,
    condHistPush: condHistPush,
    localYmd: localYmd,
    getStandard: getStandard,
    driveMoldPhotoFor: driveMoldPhotoFor,
    getStats: getStats,
    buildStandardSheet: buildStandardSheet,
    standardContext: standardContext,
    standardPrefillFields: standardPrefillFields,
    machineValueFor: machineValueFor,
    allMachineRows: function () { return ALL_MACHINE_ROWS; },
    clientList: clientList,
    assignMoldNumbers: assignMoldNumbers,
    extractMoldNumber: extractMoldNumber,
    homeMoldState: homeMoldState,
    homeMoldPanelState: homeMoldPanelState,
    moldCandidateList: moldCandidateList,
    matchCodeLabels: matchCodeLabels,
    confirmMoldPick: confirmMoldPick,
    pickItemCodeIntoSearch: pickItemCodeIntoSearch,
    sourceMoldOf: sourceMoldOf,
    familyMoldOf: familyMoldOf,
    filterResultsByMold: filterResultsByMold,
    familyKey: familyKey,
    normalizeCode: normalizeCode,
    typoKey: typoKey,
    shortSource: shortSource,
    displaySourceFile: displaySourceFile,
    render: render,
    renderDataCenter: renderDataCenter,
    renderDcList: renderDcList,
    openDetail: openDetail,
    openStandard: openStandard,
    openDataCenter: openDataCenter,
    openItemEditor: openItemEditor,
    openStandardEditor: openStandardEditor,
    getCheckSheet: getCheckSheet,
    checkSheetHtml: checkSheetHtml,
    machineEquipName: machineEquipName,
    machineEquipDisplay: machineEquipDisplay,
    resolveActiveMachine: resolveActiveMachine,
    getCheckMachine: getCheckMachine,
    setCheckMachine: setCheckMachine,
    syncCheckMachineUI: syncCheckMachineUI,
    openCheckSheet: openCheckSheet,
    openCheckEditor: openCheckEditor,
    openNewCustom: openNewCustom,
    resetAllCustomEdits: resetAllCustomEdits,
    labelPatchLoad: labelPatchLoad,
    labelPatchWrite: labelPatchWrite,
    /* v12 (#12395/#12403) — Owner Sheet Cell Editor (sheet_patch:*) hooks */
    sheetPatchKeyOf: sheetPatchKeyOf,
    sheetPatchLoadScope: sheetPatchLoadScope,
    sheetPatchMerged: sheetPatchMerged,
    sheetPatchWriteScope: sheetPatchWriteScope,
    sheetKeyDefaultScope: sheetKeyDefaultScope,
    sheetStyleCss: sheetStyleCss,
    sheetEditToggleHtml: sheetEditToggleHtml,
    toggleSheetEditMode: toggleSheetEditMode,
    openSheetCellEditor: openSheetCellEditor,
    applySheetCellEditor: applySheetCellEditor,
    resetSheetCell: resetSheetCell,
    resetSheetAll: resetSheetAll,
    sheetCellInitial: sheetCellInitial,
    labelPatch: function () { return Object.assign({}, LABEL_PATCH); },
    labelKeys: function () { return LABEL_KEYS.slice(); },
    labelPreviewText: labelPreviewText,
    saveLabelEdits: saveLabelEdits,
    resetAllLabels: resetAllLabels,
    resetOneLabel: resetOneLabel,
    /* v16 (#12927/#12932) — Owner Custom Table Builder (custom_tbl:*) hooks */
    ctblLoadAll: ctblLoadAll,
    ctblTablesFor: ctblTablesFor,
    ctblKeyOf: ctblKeyOf,
    ctblParseKey: ctblParseKey,
    ctblSanitize: ctblSanitize,
    ctblRenderHtml: ctblRenderHtml,
    ctblPillHtml: ctblPillHtml,
    ctblItemOptionsHtml: ctblItemOptionsHtml,
    applyCtblFit: applyCtblFit,
    openCtblNew: openCtblNew,
    openCtblEdit: openCtblEdit,
    openCtblList: openCtblList,
    ctblSaveDraft: ctblSaveDraft,
    ctblDeleteKey: ctblDeleteKey,
    ctblAskDelete: ctblAskDelete,
    ctblResetDraft: ctblResetDraft,
    ctblCloseModal: ctblCloseModal,
    renderCtblModal: renderCtblModal,
    ctblState: function () { return CTBL_UI ? JSON.parse(JSON.stringify(CTBL_UI)) : null; },
    effectiveCheckModel: effectiveCheckModel,
    checkEffective: checkEffective,
    saveItemEditorDraft: saveItemEditorDraft,
    getEditorDraft: function () { return state.editItem.draft; },
    setChkZoom: setChkZoom,
    resetCheckEdits: resetCheckEdits,
    saveCheckEdits: saveCheckEdits,
    buildCustomCheckPatch: buildCustomCheckPatch,
    printSplitSheet: printSplitSheet,
    refreshNow: doRefreshNow,
    refreshSheetDom: refreshSheetDom,
    hasUnsavedInputs: hasUnsavedInputs,
    refreshBtnHtml: refreshBtnHtml,
    stdZoom: function () { return { inline: state.stdZoom.inline, overlay: state.stdZoom.overlay }; },
    setStdZoom: setStdZoom,
    stepStdZoom: stepStdZoom,
    openStdZoom: openStdZoom,
    openChkZoom: openChkZoom,
    closeZoom: closeZoom,
    getLang: langCode,
    setLang: pickLang,
    bi: bi,
    biText: biText,
    K: K,
    L: L,
    openLangSheet: openLangSheet,
    initIntroSplash: initIntroSplash,
    openLoginGate: openLoginGate,
    closeLoginGate: closeLoginGate,
    handleGateSubmit: handleGateSubmit,
    appLogout: appLogout,
    gateState: function () { return { open: !!GATE.el, cardShown: GATE.cardShown, mode: GATE.mode, muted: GATE.muted, videoStarted: GATE.videoStarted, leaving: GATE.leaving }; },
    inDataCenterEditContext: inDataCenterEditContext,
    aiState: function () { return { open: AI_UI.open, busy: AI_UI.busy, msgs: AI_UI.msgs, pending: AI_UI.pending }; },
    aiHandle: aiHandle,
    aiDetectLang: aiDetectLang,
    aiReplyLang: aiReplyLang,
    aiChatSend: aiChatSend,
    aiEditConfirm: aiEditConfirm,
    aiEditCancel: aiEditCancel,
    aiGeminiKeyGet: aiGeminiKeyGet,
    aiGeminiKeySet: aiGeminiKeySet,
    toggleAiChat: toggleAiChat,
    handleAppLoginChange: handleAppLoginChange,
    handleGeminiKeySave: handleGeminiKeySave,
    syncStatus: function () {
      var a = window.__AAITTEM_SYNC__;
      var s = (a && typeof a.getStatus === "function") ? a.getStatus() : null;
      var out = { state: SYNC_UI.state, lastSyncAt: SYNC_UI.lastSyncAt, error: SYNC_UI.error };
      if (s) Object.keys(s).forEach(function (k) { out[k] = s[k]; });
      return out;
    },
    syncNow: function (cb) { var a = window.__AAITTEM_SYNC__; if (a && a.manualSync) a.manualSync(cb); else if (cb) cb(false); },
    syncCloud: function () { return window.__AAITTEM_SYNC__ || null; },
    authState: function () {
      var c = AUTH.config ? authNormalize(AUTH.config) : null;
      return { unlocked: authIsUnlocked(), role: AUTH.sessionRole, hasConfig: !!AUTH.config, checking: AUTH.checking, resolved: AUTH.resolved,
        appLoggedIn: !!AUTH.appLoggedIn, loginUser: AUTH.loginUser || "",
        hasAppLogin: !!(c && authAppLoginValid(c.appLogin)), hasMaster: !!(c && c.masterHash),
        config: c ? { salt: c.salt, masterHash: c.masterHash || "", editHash: c.editHash || "", appLogin: c.appLogin ? { salt: c.appLogin.salt, idHash: c.appLogin.idHash, passHash: c.appLogin.passHash } : null, updatedAt: c.updatedAt } : null };
    },
    authTestUnlock: function (role) {
      AUTH.sessionRole = "owner";
      AUTH.appLoggedIn = true;
      AUTH.checking = false; AUTH.resolved = true;
      if (!AUTH.config) AUTH.config = { salt: "testsalt00000000", masterHash: "0000000000000000000000000000000000000000000000000000000000000000", updatedAt: 1 };
    },
    authTestLock: function () { AUTH.sessionRole = null; },
    authReadLocal: authReadLocal,
    sha256Hex: sha256Hex,
    authHashPin: authHashPin,
    recordAccessLog: recordAccessLog,
    setLogEntriesForTests: function (entries) { LOG_UI.entries = entries || []; LOG_UI.loading = false; LOG_UI.loaded = true; updateOwnerLogListDom(); },
    renderAuthGate: renderAuthGate,
    renderAuthSetup: renderAuthSetup,
    introSplashAllowed: introSplashAllowed,
    introAudioSrc: introAudioSrc,
    introAudio: function () { return GATE.video; },
    introPosterSrc: gatePosterSrc,
    introVideoSrc: gateVideoSrc,
    introSound: function () { return introSoundRef ? introSoundRef() : { muted: GATE.muted, videoStarted: GATE.videoStarted }; },
    langs: function () { return LANG_ORDER.slice(); },
    langMeta: function () { return LANG_META; }
  };
})();
