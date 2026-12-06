// Small UI helpers shared by every screen: element lookup, escaping, icons, toast, local storage.
import { t } from "./i18n.js";

export const $ = (id) => document.getElementById(id);

// Every string from the database or the user goes through esc() before innerHTML.
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// localStorage with the "hunt." prefix (the origin is shared with other apps). store("tab") reads,
// store("tab", "x") writes, store("tab", null) removes. Never throws (private mode, blocked storage).
export function store(key, val) {
  const k = "hunt." + key;
  try {
    if (val === undefined) return localStorage.getItem(k);
    if (val === null) localStorage.removeItem(k);
    else localStorage.setItem(k, val);
  } catch (e) { /* storage unavailable */ }
  return val === undefined ? null : val;
}

// Stroke icons, 24×24, drawn with currentColor.
const PATHS = {
  list: "M4 6h2M9 6h11M4 12h2M9 12h11M4 18h2M9 18h11",
  map: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z",
  add: "M12 5v14M5 12h14",
  viewings: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6",
  back: "M15 5l-7 7 7 7",
  signOut: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  home: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5"
};

export function icon(name, cls) {
  const d = PATHS[name] || PATHS.list;
  return '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : "") + '><path d="' + d + '"></path></svg>';
}

// Short message at the bottom of the screen.
let toastTimer = 0;
export function toast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

// A database or network error → Polish text. Looks for a known code (NO_PROFILE, 23503, …) in the message.
export function errorText(e) {
  const m = String((e && (e.code || e.message)) || e || "");
  const code = (m.match(/\b(NOT_SIGNED_IN|NO_HOUSEHOLD|NOT_FOUND|23503)\b/) || [])[1];
  if (code) return t("err_" + code);
  if (/fetch|network/i.test(m)) return t("toast_not_saved");
  return t("err_generic");
}
