// Stand-in for src/api.ts, swapped in by vite.config.ts's alias so that
// src/index.tsx can be imported completely unmodified. Mirrors the same
// exported names and types as the real module; only the implementations
// differ (in-memory fake data + artificial network delay instead of
// Decky's callable() RPC bridge).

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
  error?: string;
  code?: string;
  warning?: string;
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

const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));

// Flip to false to preview the "Wi-Fi is off" state in the harness.
let fakeWifiEnabled = true;

// In-memory fake state, seeded with a few realistic entries including an
// SSID with a colon in the name (the real edge case main.py handles).
let fakeSsids: SSIDEntry[] = [
  {
    uuid: "11111111-1111-1111-1111-111111111111",
    ssid: "HomeWifi",
    mode: "preserve",
    mac: null,
    active: true,
    current_mac: "A4:C3:F0:11:22:33",
  },
  {
    uuid: "22222222-2222-2222-2222-222222222222",
    ssid: "Coffee:Shop Free WiFi",
    mode: "random",
    mac: null,
    active: false,
    current_mac: null,
  },
  {
    uuid: "33333333-3333-3333-3333-333333333333",
    ssid: "Airport Lounge",
    mode: "custom",
    mac: "AA:BB:CC:11:22:33",
    active: false,
    current_mac: null,
  },
];

function randomMac(): string {
  const localBits = ["2", "6", "A", "E"];
  const first =
    "0123456789ABCDEF"[Math.floor(Math.random() * 16)] +
    localBits[Math.floor(Math.random() * localBits.length)];
  const rest = Array.from({ length: 5 }, () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .toUpperCase()
      .padStart(2, "0"),
  );
  return [first, ...rest].join(":");
}

const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

export async function listSsids(): Promise<SSIDEntry[]> {
  await delay(400); // simulate the real RPC round-trip latency
  return fakeSsids.map((e) => ({ ...e }));
}

export async function getWifiEnabled(): Promise<boolean> {
  await delay(150);
  return fakeWifiEnabled;
}

export async function setSsidMode(
  uuid: string,
  mode: SSIDMode,
  mac?: string,
): Promise<SetModeResult> {
  await delay(500);

  // Mirror the backend: return stable codes, not prose (the UI translates).
  if (mode === "custom" && (!mac || !MAC_RE.test(mac))) {
    return { ok: false, code: "invalid_mac" };
  }

  const entry = fakeSsids.find((e) => e.uuid === uuid);
  if (!entry) {
    return { ok: false, error: "Unknown SSID" };
  }

  entry.mode = mode;
  entry.mac = mode === "custom" ? mac!.toUpperCase() : null;

  // Occasionally simulate the "active connection bounce" warning path,
  // mirroring main.py's behavior when nmcli reconnect fails.
  if (entry.active && Math.random() < 0.15) {
    return { ok: true, warning_code: "reconnect_failed" };
  }

  // Mirror main.py's post-reconnect poll: update current_mac to reflect
  // what sysfs would return after NM finishes reassociating.
  if (entry.active) {
    if (mode === "custom") {
      entry.current_mac = mac!.toUpperCase();
    } else if (mode === "random") {
      entry.current_mac = randomMac();
    } else {
      entry.current_mac = "A4:C3:F0:11:22:33"; // simulated hardware MAC
    }
  }

  return { ok: true };
}

export async function generateMac(): Promise<string> {
  await delay(150);
  return randomMac();
}

export async function getCurrentHwMac(uuid: string): Promise<GetMacResult> {
  await delay(300);
  const entry = fakeSsids.find((e) => e.uuid === uuid);
  if (!entry) return { ok: false, error: "Unknown SSID" };
  return { ok: true, cloned_mac_address: entry.mac ?? entry.mode };
}

export async function resetAll(): Promise<ResetResult> {
  await delay(600);
  // Mirror the backend: every touched profile goes back to "preserve".
  const reverted = fakeSsids.length;
  fakeSsids = fakeSsids.map((e) => ({ ...e, mode: "preserve", mac: null }));
  return { ok: true, reverted, failed: 0 };
}
