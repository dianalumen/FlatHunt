// Dates for viewings. D-06: viewing_at is a timestamptz and every day / hour is read in
// Europe/Warsaw, not in the phone's zone. No dependencies; covered by tests/list.html.
import { upcomingViewings } from "../data/listings.js";

const TZ = "Europe/Warsaw";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit"
});

// Instant → "YYYY-MM-DD" (Warsaw day) and "HH:MM" (Warsaw time).
export const warsawDay = (d) => dayFmt.format(new Date(d));
export const warsawTime = (d) => timeFmt.format(new Date(d));

// "2026-12-31" + 1 → "2027-01-01" (calendar arithmetic on a plain date string).
export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// How far Warsaw wall time is ahead of UTC at this instant, in ms (3 600 000 in winter).
function offsetMs(utcMs) {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return wall - Math.floor(utcMs / 1000) * 1000;
}

// Wall time typed in the form ("2026-12-07", "17:30", Warsaw) → ISO instant for the database.
export function warsawToIso(day, time) {
  const [y, m, d] = day.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, m - 1, d, h, mi);
  let utc = asUtc - offsetMs(asUtc);
  utc = asUtc - offsetMs(utc); // second pass settles the hours around a DST switch
  return new Date(utc).toISOString();
}

// Upcoming viewings split into today / tomorrow / later (Warsaw days), soonest first inside a group.
export function groupViewings(listings, now = new Date()) {
  const today = warsawDay(now);
  const tomorrow = addDays(today, 1);
  const g = { today: [], tomorrow: [], later: [] };
  for (const l of upcomingViewings(listings, now)) {
    const day = warsawDay(l.viewingAt);
    (day === today ? g.today : day === tomorrow ? g.tomorrow : g.later).push(l);
  }
  return g;
}
