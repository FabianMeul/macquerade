import { FaMicrochip, FaRandom, FaMask } from "react-icons/fa";
import { useTranslation } from "react-i18next";

import { SSIDEntry } from "../api";

/** The single icon that represents an SSID's configured MAC mode. */
export function MacModeIcon({ entry }: { entry: SSIDEntry }) {
  const { t } = useTranslation();
  switch (entry.mode) {
    case "preserve":
      return <FaMicrochip title={t("modeIcon.preserve")} />;
    case "random":
      return <FaRandom title={t("modeIcon.random")} />;
    case "custom":
      return (
        <FaMask
          title={
            entry.mac
              ? t("modeIcon.customWith", { mac: entry.mac })
              : t("modeIcon.custom")
          }
        />
      );
    default:
      return null;
  }
}
