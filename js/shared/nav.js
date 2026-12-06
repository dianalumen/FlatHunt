// Bottom navigation: a floating black pill. The active tab is a white pill with its label; the
// others are icons only (SPEC → Design). Tabs: [{ name, icon, label }].
import { t } from "../i18n.js";
import { $, esc, icon } from "../ui.js";

export function buildTabbar(tabs, go) {
  const bar = $("tabbar");
  bar.innerHTML = '<nav aria-label="' + esc(t("tabs_label")) + '">' +
    tabs.map((x) =>
      '<button type="button" data-tab="' + esc(x.name) + '" aria-label="' + esc(t(x.label)) + '">' +
      icon(x.icon) + "<span>" + esc(t(x.label)) + '</span><i class="badge" hidden></i></button>').join("") +
    "</nav>";
  bar.onclick = (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) go(b.dataset.tab);
  };
}

export function paintTabbar(name) {
  document.querySelectorAll("#tabbar [data-tab]").forEach((b) => {
    if (b.dataset.tab === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
}

// Count badge on a tab icon (e.g. upcoming viewings); 0 hides it.
export function setBadge(name, n) {
  const el = document.querySelector('#tabbar [data-tab="' + name + '"] .badge');
  if (!el) return;
  el.hidden = !n;
  el.textContent = n > 9 ? "9+" : String(n || "");
  el.setAttribute("aria-label", t("tab_badge", { n }));
}
