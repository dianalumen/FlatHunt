// demoBackend(): the same API as sbBackend (js/backend.js) with fake data. Used by ?demo; it never
// touches Supabase and nothing is saved (changes live in memory until reload). Every later step
// extends the fake data so ?demo always shows the latest screens.
import { DEMO_LISTINGS, DEMO_PLACES } from "./data/demo-listings.js";

export const DEMO_USER = { id: "demo-user", email: "demo@flathunt.test" };

export function demoBackend() {
  return {
    demo: true,
    // In-memory tables, copied so edits never leak into the module constants.
    mem: {
      listings: DEMO_LISTINGS.map((l) => ({ ...l, criteria: { ...l.criteria } })),
      places: DEMO_PLACES.map((p) => ({ ...p })),
      questions: []
    },
    async loadHousehold() { return "demo-household"; },
    async signOut() {}
  };
}
