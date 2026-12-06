// Screen "map" (step 5): full-screen Leaflet map with price pins, status filter chips, a bottom
// card with straight-line distances and Google Maps links, and pin placing (Nominatim on a button
// press, or a tap on the map, then a draggable pin and "Zapisz tutaj").
//
// Leaflet loads lazily from jsDelivr on the first visit (D-04); without internet the screen says
// "Mapa potrzebuje internetu" and retries by itself when the connection returns. Geocoding never
// runs on its own (D-07): flats from the import and the seeded places come without lat/lng and are
// listed under the "Bez pinezki" chip until someone sets them.
import { t, fmtNum } from "../i18n.js";
import { esc, toast, errorText, store, icon } from "../ui.js";
import { screenHead } from "../shared/screen.js";
import { listListings, listPlaces, saveListing, subscribe, totalPrice, STATUSES, HIDDEN_BY_DEFAULT } from "../data/listings.js";
import { savePlaceCoords } from "../data/places.js";
import { hasCoords, nearestPlaces, fmtDistance, gmapsRoute, gmapsNearby, TRAVEL_MODES, geocode, loadLeaflet, startView, parseView } from "../shared/geo.js";
import { routes } from "./routes.js"; // read at click time only (circular import: routes.js imports this file)

// Same tones as the status chips of step 3 (js/shared/status-flow.js).
const TONE = {
  saved: "grey", messaged: "blue", scheduled: "yellow", viewed: "green",
  offer_made: "green", offer_closed: "grey", rejected: "red", inactive: "grey"
};
// Esri Light Gray Canvas: free, no API key (CARTO basemaps started to require one in 2026).
// Base + a separate labels layer; native tiles stop at zoom 16, Leaflet upscales beyond.
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/";
const TILES = ESRI + "World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const LABELS = ESRI + "World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>' +
  ' &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener noreferrer">Esri</a>';
const NEARBY = [["map_lidl", "map_q_lidl"], ["map_mall", "map_q_mall"], ["map_stop", "map_q_stop"]];

// Small stroke icons for travel modes (24×24, currentColor), local to the map.
const MODE_PATHS = {
  walking: "M13 4.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM10 22l2-7 3 3v4M8 12l2-5 3 1 2 4 3 1M12 15l-1-5",
  bicycling: "M5.5 20a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 20a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 16.5l4-7h6l3 7M9.5 9.5l3 7h-7M14 6h3",
  driving: "M5 17h14v-5l-2-5H7l-2 5zM5 12h14M7.5 17v2M16.5 17v2M8 14.5h.01M16 14.5h.01",
  transit: "M6 4h12v12H6zM6 11h12M9 19l-2 2M15 19l2 2M9 16v3M15 16v3M9 13.5h.01M15 13.5h.01"
};
const svg = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"></path></svg>';
const CLOSE = svg("M6 6l12 12M18 6L6 18");

// "5200" → "5 200 zł" (non-breaking spaces; pl-PL would not group 4-digit numbers).
const price = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " " + t("currency");
const name = (l) => l.title || l.address || t("map_untitled");
const round6 = (x) => Math.round(x * 1e6) / 1e6;

let S = null; // state of the mounted screen; null when another screen is shown

export default {
  mount(root) {
    root.classList.remove("enter"); // a transformed ancestor would break the fixed full-screen map
    document.body.classList.add("map-on");
    S = { root, map: null, L: null, listings: [], places: [], markers: [], placeMarkers: [], selected: null, sheet: null, placing: null, unsub: null, shown: loadShown(), seq: 0, saved: parseView(store("mapView")), markerSig: "" };
    root.addEventListener("click", onClick);
    root.addEventListener("submit", onSubmit);
    document.addEventListener("keydown", onKey);
    window.addEventListener("online", onOnline);
    window.addEventListener("resize", positionTop);
    start(S);
  },
  unmount(root) {
    const s = S;
    S = null;
    root.removeEventListener("click", onClick);
    root.removeEventListener("submit", onSubmit);
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("resize", positionTop);
    document.body.classList.remove("map-on");
    if (!s) return;
    if (s.unsub) s.unsub();
    if (s.map) s.map.remove();
  }
};

// ------------------------------------------------------------------ start, offline

async function start(s) {
  if (s.starting) return;
  if (!navigator.onLine) { showOffline(s); return; }
  s.starting = true;
  s.root.innerHTML = '<section class="map-screen"><div class="map-canvas"></div>' +
    '<p class="map-loading">' + esc(t("map_loading")) + "</p></section>";
  try {
    s.L = await loadLeaflet();
  } catch (e) {
    s.starting = false;
    if (s === S) showOffline(s);
    return;
  }
  s.starting = false;
  if (s !== S) return;
  build(s);
  await reload(s, true);
  if (s === S) s.unsub = subscribe(() => reload(s, false));
}

function showOffline(s) {
  s.root.innerHTML = '<div class="map-offline">' + screenHead({ title: t("tab_map") }) +
    '<section class="empty rise" style="--d:60ms"><div><p class="map-offline-ttl">' + esc(t("map_offline_title")) + "</p>" +
    "<p>" + esc(t("map_offline_text")) + "</p>" +
    '<button type="button" class="btn" data-act="retry">' + esc(t("retry")) + "</button></div></section></div>";
}

function onOnline() { if (S && !S.map) start(S); }

// ------------------------------------------------------------------ map and data

function build(s) {
  const L = s.L;
  s.root.innerHTML = '<section class="map-screen">' +
    '<div class="map-canvas" role="region" aria-label="' + esc(t("map_label")) + '"></div>' +
    '<div class="map-top"><div class="map-chips" role="group" aria-label="' + esc(t("map_filter")) + '"></div></div>' +
    '<div class="map-bar" hidden></div>' +
    '<section class="map-sheet" hidden></section></section>';
  // Start on the last view if there is one; otherwise on Poznań until the first data load fits the offers.
  const v0 = startView(s.saved, []);
  s.map = L.map(s.root.querySelector(".map-canvas"), { zoomControl: false, center: v0.center, zoom: v0.zoom });
  s.map.on("moveend", () => {
    if (s !== S) return;
    const c = s.map.getCenter();
    store("mapView", JSON.stringify({ lat: round6(c.lat), lng: round6(c.lng), zoom: s.map.getZoom() }));
  });
  L.tileLayer(TILES, { maxNativeZoom: 16, maxZoom: 19, attribution: ATTRIBUTION }).addTo(s.map);
  L.tileLayer(LABELS, { maxNativeZoom: 16, maxZoom: 19 }).addTo(s.map);
  s.map.on("click", (e) => onMapClick(s, e));
  positionTop();
  requestAnimationFrame(() => { if (s === S) s.map.invalidateSize(); });
  const grip = s.root.querySelector(".map-sheet");
  let y0 = null;
  grip.addEventListener("pointerdown", (e) => { y0 = e.target.closest(".sheet-grip, .mc-head") ? e.clientY : null; });
  grip.addEventListener("pointerup", (e) => { if (y0 !== null && e.clientY - y0 > 60) closeSheet(s); y0 = null; });
}

// The chips sit under the demo banner when there is one.
function positionTop() {
  if (!S) return;
  const banner = document.getElementById("banner");
  const b = banner && banner.firstElementChild ? banner.getBoundingClientRect().bottom : 0;
  S.root.style.setProperty("--map-top", b > 0 ? Math.round(b + 8) + "px" : "calc(var(--safe-t) + 12px)");
}

// Reloads can overlap (realtime echo of our own save, the partner's edits): only the newest result
// is painted, so an older answer never wipes a pin that was just saved.
async function reload(s, fit) {
  const mine = ++s.seq;
  try {
    const [listings, places] = await Promise.all([listListings(), listPlaces()]);
    if (s !== S || mine !== s.seq) return;
    s.listings = listings;
    s.places = places;
  } catch (e) {
    if (s === S) toast(errorText(e));
    return;
  }
  paintChips(s);
  paintMarkers(s);
  if (fit) fitAll(s);
  if (s.placing) return; // never touch sheets while a pin is being placed
  if (s.sheet === "card") {
    const l = s.listings.find((x) => x.id === s.selected);
    if (l) openCard(s, l.id, false); else closeSheet(s);
  } else if (s.sheet === "missing") openMissing(s);
}

const visible = (s) => s.listings.filter((l) => s.shown.has(l.status));
const missing = (s) => [
  ...visible(s).filter((l) => !hasCoords(l)).map((l) => ({ kind: "listing", id: l.id, label: name(l), sub: l.address || "", query: l.address || "" })),
  ...s.places.filter((p) => !hasCoords(p)).map((p) => ({ kind: "place", id: p.id, label: p.name, sub: t("map_place_tag"), query: p.name }))
];

function loadShown() {
  try {
    const saved = JSON.parse(store("mapShown") || "null");
    if (Array.isArray(saved)) return new Set(saved.filter((x) => STATUSES.includes(x)));
  } catch (e) { /* bad value: fall back to the default */ }
  return new Set(STATUSES.filter((x) => !HIDDEN_BY_DEFAULT.includes(x)));
}

function paintChips(s) {
  const counts = {};
  s.listings.forEach((l) => { counts[l.status] = (counts[l.status] || 0) + 1; });
  const miss = missing(s).length;
  setHtml(s.root.querySelector(".map-chips"),
    (miss ? '<button type="button" class="chip map-miss" data-act="missing">' + esc(t("map_missing", { n: miss })) + "</button>" : "") +
    STATUSES.filter((st) => counts[st]).map((st) =>
      '<button type="button" class="chip" data-act="filter" data-status="' + st + '" aria-pressed="' + s.shown.has(st) + '">' +
      '<i class="dot ' + TONE[st] + '"></i>' + esc(t("status_" + st)) + " " + fmtNum(counts[st]) + "</button>").join(""));
}

function pinHtml(l, on) {
  return '<span class="pin' + (on ? " on" : "") + '"><i class="dot ' + TONE[l.status] + '"></i>' + esc(price(totalPrice(l))) + "</span>";
}

function paintMarkers(s) {
  const L = s.L;
  // Rebuilding markers on every realtime event would swallow taps; repaint only when something shows differently.
  const sig = JSON.stringify([s.selected, visible(s).filter(hasCoords).map((l) => [l.id, l.lat, l.lng, l.status, totalPrice(l), name(l)]),
    s.places.filter(hasCoords).map((p) => [p.id, p.lat, p.lng, p.name])]);
  if (sig === s.markerSig) return;
  s.markerSig = sig;
  s.markers.forEach((m) => m.remove());
  s.placeMarkers.forEach((m) => m.remove());
  s.markers = visible(s).filter(hasCoords).map((l) => {
    const on = l.id === s.selected;
    const m = L.marker([l.lat, l.lng], {
      icon: L.divIcon({ className: "pin-wrap", html: pinHtml(l, on), iconSize: [0, 0] }),
      title: name(l) + ", " + price(totalPrice(l)), alt: name(l), zIndexOffset: on ? 1000 : 0, riseOnHover: true
    }).addTo(s.map);
    m.on("click", () => { if (!s.placing) openCard(s, l.id, true); });
    m.listingId = l.id;
    return m;
  });
  s.placeMarkers = s.places.filter(hasCoords).map((p) => s.L.marker([p.lat, p.lng], {
    icon: L.divIcon({ className: "pin-wrap", html: '<span class="place-pin">' + icon("home") + "<b>" + esc(p.name) + "</b></span>", iconSize: [0, 0] }),
    interactive: false, keyboard: false, zIndexOffset: -500
  }).addTo(s.map));
}

// First load: the saved view wins; otherwise fit the offers that have a pin; otherwise Poznań.
function fitAll(s) {
  const v = startView(s.saved, visible(s));
  if (v.bounds) s.map.fitBounds(v.bounds, { paddingTopLeft: [32, 96], paddingBottomRight: [32, 120], maxZoom: 16 });
  else s.map.setView(v.center, v.zoom);
}

// ------------------------------------------------------------------ events

function onKey(e) {
  if (e.key !== "Escape" || !S) return;
  if (S.placing) stopPlacing(S); else closeSheet(S);
}

function onMapClick(s, e) {
  if (!s.placing) { closeSheet(s); return; }
  if (s.placing.temp) s.placing.temp.setLatLng(e.latlng);
  else putTemp(s, e.latlng);
  paintBar(s);
}

function onClick(e) {
  const b = e.target.closest("[data-act]");
  const s = S;
  if (!b || !s) return;
  const act = b.dataset.act;
  if (act === "retry") start(s);
  else if (act === "filter") {
    const st = b.dataset.status;
    if (s.shown.has(st)) s.shown.delete(st); else s.shown.add(st);
    store("mapShown", JSON.stringify([...s.shown]));
    const sel = s.listings.find((l) => l.id === s.selected);
    if (sel && !s.shown.has(sel.status)) closeSheet(s);
    paintChips(s);
    paintMarkers(s);
    if (s.sheet === "missing") openMissing(s);
  } else if (act === "missing") openMissing(s);
  else if (act === "close") closeSheet(s);
  else if (act === "locate") openLocate(s, findTarget(s, b.dataset.kind, b.dataset.id));
  else if (act === "pick") startPlacing(s, s.target, null);
  else if (act === "move") {
    const l = s.listings.find((x) => x.id === s.selected);
    if (l) startPlacing(s, { kind: "listing", id: l.id, label: name(l), query: l.address || "" }, hasCoords(l) ? { lat: l.lat, lng: l.lng } : null);
  } else if (act === "cancel") stopPlacing(s);
  else if (act === "save") savePin(s);
  else if (act === "open") location.hash = "#detail/" + encodeURIComponent(s.selected);
}

function findTarget(s, kind, id) {
  if (kind === "place") {
    const p = s.places.find((x) => x.id === id);
    return p && { kind, id, label: p.name, query: p.name };
  }
  const l = s.listings.find((x) => x.id === id);
  return l && { kind: "listing", id, label: name(l), query: l.address || "" };
}

// ------------------------------------------------------------------ bottom sheet

function sheetEl(s) { return s.root.querySelector(".map-sheet"); }

function showSheet(s, kind, html) {
  if (s.placing) stopPlacing(s);
  const el = sheetEl(s);
  const fresh = el.hidden || s.sheet !== kind;
  const changed = setHtml(el, '<div class="sheet-grip" aria-hidden="true"></div>' +
    '<button type="button" class="round sheet-x" data-act="close" aria-label="' + esc(t("map_close")) + '">' + CLOSE + "</button>" + html);
  el.hidden = false;
  s.sheet = kind;
  if (!changed && !fresh) return false;
  if (fresh) { el.classList.remove("up"); void el.offsetWidth; el.classList.add("up"); }
  return true;
}

// Replaces innerHTML only when the markup really changed; true when it did.
const lastHtml = new WeakMap();
function setHtml(el, html) {
  if (lastHtml.get(el) === html && el.innerHTML !== "") return false;
  el.innerHTML = html;
  lastHtml.set(el, html);
  return true;
}

function closeSheet(s) {
  const had = s.selected;
  s.sheet = null;
  s.selected = null;
  s.target = null;
  const el = sheetEl(s);
  if (el) { el.hidden = true; el.innerHTML = ""; lastHtml.delete(el); }
  if (had) paintMarkers(s);
}

function openCard(s, id, pan) {
  const l = s.listings.find((x) => x.id === id);
  if (!l) return;
  const changed = s.selected !== id;
  s.selected = id;
  if (changed) paintMarkers(s);
  if (pan && hasCoords(l)) s.map.panTo([l.lat, l.lng]);
  if (!showSheet(s, "card", cardHtml(s, l))) return;
  const img = sheetEl(s).querySelector(".mc-photo img");
  if (img) img.addEventListener("error", () => { img.replaceWith(document.createRange().createContextualFragment(icon("home"))); });
}

function cardHtml(s, l) {
  const photo = /^https?:\/\//i.test(l.photoUrl || "")
    ? '<img src="' + esc(l.photoUrl) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : icon("home");
  const params = [
    l.areaM2 ? t("map_area", { n: l.areaM2 }) : "",
    l.rooms ? t("map_rooms", { n: l.rooms }) : "",
    l.floor === 0 ? t("map_floor_ground") : (l.floor !== null && l.floor !== undefined ? t("map_floor", { n: l.floor }) : "")
  ].filter(Boolean);
  const canOpen = !!(routes.views && routes.views.detail);
  return '<div class="mc-head"><div class="mc-photo">' + photo + "</div>" +
    '<div class="mc-main"><div class="mc-price">' + esc(price(totalPrice(l))) + "</div>" +
    '<div class="mc-addr">' + esc(l.address || l.title || "") + "</div>" +
    '<span class="chip ' + TONE[l.status] + '">' + esc(t("status_" + l.status)) + "</span></div></div>" +
    (params.length ? '<ul class="mc-params">' + params.map((p) => "<li>" + esc(p) + "</li>").join("") + "</ul>" : "") +
    (hasCoords(l) ? distancesHtml(s, l) + nearbyHtml(l)
      : '<p class="mc-note">' + esc(t("map_no_pin")) + "</p>") +
    '<div class="mc-actions">' +
    (hasCoords(l) ? '<button type="button" class="btn ghost" data-act="move">' + esc(t("map_move")) + "</button>"
      : '<button type="button" class="btn ghost" data-act="locate" data-kind="listing" data-id="' + esc(l.id) + '">' + esc(t("map_set_pin")) + "</button>") +
    (canOpen ? '<button type="button" class="btn" data-act="open">' + esc(t("map_open")) + "</button>" : "") +
    "</div>";
}

function distancesHtml(s, l) {
  const near = nearestPlaces(l, s.places, 3);
  const noCoords = s.places.filter((p) => !hasCoords(p));
  const rows = near.map(({ place, km }) =>
    '<li class="mc-dist"><div class="mc-dist-name"><b>' + esc(place.name) + "</b><span>" + esc(fmtDistance(km)) + "</span></div>" +
    '<div class="mc-modes">' + TRAVEL_MODES.map((mode) =>
      '<a class="round" href="' + esc(gmapsRoute(l, place, mode)) + '" target="_blank" rel="noopener noreferrer" aria-label="' +
      esc(t("map_route_to", { mode: t("map_mode_" + mode), place: place.name })) + '" title="' + esc(t("map_mode_" + mode)) + '">' +
      svg(MODE_PATHS[mode]) + "</a>").join("") + "</div></li>").join("");
  return '<section class="mc-sec"><h3>' + esc(t("map_distances")) + "</h3>" +
    (rows ? '<ul class="mc-dists">' + rows + "</ul>" : "") +
    (noCoords.length ? '<p class="mc-note">' + esc(t("map_places_missing", { names: noCoords.map((p) => p.name).join(", ") })) +
      ' <button type="button" class="link" data-act="missing">' + esc(t("map_set")) + "</button></p>" : "") +
    (!rows && !noCoords.length ? '<p class="mc-note">' + esc(t("map_no_places")) + "</p>" : "") +
    "</section>";
}

function nearbyHtml(l) {
  return '<section class="mc-sec"><h3>' + esc(t("map_nearby")) + '</h3><div class="mc-near">' +
    NEARBY.map(([label, query]) => '<a class="chip" href="' + esc(gmapsNearby(t(query), l)) + '" target="_blank" rel="noopener noreferrer">' +
      esc(t(label)) + "</a>").join("") + "</div></section>";
}

function openMissing(s) {
  const items = missing(s);
  if (!items.length) { closeSheet(s); return; }
  if (s.selected) { s.selected = null; paintMarkers(s); }
  showSheet(s, "missing", '<h2 class="mc-ttl">' + esc(t("map_missing_title")) + "</h2>" +
    '<p class="mc-lead">' + esc(t("map_missing_lead")) + "</p>" +
    '<ul class="mc-miss">' + items.map((x) =>
      '<li><div><b>' + esc(x.label) + "</b><span>" + esc(x.sub || t("map_no_address")) + "</span></div>" +
      '<button type="button" class="chip" data-act="locate" data-kind="' + x.kind + '" data-id="' + esc(x.id) + '">' + esc(t("map_set")) + "</button></li>").join("") +
    "</ul>");
}

function openLocate(s, target) {
  if (!target) return;
  s.target = target;
  if (s.selected) { s.selected = null; paintMarkers(s); }
  showSheet(s, "locate", '<h2 class="mc-ttl">' + esc(t("map_set_title")) + "</h2>" +
    '<p class="mc-lead">' + esc(target.label) + "</p>" +
    '<form class="mc-find" data-form="geocode"><label class="lbl" for="map-q">' + esc(t("map_query")) + "</label>" +
    '<div class="mc-find-row"><input class="fld" id="map-q" name="q" autocomplete="off" maxlength="300" value="' + esc(target.query) + '">' +
    '<button class="btn" type="submit">' + esc(t("map_find")) + "</button></div></form>" +
    '<button type="button" class="btn ghost wide" data-act="pick">' + esc(t("map_pick")) + "</button>" +
    '<p class="mc-note">' + esc(t("map_osm_note")) + "</p>");
}

// Geocoding only on this button press (D-07); the shared queue in geo.js keeps it at 1 request/s.
async function onSubmit(e) {
  const form = e.target.closest("[data-form=geocode]");
  if (!form || !S) return;
  e.preventDefault();
  const s = S, target = s.target;
  const q = form.q.value.trim();
  if (!q || !target) return;
  const btn = form.querySelector("button");
  btn.disabled = true;
  btn.textContent = t("map_finding");
  let hit = null, failed = false;
  try {
    hit = await geocode(q);
  } catch (err) {
    failed = true;
    if (s === S) toast(t("map_geocode_err"));
  }
  if (s !== S || s.target !== target) return;
  btn.disabled = false;
  btn.textContent = t("map_find");
  if (hit) startPlacing(s, target, hit);
  else if (!failed) toast(t("map_not_found"));
}

// ------------------------------------------------------------------ placing a pin

function startPlacing(s, target, at) {
  if (!target) return;
  if (s.placing) stopPlacing(s);
  const keep = target;
  closeSheet(s);
  s.placing = { target: keep, temp: null };
  s.root.querySelector(".map-screen").classList.add("placing");
  if (at) { putTemp(s, at); s.map.setView([at.lat, at.lng], Math.max(s.map.getZoom(), 17)); }
  paintBar(s);
}

function putTemp(s, at) {
  const L = s.L;
  s.placing.temp = L.marker([at.lat, at.lng], {
    draggable: true, autoPan: true, zIndexOffset: 2000,
    icon: L.divIcon({ className: "pin-wrap", html: '<span class="pin on temp">' + esc(s.placing.target.label) + "</span>", iconSize: [0, 0] })
  }).addTo(s.map);
}

function paintBar(s) {
  const bar = s.root.querySelector(".map-bar");
  const p = s.placing;
  bar.hidden = !p;
  if (!p) { bar.innerHTML = ""; return; }
  bar.innerHTML = "<p>" + esc(t(p.temp ? "map_drag_hint" : "map_tap_hint")) + "</p>" +
    '<button type="button" class="btn ghost" data-act="cancel">' + esc(t("map_cancel")) + "</button>" +
    (p.temp ? '<button type="button" class="btn" data-act="save">' + esc(t("map_save_here")) + "</button>" : "");
}

function stopPlacing(s) {
  if (!s.placing) return;
  if (s.placing.temp) s.placing.temp.remove();
  s.placing = null;
  s.root.querySelector(".map-screen").classList.remove("placing");
  paintBar(s);
}

async function savePin(s) {
  const p = s.placing;
  if (!p || !p.temp) return;
  const { lat, lng } = p.temp.getLatLng();
  const at = { lat: round6(lat), lng: round6(lng) };
  const btn = s.root.querySelector('.map-bar [data-act="save"]');
  if (btn) btn.disabled = true;
  try {
    if (p.target.kind === "place") await savePlaceCoords(p.target.id, at.lat, at.lng);
    else await saveListing({ id: p.target.id, lat: at.lat, lng: at.lng });
  } catch (e) {
    console.error("map: saving the pin failed", e);
    if (s === S && s.placing === p) { toast(errorText(e)); if (btn) btn.disabled = false; } // stay in placing mode, try again
    return;
  }
  if (s !== S) return;
  if (s.placing === p) stopPlacing(s);
  toast(t("map_saved"));
  await reload(s, false);
  if (s === S && p.target.kind === "listing") openCard(s, p.target.id, true);
}
