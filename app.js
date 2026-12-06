// flathunt — app entry point. Boots demo or Supabase, runs the sign-in gate, checks the household
// (Kitchen's current_household()) and starts the router with the screens from js/views/.
import { t } from "./js/i18n.js";
import { $, store, toast, errorText } from "./js/ui.js";
import { state } from "./js/state.js";
import { sbBackend } from "./js/backend.js";
import { demoBackend, DEMO_USER } from "./js/demo.js";
import { initGates, hideGates, authGate, resetGate, noHomeGate, errorGate, authError } from "./js/gates.js";
import { startRouter } from "./js/shared/router.js";
import { routes } from "./js/views/routes.js";
import { setBadge } from "./js/shared/nav.js";
import { listListings, subscribe, upcomingViewings } from "./js/data/listings.js";
import { startSync } from "./js/data/sync.js"; // step 6: offline write queue

// One file (UMD build, ~34 KB gzip) instead of the +esm entry, which pulls 7 modules in 3 round trips.
// Must match the preload URL in index.html.
const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.js";

let B = null;

// ---------------------------------------------------------------------------
// Entering the app
// ---------------------------------------------------------------------------
function enter() {
  state.backend = B; // js/data/* reach their data through it
  hideGates();
  paintDemoBanner();
  startRouter(routes);
  watchBadge();
  startSync();
}

// Number of upcoming viewings on the Prezentacje icon; stays current through realtime.
function watchBadge() {
  const paint = () => listListings().then((l) => setBadge("viewings", upcomingViewings(l).length)).catch((e) => console.warn(e));
  paint();
  subscribe(paint);
}

// Demo banner (demo only): says nothing is saved and offers the way out.
function paintDemoBanner() {
  $("banner").innerHTML = state.demo
    ? '<div class="demo" role="status"><span>' + t("demo_banner") + '</span>' +
      '<button type="button" data-act="demo-exit">' + t("demo_exit") + "</button></div>"
    : "";
}

// ---------------------------------------------------------------------------
// Shell actions (data-act="name")
// ---------------------------------------------------------------------------
async function signOut() {
  if (state.demo) { location.replace(location.pathname); return; }
  try { await B.signOut(); } catch (e) { console.warn(e); }
  store("tab", null);
  location.replace(location.pathname);
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  if (el.dataset.act === "signout") signOut();
  if (el.dataset.act === "demo-exit") location.replace(location.pathname);
});

window.addEventListener("online", () => { state.online = true; });
window.addEventListener("offline", () => { state.online = false; toast(t("boot_offline_title")); });

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function loadScript(src) {
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = s.onerror = () => resolve();
    document.head.appendChild(s);
  });
}

function preconnect(url) {
  try {
    const l = document.createElement("link");
    l.rel = "preconnect";
    l.href = new URL(url).origin;
    l.crossOrigin = "";
    document.head.appendChild(l);
  } catch (e) { /* bad URL: getConfig already filtered placeholders */ }
}

function getConfig() {
  const c = window.APP_CONFIG;
  return c && c.url && c.key && !/your-project|your-publishable/i.test(c.url + c.key) ? c : null;
}

// Remove auth tokens (and errors) from the address bar after an e-mail link.
function stripAuthHash() {
  if (/access_token|refresh_token|type=|error=|error_code=/.test(location.hash)) {
    history.replaceState(null, "", location.pathname + location.search);
  }
}

async function start() {
  const params = new URLSearchParams(location.search);
  if (params.has("demo")) {
    // Demo never loads config.js or supabase-js.
    state.demo = true;
    state.user = DEMO_USER;
    B = demoBackend();
    state.householdId = await B.loadHousehold(DEMO_USER);
    enter();
    return;
  }

  // config.js and supabase-js load side by side; neither waits for the other.
  const sbLoaded = loadScript(SUPABASE_JS);
  await loadScript("config.js");
  const cfg = getConfig();
  initGates({ backend: null, onSignedIn, signOut });
  if (!cfg) { errorGate("setup"); return; }
  preconnect(cfg.url); // the session check goes there next

  await sbLoaded;
  const createClient = window.supabase && window.supabase.createClient;
  if (!createClient) { errorGate("offline"); return; }

  // Own storageKey: Kitchen, HomeCafe and FlatHunt share an origin and therefore localStorage (D-09).
  const sb = createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "hunt.auth" }
  });
  B = sbBackend(sb);
  initGates({ backend: B, onSignedIn, signOut });

  const hash = location.hash;
  let recovering = /type=recovery/.test(hash);
  const linkError = /error_code=|error=/.test(hash) ? t("auth_err_link") : "";
  B.onAuth((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      recovering = true;
      state.user = session && session.user;
      stripAuthHash();
      resetGate();
    }
  });

  let session = null;
  try { session = await B.getSession(); }
  catch (e) { stripAuthHash(); authGate(authError(e)); return; }
  stripAuthHash();
  if (recovering && session) { state.user = session.user; resetGate(); return; }
  if (session && session.user) { await onSignedIn(session.user); return; }
  authGate(linkError);
}

// After sign-in: current_household() decides. No household → "Join a household in Kitchen".
async function onSignedIn(user) {
  state.user = { id: user.id, email: user.email };
  let hid;
  try { hid = await B.loadHousehold(state.user); }
  catch (e) { console.warn(e); errorGate("db", errorText(e)); return; }
  if (!hid) { noHomeGate(state.user); return; }
  state.householdId = hid;
  enter();
}

// ?debug: viewport size and build in a corner overlay (CONVENTIONS §2).
if (new URLSearchParams(location.search).has("debug")) {
  const o = document.createElement("div");
  o.className = "debug-overlay";
  const paint = () => { o.textContent = innerWidth + "×" + innerHeight + " · build 2"; };
  paint(); addEventListener("resize", paint);
  document.body.appendChild(o);
}

// Service worker: only on https (GitHub Pages), never in local previews over http.
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

start().catch((e) => { console.error(e); errorGate("db", errorText(e)); });
