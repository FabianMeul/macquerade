import { definePlugin, staticClasses } from "@decky/ui";
import { FaWifi } from "react-icons/fa";

import { syncSteamLanguage } from "./i18n";
import { Content } from "./components/Content";

// Initialize i18n and follow the Deck's language (no-op outside Steam).
syncSteamLanguage();

export default definePlugin(() => ({
  name: "MACquerade",
  titleView: <div className={staticClasses.Title}>MACquerade</div>,
  content: <Content />,
  icon: <FaWifi />,
}));
