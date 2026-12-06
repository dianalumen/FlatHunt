// Screen "settings" (step 6): fixed places (where the distances are measured from), fixed viewing
// questions, the account and sign-out. Texts in i18n/pl.js (st_*), data in js/data/places.js and
// js/data/questions.js. Everything is saved on the spot; there is no "save all" button.
import { t } from "../i18n.js";
import { esc, toast, errorText, icon } from "../ui.js";
import { state } from "../state.js";
import { screenHead } from "../shared/screen.js";
import { listPlaces } from "../data/listings.js";
import { addPlace, savePlace, deletePlace } from "../data/places.js";
import { listFixedQuestions, addFixedQuestion, saveFixedQuestion, deleteQuestion } from "../data/questions.js";
import { geocode, hasCoords } from "../shared/geo.js";
import { parseCoords } from "../shared/viewing-core.js";

let st = null; // { root, token, places, questions, loaded }

export default {
  mount(root) {
    st = { root, token: {}, places: [], questions: [], loaded: false, busy: new Set() };
    root.onclick = onClick;
    root.onchange = onChange;
    root.onsubmit = onSubmit;
    draw();
    load(st.token);
  },

  unmount(root) {
    if (st) st.token = null;
    root.onclick = null;
    root.onchange = null;
    root.onsubmit = null;
    st = null;
  }
};

async function load(token) {
  try {
    const [places, questions] = await Promise.all([listPlaces(), listFixedQuestions()]);
    if (!st || st.token !== token) return;
    st.places = places;
    st.questions = questions;
    st.loaded = true;
    st.error = "";
  } catch (e) {
    if (!st || st.token !== token) return;
    st.error = errorText(e);
  }
  draw();
}

// ---- drawing ------------------------------------------------------------------------------

function placeRow(p) {
  const where = hasCoords(p) ? t("st_coords", { lat: p.lat.toFixed(5), lng: p.lng.toFixed(5) }) : t("st_no_coords");
  return '<li class="st-card" data-pid="' + esc(p.id) + '">' +
    '<input class="fld" data-field="place-name" maxlength="60" value="' + esc(p.name) + '" aria-label="' + esc(t("st_place_name")) + '">' +
    '<div class="st-where ' + (hasCoords(p) ? "ok" : "warn") + '">' + esc(where) + "</div>" +
    '<form class="st-find" data-form="place-find"><input class="fld" name="q" autocomplete="off" value="' + (hasCoords(p) ? "" : esc(p.name)) + '" placeholder="' + esc(t("st_place_ph")) + '" aria-label="' + esc(t("st_place_where")) + '">' +
    '<button type="submit" class="btn"' + (st.busy.has(p.id) ? " disabled" : "") + ">" + esc(t("st_find")) + "</button></form>" +
    '<div class="st-acts">' +
    (hasCoords(p) ? '<button type="button" class="chip" data-action="place-clear">' + esc(t("st_clear")) + "</button>" : "") +
    '<button type="button" class="chip" data-action="place-delete">' + esc(t("st_delete")) + "</button></div></li>";
}

function qRow(q) {
  return '<li class="st-q" data-qid="' + esc(q.id) + '"><input class="fld" data-field="fixed-text" maxlength="500" value="' + esc(q.text) + '" aria-label="' + esc(t("st_question")) + '">' +
    '<button type="button" class="round" data-action="q-delete" aria-label="' + esc(t("st_delete")) + '">' + icon("trash") + "</button></li>";
}

function draw() {
  const user = state.user && state.user.email;
  const body = !st.loaded
    ? '<p class="sub pad">' + esc(st.error || t("working")) + "</p>" + (st.error ? '<button type="button" class="btn" data-action="reload">' + esc(t("retry")) + "</button>" : "")
    : '<section class="st-sec"><h2 class="dt-h">' + esc(t("st_places")) + '</h2><p class="sub">' + esc(t("st_places_lead")) + "</p>" +
      '<ul class="st-list">' + st.places.map(placeRow).join("") + "</ul>" +
      '<form class="st-add" data-form="place-add"><input class="fld" name="name" maxlength="60" autocomplete="off" placeholder="' + esc(t("st_place_add_ph")) + '" aria-label="' + esc(t("st_place_add_ph")) + '">' +
      '<button type="submit" class="btn">' + esc(t("st_add")) + "</button></form></section>" +
      '<section class="st-sec"><h2 class="dt-h">' + esc(t("st_questions")) + '</h2><p class="sub">' + esc(t("st_questions_lead")) + "</p>" +
      '<ul class="st-list">' + st.questions.map(qRow).join("") + "</ul>" +
      '<form class="st-add" data-form="q-add"><input class="fld" name="text" maxlength="500" autocomplete="off" placeholder="' + esc(t("st_q_add_ph")) + '" aria-label="' + esc(t("st_q_add_ph")) + '">' +
      '<button type="submit" class="btn">' + esc(t("st_add")) + "</button></form></section>";
  st.root.innerHTML = '<div class="settings-screen">' + screenHead({ title: t("tab_settings") }) + body +
    '<section class="st-sec"><h2 class="dt-h">' + esc(t("st_account")) + "</h2>" +
    '<p class="sub">' + esc(state.demo ? t("st_demo") : user ? t("st_signed_as", { email: user }) : "") + "</p>" +
    '<button type="button" class="btn wide" data-act="signout">' + icon("signOut") + esc(t("st_signout")) + "</button></section></div>";
}

// ---- actions ------------------------------------------------------------------------------

const fail = (e) => toast(/23505|duplicate/i.test(String((e && (e.code || e.message)) || e)) ? t("st_dup") : errorText(e));

function replace(list, item) { return list.map((x) => (x.id === item.id ? item : x)); }

async function onClick(e) {
  const b = e.target.closest("[data-action]");
  if (!b || !st) return;
  const token = st.token;
  const a = b.dataset.action;
  const pid = b.closest("[data-pid]") && b.closest("[data-pid]").dataset.pid;
  try {
    if (a === "reload") { st.error = ""; draw(); load(token); }
    else if (a === "place-clear") {
      const p = await savePlace(pid, { lat: null, lng: null });
      if (st && st.token === token) { st.places = replace(st.places, p); draw(); }
    } else if (a === "place-delete") {
      const p = st.places.find((x) => x.id === pid);
      if (!window.confirm(t("st_confirm_place", { name: p ? p.name : "" }))) return;
      await deletePlace(pid);
      if (st && st.token === token) { st.places = st.places.filter((x) => x.id !== pid); draw(); }
    } else if (a === "q-delete") {
      const id = b.closest("[data-qid]").dataset.qid;
      await deleteQuestion(id);
      if (st && st.token === token) { st.questions = st.questions.filter((x) => x.id !== id); draw(); }
    }
  } catch (err) { fail(err); }
}

// Names and question texts save when the field loses focus.
async function onChange(e) {
  const f = e.target.closest("[data-field]");
  if (!f || !st) return;
  const token = st.token;
  const value = f.value.trim();
  try {
    if (f.dataset.field === "place-name") {
      const id = f.closest("[data-pid]").dataset.pid;
      if (!value) { f.value = st.places.find((p) => p.id === id).name; return; }
      const p = await savePlace(id, { name: value });
      if (st && st.token === token) st.places = replace(st.places, p);
      toast(t("st_saved"));
    } else if (f.dataset.field === "fixed-text") {
      const id = f.closest("[data-qid]").dataset.qid;
      if (!value) { f.value = st.questions.find((q) => q.id === id).text; return; }
      const q = await saveFixedQuestion(id, value);
      if (st && st.token === token) st.questions = replace(st.questions, q);
      toast(t("st_saved"));
    }
  } catch (err) { fail(err); load(token); }
}

async function onSubmit(e) {
  const form = e.target.closest("[data-form]");
  if (!form || !st) return;
  e.preventDefault();
  const token = st.token;
  const kind = form.dataset.form;
  try {
    if (kind === "place-add") {
      const name = form.elements.name.value.trim();
      if (!name) return;
      const p = await addPlace(name);
      if (st && st.token === token) { st.places = [...st.places, p]; draw(); }
    } else if (kind === "q-add") {
      const text = form.elements.text.value.trim();
      if (!text) return;
      const q = await addFixedQuestion(text);
      if (st && st.token === token) { st.questions = [...st.questions, q]; draw(); }
    } else if (kind === "place-find") {
      const id = form.closest("[data-pid]").dataset.pid;
      const text = form.elements.q.value.trim();
      if (!text) return;
      // "52.4064, 16.9252" goes in as it is; anything else is an address for Nominatim (D-07: only on this button).
      let at = parseCoords(text);
      if (!at) {
        st.busy.add(id);
        form.querySelector(".btn").disabled = true;
        try { at = await geocode(text); } finally { if (st) st.busy.delete(id); }
        if (!at) { toast(t("st_notfound")); if (st) draw(); return; }
      }
      const p = await savePlace(id, { lat: Math.round(at.lat * 1e6) / 1e6, lng: Math.round(at.lng * 1e6) / 1e6 });
      if (st && st.token === token) { st.places = replace(st.places, p); draw(); toast(t("st_place_saved")); }
    }
  } catch (err) {
    if (st) { st.busy.clear(); draw(); }
    toast(kind === "place-find" ? t("st_geocode_err") : /23505|duplicate/i.test(String((err && (err.code || err.message)) || err)) ? t("st_dup") : errorText(err));
  }
}
