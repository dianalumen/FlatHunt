// Screen "detail" (#detail/<id>): one flat with its price, parameters and the criteria checklist.
// Criteria rules live in js/criteria.js; questions in js/data/questions.js. This file only draws.
// Opening the screen writes the automatic verdicts (autoPatch) and the missing-criteria questions
// (syncAutoQuestions); a person's choices are saved on tap and always win over the automatic ones.
import { t, fmtNum, fmtDay } from "../i18n.js";
import { esc, icon, toast, errorText, store } from "../ui.js";
import { go } from "../shared/router.js";
import { getListing, saveListing, subscribe, totalPrice } from "../data/listings.js";
import { syncFromCriteria } from "../data/questions.js";
import {
  CRITERIA, SECTIONS, effectiveCriteria, criteriaSummary, counterText, missing, autoPatch,
  setCriterion, setNote, setValue, suggestFromRaw, applySuggestions
} from "../criteria.js";

const CHIP = { saved: "grey", messaged: "blue", scheduled: "yellow", viewed: "green", offer_made: "green", offer_closed: "grey", rejected: "red", inactive: "grey" };
const SVG = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"></path></svg>';
const ICON_LINK = SVG("M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5");
const ICON_PHONE = SVG("M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z");
const ICON_NOTE = SVG("M4 20h4L19 9l-4-4L4 16zM13 7l4 4");

let st = null; // { id, listing, token, unsub, sig, root }

const safeUrl = (u) => (/^https?:\/\/\S+$/i.test(String(u || "")) ? u : null);
const price = (n) => fmtNum(n) + " " + t("currency");

export default {
  tab: false,

  mount(root, params) {
    st = { id: params[0], listing: null, token: {}, unsub: null, sig: null, root };
    root.innerHTML = '<div class="dt-load" aria-busy="true">' + esc(t("working")) + "</div>";
    root.onclick = onClick;
    root.onchange = onChange;
    const token = st.token;
    st.unsub = subscribe(() => refresh(token), ["flat_listings"]);
    load(token);
  },

  unmount(root) {
    if (st && st.unsub) st.unsub();
    if (st) st.token = null;
    root.onclick = null;
    root.onchange = null;
    st = null;
  }
};

async function load(token) {
  let l;
  try { l = await getListing(st.id); } catch (e) { return fail(token, e); }
  if (!st || st.token !== token) return;
  if (!l) return notFound();
  st.listing = l;
  await writeAuto();
  if (!st || st.token !== token) return;
  render();
  syncQuestions();
}

function fail(token, e) {
  if (!st || st.token !== token) return;
  st.root.innerHTML = bare() + '<p class="msg">' + esc(errorText(e)) + '</p><button type="button" class="btn wide" data-action="retry">' + esc(t("retry")) + "</button>";
}

function notFound() {
  st.root.innerHTML = bare() + '<section class="empty"><p>' + esc(t("detail_not_found")) + "</p></section>";
}

// Realtime: the other phone changed something. Re-read, and redraw unless a field is being typed in.
async function refresh(token) {
  if (!st || st.token !== token) return;
  let l;
  try { l = await getListing(st.id); } catch (e) { return; }
  if (!st || st.token !== token || !l) return;
  st.listing = l;
  await writeAuto();
  if (!st || st.token !== token) return;
  const a = document.activeElement;
  if (!(a && st.root.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName))) render();
  syncQuestions();
}

// Stores the automatic verdicts when they differ from what is saved (a failure is not shown: the
// screen computes the same verdicts itself, so it is correct either way).
async function writeAuto() {
  const p = autoPatch(st.listing);
  if (!p) return;
  st.listing = { ...st.listing, criteria: p.criteria };
  try { await saveListing({ id: st.id, criteria: p.criteria }); } catch (e) { console.warn("auto criteria not saved", e); }
}

// Missing criteria → questions of origin "auto" (once per criterion); answered ones are closed.
// Runs only when the set of missing keys changed since the last run on this screen.
async function syncQuestions() {
  if (!st) return;
  const gaps = missing(st.listing);
  const sig = gaps.map((c) => c.key).join(",");
  if (sig === st.sig) return;
  st.sig = sig;
  try {
    await syncFromCriteria(st.listing);
  } catch (e) {
    console.warn("auto questions not saved", e);
    if (st) st.sig = null;
  }
}

// ---- drawing ------------------------------------------------------------------------------

function head(l) {
  const link = l && safeUrl(l.url);
  return '<div class="dt-top"><button type="button" class="round" data-action="back" aria-label="' + esc(t("back")) + '">' + icon("back") + "</button>" +
    '<div class="dt-top-r">' +
    (l ? '<button type="button" class="round" data-action="edit" aria-label="' + esc(t("detail_edit")) + '">' + ICON_NOTE + "</button>" : "") +
    (link ? '<a class="round" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(t("detail_open_ad")) + '">' + ICON_LINK + "</a>" : "") + "</div></div>";
}

// Header without a photo (error and not-found screens).
function bare() { return '<div class="dt-bare">' + head(null) + "</div>"; }

function photo(l) {
  const src = safeUrl(l.photoUrl);
  return '<div class="dt-photo">' +
    (src ? '<img src="' + esc(src) + '" alt="" referrerpolicy="no-referrer" loading="lazy">' : "") +
    '<div class="dt-ph"' + (src ? " hidden" : "") + ">" + icon("home") + "</div>" + head(l) + "</div>";
}

function tiles(l) {
  const floor = l.floor == null ? null : (l.floor === 0 ? t("floor_ground") : l.floor + (l.floorsTotal ? "/" + l.floorsTotal : ""));
  const items = [
    [t("tile_area"), l.areaM2 == null ? null : fmtNum(l.areaM2) + " m²"],
    [t("tile_rooms"), l.rooms == null ? null : fmtNum(l.rooms)],
    [t("tile_floor"), floor],
    [t("tile_available"), l.availableFrom ? fmtDay(l.availableFrom) : null]
  ];
  return '<div class="dt-tiles">' + items.map(([k, v]) =>
    '<div class="dt-tile"><span class="v">' + esc(v ?? t("none")) + '</span><span class="k">' + esc(k) + "</span></div>").join("") + "</div>";
}

function costs(l) {
  const rows = [["cost_rent", l.price], ["cost_admin", l.adminFee], ["cost_storage", l.storageFee], ["cost_parking", l.parkingFee]]
    .filter(([, v]) => v !== null && v !== undefined);
  const once = [["cost_deposit", l.deposit], ["cost_commission", l.commission]].filter(([, v]) => v !== null && v !== undefined);
  const row = (k, v, cls = "") => '<div class="' + cls + '"><dt>' + esc(t(k)) + "</dt><dd>" + esc(price(v)) + "</dd></div>";
  return '<section class="dt-sec"><h2 class="dt-h">' + esc(t("detail_costs")) + "</h2><dl class=\"dt-costs\">" +
    rows.map(([k, v]) => row(k, v)).join("") + row("cost_total", totalPrice(l), "sum") +
    once.map(([k, v]) => row(k, v, "once")).join("") + "</dl></section>";
}

// "72 m² · auto" under the criterion name (also used by viewing mode).
export function critMeta(c, e) {
  const parts = [];
  if (e && e.value !== undefined && e.value !== null) {
    const v = e.value;
    if (c.key === "metraz") parts.push(fmtNum(v) + " m²");
    else if (c.key === "pokoje") parts.push(t("crit_val_rooms", { n: v }));
    else if (c.key === "pietro") parts.push(v === 0 ? t("floor_ground") : t("crit_val_floor", { n: v }));
    else if (c.key === "dostepne_od") parts.push(fmtDay(v));
    else if (c.key === "prowizja") parts.push(Number(v) === 0 ? t("crit_val_no_commission") : price(v));
  }
  if (e && e.auto) parts.push(c.auto && c.auto.rule === "fee" ? t("crit_val_fee") : t("crit_auto"));
  if (e && e.src === "import") parts.push(t("crit_from_ad"));
  return parts.join(" · ");
}

function row(c, e) {
  const v = e && e.v;
  const seg = ["ok", "no", "?"].map((x) =>
    '<button type="button" data-action="set" data-key="' + c.key + '" data-v="' + x + '" aria-pressed="' + (v === x) + '" class="' + (x === "ok" ? "ok" : x === "no" ? "no" : "q") + '">' +
    esc(t("crit_v_" + (x === "?" ? "q" : x))) + "</button>").join("");
  const note = e && e.note ? e.note : "";
  const m = critMeta(c, e);
  return '<li class="dt-row" data-key="' + c.key + '"><div class="dt-main"><div class="dt-name">' + esc(t("crit_" + c.key)) +
    (c.weight === "plus" ? ' <span class="dt-tag">' + esc(t("crit_plus")) + "</span>" : "") + "</div>" +
    '<div class="dt-meta">' + (m ? "<span>" + esc(m) + "</span>" : "") +
    '<button type="button" class="dt-notebtn" data-action="note" aria-label="' + esc(t("crit_note")) + '">' + ICON_NOTE + (note ? "" : "<span>" + esc(t("crit_note")) + "</span>") + "</button></div>" +
    (note ? '<div class="dt-notetext">' + esc(note) + "</div>" : "") + "</div>" +
    '<div class="dt-seg" role="group" aria-label="' + esc(t("crit_" + c.key)) + '">' + seg + "</div>" +
    '<div class="dt-edit"' + (note || c.type === "meters" ? "" : " hidden") + ">" +
    (c.type === "meters" ? '<label class="dt-val"><input class="fld" inputmode="decimal" data-field="value" value="' + esc(e && e.value != null ? e.value : "") + '" placeholder="' + esc(t("crit_meters_ph")) + '"><span>' + esc(t("crit_meters_unit")) + "</span></label>" : "") +
    '<input class="fld dt-note" data-field="note" maxlength="300" value="' + esc(note) + '" placeholder="' + esc(t("crit_note_ph")) + '" aria-label="' + esc(t("crit_note")) + '"></div></li>';
}

function sections(l) {
  const eff = effectiveCriteria(l);
  return SECTIONS.map((s) => '<section class="dt-sec"><h2 class="dt-h">' + esc(t("sec_" + s)) + '</h2><ul class="dt-list">' +
    CRITERIA.filter((c) => c.section === s).map((c) => row(c, eff[c.key])).join("") + "</ul></section>").join("");
}

function suggestions(l) {
  const sug = suggestFromRaw(l);
  const keys = Object.keys(sug);
  if (!keys.length) return "";
  return '<section class="dt-sec dt-sug"><h2 class="dt-h">' + esc(t("crit_sug_title")) + "</h2><p>" + esc(t("crit_sug_lead")) + "</p>" +
    '<div class="dt-chips">' + keys.map((k) => '<span class="chip">' + esc(t("crit_" + k)) + "</span>").join("") + "</div>" +
    '<button type="button" class="btn" data-action="apply">' + esc(t("crit_sug_apply", { n: keys.length })) + "</button></section>";
}

function toAsk(l) {
  const gaps = missing(l);
  return '<section class="dt-sec"><h2 class="dt-h">' + esc(t("crit_to_ask")) + (gaps.length ? ' <span class="dt-count">' + gaps.length + "</span>" : "") + "</h2>" +
    (gaps.length ? '<div class="dt-chips">' + gaps.map((c) => '<span class="chip">' + esc(t("crit_" + c.key)) + "</span>").join("") + "</div>"
      : "<p class=\"dt-muted\">" + esc(t("crit_all_clear")) + "</p>") + "</section>";
}

function render() {
  const l = st.listing;
  const y = window.scrollY;
  const phone = String(l.contactPhone || "").replace(/[^\d+]/g, "");
  st.root.innerHTML =
    photo(l) +
    '<div class="dt-body"><div class="dt-title"><h1>' + esc(l.title || l.address || t("detail_untitled")) + "</h1>" +
    (l.address && l.title ? '<div class="dt-addr">' + esc(l.address) + "</div>" : "") + "</div>" +
    '<div class="dt-priceline"><span class="dt-price">' + esc(price(totalPrice(l))) + '</span><span class="chip ' + (CHIP[l.status] || "grey") + '">' + esc(t("status_" + l.status)) + "</span></div>" +
    tiles(l) +
    '<div class="dt-counter" aria-live="polite">' + esc(counterText(criteriaSummary(l))) + "</div>" +
    toAsk(l) + suggestions(l) + sections(l) + costs(l) +
    '<section class="dt-sec"><h2 class="dt-h">' + esc(t("detail_notes")) + '</h2><textarea class="fld area" data-field="listing-notes" rows="3" maxlength="5000" placeholder="' + esc(t("detail_notes_ph")) + '" aria-label="' + esc(t("detail_notes")) + '">' + esc(l.notes) + "</textarea></section>" +
    "</div>" +
    '<div class="dt-bar"><div class="dt-bar-in">' +
    (phone ? '<a class="btn alt" href="tel:' + esc(phone) + '">' + ICON_PHONE + esc(t("detail_call")) + "</a>" : "") +
    '<a class="btn" href="#viewing/' + encodeURIComponent(l.id) + '">' + esc(t("detail_viewing")) + "</a></div></div>";
  const img = st.root.querySelector(".dt-photo img");
  if (img) img.addEventListener("error", () => { img.hidden = true; st.root.querySelector(".dt-ph").hidden = false; });
  window.scrollTo(0, y);
}

// ---- actions ------------------------------------------------------------------------------

async function persist(criteria, redraw) {
  const before = st.listing.criteria;
  st.listing = { ...st.listing, criteria };
  if (redraw) render();
  try {
    await saveListing({ id: st.id, criteria });
    syncQuestions();
  } catch (e) {
    toast(errorText(e));
    if (st) { st.listing = { ...st.listing, criteria: before }; if (redraw) render(); }
  }
}

function onClick(e) {
  const b = e.target.closest("[data-action]");
  if (!b || !st) return;
  const a = b.dataset.action;
  if (a === "back") go(store("tab") || "list");
  else if (a === "edit") go("edit", st.id);
  else if (a === "retry") { st.root.innerHTML = '<div class="dt-load">' + esc(t("working")) + "</div>"; load(st.token); }
  else if (a === "set") {
    const key = b.dataset.key, v = b.dataset.v;
    const cur = effectiveCriteria(st.listing)[key];
    // Tapping the pressed button of a person's own choice takes it back.
    const undo = cur && !cur.auto && cur.v === v;
    persist(setCriterion(st.listing.criteria, key, undo ? null : v), true);
  } else if (a === "note") {
    const edit = b.closest(".dt-row").querySelector(".dt-edit");
    edit.hidden = !edit.hidden;
    if (!edit.hidden) edit.querySelector(".dt-note").focus();
  } else if (a === "apply") {
    persist(applySuggestions(st.listing.criteria, suggestFromRaw(st.listing)), true);
  }
}

// Note and running metres are saved when the field loses focus; no redraw, so a tap on a button
// right after typing is not lost.
function onChange(e) {
  const f = e.target.closest("[data-field]");
  if (!f || !st) return;
  if (f.dataset.field === "listing-notes") return saveNotes(f.value);
  const key = f.closest(".dt-row").dataset.key;
  persist(f.dataset.field === "note" ? setNote(st.listing.criteria, key, f.value) : setValue(st.listing.criteria, key, String(f.value).replace(",", ".")), false);
}

// Quick edit of the offer's own notes (the whole form is on the Edytuj button).
async function saveNotes(value) {
  const notes = String(value).trim().slice(0, 5000);
  if (notes === st.listing.notes) return;
  const before = st.listing.notes;
  st.listing = { ...st.listing, notes };
  try { await saveListing({ id: st.id, notes: notes || null }); toast(t("detail_notes_saved")); }
  catch (e) { toast(errorText(e)); if (st) st.listing = { ...st.listing, notes: before }; }
}
