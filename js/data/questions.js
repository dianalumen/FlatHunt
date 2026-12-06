// Data layer for flat_questions: one API for Supabase and ?demo (same rules as js/data/listings.js).
// Question shape (camelCase): id, listingId (null = fixed question), text, answer, origin
// ("auto" | "own" | "fixed"), criterionKey (only for auto), done, position, createdAt.
//
// API:
//   listQuestions(listingId)                  → Promise<question[]>  (by position, then age)
//   syncAutoQuestions(listingId, wanted, resolvedKeys)
//                                             → Promise<{ added, closed }>
//        wanted: [{ key, text }]  criteria that still lack an answer (become auto questions)
//        resolvedKeys: keys that now have an answer (their open auto questions are marked done)
//   listFixedQuestions()                      → Promise<question[]>  (Settings: listing_id null)
//   addFixedQuestion(text) / saveFixedQuestion(id, text) → Promise<question>  (23505 = duplicate text)
//   saveQuestion(patch, { insert })           → Promise<question>  (insert without id or with insert: true,
//                                                otherwise update by id; insert + id = row made offline)
//   deleteQuestion(id)                        → Promise<void>
//   subscribeQuestions(onChange)              → unsubscribe fn
import { state } from "../state.js";
import { must } from "../backend.js";
import { subscribe } from "./listings.js";
import { t } from "../i18n.js";
import { CRITERIA, missing } from "../criteria.js";

const FIELDS = {
  listingId: "listing_id", text: "text", answer: "answer", origin: "origin",
  criterionKey: "criterion_key", done: "done", position: "position"
};

export function fromRow(r) {
  const q = { id: r.id, createdAt: r.created_at, updatedAt: r.updated_at };
  for (const [camel, snake] of Object.entries(FIELDS)) q[camel] = r[snake] ?? null;
  q.done = !!q.done;
  q.position = Number(q.position) || 0;
  return q;
}

export function toRow(patch) {
  const row = {};
  for (const [camel, snake] of Object.entries(FIELDS)) if (camel in patch) row[snake] = patch[camel] === "" ? null : patch[camel];
  return row;
}

const be = () => state.backend;
const mem = () => be().mem.questions;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn({ table: "flat_questions" }));
const byOrder = (a, b) => a.position - b.position || String(a.createdAt || "").localeCompare(String(b.createdAt || ""));

export async function listQuestions(listingId) {
  if (be().demo) return mem().filter((q) => q.listingId === listingId).map((q) => ({ ...q })).sort(byOrder);
  const rows = await must(be().from("flat_questions").select("*").eq("listing_id", listingId).order("position").order("created_at"));
  return rows.map(fromRow);
}

export async function saveQuestion(patch, { insert = false } = {}) {
  if (be().demo) {
    let q = patch.id && mem().find((x) => x.id === patch.id);
    if (q) Object.assign(q, patch);
    else {
      q = { origin: "own", answer: null, criterionKey: null, done: false, position: 0, id: "demo-q-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6), createdAt: new Date().toISOString(), ...patch };
      mem().push(q);
    }
    emit();
    return { ...q };
  }
  const { id, ...rest } = patch;
  const q = id && !insert
    ? be().from("flat_questions").update(toRow(rest)).eq("id", id)
    : be().from("flat_questions").insert(id ? { id, ...toRow(rest) } : toRow(rest));
  return fromRow(await must(q.select().single()));
}

// Fixed questions of Settings: no listing, origin "fixed". Each flat gets its own copy when a viewing
// starts (viewing.js), so the answer belongs to that flat.
export async function listFixedQuestions() {
  if (be().demo) return mem().filter((q) => q.listingId === null && q.origin === "fixed").map((q) => ({ ...q })).sort(byOrder);
  const rows = await must(be().from("flat_questions").select("*").is("listing_id", null).order("position").order("created_at"));
  return rows.map(fromRow);
}

export async function addFixedQuestion(text) {
  const all = await listFixedQuestions();
  const t = String(text || "").trim();
  if (be().demo && all.some((q) => q.text.trim().toLowerCase() === t.toLowerCase())) throw Object.assign(new Error("duplicate"), { code: "23505" });
  const position = all.reduce((m, q) => Math.max(m, q.position), 0) + 1;
  return saveQuestion({ listingId: null, text: t, origin: "fixed", position });
}

export function saveFixedQuestion(id, text) {
  return saveQuestion({ id, text: String(text || "").trim() });
}

export async function deleteQuestion(id) {
  if (be().demo) {
    const i = mem().findIndex((q) => q.id === id);
    if (i >= 0) mem().splice(i, 1);
    emit();
    return;
  }
  await must(be().from("flat_questions").delete().eq("id", id));
}

// The unique index on (listing, criterion_key) is partial (origin = 'auto'), so PostgREST on_conflict
// cannot use it. We read the existing keys first and insert only the missing ones; if the other phone
// inserted the same key a moment earlier, the 23505 is ignored.
export async function syncAutoQuestions(listingId, wanted, resolvedKeys = []) {
  const existing = (await listQuestions(listingId)).filter((q) => q.origin === "auto");
  const have = new Set(existing.map((q) => q.criterionKey));
  const base = existing.reduce((m, q) => Math.max(m, q.position), 0);
  const toAdd = wanted.filter((w) => !have.has(w.key));
  const toClose = existing.filter((q) => !q.done && resolvedKeys.includes(q.criterionKey));

  await Promise.all(toAdd.map((w, i) =>
    saveQuestion({ listingId, text: w.text, origin: "auto", criterionKey: w.key, position: base + i + 1 })
      .catch((e) => { if (!/23505/.test(String((e && (e.code || e.message)) || e))) throw e; })));
  await Promise.all(toClose.map((q) => saveQuestion({ id: q.id, done: true })));
  return { added: toAdd.length, closed: toClose.length };
}

export function subscribeQuestions(onChange) {
  if (be().demo) { listeners.add(onChange); return () => listeners.delete(onChange); }
  return subscribe(onChange, ["flat_questions"]);
}

// The criteria gaps of one flat → auto questions (shared by details and viewing mode): one question
// per criterion without an answer, and the ones that got an answer are closed.
export function syncFromCriteria(listing) {
  const gaps = missing(listing);
  const open = new Set(gaps.map((c) => c.key));
  return syncAutoQuestions(
    listing.id,
    gaps.map((c) => ({ key: c.key, text: t("crit_" + c.key + "_q") })),
    CRITERIA.filter((c) => !open.has(c.key)).map((c) => c.key));
}
