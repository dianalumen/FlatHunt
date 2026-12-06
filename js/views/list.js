// Screen "list" (empty skeleton from step 2). Step 3 replaces mount() with the real screen and
// touches only this file (plus its own keys at the end of i18n/pl.js).
import { t } from "../i18n.js";
import { emptyScreen } from "../shared/screen.js";

export default {
  mount(root) {
    root.innerHTML = emptyScreen({ title: t("app_name"), text: t("empty_list") });
  }
};
