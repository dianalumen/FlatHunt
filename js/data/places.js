// Data layer for fixed places (flat_places: Happa to Mame, Centrum). Reading stays in listings.js
// (listPlaces); this file holds the writes the map needs. Step 6 (settings) can add more here.
import { state } from "../state.js";
import { must } from "../backend.js";
import { listPlaces } from "./listings.js";

// Sets or clears (null, null) the coordinates of one place. Resolves with { id, name, lat, lng }.
export async function savePlaceCoords(id, lat, lng) {
  const be = state.backend;
  if (be.demo) {
    const p = be.mem.places.find((x) => x.id === id);
    if (!p) throw new Error("NOT_FOUND");
    Object.assign(p, { lat, lng });
    return { ...p };
  }
  const row = await must(be.from("flat_places").update({ lat, lng }).eq("id", id).select("id,name,lat,lng").single());
  return { id: row.id, name: row.name, lat: row.lat === null ? null : Number(row.lat), lng: row.lng === null ? null : Number(row.lng) };
}

// Settings → fixed places (step 6). Same API for ?demo and Supabase.
const cleanPlace = (r) => ({ id: r.id, name: r.name, lat: r.lat === null || r.lat === undefined ? null : Number(r.lat), lng: r.lng === null || r.lng === undefined ? null : Number(r.lng), position: r.position || 0 });

export async function addPlace(name) {
  const be = state.backend;
  const n = String(name || "").trim();
  const existing = await listPlaces();
  const position = existing.reduce((m, p) => Math.max(m, p.position || 0), 0) + 1;
  if (be.demo) {
    const p = { id: "demo-p" + Date.now(), name: n, lat: null, lng: null, position };
    be.mem.places.push(p);
    return { ...p };
  }
  return cleanPlace(await must(be.from("flat_places").insert({ name: n, position }).select("id,name,lat,lng,position").single()));
}

// patch: { name?, lat?, lng? } (lat and lng together, both null clears).
export async function savePlace(id, patch) {
  const be = state.backend;
  const row = {};
  if ("name" in patch) row.name = String(patch.name || "").trim();
  if ("lat" in patch) { row.lat = patch.lat; row.lng = patch.lng; }
  if (be.demo) {
    const p = be.mem.places.find((x) => x.id === id);
    if (!p) throw new Error("NOT_FOUND");
    Object.assign(p, row);
    return { ...p };
  }
  return cleanPlace(await must(be.from("flat_places").update(row).eq("id", id).select("id,name,lat,lng,position").single()));
}

export async function deletePlace(id) {
  const be = state.backend;
  if (be.demo) {
    const i = be.mem.places.findIndex((x) => x.id === id);
    if (i >= 0) be.mem.places.splice(i, 1);
    return;
  }
  await must(be.from("flat_places").delete().eq("id", id));
}
