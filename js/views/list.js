// Screen "list" (step 3): search, status chips as filters, one big card per flat with the photo,
// total price (D-02), street and a one-click status change. Reloads from the database after every
// realtime event (never merges payload.new, see docs/TEST-1T.md).
import { criteriaSummary, counterText } from "../criteria.js"; // step 6: "11/18 OK · 2 ?" on the card
import { t, fmtDay } from "../i18n.js";
import { esc, icon, store, toast, errorText } from "../ui.js";
import { listListings, subscribe, totalPrice, HIDDEN_BY_DEFAULT } from "../data/listings.js";
import { screenHead } from "../shared/screen.js";
import { fmtPrice, streetOf, safeUrl, metaLine } from "../shared/listing-fmt.js";
import { STATUS_ORDER, NEXT_STATUS, STATUS_TONE, statusChip, statusSheet, changeStatus } from "../shared/status-flow.js";
import { warsawDay, warsawTime } from "../shared/when.js";

const ALL = "all"; // the default filter: everything except the hidden statuses

let all = [];          // last loaded listings
let painted = "";      // last cards HTML, to skip identical redraws
let filter = ALL;      // ALL or one status
let query = "";        // search text
let unsub = null;
let loaded = false;
let failed = false;
let timer = 0;

// Pure: which listings the list shows for a filter and a search text (tested in tests/list.html).
export function visibleListings(listings, filterValue, q) {
  const needle = String(q || "").trim().toLowerCase();
  return listings.filter((l) => {
    if (filterValue === ALL ? HIDDEN_BY_DEFAULT.includes(l.status) : l.status !== filterValue) return false;
    return !needle || [l.title, l.address, l.contactName].some((x) => String(x || "").toLowerCase().includes(needle));
  });
}

function photo(l) {
  const src = safeUrl(l.photoUrl);
  return '<span class="ph">' + icon("home") + "</span>" +
    (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : "");
}

function viewingLine(l) {
  if (l.status !== "scheduled" || !l.viewingAt) return "";
  return '<div class="card-when">' + esc(fmtDay(warsawDay(l.viewingAt)) + ", " + warsawTime(l.viewingAt)) + "</div>";
}

function card(l, i) {
  const href = "#detail/" + encodeURIComponent(l.id);
  const next = NEXT_STATUS[l.status];
  const street = streetOf(l.address) || l.title || "";
  return '<article class="card rise" style="--d:' + Math.min(i, 8) * 40 + 'ms" data-id="' + esc(l.id) + '">' +
    '<a class="card-photo" href="' + href + '" aria-label="' + esc(l.title || street) + '">' + photo(l) + "</a>" +
    '<div class="card-body"><a class="card-main" href="' + href + '">' +
    '<div class="card-price">' + esc(fmtPrice(totalPrice(l))) + "<small>" + esc(t("price_total")) + "</small></div>" +
    '<div class="card-street">' + esc(street) + "</div>" +
    (l.title && l.address ? '<div class="card-title">' + esc(l.title) + "</div>" : "") +
    '<div class="card-meta">' + esc(metaLine(l)) + "</div>" +
    '<div class="card-count">' + esc(counterText(criteriaSummary(l))) + "</div>" + viewingLine(l) + "</a>" +
    '<div class="card-actions">' +
    '<button type="button" class="chip ' + STATUS_TONE[l.status] + '" data-do="status" aria-haspopup="dialog">' + esc(t("status_" + l.status)) + " ▾</button>" +
    (next ? '<button type="button" class="chip next" data-do="next">' + esc(t("status_next", { status: t("status_" + next) })) + "</button>" : "") +
    "</div></div></article>";
}

function chips() {
  const count = (s) => all.filter((l) => l.status === s).length;
  const item = (value, label, n) =>
    '<button type="button" class="chip" data-filter="' + value + '" aria-pressed="' + (filter === value) + '">' + esc(label) +
    (n != null ? " <small>" + n + "</small>" : "") + "</button>";
  return '<div class="chips" role="group" aria-label="' + esc(t("list_filter")) + '">' +
    item(ALL, t("filter_all"), all.filter((l) => !HIDDEN_BY_DEFAULT.includes(l.status)).length) +
    STATUS_ORDER.filter((s) => count(s) > 0 || filter === s).map((s) => item(s, t("status_" + s), count(s))).join("") + "</div>";
}

function paintCards(root) {
  const box = root.querySelector("#cards");
  if (!box) return;
  const prev = painted;
  painted = "";
  if (!loaded) { box.innerHTML = '<p class="sub pad">' + esc(t("working")) + "</p>"; return; }
  if (failed && !all.length) {
    box.innerHTML = '<section class="empty"><p>' + esc(t("toast_not_saved")) + '</p><button class="btn" data-do="reload">' + esc(t("retry")) + "</button></section>";
    return;
  }
  const rows = visibleListings(all, filter, query);
  if (!rows.length) {
    box.innerHTML = '<section class="empty"><p>' + esc(all.length ? t("list_none") : t("empty_list")) + "</p></section>";
    return;
  }
  const html = rows.map(card).join("");
  // Realtime refetches redraw only when something visible changed; re-creating the cards made the
  // photos reload and blink on every event.
  painted = html;
  if (prev === html) return;
  box.innerHTML = html;
}

function paintChips(root) {
  const c = root.querySelector("#chips");
  if (c) c.innerHTML = chips();
  const sub = root.querySelector(".screen-head .sub");
  if (sub) sub.textContent = t("list_count", { n: all.length });
}

async function load(root) {
  try { all = await listListings(); failed = false; }
  catch (e) { console.warn(e); failed = true; if (loaded) toast(errorText(e)); }
  loaded = true;
  paintChips(root);
  paintCards(root);
}

export default {
  mount(root) {
    loaded = false; failed = false; all = []; query = ""; painted = "";
    const saved = store("list_filter");
    filter = saved && (saved === ALL || STATUS_ORDER.includes(saved)) ? saved : ALL;

    // Listeners go on an inner element: `root` (#view) is the same node on every mount.
    root.innerHTML = '<div class="list-screen">' + screenHead({ title: t("app_name"), sub: t("list_count", { n: 0 }) }) +
      '<input class="fld search" type="search" id="q" enterkeyhint="search" autocomplete="off" placeholder="' + esc(t("list_search")) + '" aria-label="' + esc(t("list_search")) + '">' +
      '<div id="chips"></div><div id="cards" class="cards"></div></div>';
    const el = root.firstElementChild;
    paintChips(root);
    paintCards(root);

    const reload = () => load(root);
    el.addEventListener("input", (e) => {
      if (e.target.id !== "q") return;
      query = e.target.value;
      paintCards(root);
    });
    el.addEventListener("click", (e) => {
      const f = e.target.closest("[data-filter]");
      if (f) { filter = f.dataset.filter; store("list_filter", filter); paintChips(root); paintCards(root); return; }
      const d = e.target.closest("[data-do]");
      if (!d) return;
      if (d.dataset.do === "reload") { reload(); return; }
      const id = d.closest("[data-id]") && d.closest("[data-id]").dataset.id;
      const l = all.find((x) => x.id === id);
      if (!l) return;
      if (d.dataset.do === "status") statusSheet(l, reload);
      if (d.dataset.do === "next") changeStatus(l, NEXT_STATUS[l.status], reload);
    });
    // A failing image shows the placeholder tile behind it (D-05).
    el.addEventListener("error", (e) => { if (e.target.tagName === "IMG") e.target.remove(); }, true);

    reload();
    // Realtime: refetch after any event, debounced (a status change fires one event per row touched).
    unsub = subscribe(() => { clearTimeout(timer); timer = setTimeout(reload, 150); });
  },
  unmount() {
    clearTimeout(timer);
    if (unsub) unsub();
    unsub = null;
  }
};
