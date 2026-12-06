// Demo data for ?demo: 6 flats in Poznań plus the fixed places. Fields are the camelCase shape that
// fromRow() in listings.js produces, so screens see the same objects in demo and with Supabase.
// photoUrl is null on purpose: no outside requests in demo, the card shows its placeholder tile.
// Viewing times are relative to "now" so Prezentacje always has today / tomorrow / later.
const at = (days, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const base = {
  url: null, source: "other", photoUrl: null, adminFee: null, storageFee: null, parkingFee: null,
  deposit: null, commission: null, floorsTotal: null, lat: null, lng: null, availableFrom: null,
  criteria: {}, viewingAt: null, contactName: null, contactPhone: null, notes: "", raw: null
};

export const DEMO_LISTINGS = [
  {
    ...base, id: "demo-1", title: "Trzy pokoje przy Rynku Jeżyckim", source: "otodom", url: "https://www.otodom.pl/",
    status: "scheduled", price: 4200, adminFee: 650, storageFee: 100, parkingFee: 250, deposit: 4200, commission: 0,
    areaM2: 72, rooms: 3, floor: 2, floorsTotal: 5, address: "ul. Dąbrowskiego 12, Poznań", lat: 52.4166, lng: 16.8977,
    availableFrom: "2027-01-15", viewingAt: at(0, 17, 30), contactName: "Pani Anna", contactPhone: "+48 600 100 200",
    criteria: { winda: { v: "ok" }, balkon: { v: "ok" }, hala: { v: "ok" }, komorka: { v: "ok" }, wypowiedzenie: { v: "?" } }
  },
  {
    ...base, id: "demo-2", title: "Jasne 3 pokoje na Wildzie", source: "olx", url: "https://www.olx.pl/",
    status: "scheduled", price: 3900, adminFee: 700, deposit: 3900, commission: 0,
    areaM2: 68, rooms: 3, floor: 1, floorsTotal: 4, address: "ul. Dolna Wilda 40, Poznań", lat: 52.3935, lng: 16.9096,
    availableFrom: "2027-01-31", viewingAt: at(1, 12), contactName: "Jan Kowalski", contactPhone: "+48 601 200 300",
    criteria: { winda: { v: "no" }, balkon: { v: "ok" }, hala: { v: "no" } }
  },
  {
    ...base, id: "demo-3", title: "Apartament w nowym bloku, Ogrody", source: "otodom",
    status: "messaged", price: 4600, adminFee: 800, parkingFee: 300, deposit: 9200, commission: 4600,
    areaM2: 78, rooms: 4, floor: 3, floorsTotal: 8, address: "ul. Szczawnicka 5, Poznań", lat: 52.4094, lng: 16.9264,
    availableFrom: "2027-02-01",
    criteria: { winda: { v: "ok" }, balkon: { v: "ok" }, klima: { v: "ok" }, hala: { v: "ok" } }
  },
  {
    ...base, id: "demo-4", title: "Mieszkanie w kamienicy, Stare Miasto", source: "olx",
    status: "saved", price: 3500, adminFee: 500, deposit: 3500,
    areaM2: 61, rooms: 3, floor: 4, floorsTotal: 4, address: "ul. Święty Marcin 30, Poznań", lat: null, lng: null, // step 5: no pin yet (like imported flats)
    availableFrom: "2027-03-01", criteria: { winda: { v: "no" } }
  },
  {
    ...base, id: "demo-5", title: "Dwupoziomowe z tarasem, Rataje", source: "other",
    status: "viewed", price: 4100, adminFee: 600, storageFee: 80, deposit: 4100, commission: 0,
    areaM2: 84, rooms: 4, floor: 1, floorsTotal: 3, address: "os. Piastowskie 44, Poznań", lat: 52.3948, lng: 16.9742,
    availableFrom: "2027-01-10", notes: "Cicho, ale dojazd tramwajem 25 min.",
    criteria: { balkon: { v: "ok" }, winda: { v: "no" }, komorka: { v: "ok" }, dzwiekoszczelnosc: { v: "ok" } }
  },
  {
    ...base, id: "demo-6", title: "Kawalerka-plus, Grunwald", source: "otodom",
    status: "rejected", price: 3000, adminFee: 450, deposit: 3000,
    areaM2: 49, rooms: 2, floor: 0, floorsTotal: 6, address: "ul. Grunwaldzka 100, Poznań", lat: 52.4008, lng: 16.8841,
    availableFrom: "2026-12-20", notes: "Za mało miejsca.", criteria: { winda: { v: "ok" } }
  }
];

export const DEMO_PLACES = [
  { id: "demo-p1", name: "Happa to Mame", lat: 52.4064, lng: 16.9252, position: 1 },
  { id: "demo-p2", name: "Centrum", lat: 52.4082, lng: 16.9335, position: 2 }
];
