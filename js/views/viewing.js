// Screen "viewing" (#viewing/<id>, no tab bar): a full-screen checklist for use during a viewing.
// Big OK / Nie / ? per criterion, the open gaps on top ("Do zapytania"), the fixed questions of
// Settings (a copy per flat, so the answers belong to the flat), own questions and notes, and
// "Zakończ oglądanie" (→ Obejrzane).
//
// Every change is applied on the screen first and written through the offline queue
// (js/data/sync.js): without a network it waits and goes out when the connection is back. The last
// loaded state is kept as a snapshot, so the screen also opens offline.
// Criteria rules stay in js/criteria.js, questions in js/data/questions.js.
import { t } from "../i18n.js";
import { esc, icon, toast, errorText, store } from "../ui.js";
import { go } from "../shared/router.js";
import { getListing, subscribe } from "../data/listings.js";
import { listQuestions, listFixedQuestions, syncFromCriteria, subscribeQuestions } from "../data/questions.js";
import { write, flush, queued, onQueueChange, hasPendingFor, storage } from "../data/sync.js";
import { CRITERIA, SECTIONS, effectiveCriteria, criteriaSummary, counterText, autoPatch, setCriterion, setNote, setValue } from "../criteria.js";
import { critMeta } from "./detail.js";
import { finishStatus, groupQuestions, missingFixedCopies, settledAutoQuestions, saveSnapshot, loadSnapshot, newId } from "../shared/viewing-core.js";

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';

let st = null; // { id, root, token, listing, questions, cached, closed, busy, unsubs, timer }

export default {
  tab: false,

  mount(root, params) {
    st = { id: params[0], root, token: {}, listing: null, questions: [], cached: false, closed: null, busy: 0, unsubs: [], timer: 0 };
    root.innerHTML = '<div class="dt-load" aria-busy="true">' + esc(t("working")) + "</div>";
    root.onclick = onClick;
    root.onchange = onChange;
    root.onsubmit = onSubmit;
    root.addEventListener("toggle", onToggle, true);
    const token = st.token;
    st.unsubs.push(onQueueChange(paintSync));
    st.unsubs.push(subscribe(() => refreshSoon(token), ["flat_listings"]));
    st.unsubs.push(subscribeQuestions(() => refreshSoon(token)));
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    load(token);
  },

  unmount(root) {
    if (st) { st.unsubs.forEach((u) => u()); clearTimeout(st.timer); st.token = null; }
    window.removeEventListener("online", onNet);
    window.removeEventListener("offline", onNet);
    root.removeEventListener("toggle", onToggle, true);
    root.onclick = null;
    root.onchange = null;
    root.onsubmit = null;
    st = null;
  }
};

// ---- loading ------------------------------------------------------------------------------

const live = (token) => st && st.token === token;

async function load(token) {
  // What an earlier session left in the queue goes out first, so the read below is not stale.
  try { if (queued()) await flush(); } catch (e) { /* still offline */ }
  if (!live(token)) return;
  let l = null, qs = [], cached = false;
  try {
    l = await getListing(st.id);
    if (l) qs = await listQuestions(st.id);
  } catch (e) {
    const snap = loadSnapshot(storage, st.id);
    if (!snap) return fail(token, e);
    ({ listing: l, questions: qs } = snap);
    cached = true;
  }
  if (!live(token)) return;
  if (!l) { st.root.innerHTML = bar(null) + '<section class="empty"><p>' + esc(t("detail_not_found")) + "</p></section>"; return; }
  st.listing = l;
  st.questions = qs;
  st.cached = cached;
  if (!cached) await prepare(token);
  if (!live(token)) return;
  // Sections that still have gaps start open; finished ones start folded.
  const eff = effectiveCriteria(st.listing);
  st.closed = new Set(SECTIONS.filter((s) => CRITERIA.filter((c) => c.section === s).every((c) => eff[c.key] && eff[c.key].v !== "?")));
  snapshot();
  render();
}

// Online only: automatic verdicts, auto questions for the gaps, one copy of each fixed question.
async function prepare(token) {
  try {
    const p = autoPatch(st.listing);
    if (p) { st.listing = { ...st.listing, criteria: p.criteria }; await write({ kind: "listing", patch: { id: st.id, criteria: p.criteria } }); }
    await syncFromCriteria(st.listing);
    const fixed = await listFixedQuestions();
    for (const tpl of missingFixedCopies(fixed, st.questions)) {
      const q = { id: newId(), listingId: st.id, text: tpl.text, origin: "fixed", answer: null, criterionKey: null, done: false, position: tpl.position };
      await write({ kind: "question", insert: true, patch: { id: q.id, listingId: q.listingId, text: q.text, origin: "fixed", position: q.position } });
    }
    if (live(token)) st.questions = await listQuestions(st.id);
  } catch (e) { console.warn("viewing: preparing failed", e); }
}

function fail(token, e) {
  if (!live(token)) return;
  st.root.innerHTML = bar(null) + '<p class="msg">' + esc(errorText(e)) + '</p><button type="button" class="btn wide" data-action="retry">' + esc(t("retry")) + "</button>";
}

// Realtime: re-read only when nothing is being written or typed, and redraw only on a real change.
function refreshSoon(token) {
  if (!live(token)) return;
  clearTimeout(st.timer);
  st.timer = setTimeout(async () => {
    if (!live(token) || st.busy || queued() || hasPendingFor(st.id)) return;
    const a = document.activeElement;
    if (a && st.root.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    try {
      const l = await getListing(st.id);
      if (!l || !live(token) || st.busy) return;
      const qs = await listQuestions(st.id);
      if (!live(token) || st.busy) return;
      if (sig(l, qs) === sig(st.listing, st.questions)) return;
      st.listing = l; st.questions = qs; st.cached = false;
      snapshot();
      render();
    } catch (e) { /* offline: keep what is on the screen */ }
  }, 300);
}

// What the screen shows, without the timestamps a locally made row lacks: equal means no redraw.
const sig = (l, qs) => JSON.stringify([l.criteria, l.notes, l.status, qs.map((q) => [q.id, q.text, q.answer || null, q.done, q.origin]).sort()]);

function snapshot() {
  const { raw, ...listing } = st.listing; // the parser output is big and not needed here
  saveSnapshot(storage, st.id, { listing, questions: st.questions });
}

// Back online: send what waits, and replace the snapshot on the screen with the real state.
function onNet() {
  if (!st) return;
  paintSync();
  if (navigator.onLine === false) return;
  const token = st.token;
  flush().then(() => { if (live(token) && st.cached) load(token); });
}

// ---- drawing ------------------------------------------------------------------------------

function bar(l) {
  return '<div class="vw-top"><button type="button" class="round" data-action="back" aria-label="' + esc(t("back")) + '">' + icon("back") + "</button>" +
    '<div class="vw-who">' + (l ? '<strong>' + esc(l.address || l.title || t("detail_untitled")) + "</strong>" + (l.address && l.title ? "<span>" + esc(l.title) + "</span>" : "") : "") + "</div>" +
    '<span class="vw-sync" role="status" hidden></span></div>';
}

function syncText() {
  const n = queued();
  const off = navigator.onLine === false;
  if (n) return off ? t("vw_sync_offline_n", { n }) : t("vw_sync_saving", { n });
  return off ? t("vw_sync_offline") : "";
}

function paintSync() {
  const el = st && st.root.querySelector(".vw-sync");
  if (!el) return;
  const txt = syncText();
  el.hidden = !txt;
  el.textContent = txt;
  el.classList.toggle("warn", navigator.onLine === false);
}

function qRow(q, own) {
  return '<li class="vw-q" data-qid="' + esc(q.id) + '" data-done="' + q.done + '">' +
    '<button type="button" class="vw-tick" data-action="tick" aria-pressed="' + q.done + '" aria-label="' + esc(t("vw_tick")) + '">' + CHECK + "</button>" +
    '<div class="vw-qmain"><div class="vw-qt">' + esc(q.text) + "</div>" +
    '<textarea class="fld vw-ans" data-field="answer" rows="1" maxlength="2000" placeholder="' + esc(t("vw_answer_ph")) + '" aria-label="' + esc(t("vw_answer_ph")) + '">' + esc(q.answer || "") + "</textarea></div></li>";
}

function critRow(c, e) {
  const v = e && e.v;
  const seg = ["ok", "no", "?"].map((x) =>
    '<button type="button" data-action="set" data-key="' + c.key + '" data-v="' + x + '" aria-pressed="' + (v === x) + '" class="' + (x === "ok" ? "ok" : x === "no" ? "no" : "q") + '">' +
    esc(t("crit_v_" + (x === "?" ? "q" : x))) + "</button>").join("");
  const note = e && e.note ? e.note : "";
  const m = critMeta(c, e);
  return '<li class="vw-crit" data-key="' + c.key + '"><div class="vw-cname">' + esc(t("crit_" + c.key)) +
    (c.weight === "plus" ? ' <span class="dt-tag">' + esc(t("crit_plus")) + "</span>" : "") +
    (m ? '<small>' + esc(m) + "</small>" : "") + "</div>" +
    '<div class="vw-seg" role="group" aria-label="' + esc(t("crit_" + c.key)) + '">' + seg + "</div>" +
    '<div class="vw-cedit">' +
    (c.type === "meters" ? '<label class="dt-val"><input class="fld" inputmode="decimal" data-field="value" value="' + esc(e && e.value != null ? e.value : "") + '" placeholder="' + esc(t("crit_meters_ph")) + '"><span>' + esc(t("crit_meters_unit")) + "</span></label>" : "") +
    '<input class="fld" data-field="note" maxlength="300" value="' + esc(note) + '" placeholder="' + esc(t("crit_note_ph")) + '" aria-label="' + esc(t("crit_note")) + '"></div></li>';
}

function sections(l) {
  const eff = effectiveCriteria(l);
  return SECTIONS.map((s) => {
    const items = CRITERIA.filter((c) => c.section === s);
    const ok = items.filter((c) => eff[c.key] && eff[c.key].v === "ok").length;
    return '<details class="vw-sec" data-sec="' + s + '"' + (st.closed.has(s) ? "" : " open") + "><summary><span>" + esc(t("sec_" + s)) +
      '</span><small>' + ok + "/" + items.length + "</small></summary>" +
      '<ul class="vw-list">' + items.map((c) => critRow(c, eff[c.key])).join("") + "</ul></details>";
  }).join("");
}

function render() {
  const l = st.listing;
  const g = groupQuestions(st.questions);
  const open = g.auto.filter((q) => !q.done);
  const y = window.scrollY;
  const html =
    bar(l) +
    '<div class="vw-body">' +
    '<div class="dt-counter" aria-live="polite">' + esc(counterText(criteriaSummary(l))) + "</div>" +
    (st.cached ? '<p class="hint vw-cached">' + esc(t("vw_cached")) + "</p>" : "") +
    '<section class="dt-sec"><h2 class="dt-h">' + esc(t("vw_to_ask")) + (open.length ? ' <span class="dt-count">' + open.length + "</span>" : "") + "</h2>" +
    (g.auto.length ? '<ul class="vw-qs">' + g.auto.map((q) => qRow(q)).join("") + "</ul>" : '<p class="dt-muted">' + esc(t("vw_to_ask_empty")) + "</p>") + "</section>" +
    '<section class="dt-sec"><h2 class="dt-h">' + esc(t("vw_criteria")) + "</h2>" + sections(l) + "</section>" +
    '<section class="dt-sec"><h2 class="dt-h">' + esc(t("vw_fixed")) + "</h2>" +
    (g.fixed.length ? '<ul class="vw-qs">' + g.fixed.map((q) => qRow(q)).join("") + "</ul>" : '<p class="dt-muted">' + esc(t("vw_fixed_empty")) + "</p>") + "</section>" +
    '<section class="dt-sec"><h2 class="dt-h">' + esc(t("vw_own")) + "</h2>" +
    (g.own.length ? '<ul class="vw-qs">' + g.own.map((q) => qRow(q)).join("") + "</ul>" : "") +
    '<form class="vw-add" data-form="own"><input class="fld" name="text" maxlength="500" autocomplete="off" placeholder="' + esc(t("vw_own_ph")) + '" aria-label="' + esc(t("vw_own_ph")) + '">' +
    '<button type="submit" class="btn">' + esc(t("vw_add")) + "</button></form></section>" +
    '<section class="dt-sec"><h2 class="dt-h">' + esc(t("vw_notes")) + '</h2><textarea class="fld area" data-field="listing-notes" rows="4" maxlength="5000" aria-label="' + esc(t("vw_notes")) + '">' + esc(l.notes) + "</textarea></section>" +
    "</div>" +
    '<div class="dt-bar"><div class="dt-bar-in"><button type="button" class="btn" data-action="finish">' + esc(t("vw_finish")) + "</button></div></div>";
  st.root.innerHTML = html;
  paintSync();
  window.scrollTo(0, y);
}

// ---- writing ------------------------------------------------------------------------------

// Applies nothing itself: callers change st first. A write that fails for another reason than the
// network is shown and the screen is read again, so it never shows something that is not saved.
async function persist(job) {
  st.busy++;
  const token = st.token;
  try { await write(job); }
  catch (e) { toast(errorText(e)); if (live(token)) load(token); }
  finally { if (st) st.busy--; }
}

function patchQuestion(id, patch) {
  st.questions = st.questions.map((q) => (q.id === id ? { ...q, ...patch } : q));
  snapshot();
  return persist({ kind: "question", patch: { id, ...patch } });
}

function saveCriteria(criteria) {
  st.listing = { ...st.listing, criteria };
  // Gaps that now have an answer tick themselves off.
  for (const q of settledAutoQuestions(st.questions, st.listing)) patchQuestion(q.id, { done: true });
  snapshot();
  render();
  return persist({ kind: "listing", patch: { id: st.id, criteria } });
}

function onClick(e) {
  const b = e.target.closest("[data-action]");
  if (!b || !st) return;
  const a = b.dataset.action;
  if (a === "back") go(store("tab") || "viewings");
  else if (a === "retry") { st.root.innerHTML = '<div class="dt-load">' + esc(t("working")) + "</div>"; load(st.token); }
  else if (a === "set") {
    const key = b.dataset.key, v = b.dataset.v;
    const cur = effectiveCriteria(st.listing)[key];
    const undo = cur && !cur.auto && cur.v === v; // tapping the pressed button takes the choice back
    saveCriteria(setCriterion(st.listing.criteria, key, undo ? null : v));
  } else if (a === "tick") {
    const q = st.questions.find((x) => x.id === b.closest("[data-qid]").dataset.qid);
    if (q) { patchQuestion(q.id, { done: !q.done }); render(); }
  } else if (a === "finish") finish();
}

// Text fields save when they lose focus; no redraw, so a tap on a button right after typing is not lost.
function onChange(e) {
  const f = e.target.closest("[data-field]");
  if (!f || !st) return;
  const kind = f.dataset.field;
  if (kind === "listing-notes") {
    const notes = f.value.trim().slice(0, 5000);
    if (notes === st.listing.notes) return;
    st.listing = { ...st.listing, notes };
    snapshot();
    persist({ kind: "listing", patch: { id: st.id, notes: notes || null } });
  } else if (kind === "answer") {
    const id = f.closest("[data-qid]").dataset.qid;
    const answer = f.value.trim();
    patchQuestion(id, { answer: answer || null, ...(answer ? { done: true } : {}) });
    if (answer) { // an answer means it was asked: tick without a redraw
      const row = f.closest(".vw-q");
      row.dataset.done = "true";
      row.querySelector(".vw-tick").setAttribute("aria-pressed", "true");
    }
  } else {
    const key = f.closest("[data-key]").dataset.key;
    const criteria = kind === "note" ? setNote(st.listing.criteria, key, f.value) : setValue(st.listing.criteria, key, String(f.value).replace(",", "."));
    st.listing = { ...st.listing, criteria };
    snapshot();
    persist({ kind: "listing", patch: { id: st.id, criteria } });
  }
}

// An own question: added on the screen at once, with an id made here so it can be saved later.
function onSubmit(e) {
  const form = e.target.closest("[data-form=own]");
  if (!form || !st) return;
  e.preventDefault();
  const text = form.elements.text.value.trim().slice(0, 500);
  if (!text) return;
  const position = st.questions.reduce((m, q) => Math.max(m, q.position || 0), 0) + 1;
  const q = { id: newId(), listingId: st.id, text, origin: "own", answer: null, criterionKey: null, done: false, position };
  st.questions = [...st.questions, q];
  snapshot();
  render();
  persist({ kind: "question", insert: true, patch: { id: q.id, listingId: st.id, text, origin: "own", position } });
}

function onToggle(e) {
  const d = e.target;
  if (!st || !st.closed || !d.dataset || !d.dataset.sec) return;
  if (d.open) st.closed.delete(d.dataset.sec); else st.closed.add(d.dataset.sec);
}

async function finish() {
  const next = finishStatus(st.listing.status);
  if (!next) { toast(t("vw_already")); go("detail", st.id); return; }
  const prev = st.listing.status;
  st.listing = { ...st.listing, status: next };
  snapshot();
  const id = st.id;
  const how = await write({ kind: "listing", patch: { id, status: next } }).catch((e) => { toast(errorText(e)); return null; });
  if (!how) { if (st) st.listing = { ...st.listing, status: prev }; return; }
  toast(t(how === "queued" ? "vw_finished_queued" : "vw_finished"));
  go("detail", id);
}
