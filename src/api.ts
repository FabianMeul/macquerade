import { callable } from "@decky/api";

export type SSIDMode = "preserve" | "random" | "custom";

export interface SSIDEntry {
  uuid: string;
  ssid: string;
  mode: SSIDMode;
  mac: string | null;
  active: boolean;
  current_mac: string | null;
}

export interface SetModeResult {
  ok: boolean;
  /** Raw, untranslatable detail (e.g. nmcli stderr). */
  error?: string;
  /** Stable error code, translated in the UI via `error.<code>`. */
  code?: string;
  /** Raw warning text (fallback when no code is provided). */
  warning?: string;
  /** Stable warning code, translated in the UI via `warning.<code>`. */
  warning_code?: string;
}

export interface GetMacResult {
  ok: boolean;
  error?: string;
  cloned_mac_address?: string;
}

export interface ResetResult {
  ok: boolean;
  error?: string;
  reverted?: number;
  failed?: number;
}

/**
 * List every saved Wi-Fi connection profile along with the plugin's
 * configured MAC mode for it.
 */
export const listSsids = callable<[], SSIDEntry[]>("list_ssids");

/** Whether the Wi-Fi radio is currently on. */
export const getWifiEnabled = callable<[], boolean>("get_wifi_enabled");

/**
 * Apply a MAC policy to a connection profile.
 *  - mode "preserve": use the real hardware MAC
 *  - mode "random": NetworkManager regenerates a random MAC every connect
 *  - mode "custom": always use the given fixed MAC (required)
 */
export const setSsidMode = callable<
  [uuid: string, mode: SSIDMode, mac?: string],
  SetModeResult
>("set_ssid_mode");

/** Ask the backend to generate a random, locally-administered MAC string. */
export const generateMac = callable<[], string>("generate_mac");

/** Best-effort read of the currently configured cloned-mac-address value. */
export const getCurrentHwMac = callable<[uuid: string], GetMacResult>(
  "get_current_hw_mac"
);

/**
 * Completely reset the plugin: revert every profile the plugin has touched
 * back to the hardware MAC and clear all saved per-SSID settings.
 */
export const resetAll = callable<[], ResetResult>("reset_all");
