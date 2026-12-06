// Route table: the five tabs and their screens. One file per screen in js/views/; a screen is
// { tab?, mount(root, params), update?(root), unmount?(root) }. Later steps add routes here
// (step 4: detail with tab: false, step 6: viewing) on their own lines, under a step comment.
import list from "./list.js";
import map from "./map.js";
import add from "./add.js";
import viewings from "./viewings.js";
import settings from "./settings.js";

export const routes = {
  home: "list",
  tabs: [
    { name: "list", icon: "list", label: "tab_list" },
    { name: "map", icon: "map", label: "tab_map" },
    { name: "add", icon: "add", label: "tab_add" },
    { name: "viewings", icon: "viewings", label: "tab_viewings" },
    { name: "settings", icon: "settings", label: "tab_settings" }
  ],
  views: { list, map, add, viewings, settings }
  // step 4: detail: detail,   step 6: viewing: viewing
};
