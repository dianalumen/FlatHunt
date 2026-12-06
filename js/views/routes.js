// Route table: the five tabs and their screens. One file per screen in js/views/; a screen is
// { tab?, mount(root, params), update?(root), unmount?(root) }. Later steps add routes here
// (step 4: detail with tab: false, step 6: viewing) on their own lines, under a step comment.
import list from "./list.js";
import map from "./map.js";
import add, { edit } from "./add.js";
import viewings from "./viewings.js";
import settings from "./settings.js";
import detail from "./detail.js"; // step 4
import viewing from "./viewing.js"; // step 6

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
};

// step 4: detail screen (#detail/<id>, hides the tab bar)
routes.views.detail = detail;

// step 6: viewing mode (#viewing/<id>, hides the tab bar); edit (#edit/<id>, the add form filled in); settings is the existing tab
routes.views.viewing = viewing;
routes.views.edit = edit;

