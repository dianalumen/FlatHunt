// Geography helpers for the map (step 5): straight-line distance, Google Maps links, Nominatim
// geocoding with a 1 request/s queue (D-07) and the lazy Leaflet loader (D-04). Pure functions
// except geocode() (network) and loadLeaflet() (adds tags to <head>), so tests/geo.html can cover
// the rest without a browser map.
import { fmtNum } from "../i18n.js";

// A point is anything with numeric lat and lng ({lat, lng} listing, place or Leaflet LatLng).
export function hasCoords(p) {
  return !!p && p.lat !== null && p.lng !== null && p.lat !== undefined && p.lng !== undefined &&
    p.lat !== "" && p.lng !== "" && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng));
}

// Great-circle distance in km (haversine, mean Earth radius 6371.0088 km).
export function haversineKm(a, b) {
  const R = 6371.0088, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// 0.853 → "850 m" (10 m steps), 1.234 → "1,2 km", 12.6 → "13 km". Units are not words, so no i18n key.
export function fmtDistance(km) {
  const m = Math.max(10, Math.round(km * 100) * 10);
  if (m < 1000) return fmtNum(m) + " m";
  if (km < 10) return fmtNum(Math.round(km * 10) / 10) + " km";
  return fmtNum(Math.round(km)) + " km";
}

// Places with coordinates, nearest first, with their distance: [{ place, km }].
export function nearestPlaces(from, places, limit = 3) {
  if (!hasCoords(from)) return [];
  return places.filter(hasCoords)
    .map((place) => ({ place, km: haversineKm(from, place) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}

// Google Maps opens as a plain link (SPEC → Mapa i odległości). Coordinates only, 6 decimals (~10 cm).
export const TRAVEL_MODES = ["walking", "bicycling", "driving", "transit"];
const ll = (p) => Number(p.lat).toFixed(6) + "," + Number(p.lng).toFixed(6);

export function gmapsRoute(from, to, mode) {
  if (!TRAVEL_MODES.includes(mode)) throw new Error("bad travel mode " + mode);
  return "https://www.google.com/maps/dir/?api=1&origin=" + ll(from) + "&destination=" + ll(to) + "&travelmode=" + mode;
}

export function gmapsNearby(query, at, zoom = 15) {
  return "https://www.google.com/maps/search/" + encodeURIComponent(query) + "/@" + ll(at) + "," + zoom + "z";
}

// A queue that starts at most one task per `ms` (start to start) and never two at once.
// throttle(1000)(() => fetch(...)) → Promise of the task's result. `now` and `sleep` are injectable
// for tests.
export function throttle(ms, now = () => Date.now(), sleep = (d) => new Promise((r) => setTimeout(r, d))) {
  let last = -Infinity;
  let tail = Promise.resolve();
  return (task) => {
    const run = tail.then(async () => {
      const wait = last + ms - now();
      if (wait > 0) await sleep(wait);
      last = now();
      return task();
    });
    tail = run.catch(() => {}); // a failed task must not block the queue
    return run;
  };
}

// Nominatim usage policy: max 1 request/s, no autocomplete, OSM attribution shown on the map; the
// browser sends the identifying Referer itself. One shared queue for the whole app.
const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const nominatimQueue = throttle(1100);

// "ul. Dąbrowskiego 12, Poznań" → { lat, lng, label } or null when nothing matches.
// Throws on network or HTTP errors. fetchFn is injectable for tests.
export function geocode(query, fetchFn = (u, o) => fetch(u, o)) {
  const q = String(query || "").trim();
  if (!q) return Promise.resolve(null);
  const url = NOMINATIM + "?format=jsonv2&limit=1&countrycodes=pl&accept-language=pl&q=" + encodeURIComponent(q);
  return nominatimQueue(async () => {
    const res = await fetchFn(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error("nominatim " + res.status);
    const hit = (await res.json())[0];
    if (!hit) return null;
    const lat = Number(hit.lat), lng = Number(hit.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng, label: hit.display_name || q } : null;
  });
}

// Leaflet 1.9.4 from jsDelivr, pinned and checked with SRI (D-04), loaded on the first visit to
// the map. Resolves with window.L; a failed load can be retried (the tags are removed).
export const LEAFLET = {
  js: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js",
  jsSri: "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=",
  css: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css",
  cssSri: "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
};
let leafletPromise = null;

export function loadLeaflet(timeoutMs = 15000) {
  if (window.L && window.L.version) return Promise.resolve(window.L);
  if (leafletPromise) return leafletPromise;
  const tag = (name, attrs) => {
    const el = document.createElement(name);
    Object.assign(el, attrs);
    el.crossOrigin = "anonymous";
    el.dataset.leaflet = "";
    return el;
  };
  const load = (el) => new Promise((resolve, reject) => {
    el.onload = resolve;
    el.onerror = () => reject(new Error("leaflet load failed"));
    document.head.appendChild(el);
  });
  const css = tag("link", { rel: "stylesheet", href: LEAFLET.css, integrity: LEAFLET.cssSri });
  const js = tag("script", { src: LEAFLET.js, integrity: LEAFLET.jsSri });
  let timer = 0;
  leafletPromise = Promise.race([
    Promise.all([load(css), load(js)]).then(() => {
      if (!window.L) throw new Error("leaflet missing");
      return window.L;
    }),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("leaflet timeout")), timeoutMs); })
  ]).finally(() => clearTimeout(timer)).catch((e) => {
    document.querySelectorAll("[data-leaflet]").forEach((el) => el.remove());
    leafletPromise = null;
    throw e;
  });
  return leafletPromise;
}
