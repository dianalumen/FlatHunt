// Data layer for listings: one API for Supabase and ?demo. Screens import from here and never call
// sb.from(...). Mapping snake_case ↔ camelCase happens only in fromRow/toRow.
//
// Listing shape (camelCase): id, url, source, title, photoUrl, price, adminFee, storageFee, parkingFee,
// deposit, commission, areaM2, rooms, floor, floorsTotal, address, lat, lng, availableFrom, status,
// criteria, viewingAt, contactName, contactPhone, notes, raw, createdAt, updatedAt.
//
// API:
//   totalPrice(l)               → number (D-02: price + adminFee + storageFee + parkingFee, empty = 0)
//   upcomingViewings(list)      → scheduled listings from today on, soonest first
//   listListings()              → Promise<listing[]> newest first
//   getListing(id)              → Promise<listing | null>
//   saveListing(patch)          → Promise<listing>  (insert without id, update with id)
//   setStatus(id, status, extra)→ Promise<listing>  (extra: other fields saved together, e.g. viewingAt)
//   deleteListing(id)           → Promise<void>
//   listPlaces()                → Promise<{id,name,lat,lng,position}[]>  (by position, then age)
//   subscribe(onChange, tables?)→ unsubscribe fn; onChange({ table }) after any change by anyone
import { state } from "../state.js";
import { must } from "../backend.js";

export const STATUSES = ["saved", "messaged", "scheduled", "viewed", "offer_made", "offer_closed", "rejected", "inactive"];
// Hidden by default on the list and the map (SPEC → Mapa).
export const HIDDEN_BY_DEFAULT = ["rejected", "inactive"];

const FIELDS = {
  url: "url", source: "source", title: "title", photoUrl: "photo_url", price: "price", adminFee: "admin_fee",
  storageFee: "storage_fee", parkingFee: "parking_fee", deposit: "deposit", commission: "commission",
  areaM2: "area_m2", rooms: "rooms", floor: "floor", floorsTotal: "floors_total", address: "address",
  lat: "lat", lng: "lng", availableFrom: "available_from", status: "status", criteria: "criteria",
  viewingAt: "viewing_at", contactName: "contact_name", contactPhone: "contact_phone", notes: "notes", raw: "raw"
};
const NUMERIC = ["price", "adminFee", "storageFee", "parkingFee", "deposit", "commission", "areaM2", "rooms", "floor", "floorsTotal", "lat", "lng"];

// Postgres numeric comes back as string or number depending on the driver; normalise to number|null.
const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

export function fromRow(r) {
  const l = { id: r.id, createdAt: r.created_at, updatedAt: r.updated_at, householdId: r.household_id };
  for (const [camel, snake] of Object.entries(FIELDS)) l[camel] = NUMERIC.includes(camel) ? num(r[snake]) : (r[snake] ?? null);
  l.criteria = l.criteria || {};
  l.notes = l.notes || "";
  return l;
}

// Only the keys present in the patch are written, so partial updates never wipe other columns.
export function toRow(patch) {
  const row = {};
  for (const [camel, snake] of Object.entries(FIELDS)) {
    if (camel in patch) row[snake] = NUMERIC.includes(camel) ? num(patch[camel]) : (patch[camel] === "" ? null : patch[camel]);
  }
  return row;
}

// D-02: the one place that decides what "total price" means (list, map, details all call this).
export function totalPrice(l) {
  return ["price", "adminFee", "storageFee", "parkingFee"].reduce((sum, k) => sum + (Number(l && l[k]) || 0), 0);
}

const be = () => state.backend;
const demoMem = () => be().mem;
const listeners = new Set();
const emit = (table) => listeners.forEach((fn) => fn({ table }));
const newest = (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));

// Scheduled flats whose viewing is today or later (Europe/Warsaw day, D-06), soonest first.
export function upcomingViewings(listings, now = new Date()) {
  const day = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date(d)); // YYYY-MM-DD
  const today = day(now);
  return listings
    .filter((l) => l.status === "scheduled" && l.viewingAt && day(l.viewingAt) >= today)
    .sort((a, b) => String(a.viewingAt).localeCompare(String(b.viewingAt)));
}

// The list never needs `raw` (parser output, up to 512 KB per row, docs/TEST-1T.md R-1), so it is left
// out of the column list; getListing() still reads the whole row.
const LIST_COLUMNS = ["id", "household_id", "created_at", "updated_at",
  ...Object.entries(FIELDS).filter(([camel]) => camel !== "raw").map(([, snake]) => snake)].join(",");

export async function listListings() {
  if (be().demo) return demoMem().listings.map((l) => ({ ...l })).sort(newest);
  const rows = await must(be().from("flat_listings").select(LIST_COLUMNS).order("created_at", { ascending: false }));
  return rows.map(fromRow);
}

export async function getListing(id) {
  if (be().demo) { const l = demoMem().listings.find((x) => x.id === id); return l ? { ...l } : null; }
  const row = await must(be().from("flat_listings").select("*").eq("id", id).maybeSingle());
  return row ? fromRow(row) : null;
}

export async function saveListing(patch) {
  if (be().demo) {
    const list = demoMem().listings;
    let l = patch.id && list.find((x) => x.id === patch.id);
    if (l) Object.assign(l, patch, { updatedAt: new Date().toISOString() });
    else {
      l = { status: "saved", criteria: {}, notes: "", source: "other", id: "demo-" + Date.now(), createdAt: new Date().toISOString(), ...patch };
      list.push(l);
    }
    emit("flat_listings");
    return { ...l };
  }
  const { id, ...rest } = patch;
  const q = id
    ? be().from("flat_listings").update(toRow(rest)).eq("id", id)
    : be().from("flat_listings").insert(toRow(rest));
  return fromRow(await must(q.select().single()));
}

export function setStatus(id, status, extra = {}) {
  if (!STATUSES.includes(status)) return Promise.reject(new Error("bad status " + status));
  return saveListing({ ...extra, id, status });
}

export async function deleteListing(id) {
  if (be().demo) {
    const list = demoMem().listings;
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) list.splice(i, 1);
    emit("flat_listings");
    return;
  }
  await must(be().from("flat_listings").delete().eq("id", id));
}

export async function listPlaces() {
  if (be().demo) return demoMem().places.map((p) => ({ ...p })).sort((a, b) => (a.position || 0) - (b.position || 0));
  const rows = await must(be().from("flat_places").select("id,name,lat,lng,position").order("position").order("created_at"));
  return rows.map((p) => ({ id: p.id, name: p.name, lat: num(p.lat), lng: num(p.lng), position: p.position || 0 }));
}

// One realtime channel per household: flat-<household_id> (CONVENTIONS §1). Returns unsubscribe.
export function subscribe(onChange, tables = ["flat_listings"]) {
  const fn = (e) => { if (tables.includes(e.table)) onChange(e); };
  if (be().demo) { listeners.add(fn); return () => listeners.delete(fn); }
  const sb = be().sb;
  let ch = sb.channel("flat-" + state.householdId + "-" + Math.random().toString(36).slice(2, 8));
  tables.forEach((table) => { ch = ch.on("postgres_changes", { event: "*", schema: "public", table }, () => onChange({ table })); });
  ch.subscribe();
  return () => { sb.removeChannel(ch); };
}
