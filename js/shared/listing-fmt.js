// Formatting helpers for listing cards and rows (step 3). Pure functions, covered by tests/list.html.
import { t } from "../i18n.js";

const NBSP = " ";

// 4750 → "4 750 zł" (non-breaking spaces so the amount never wraps).
export function fmtPrice(n) {
  const v = Math.round(Number(n) || 0);
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP) + NBSP + t("currency");
}

// "ul. Dąbrowskiego 12, Poznań" → "ul. Dąbrowskiego 12" (the street is the part before the first comma).
export function streetOf(address) {
  return String(address || "").split(",")[0].trim();
}

// Only http(s) links may reach href/src (CONVENTIONS §2). Anything else → "".
export function safeUrl(u) {
  const s = String(u || "").trim();
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : "";
}

// "+48 600 100 200" → "tel:+48600100200"; fewer than 3 digits → "" (no link).
export function telHref(phone) {
  const s = String(phone || "").replace(/[^\d+]/g, "");
  return s.replace(/\D/g, "").length >= 3 ? "tel:" + s : "";
}

// Google Maps directions to the flat: coordinates when known, otherwise the address text.
export function routeUrl(l) {
  const dest = l && l.lat != null && l.lng != null ? l.lat + "," + l.lng : String((l && l.address) || "").trim();
  return dest ? "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(dest) : "";
}

// Portal from the link; matches the `source` check in the database (otodom / olx / other).
export function sourceOf(url) {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return "other"; }
  if (/(^|\.)otodom\.pl$/.test(host)) return "otodom";
  if (/(^|\.)olx\.pl$/.test(host)) return "olx";
  return "other";
}

// The same ad must map to one row (unique index on (household_id, url) compares text literally):
// drop #fragment, tracking parameters and a trailing slash.
export function normalizeUrl(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  let u;
  try { u = new URL(s); } catch (e) { return s; }
  if (!/^https?:$/.test(u.protocol)) return s;
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|reason$)/i.test(k)) u.searchParams.delete(k);
  let out = u.toString();
  if (out.endsWith("/") && !u.search) out = out.slice(0, -1);
  return out;
}

// "m² · pokoje · piętro" line of a card; skips what is unknown.
export function metaLine(l) {
  const bits = [];
  if (l.areaM2 != null) bits.push(t("meta_area", { n: l.areaM2 }));
  if (l.rooms != null) bits.push(t("meta_rooms", { n: l.rooms }));
  if (l.floor != null) bits.push(l.floor === 0 ? t("meta_ground") : t("meta_floor", { n: l.floor }));
  return bits.join(" · ");
}
