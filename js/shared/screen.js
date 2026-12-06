// Shared building blocks for screens: the page header and the empty state. Steps 3-6 keep using
// screenHead() so every screen looks the same.
import { esc } from "../ui.js";

// title: big word (or the app logo when logo: true); sub: small grey line under it.
export function screenHead({ title, sub = "", action = "" }) {
  return '<header class="screen-head"><div class="titles">' +
    '<h1 class="ttl">' + esc(title) + "</h1>" +
    (sub ? '<div class="sub">' + esc(sub) + "</div>" : "") +
    "</div>" + action + "</header>";
}

// An empty screen: grey tile with a line of text. Steps replace it with content.
export function emptyScreen({ title, text }) {
  return screenHead({ title }) +
    '<section class="empty rise" style="--d:60ms"><p>' + esc(text) + "</p></section>";
}
