// Pure helpers of viewing mode and Settings (tested in tests/viewing.html). Imports only the
// criteria rules, so everything here runs without a DOM.
import { missing } from "../criteria.js";

// "Zakończ oglądanie": the status to move to, or null when the flat is already past it. An offer
// or a rejection must not be rolled back to "viewed" by a late tap.
const BEFORE_VIEWED = ["saved", "messaged", "scheduled"];
export function finishStatus(status) {
  return BEFORE_VIEWED.includes(status) ? "viewed" : null;
}

const key = (s) => String(s || "").trim().toLowerCase();

// Questions of one flat split into the three blocks of the screen: auto (gaps from the criteria),
// fixed (copies of the Settings questions) and own. Open ones first, order inside a block kept.
export function groupQuestions(questions) {
  const out = { auto: [], fixed: [], own: [] };
  for (const q of questions) (out[q.origin] || out.own).push(q);
  // Two phones may both have copied a fixed question: show it once, keeping the answered copy.
  const seen = new Map();
  for (const q of out.fixed) {
    const k = key(q.text), prev = seen.get(k);
    if (!prev || (!prev.answer && q.answer)) seen.set(k, q);
  }
  out.fixed = [...seen.values()];
  for (const g of Object.values(out)) g.sort((a, b) => Number(a.done) - Number(b.done) || a.position - b.position);
  return out;
}

// Fixed questions (listing_id null) that still have no copy on this flat, matched by text.
export function missingFixedCopies(templates, existing) {
  const have = new Set(existing.filter((q) => q.origin === "fixed").map((q) => key(q.text)));
  return templates.filter((tpl) => !have.has(key(tpl.text)));
}

// Open auto questions whose criterion now has an answer: they get ticked off by themselves.
// (The other direction is not done: a criterion that goes back to "?" does not reopen a ticked question.)
export function settledAutoQuestions(questions, listing) {
  const open = new Set(missing(listing).map((c) => c.key));
  return questions.filter((q) => q.origin === "auto" && !q.done && q.criterionKey && !open.has(q.criterionKey));
}

// Settings → places: "52.4064, 16.9252" or "52,4064 16,9252" or "52.4064; 16.9252" → { lat, lng } or null.
export function parseCoords(text) {
  const s = String(text || "").trim();
  let m = s.match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/) ||
    s.match(/^(-?\d{1,3},\d+)\s*[;\s]\s*(-?\d{1,3},\d+)$/);
  if (!m) return null;
  const lat = Number(m[1].replace(",", ".")), lng = Number(m[2].replace(",", "."));
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 ? { lat, lng } : null;
}

// Last loaded state of a viewing, so the screen opens without a network (storage is injected).
const SNAP = "viewing.";
export function saveSnapshot(storage, id, data) {
  try { storage.setItem(SNAP + id, JSON.stringify({ at: Date.now(), ...data })); } catch (e) { /* full or blocked */ }
}
export function loadSnapshot(storage, id) {
  try {
    const s = JSON.parse(storage.getItem(SNAP + id));
    return s && s.listing && Array.isArray(s.questions) ? s : null;
  } catch (e) { return null; }
}

// New row id made on the phone, so a question typed offline can be saved later under the same id.
export function newId(rand = Math.random) {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  const h = (n) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join("");
  return h(8) + "-" + h(4) + "-4" + h(3) + "-" + "89ab"[Math.floor(rand() * 4)] + h(3) + "-" + h(12);
}
