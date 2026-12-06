// The app's single offline write queue (viewing mode). Screens call write({ kind, patch }); the
// queue (js/shared/outbox.js) decides whether it goes out now or waits for the network.
//   kind "listing":  patch = { id, ...listing fields }   → saveListing
//   kind "question": patch = { id, ...question fields }  → saveQuestion (insert: true = new row)
import { state } from "../state.js";
import { store, toast, errorText } from "../ui.js";
import { createOutbox } from "../shared/outbox.js";
import { saveListing } from "./listings.js";
import { saveQuestion } from "./questions.js";

// localStorage through store() so the "hunt." prefix is applied.
export const storage = { getItem: (k) => store(k), setItem: (k, v) => store(k, v), removeItem: (k) => store(k, null) };

const watchers = new Set();
export const onQueueChange = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };

const outbox = createOutbox({
  storage,
  online: () => navigator.onLine !== false,
  send: (job) => (job.kind === "question" ? saveQuestion(job.patch, { insert: job.insert }) : saveListing(job.patch)),
  onChange: (n) => { state.queued = n; watchers.forEach((fn) => fn(n)); },
  onError: (err) => toast(errorText(err))
});

export const write = outbox.write;
export const flush = outbox.flush;
export const queued = outbox.size;
export const hasPendingFor = outbox.hasPendingFor;

// Called from app.js after sign-in: sends what an earlier session left behind and keeps trying
// whenever the network is back.
let started = false;
export function startSync() {
  if (started) return;
  started = true;
  window.addEventListener("online", () => { flush(); });
  if (queued()) flush();
}
