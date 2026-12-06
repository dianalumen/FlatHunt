// Screen "viewings" (step 3): upcoming viewings grouped into today / tomorrow / later (Warsaw days,
// D-06). Each row: time, street, thumbnail, contact with "Zadzwoń", the route in Google Maps and
// the way into viewing mode (screen "viewing" arrives in step 6). Realtime by refetching.
import { t, fmtDay } from "../i18n.js";
import { esc, icon, toast, errorText } from "../ui.js";
import { listListings, subscribe, totalPrice } from "../data/listings.js";
import { screenHead } from "../shared/screen.js";
import { fmtPrice, streetOf, safeUrl, telHref, routeUrl } from "../shared/listing-fmt.js";
import { groupViewings, warsawDay, warsawTime } from "../shared/when.js";
import { statusSheet } from "../shared/status-flow.js";

let all = [];
let unsub = null;
let timer = 0;

function row(l) {
  const src = safeUrl(l.photoUrl);
  const tel = telHref(l.contactPhone);
  const route = routeUrl(l);
  const id = encodeURIComponent(l.id);
  const who = [l.contactName, l.contactPhone].filter(Boolean).join(" · ");
  return '<article class="vrow" data-id="' + esc(l.id) + '">' +
    '<a class="vthumb card-photo" href="#detail/' + id + '" aria-label="' + esc(l.title || streetOf(l.address)) + '"><span class="ph">' + icon("home") + "</span>" +
    (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : "") + "</a>" +
    '<div class="vmain"><div class="vtime">' + esc(warsawTime(l.viewingAt)) + "</div>" +
    '<a class="vstreet" href="#detail/' + id + '">' + esc(streetOf(l.address) || l.title || "") + "</a>" +
    '<div class="vsub">' + esc(fmtPrice(totalPrice(l)) + (who ? " · " + who : "")) + "</div></div>" +
    '<div class="vacts">' +
    (tel ? '<a class="chip dark" href="' + esc(tel) + '">' + esc(t("v_call")) + "</a>" : "") +
    (route ? '<a class="chip" href="' + esc(route) + '" target="_blank" rel="noopener noreferrer">' + esc(t("v_route")) + "</a>" : "") +
    '<a class="chip" href="#viewing/' + id + '">' + esc(t("v_start")) + "</a>" +
    '<button type="button" class="chip" data-do="status">' + esc(t("v_change")) + "</button></div></article>";
}

function group(title, list) {
  return list.length
    ? '<section class="vgroup"><h2 class="vh">' + esc(title) + '<small>' + list.length + "</small></h2>" + list.map(row).join("") + "</section>"
    : "";
}

function paint(root, state) {
  const box = root.querySelector("#vlist");
  if (!box) return;
  if (state === "loading") { box.innerHTML = '<p class="sub pad">' + esc(t("working")) + "</p>"; return; }
  if (state === "error") {
    box.innerHTML = '<section class="empty"><p>' + esc(t("toast_not_saved")) + '</p><button class="btn" data-do="reload">' + esc(t("retry")) + "</button></section>";
    return;
  }
  const g = groupViewings(all);
  const n = g.today.length + g.tomorrow.length + g.later.length;
  const sub = root.querySelector(".screen-head .sub");
  if (sub) sub.textContent = t("v_count", { n });
  if (!n) { box.innerHTML = '<section class="empty"><p>' + esc(t("empty_viewings")) + "</p></section>"; return; }
  box.innerHTML = group(t("v_today") + " · " + fmtDay(warsawDay(new Date())), g.today) +
    group(t("v_tomorrow"), g.tomorrow) + group(t("v_later"), g.later);
}

export default {
  mount(root) {
    all = [];
    root.innerHTML = '<div class="viewings-screen">' + screenHead({ title: t("tab_viewings"), sub: t("v_count", { n: 0 }) }) +
      '<div id="vlist"></div></div>';
    const el = root.firstElementChild;
    paint(root, "loading");

    const reload = async () => {
      try { all = await listListings(); paint(root, "ok"); }
      catch (e) { console.warn(e); if (all.length) toast(errorText(e)); else paint(root, "error"); }
    };
    el.addEventListener("click", (e) => {
      const d = e.target.closest("[data-do]");
      if (!d) return;
      if (d.dataset.do === "reload") { reload(); return; }
      const card = d.closest("[data-id]");
      const l = card && all.find((x) => x.id === card.dataset.id);
      if (l && d.dataset.do === "status") statusSheet(l, reload);
    });
    el.addEventListener("error", (e) => { if (e.target.tagName === "IMG") e.target.remove(); }, true);

    reload();
    unsub = subscribe(() => { clearTimeout(timer); timer = setTimeout(reload, 150); });
  },
  unmount() {
    clearTimeout(timer);
    if (unsub) unsub();
    unsub = null;
  }
};
