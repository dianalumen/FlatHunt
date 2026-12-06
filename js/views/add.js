// Screen "add" (step 3): one field for the link, a form below. v1 has no parser, so everything is
// typed in; only a link, a title or an address is required (flat_listings_identity_check).
// The link is normalised first, so the same ad is never saved twice (unique index on url).
import { t } from "../i18n.js";
import { esc, toast, errorText } from "../ui.js";
import { listListings, saveListing } from "../data/listings.js";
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

// Pure: form values → { patch } or { error: i18n key } (tested in tests/list.html).
export function buildPatch(vals) {
  const patch = { status: "saved" };
  const url = normalizeUrl(vals.url);
  if (url) {
    if (!safeUrl(url)) return { error: "add_err_url" };
    patch.url = url;
    patch.source = sourceOf(url);
  }
  for (const [key, , kind] of FIELDS) {
    const raw = String(vals[key] ?? "").trim();
    if (kind === "text" || kind === "date") { if (raw) patch[key] = raw; continue; }
    const n = parseNum(raw);
    if (Number.isNaN(n)) return { error: "add_err_num", field: key };
    if (n !== null) patch[key] = n;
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
  if (notes) patch.notes = notes.slice(0, 5000);
  return { patch };
}

function field([key, label, kind]) {
  const type = kind === "date" ? "date" : "text";
  const mode = kind === "num" ? ' inputmode="decimal"' : kind === "int" ? ' inputmode="numeric"' : "";
  return '<div class="fgroup"><label class="lbl" for="f-' + key + '">' + esc(t(label)) + "</label>" +
    '<input class="fld" id="f-' + key + '" name="' + key + '" type="' + type + '"' + mode + ' autocomplete="off"></div>';
}

export default {
  mount(root) {
    root.innerHTML = '<div class="add-screen">' + screenHead({ title: t("tab_add"), sub: t("add_lead") }) +
      '<form class="add-form" novalidate>' +
      '<div class="fgroup"><label class="lbl" for="f-url">' + esc(t("f_url")) + "</label>" +
      '<input class="fld" id="f-url" name="url" type="url" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://"></div>' +
      '<p class="hint" id="src"></p>' +
      '<div class="fgrid">' + FIELDS.map(field).join("") + "</div>" +
      '<div class="fgroup"><label class="lbl" for="f-notes">' + esc(t("f_notes")) + "</label>" +
      '<textarea class="fld area" id="f-notes" name="notes" rows="3" maxlength="5000"></textarea></div>' +
      '<p class="msg" role="alert" hidden></p>' +
      '<button class="btn wide" type="submit">' + esc(t("add_save")) + "</button></form></div>";
    const form = root.querySelector("form");
    const msg = form.querySelector(".msg");
    const src = form.querySelector("#src");
    const fail = (text, field) => {
      msg.textContent = text; msg.hidden = false;
      const el = field && form.querySelector("#f-" + field);
      if (el) el.focus();
      msg.scrollIntoView({ block: "nearest" });
    };

    form.querySelector("#f-url").addEventListener("input", (e) => {
      const u = normalizeUrl(e.target.value);
      src.textContent = u && safeUrl(u) ? t("add_source", { source: t("source_" + sourceOf(u)) }) : "";
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      msg.hidden = true;
      const vals = Object.fromEntries(new FormData(form).entries());
      const r = buildPatch(vals);
      if (r.error) { fail(t(r.error, r.field ? { field: t(FIELDS.find((f) => f[0] === r.field)[1]) } : undefined), r.field || (r.error === "add_err_url" ? "url" : "title")); return; }
      const btn = form.querySelector(".btn");
      btn.disabled = true;
      try {
        if (r.patch.url) {
          const dup = (await listListings()).find((l) => l.url === r.patch.url);
          if (dup) { btn.disabled = false; fail(t("add_err_dup"), "url"); return; }
        }
        await saveListing(r.patch);
        toast(t("add_saved"));
        go("list");
      } catch (err) {
        console.warn(err);
        btn.disabled = false;
        fail(/23505|duplicate/i.test(String(err && (err.code || err.message))) ? t("add_err_dup") : errorText(err));
      }
    });
  }
};
