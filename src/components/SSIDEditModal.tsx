import {
  ModalRoot,
  PanelSectionRow,
  ButtonItem,
  DropdownItem,
  TextField,
  Field,
} from "@decky/ui";
import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";

import { setSsidMode, generateMac, SSIDEntry, SSIDMode } from "../api";
import { MODE_VALUES, MAC_RE } from "../constants";

export function SSIDEditModal({
  entry,
  closeModal,
  onChanged,
}: {
  entry: SSIDEntry;
  closeModal?: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<SSIDMode>(entry.mode);
  const [mac, setMac] = useState<string>(entry.mac ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const macValid = mode !== "custom" || MAC_RE.test(mac);
  const dirty =
    mode !== entry.mode ||
    (mode === "custom" && mac !== (entry.mac ?? ""));

  const handleGenerate = useCallback(async () => {
    const newMac = await generateMac();
    setMac(newMac);
  }, []);

  const handleSave = useCallback(async () => {
    setError(null);
    setWarning(null);
    setSaving(true);
    try {
      const result = await setSsidMode(
        entry.uuid,
        mode,
        mode === "custom" ? mac : undefined
      );
      if (!result.ok) {
        setError(
          result.code
            ? t(`error.${result.code}`)
            : result.error ?? t("error.apply_failed")
        );
      } else {
        if (result.warning_code) setWarning(t(`warning.${result.warning_code}`));
        else if (result.warning) setWarning(result.warning);
        // Best-effort instant trigger; the panel also polls on an interval,
        // which is what actually drives the visible refresh (this callback
        // crosses into the panel's separate React root).
        onChanged();
        closeModal?.();
      }
    } finally {
      setSaving(false);
    }
  }, [entry.uuid, mode, mac, onChanged, closeModal, t]);

  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal} onEscKeypress={closeModal}>
      {entry.active && entry.current_mac && (
        <PanelSectionRow>
          <span style={{ fontSize: "0.85em", opacity: 0.7 }}>
            {t("row.currentMac", { mac: entry.current_mac })}
          </span>
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <DropdownItem
          label={t("row.macBehavior")}
          rgOptions={MODE_VALUES.map((m) => ({
            data: m,
            label: t(`mode.${m}`),
          }))}
          selectedOption={mode}
          onChange={(option) => setMode(option.data as SSIDMode)}
        />
      </PanelSectionRow>

      {mode === "custom" && (
        <>
          <PanelSectionRow>
            <Field label={t("row.customMacLabel")}>
              <TextField
                value={mac}
                onChange={(e) => setMac(e.target.value.toUpperCase())}
                description={t("row.macFormatHint")}
              />
            </Field>
          </PanelSectionRow>
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={handleGenerate}>
              {t("row.generate")}
            </ButtonItem>
          </PanelSectionRow>
          {!macValid && mac.length > 0 && (
            <PanelSectionRow>
              <span style={{ color: "#ff6b6b", fontSize: "0.85em" }}>
                {t("row.invalidFormat")}
              </span>
            </PanelSectionRow>
          )}
        </>
      )}

      <PanelSectionRow>
        <ButtonItem
          layout="below"
          disabled={!dirty || saving || !macValid}
          onClick={handleSave}
        >
          {saving ? t("row.applying") : t("row.apply")}
        </ButtonItem>
      </PanelSectionRow>

      {error && (
        <PanelSectionRow>
          <span style={{ color: "#ff6b6b", fontSize: "0.85em" }}>{error}</span>
        </PanelSectionRow>
      )}
      {warning && (
        <PanelSectionRow>
          <span style={{ color: "#ffd166", fontSize: "0.85em" }}>{warning}</span>
        </PanelSectionRow>
      )}
    </ModalRoot>
  );
}
