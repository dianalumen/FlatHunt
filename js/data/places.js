// Data layer for fixed places (flat_places: Happa to Mame, Centrum). Reading stays in listings.js
// (listPlaces); this file holds the writes the map needs. Step 6 (settings) can add more here.
import { state } from "../state.js";
import { must } from "../backend.js";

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
