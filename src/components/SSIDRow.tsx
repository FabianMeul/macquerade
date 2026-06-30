import { PanelSection, PanelSectionRow, ButtonItem, showModal } from "@decky/ui";
import { useTranslation } from "react-i18next";
import { FaWifi } from "react-icons/fa";

import { SSIDEntry } from "../api";
import { MacModeIcon } from "./MacModeIcon";
import { SSIDEditModal } from "./SSIDEditModal";

/** One row in the saved-network list. Clicking opens an edit modal. */
export function SSIDRow({
  entry,
  onChanged,
}: {
  entry: SSIDEntry;
  onChanged: () => void;
}) {
  const { t } = useTranslation();

  const handleOpen = () => {
    showModal(
      <SSIDEditModal entry={entry} onChanged={onChanged} />,
      undefined,
      { strTitle: entry.ssid }
    );
  };

  return (
    <PanelSection>
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={handleOpen}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              width: "100%",
            }}
          >
            <span
              style={{
                flex: 1,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {entry.ssid}
            </span>
            {entry.active && (
              <FaWifi
                title={t("row.connected")}
                style={{ color: "#5cff8f", flexShrink: 0 }}
              />
            )}
            <span style={{ display: "flex", flexShrink: 0, opacity: 0.85 }}>
              <MacModeIcon entry={entry} />
            </span>
          </div>
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
}
