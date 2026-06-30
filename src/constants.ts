import { SSIDMode } from "./api";

// Selectable MAC modes, in display order. Labels are resolved at render time
// via the i18n keys `mode.<value>` (see src/locales/en.json).
export const MODE_VALUES: SSIDMode[] = ["preserve", "random", "custom"];

export const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;
