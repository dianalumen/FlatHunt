// Offline write queue for viewing mode (same idea as the queue in Kitchen's store.js, but kept in
// localStorage so a closed tab does not lose the writes). No imports: the queue is plain logic with
// injected `send`, `storage` and `online`, so tests/viewing.html runs it with fakes.
//
// A job is { kind, patch, insert? } where patch.id names the row. Jobs for the same row are merged
// while they wait (the later field wins), so ten taps on one criterion are one write. Order between
// different rows is kept. A write that fails for a network reason waits; any other error drops the
// job and is reported through onError (a retry would fail the same way).

const KEY = "outbox";

export function isNetworkError(err, online = true) {
  if (online === false) return true;
  const msg = String((err && (err.message || err.details)) || err || "");
  return /failed to fetch|networkerror|load failed|network request failed|network connection was lost|fetch failed|offline/i.test(msg);
}

export function createOutbox({ send, storage = null, online = () => true, onChange = () => {}, onError = () => {}, retryMs = 15000, timer = { set: setTimeout, clear: clearTimeout } }) {
  let queue = [];
  let flushing = null;
  let retry = 0;

  try {
    const raw = storage && storage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : [];
    if (Array.isArray(saved)) queue = saved.filter((j) => j && j.kind && j.patch && j.patch.id);
  } catch (e) { queue = []; }

  const persist = () => {
    try { if (storage) { if (queue.length) storage.setItem(KEY, JSON.stringify(queue)); else storage.removeItem(KEY); } } catch (e) { /* storage full or blocked: the queue still works in memory */ }
    onChange(queue.length);
  };

  // Adds a job; merges into a waiting job for the same row (never into the one being sent).
  function enqueue(job) {
    const i = queue.findIndex((j, idx) => j.kind === job.kind && j.patch.id === job.patch.id && !(flushing && idx === 0));
    if (i >= 0) queue[i] = { kind: job.kind, insert: !!(queue[i].insert || job.insert), patch: { ...queue[i].patch, ...job.patch } };
    else queue.push({ kind: job.kind, insert: !!job.insert, patch: { ...job.patch } });
    persist();
    arm();
  }

  function arm() {
    timer.clear(retry);
    if (queue.length) retry = timer.set(() => { flush(); }, retryMs);
  }

  // Resolves "sent" or "queued"; rejects only for an error that is not about the network.
  async function write(job) {
    if (queue.length || !online()) { enqueue(job); if (online()) flush(); return "queued"; }
    try {
      await send(job);
      return "sent";
    } catch (err) {
      if (isNetworkError(err, online())) { enqueue(job); return "queued"; }
      throw err;
    }
  }

  // Sends the waiting jobs in order. Resolves true when the queue is empty afterwards.
  function flush() {
    if (!queue.length) return Promise.resolve(true);
    if (flushing) return flushing;
    const run = (async () => {
      while (queue.length && online()) {
        const job = queue[0];
        try {
          await send(job);
          queue.shift();
        } catch (err) {
          if (isNetworkError(err, online())) break;
          queue.shift();
          onError(err, job);
        }
        persist();
      }
      persist();
      arm();
      return !queue.length;
    })();
    // Set after the call: when the body finishes without awaiting (offline), clearing it inside
    // would happen before this assignment and leave a finished promise in `flushing` for good.
    flushing = run;
    run.then(() => { if (flushing === run) flushing = null; });
    return run;
  }

  return {
    write, flush,
    size: () => queue.length,
    jobs: () => queue.map((j) => ({ ...j, patch: { ...j.patch } })),
    // true while a write for this row is waiting (a realtime refetch must not overwrite local state then)
    pending: (kind, id) => queue.some((j) => j.kind === kind && j.patch.id === id),
    hasPendingFor: (id) => queue.some((j) => j.patch.id === id || j.patch.listingId === id)
  };
}
