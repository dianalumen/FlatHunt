// Changing a listing's status (step 3): the suggested next step, the tone of each status chip, a
// bottom sheet with every status, and the "Umówione" form (date, time, contact) that fills Prezentacje.
import { t } from "../i18n.js";
import { esc, toast, errorText } from "../ui.js";
import { STATUSES, setStatus } from "../data/listings.js";
import { addDays, warsawDay, warsawTime, warsawToIso } from "./when.js";

// D-03: the UI suggests the next step; the database allows any listed status.
export const NEXT_STATUS = { saved: "messaged", messaged: "scheduled", scheduled: "viewed", viewed: "offer_made", offer_made: "offer_closed" };
export const STATUS_TONE = {
  saved: "grey", messaged: "blue", scheduled: "yellow", viewed: "green",
  offer_made: "green", offer_closed: "grey", rejected: "red", inactive: "grey"
};

// Order shown in the sheet and in the filter: the funnel first, the two ways out last.
export const STATUS_ORDER = ["saved", "messaged", "scheduled", "viewed", "offer_made", "offer_closed", "rejected", "inactive"];

export const statusChip = (status, extra = "") =>
  '<span class="chip ' + STATUS_TONE[status] + '"' + extra + ">" + esc(t("status_" + status)) + "</span>";

// ---------------------------------------------------------------------------
// Bottom sheet
// ---------------------------------------------------------------------------
let open = null;

export function closeSheet() {
  if (!open) return;
  document.removeEventListener("keydown", open.onKey);
  open.el.remove();
  const back = open.back;
  open = null;
  if (back && document.contains(back)) back.focus();
}

// Opens a sheet with `html` inside; returns its root element. Escape or a tap outside closes it.
export function openSheet(title, html) {
  closeSheet();
  const el = document.createElement("div");
  el.className = "sheet-wrap";
  el.innerHTML = '<div class="sheet-bg" data-sheet="close"></div>' +
    '<section class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
    '<div class="sheet-grip" aria-hidden="true"></div><h2 class="sheet-ttl">' + esc(title) + "</h2>" + html + "</section>";
  const onKey = (e) => { if (e.key === "Escape") closeSheet(); };
  el.addEventListener("click", (e) => { if (e.target.closest('[data-sheet="close"]')) closeSheet(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(el);
  open = { el, onKey, back: document.activeElement };
  const first = el.querySelector("input, button:not([data-sheet])");
  if (first) first.focus();
  return el.querySelector(".sheet");
}

// ---------------------------------------------------------------------------
// Status change
// ---------------------------------------------------------------------------

// Asks for a new status. `done()` runs after the change was saved (the screen reloads there).
// "scheduled" opens the form first; every other status is saved at once.
export async function changeStatus(listing, status, done) {
  if (status === listing.status && status !== "scheduled") return;
  if (status === "scheduled") { scheduleSheet(listing, done); return; }
  try {
    await setStatus(listing.id, status);
    toast(t("status_changed", { status: t("status_" + status) }));
    if (done) done();
  } catch (e) { console.warn(e); toast(errorText(e)); }
}

// Sheet with every status; the suggested next step is marked.
export function statusSheet(listing, done) {
  const next = NEXT_STATUS[listing.status];
  const sheet = openSheet(t("status_pick"),
    '<div class="sheet-list">' + STATUS_ORDER.map((s) =>
      '<button type="button" class="sheet-opt' + (s === next ? " next" : "") + '" data-status="' + s + '"' +
      (s === listing.status ? ' aria-current="true"' : "") + ">" + statusChip(s) +
      (s === next ? '<small>' + esc(t("status_next_hint")) + "</small>" : "") + "</button>").join("") + "</div>");
  sheet.addEventListener("click", (e) => {
    const b = e.target.closest("[data-status]");
    if (!b || !STATUSES.includes(b.dataset.status)) return;
    closeSheet();
    changeStatus(listing, b.dataset.status, done);
  });
}

// "Umówione": date, time and contact. Saves viewing_at (Warsaw time) together with the status.
function scheduleSheet(listing, done) {
  const today = warsawDay(new Date());
  const had = listing.viewingAt;
  const sheet = openSheet(t("sched_title"),
    '<form class="sheet-form" novalidate>' +
    '<p class="sheet-lead">' + esc(listing.title || listing.address || "") + "</p>" +
    '<div class="row2"><div><label class="lbl" for="sc-day">' + esc(t("sched_date")) + "</label>" +
    '<input class="fld" id="sc-day" type="date" min="' + today + '" value="' + (had ? warsawDay(had) : addDays(today, 1)) + '" required></div>' +
    '<div><label class="lbl" for="sc-time">' + esc(t("sched_time")) + "</label>" +
    '<input class="fld" id="sc-time" type="time" value="' + (had ? warsawTime(had) : "17:00") + '" required></div></div>' +
    '<label class="lbl" for="sc-name">' + esc(t("sched_name")) + "</label>" +
    '<input class="fld" id="sc-name" type="text" maxlength="100" autocomplete="off" value="' + esc(listing.contactName || "") + '">' +
    '<label class="lbl" for="sc-phone">' + esc(t("sched_phone")) + "</label>" +
    '<input class="fld" id="sc-phone" type="tel" maxlength="40" autocomplete="off" value="' + esc(listing.contactPhone || "") + '">' +
    '<p class="msg" role="alert" hidden></p>' +
    '<button class="btn wide" type="submit">' + esc(t("sched_save")) + "</button>" +
    '<button class="link" type="button" data-sheet="close">' + esc(t("cancel")) + "</button></form>");
  const form = sheet.querySelector("form");
  const msg = sheet.querySelector(".msg");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const day = form.querySelector("#sc-day").value;
    const time = form.querySelector("#sc-time").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) { msg.textContent = t("sched_err"); msg.hidden = false; return; }
    const btn = form.querySelector(".btn");
    btn.disabled = true;
    try {
      await setStatus(listing.id, "scheduled", {
        viewingAt: warsawToIso(day, time),
        contactName: form.querySelector("#sc-name").value.trim() || null,
        contactPhone: form.querySelector("#sc-phone").value.trim() || null
      });
      closeSheet();
      toast(t("status_changed", { status: t("status_scheduled") }));
      if (done) done();
    } catch (err) { console.warn(err); btn.disabled = false; msg.textContent = errorText(err); msg.hidden = false; }
  });
}
