import {
  PanelSection,
  PanelSectionRow,
  ButtonItem,
  Spinner,
  ConfirmModal,
  showModal,
} from "@decky/ui";
import { useEffect, useState, useCallback } from "react";
import { FaUndo } from "react-icons/fa";
import { useTranslation } from "react-i18next";

import { listSsids, resetAll, getWifiEnabled, SSIDEntry } from "../api";
import { SSIDRow } from "./SSIDRow";
import { WifiOffBanner } from "./WifiOffBanner";

/** Root panel: loads saved networks and renders the list / states. */
export function Content() {
  const { t } = useTranslation();
  const [ssids, setSsids] = useState<SSIDEntry[] | null>(null);
  const [wifiOn, setWifiOn] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, enabled] = await Promise.all([listSsids(), getWifiEnabled()]);
      setSsids(list);
      setWifiOn(enabled);
      setLoadError(null);
    } catch {
      setLoadError(t("list.loadError"));
    }
  }, [t]);

  const handleReset = useCallback(() => {
    showModal(
      <ConfirmModal
        strTitle={t("reset.title")}
        strDescription={t("reset.description")}
        strOKButtonText={t("reset.confirm")}
        strCancelButtonText={t("reset.cancel")}
        bDestructiveWarning
        onOK={async () => {
          setResetMsg(null);
          setResetting(true);
          try {
            const result = await resetAll();
            if (!result.ok) {
              setResetMsg(result.error ?? t("reset.failed"));
              return;
            }
            const reverted = result.reverted ?? 0;
            const failed = result.failed ?? 0;
            setResetMsg(
              failed > 0
                ? t("reset.doneSome", { reverted, failed })
                : t("reset.done", { reverted })
            );
            await refresh();
          } finally {
            setResetting(false);
          }
        }}
      />
    );
  }, [refresh, t]);

  useEffect(() => {
    refresh();
    // Modals are mounted in a separate React root, so a refresh() called
    // from inside the edit modal can't reliably re-render this panel. Poll
    // here instead while the panel is open so the list converges on reality
    // a few seconds after any change (MAC swap + reconnect + DHCP).
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [refresh]);

  if (loadError) {
    return (
      <PanelSection>
        <PanelSectionRow>
          <span style={{ color: "#ff6b6b" }}>{loadError}</span>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={refresh}>
            {t("list.retry")}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    );
  }

  if (ssids === null) {
    return (
      <PanelSection>
        <PanelSectionRow>
          <Spinner />
        </PanelSectionRow>
      </PanelSection>
    );
  }

  if (ssids.length === 0) {
    return (
      <>
        {!wifiOn && <WifiOffBanner />}
        <PanelSection>
          <PanelSectionRow>
            <span>{t("list.empty")}</span>
          </PanelSectionRow>
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={refresh}>
              {t("list.refresh")}
            </ButtonItem>
          </PanelSectionRow>
        </PanelSection>
      </>
    );
  }

  // Active connection first; otherwise keep nmcli's own ordering (a stable
  // sort only moves the active entry, it doesn't reorder the rest).
  const ordered = [...ssids].sort((a, b) => Number(b.active) - Number(a.active));

  return (
    <>
      {!wifiOn && <WifiOffBanner />}
      {ordered.map((entry) => (
        <SSIDRow
          key={entry.uuid}
          entry={entry}
          onChanged={refresh}
        />
      ))}
      <PanelSection>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={refresh}>
            {t("list.refreshList")}
          </ButtonItem>
        </PanelSectionRow>
        {resetMsg && (
          <PanelSectionRow>
            <span style={{ fontSize: "0.85em", opacity: 0.9 }}>{resetMsg}</span>
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={handleReset} disabled={resetting}>
            {resetting ? (
              <Spinner />
            ) : (
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  color: "#ff6b6b",
                }}
              >
                <FaUndo /> {t("reset.button")}
              </span>
            )}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
