// Criteria: the one list of things we check in a flat (SPEC → Kryteria), plus the logic around it.
// Adding a criterion is one entry in CRITERIA plus its texts in i18n/pl.js (crit_<key>, crit_<key>_q).
//
// Stored format (column flat_listings.criteria, D-10): { "<key>": { v: "ok"|"no"|"?", value?, note?, auto?, src? } }
//   - no key        → no information; shows up as "?" and becomes a question for the viewing
//   - auto: true    → written by evalAuto() from the listing's own numbers; recomputed whenever they change
//   - no auto flag  → a person decided; never overwritten by the automatic evaluation
//   - src: "import" → a person applied a suggestion read from raw.amenities (suggestFromRaw)
//
// Pure functions only (no DOM, no network) except counterText(), which reads texts via t().
import { t } from "./i18n.js";

export const SECTIONS = ["contract", "layout", "comfort", "building"];

// type:   "tri" (OK / no / ?), "meters" (tri + a number of running metres in `value`)
// weight: "must" or "plus"
// threshold + auto: how evalAuto() decides from a listing field (rule: gt | range | until | zero | floor | fee)
export const CRITERIA = [
  { key: "prowizja", section: "contract", type: "tri", weight: "must", threshold: { max: 0 }, auto: { field: "commission", rule: "zero" } },
  { key: "wypowiedzenie", section: "contract", type: "tri", weight: "must" },
  { key: "dostepne_od", section: "contract", type: "tri", weight: "must", threshold: { until: "2027-01-31" }, auto: { field: "availableFrom", rule: "until" } },

  { key: "metraz", section: "layout", type: "tri", weight: "must", threshold: { gt: 65 }, auto: { field: "areaM2", rule: "gt" } },
  { key: "pokoje", section: "layout", type: "tri", weight: "must", threshold: { min: 3, max: 4 }, auto: { field: "rooms", rule: "range" } },
  // Ground floor counts only with roller blinds, which is the "klima" criterion (air conditioning / blinds).
  { key: "pietro", section: "layout", type: "tri", weight: "must", threshold: { min: 1, max: 3 }, auto: { field: "floor", rule: "floor", groundNeeds: "klima" } },
  { key: "gospodarcze", section: "layout", type: "tri", weight: "plus" },
  { key: "wc2", section: "layout", type: "tri", weight: "plus" },
  { key: "garderoba", section: "layout", type: "tri", weight: "plus" },
  { key: "szafy", section: "layout", type: "meters", weight: "must" },

  { key: "klima", section: "comfort", type: "tri", weight: "must" },
  { key: "okna_ns", section: "comfort", type: "tri", weight: "plus" },
  { key: "balkon", section: "comfort", type: "tri", weight: "must" },
  { key: "ogrzewanie_miejskie", section: "comfort", type: "tri", weight: "must" },
  { key: "dzwiekoszczelnosc", section: "comfort", type: "tri", weight: "must" },

  // D-02: a storage room / a parking place listed with a fee in the offer means the criterion is met.
  { key: "hala", section: "building", type: "tri", weight: "must", auto: { field: "parkingFee", rule: "fee" } },
  { key: "komorka", section: "building", type: "tri", weight: "must", auto: { field: "storageFee", rule: "fee" } },
  { key: "winda", section: "building", type: "tri", weight: "plus" }
];

export const byKey = (key) => CRITERIA.find((c) => c.key === key) || null;
export const VALUES = ["ok", "no", "?"];

const isNum = (x) => x !== null && x !== undefined && x !== "" && Number.isFinite(Number(x));
const validEntry = (e) => e && typeof e === "object" && VALUES.includes(e.v);

// One automatic verdict from the listing's own data, or null when the data is missing.
// `get(key)` gives the effective result of another criterion (for the ground floor rule).
function evalOne(c, l, get) {
  const a = c.auto;
  if (!a) return null;
  const raw = l[a.field];
  if (a.rule === "fee") return isNum(raw) && Number(raw) > 0 ? { v: "ok", auto: true } : null;
  if (!isNum(raw) && !(a.rule === "until" && raw)) return null;
  const th = c.threshold || {};
  let ok;
  switch (a.rule) {
    case "gt": ok = Number(raw) > th.gt; break;
    case "range": ok = Number(raw) >= th.min && Number(raw) <= th.max; break;
    case "zero": ok = Number(raw) <= th.max; break;
    case "until": ok = String(raw).slice(0, 10) <= th.until; break; // ISO dates compare as strings
    case "floor": {
      const f = Number(raw);
      if (f === 0) {
        const g = get(a.groundNeeds);
        if (!g || g.v === "?") return null; // unknown blinds: leave it as a question
        return { v: g.v === "ok" ? "ok" : "no", value: f, auto: true };
      }
      ok = f >= th.min && f <= th.max;
      break;
    }
    default: return null;
  }
  return { v: ok ? "ok" : "no", value: a.rule === "until" ? String(raw).slice(0, 10) : Number(raw), auto: true };
}

// Automatic verdicts only: { key: {v, value?, auto: true} }. Ignores whatever is stored.
export function evalAuto(listing, manual = {}) {
  const out = {};
  const get = (k) => manual[k] || out[k];
  // Criteria that depend on another one (groundNeeds) go last so the other one is already known.
  const order = [...CRITERIA].sort((a, b) => (a.auto && a.auto.groundNeeds ? 1 : 0) - (b.auto && b.auto.groundNeeds ? 1 : 0));
  for (const c of order) {
    if (manual[c.key]) continue;
    const r = evalOne(c, listing || {}, get);
    if (r) out[c.key] = r;
  }
  return out;
}

// What a person decided: ok / no entries without the auto flag. A manual "?" (or a bare note)
// decides nothing, so the automatic verdict still shows through it.
function manualOf(listing) {
  const stored = (listing && listing.criteria) || {};
  const m = {};
  for (const [k, e] of Object.entries(stored)) if (validEntry(e) && !e.auto && e.v !== "?") m[k] = e;
  return m;
}

// The verdict the UI shows for every criterion: a person's choice wins over the automatic one.
// Returns { key: {v, value?, note?, auto?} } for keys that have any information.
export function effectiveCriteria(listing) {
  const stored = (listing && listing.criteria) || {};
  const manual = manualOf(listing);
  const out = {};
  for (const [k, r] of Object.entries(evalAuto(listing, manual))) {
    const note = stored[k] && stored[k].note;
    out[k] = note ? { ...r, note } : r;
  }
  for (const [k, e] of Object.entries(stored)) {
    if (validEntry(e) && !e.auto && (manual[k] || !out[k])) out[k] = e;
  }
  return out;
}

// { total, ok, no, unknown, mustNo } for the "11/14 OK · 2 ?" counter. Missing counts as "?".
export function criteriaSummary(listing) {
  const eff = effectiveCriteria(listing);
  let ok = 0, no = 0, mustNo = 0;
  for (const c of CRITERIA) {
    const v = eff[c.key] && eff[c.key].v;
    if (v === "ok") ok++;
    else if (v === "no") { no++; if (c.weight === "must") mustNo++; }
  }
  return { total: CRITERIA.length, ok, no, unknown: CRITERIA.length - ok - no, mustNo };
}

// "11/18 OK · 2 ?" (the "?" part is left out when nothing is unknown).
export function counterText(summary) {
  return t(summary.unknown ? "crit_counter_q" : "crit_counter", summary);
}

// Criteria with no answer yet ("?" or no key): these become the "to ask" list and the auto questions.
export function missing(listing) {
  const eff = effectiveCriteria(listing);
  return CRITERIA.filter((c) => !eff[c.key] || eff[c.key].v === "?");
}

// The patch to save so that the stored criteria hold the current automatic verdicts, or null when
// nothing changes. Manual entries and unknown keys are left alone; stale auto entries are removed
// (their note, if any, stays as a bare "?" entry).
export function autoPatch(listing) {
  const stored = (listing && listing.criteria) || {};
  const auto = evalAuto(listing, manualOf(listing));
  const next = {};
  for (const [k, e] of Object.entries(stored)) if (!(e && e.auto)) next[k] = e;
  for (const [k, r] of Object.entries(auto)) {
    const note = stored[k] && stored[k].note;
    next[k] = note ? { ...r, note } : r;
  }
  for (const [k, e] of Object.entries(stored)) if (e && e.auto && !auto[k] && e.note) next[k] = { v: "?", note: e.note };
  return JSON.stringify(sortKeys(next)) === JSON.stringify(sortKeys(stored)) ? null : { criteria: next };
}
// Deep: jsonb gives keys back in its own order (shorter keys first), so a shallow sort made the
// saved and computed criteria look different forever and the detail screen re-saved them in a loop.
const sortKeys = (o) => (o && typeof o === "object" && !Array.isArray(o)
  ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sortKeys(v)]))
  : o);

// A person's choice for one criterion → the new criteria object (the input is not changed).
// v = null clears the choice (back to automatic or unknown). A note survives a change of v; the
// value (running metres) too, but an automatic number is not carried over into a manual entry.
export function setCriterion(criteria, key, v, extra = {}) {
  const next = { ...(criteria || {}) };
  const old = next[key] || {};
  const kept = {};
  if (old.note) kept.note = old.note;
  if (old.value != null && !old.auto) kept.value = old.value;
  if (v === null) {
    if (Object.keys(kept).length) next[key] = { v: "?", ...kept };
    else delete next[key];
    return next;
  }
  if (!VALUES.includes(v)) throw new Error("bad criterion value " + v);
  next[key] = { v, ...kept, ...extra };
  return next;
}

// Note and running metres: stored on the entry, or on a bare "?" entry when there is none.
function setField(criteria, key, field, val) {
  const next = { ...(criteria || {}) };
  const e = { ...(next[key] || { v: "?" }) };
  const empty = val === null || val === undefined || String(val).trim() === "";
  if (empty) delete e[field]; else e[field] = typeof val === "string" ? val.trim() : val;
  if (e.v === "?" && !e.auto && e.note === undefined && e.value === undefined) delete next[key];
  else next[key] = e;
  return next;
}
export const setNote = (criteria, key, text) => setField(criteria, key, "note", text);
export const setValue = (criteria, key, n) => setField(criteria, key, "value", isNum(n) ? Number(n) : null);

// ---- Import suggestions (raw.amenities → criteria) -------------------------------------------
// The import (docs/PROGRESS-4.md) keeps portal amenities in raw = { import, amenities: [...], text }.
// This only proposes "ok" for features that are listed. A missing amenity never means "no", so no
// "no" is proposed. Nothing is saved here: detail.js shows the proposals and applies them on a tap.
const fold = (s) => String(s).toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "");
const AMENITY_RULES = [
  { key: "winda", test: (s) => /\bwinda\b/.test(s) && !/\bbez windy\b/.test(s) },
  { key: "balkon", test: (s) => /\b(balkon|taras|loggia)/.test(s) },
  { key: "gospodarcze", test: (s) => /\bpom\.? ?(uzytkow|gospodarcz)/.test(s) },
  { key: "garderoba", test: (s) => /garderob/.test(s) },
  { key: "wc2", test: (s) => /(\b2\.? ?wc\b|drugie wc|dwie lazienki|dodatkowe wc)/.test(s) },
  { key: "klima", test: (s) => /klimatyzacj|rolet/.test(s) },
  // Parking: "w hali" and a plain "garaż/miejsce parkingowe" count (D-02); "przed budynkiem" is a surface space.
  { key: "hala", test: (s) => /gara[zż]|w hali/.test(fold(s)) && !/przed budynkiem/.test(s) },
  { key: "komorka", test: (s) => /(piwnic|komork)/.test(s) && !/mozliwosc/.test(s) }
];

// → { key: { v: "ok", src: "import", via: "<the amenity text>" } } for criteria that are still unanswered.
export function suggestFromRaw(listing) {
  const raw = listing && listing.raw;
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  const eff = effectiveCriteria(listing);
  const open = (key) => !eff[key] || eff[key].v === "?";
  const list = Array.isArray(raw.amenities) ? raw.amenities.filter((x) => typeof x === "string") : [];
  for (const rule of AMENITY_RULES) {
    if (!open(rule.key)) continue;
    const hit = list.find((a) => rule.test(fold(a)));
    if (hit) out[rule.key] = { v: "ok", src: "import", via: hit };
  }
  if (raw.elevator === true && open("winda") && !out.winda) out.winda = { v: "ok", src: "import", via: "elevator" };
  return out;
}

// Applies chosen suggestions (all by default) as a person's choices → the new criteria object.
export function applySuggestions(criteria, suggestions, keys = Object.keys(suggestions)) {
  const next = { ...(criteria || {}) };
  for (const k of keys) if (suggestions[k] && byKey(k)) next[k] = { v: suggestions[k].v, src: "import", ...(next[k] && next[k].note ? { note: next[k].note } : {}) };
  return next;
}
