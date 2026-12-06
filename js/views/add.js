// Screen "add" (step 3): one field for the link, a form below. Step 6: the same form edits an offer
// (route edit/<id>, prefilled by formValues(), saved by buildPatch(vals, { edit: true })). v1 has no parser, so everything is
// typed in; only a link, a title or an address is required (flat_listings_identity_check).
// The link is normalised first, so the same ad is never saved twice (unique index on url).
import { t } from "../i18n.js";
import { esc, toast, errorText, icon } from "../ui.js";
import { listListings, getListing, saveListing } from "../data/listings.js";
import { screenHead } from "../shared/screen.js";
import { go } from "../shared/router.js";
import { normalizeUrl, sourceOf, safeUrl } from "../shared/listing-fmt.js";

// [key, label key, kind]. kind: text | num | int | date. Order = order on screen.
const FIELDS = [
  ["title", "f_title", "text"], ["address", "f_address", "text"], ["photoUrl", "f_photo", "text"],
  ["price", "f_price", "num"], ["adminFee", "f_admin", "num"], ["storageFee", "f_storage", "num"], ["parkingFee", "f_parking", "num"],
  ["deposit", "f_deposit", "num"], ["commission", "f_commission", "num"],
  ["areaM2", "f_area", "num"], ["rooms", "f_rooms", "int"], ["floor", "f_floor", "int"], ["floorsTotal", "f_floors", "int"],
  ["availableFrom", "f_available", "date"]
];

const parseNum = (s) => {
  const v = String(s).replace(/\s/g, "").replace(",", ".");
  return v === "" ? null : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
};

// Pure: form values → { patch } or { error: i18n key } (tested in tests/list.html and tests/viewing.html).
// edit: true is for an existing offer: no status in the patch, and a field left empty is written as
// null, so a value can be removed. Without it, empty fields are simply left out (new offer).
export function buildPatch(vals, { edit = false } = {}) {
  const patch = edit ? {} : { status: "saved" };
  const blank = (key) => { if (edit) patch[key] = null; };
  const url = normalizeUrl(vals.url);
  if (url) {
    if (!safeUrl(url)) return { error: "add_err_url" };
    patch.url = url;
    patch.source = sourceOf(url);
  } else blank("url");
  for (const [key, , kind] of FIELDS) {
    const raw = String(vals[key] ?? "").trim();
    if (kind === "text" || kind === "date") { if (raw) patch[key] = raw; else blank(key); continue; }
    const n = parseNum(raw);
    if (Number.isNaN(n)) return { error: "add_err_num", field: key };
    if (n !== null) patch[key] = n; else blank(key);
  }
  if (patch.photoUrl && !safeUrl(patch.photoUrl)) return { error: "add_err_photo", field: "photoUrl" };
  if (!patch.url && !patch.title && !patch.address) return { error: "add_err_identity" };
  for (const k of ["price", "adminFee", "storageFee", "parkingFee", "deposit", "commission"]) if (patch[k] != null && patch[k] < 0) return { error: "add_err_num", field: k };
  if (patch.areaM2 != null && (patch.areaM2 <= 0 || patch.areaM2 >= 1000)) return { error: "add_err_num", field: "areaM2" };
  if (patch.rooms != null && (!Number.isInteger(patch.rooms) || patch.rooms < 1 || patch.rooms > 20)) return { error: "add_err_num", field: "rooms" };
  if (patch.floor != null && (!Number.isInteger(patch.floor) || patch.floor < -1 || patch.floor > 99)) return { error: "add_err_num", field: "floor" };
  if (patch.floorsTotal != null && (!Number.isInteger(patch.floorsTotal) || patch.floorsTotal < 0 || patch.floorsTotal > 99)) return { error: "add_err_num", field: "floorsTotal" };
  if (patch.floor != null && patch.floorsTotal != null && patch.floor > patch.floorsTotal) return { error: "add_err_floor", field: "floor" };
  const notes = String(vals.notes ?? "").trim();
  if (notes) patch.notes = notes.slice(0, 5000); else blank("notes");
  return { patch };
}

// Pure: a saved offer → the strings the form shows (the inverse of buildPatch). Numbers use a comma.
export function formValues(l) {
  const vals = { url: l.url || "", notes: l.notes || "" };
  for (const [key, , kind] of FIELDS) {
    const v = l[key];
    vals[key] = v === null || v === undefined ? "" : kind === "num" || kind === "int" ? String(v).replace(".", ",") : String(v);
  }
  return vals;
}

function field([key, label, kind]) {
  const type = kind === "date" ? "date" : "text";
  const mode = kind === "num" ? ' inputmode="decimal"' : kind === "int" ? ' inputmode="numeric"' : "";
  return '<div class="fgroup"><label class="lbl" for="f-' + key + '">' + esc(t(label)) + "</label>" +
    '<input class="fld" id="f-' + key + '" name="' + key + '" type="' + type + '"' + mode + ' autocomplete="off"></div>';
}

// #add: the form for a new offer (a tab).
export default {
  mount(root) { draw(root, null, null); }
};

// #edit/<id>: the same form for an existing offer. Its own route (not a tab), so opening it does not
// change the remembered tab that the back buttons of the detail screen return to.
export const edit = {
  tab: false,
  mount(root, params) {
    const editId = params && params[0];
    if (!editId) { go("list"); return; }
    root.innerHTML = '<div class="dt-load" aria-busy="true">' + esc(t("working")) + "</div>";
    getListing(editId).then((l) => {
      if (!root.querySelector(".dt-load")) return; // the user already left
      if (!l) { root.innerHTML = '<section class="empty"><p>' + esc(t("detail_not_found")) + '</p><a class="btn" href="#list">' + esc(t("back")) + "</a></section>"; return; }
      draw(root, editId, l);
    }).catch((e) => {
      if (!root.querySelector(".dt-load")) return;
      root.innerHTML = '<section class="empty"><p>' + esc(errorText(e)) + '</p><button type="button" class="btn" data-retry>' + esc(t("retry")) + "</button></section>";
      root.querySelector("[data-retry]").addEventListener("click", () => edit.mount(root, params));
    });
  }
};

function draw(root, editId, listing) {
  const edit = !!editId;
  const back = edit ? '<button type="button" class="round" data-back aria-label="' + esc(t("back")) + '">' + icon("back") + "</button>" : "";
  root.innerHTML = '<div class="add-screen">' + screenHead({ title: t(edit ? "edit_title" : "tab_add"), sub: edit ? "" : t("add_lead"), action: back }) +
    '<form class="add-form" novalidate>' +
    '<div class="fgroup"><label class="lbl" for="f-url">' + esc(t("f_url")) + "</label>" +
    '<input class="fld" id="f-url" name="url" type="url" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://"></div>' +
    '<p class="hint" id="src"></p>' +
    '<div class="fgrid">' + FIELDS.map(field).join("") + "</div>" +
    '<div class="fgroup"><label class="lbl" for="f-notes">' + esc(t("f_notes")) + "</label>" +
    '<textarea class="fld area" id="f-notes" name="notes" rows="3" maxlength="5000"></textarea></div>' +
    '<p class="msg" role="alert" hidden></p>' +
    '<button class="btn wide" type="submit">' + esc(t(edit ? "edit_save" : "add_save")) + "</button></form></div>";
  const form = root.querySelector("form");
  const msg = form.querySelector(".msg");
  const src = form.querySelector("#src");
  if (edit) {
    for (const [k, v] of Object.entries(formValues(listing))) if (form.elements[k]) form.elements[k].value = v;
    root.querySelector("[data-back]").addEventListener("click", () => go("detail", editId));
  }
  const showSource = () => {
    const u = normalizeUrl(form.elements.url.value);
    src.textContent = u && safeUrl(u) ? t("add_source", { source: t("source_" + sourceOf(u)) }) : "";
  };
  showSource();
  const fail = (text, field) => {
    msg.textContent = text; msg.hidden = false;
    const el = field && form.querySelector("#f-" + field);
    if (el) el.focus();
    msg.scrollIntoView({ block: "nearest" });
  };

  form.querySelector("#f-url").addEventListener("input", showSource);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.hidden = true;
    const vals = Object.fromEntries(new FormData(form).entries());
    const r = buildPatch(vals, { edit });
    if (r.error) { fail(t(r.error, r.field ? { field: t(FIELDS.find((f) => f[0] === r.field)[1]) } : undefined), r.field || (r.error === "add_err_url" ? "url" : "title")); return; }
    const btn = form.querySelector(".btn");
    btn.disabled = true;
    try {
      if (r.patch.url) {
        const dup = (await listListings()).find((l) => l.url === r.patch.url && l.id !== editId);
        if (dup) { btn.disabled = false; fail(t("add_err_dup"), "url"); return; }
      }
      await saveListing(edit ? { id: editId, ...r.patch } : r.patch);
      toast(t(edit ? "edit_saved" : "add_saved"));
      if (edit) go("detail", editId); else go("list");
    } catch (err) {
      console.warn(err);
      btn.disabled = false;
      fail(/23505|duplicate/i.test(String(err && (err.code || err.message))) ? t("add_err_dup") : errorText(err));
    }
  });
}
