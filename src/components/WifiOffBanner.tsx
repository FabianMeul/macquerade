import { PanelSection, PanelSectionRow } from "@decky/ui";
import { FaWifi } from "react-icons/fa";
import { useTranslation } from "react-i18next";

/** Informational banner shown above the list when the Wi-Fi radio is off. */
export function WifiOffBanner() {
  const { t } = useTranslation();
  return (
    <PanelSection>
      <PanelSectionRow>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            color: "#ffd166",
          }}
        >
          <FaWifi style={{ opacity: 0.8, flexShrink: 0 }} />
          <span style={{ fontSize: "0.9em" }}>{t("wifiOff")}</span>
        </div>
      </PanelSectionRow>
    </PanelSection>
  );
}
