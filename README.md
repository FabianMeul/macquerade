# MACquerade (Decky Plugin)

Per-SSID MAC address control on SteamOS, built on top of NetworkManager's
native `cloned-mac-address` connection setting. For each saved Wi-Fi network
you choose one of three modes:

- **Original** — use the real hardware MAC.
- **Random every connection** — NetworkManager generates a fresh random MAC
  each time it associates with that SSID.
- **Fixed custom** — always use a specific MAC you set (with a "generate
  random" helper button to seed the value).

<p align="center">
  <img src="docs/screenshot-wifi-list.png" alt="MACquerade per-SSID MAC mode editor" width="420">
</p>

> Captured from the dev [harness](./harness) (see below), not a real Steam
> Deck — `@decky/ui` only resolves its actual QAM styling inside the Steam
> client itself, so colors/spacing will look more polished on-device.

## Why this works the way it does

Every saved Wi-Fi network on SteamOS already has its own NetworkManager
connection profile, one per SSID. NetworkManager supports overriding the MAC
per-profile via the `802-11-wireless.cloned-mac-address` setting, and it
re-applies that policy on every association automatically. That means the
plugin's job is just to set this property via `nmcli` — there's no need to
hook connection events or run anything in the background. "Random" mode, once
set, keeps randomizing on every future connect with zero further plugin
involvement.

**Honest caveat:** this helps with privacy/tracking and with captive portals
or data caps that key off MAC address specifically. Portals that key off
device fingerprinting, cookies, or account login won't be affected by a MAC
change alone.

## Project layout

```
macquerade/
├── main.py            # Python backend (runs as root via Decky)
├── plugin.json         # Decky metadata (note: "flags": ["root"])
├── package.json
├── tsconfig.json
├── rollup.config.js
└── src/
    ├── api.ts          # Typed callable() wrappers around main.py
    └── index.tsx        # UI: per-SSID mode dropdown + custom MAC field
```

## Backend (`main.py`)

Exposes these methods to the frontend via Decky's RPC bridge:

| Method                                | Purpose                                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `list_ssids()`                        | Lists saved Wi-Fi profiles with their current mode/MAC/active state                                |
| `set_ssid_mode(uuid, mode, mac=None)` | Applies `preserve`/`random`/`custom` to a profile; bounces the connection if it's currently active |
| `generate_mac()`                      | Returns a random, locally-administered, unicast MAC for the UI's "generate" button                 |
| `get_current_hw_mac(uuid)`            | Reads back the configured `cloned-mac-address` for a profile                                       |

Settings (which mode + custom MAC you picked per SSID) persist to
`ssid_settings.json` under Decky's plugin settings directory, keyed by
connection UUID (stable across SSID renames/reconnects).

All shell-outs go through `nmcli`, never raw `ip link`, so NetworkManager
stays the single source of truth and handles bringing interfaces down/up
correctly.

## Building

```bash
npm install
npm run build       # runs rollup (via @decky/rollup), outputs dist/index.js
```

This uses `@decky/rollup`'s `deckyPlugin()` wrapper — the same build tooling
as the official `decky-plugin-template` — rather than a hand-assembled Rollup
config, so dependency versions and bundling behavior track upstream. React
and React DOM are intentionally _not_ listed as direct dependencies: Decky
Loader injects them into the plugin's runtime from Steam's own UI process,
so they're externalized at build time and only needed as type-checking aids
(`react-router` is included as a dev dependency purely so `@decky/api`'s
internal types resolve cleanly).

This has been verified to typecheck cleanly and produce a working bundle
referencing all three backend calls (`list_ssids`, `set_ssid_mode`,
`generate_mac`).

## Testing the backend logic without a Deck

`main.py` is written so it imports cleanly without the `decky` module or a
real `nmcli` binary present (both are stubbed/optional), which makes it
possible to unit test the parsing and validation logic anywhere:

```python
import main
main.generate_random_mac()        # -> "4E:1A:9F:00:7B:33" etc.
main.MAC_RE.match("AA:BB:CC:DD:EE:FF")  # -> Match
```

For full integration testing, drop a fake `nmcli` script earlier in `PATH`
that mimics `nmcli -t -f NAME,UUID,TYPE connection show` and
`nmcli connection modify <uuid> 802-11-wireless.cloned-mac-address <value>`
output, then exercise `Plugin().list_ssids()` / `Plugin().set_ssid_mode()`
with `asyncio.run(...)`. This was done during development specifically to
confirm SSIDs containing literal colons in their name (which `nmcli -t`
escapes as `\:`) are parsed correctly — a real edge case with hotspot names
like `Coffee:Shop Free WiFi`.

## Deploying to your Deck

1. Enable Developer Mode in Decky's settings, and enable the in-app CEF
   developer tools if you want to watch frontend console output.
2. Copy this whole folder to `~/homebrew/plugins/macquerade` on the Deck
   (or use `adb`/`scp`/Decky's "install from zip" workflow after zipping it).
3. `dist/index.js` must exist (run `npm run build` first) — it's not
   regenerated on-device.
4. Restart the plugin loader: `sudo systemctl restart plugin_loader`.
5. Backend logs land in `~/homebrew/logs/macquerade/`; frontend logs are in
   the CEF console (accessible via Decky's developer settings).

### Deploying with `deploy.sh`

`deploy.sh` automates the build + copy + restart over SSH. It needs your
Deck's IP address — there's no default, so pass it explicitly:

```bash
./deploy.sh 192.168.1.42          # IP as the first argument
DECK_IP=192.168.1.42 ./deploy.sh  # or via the DECK_IP environment variable
```

The SSH user defaults to `deck`; override it with `DECK_USER=... ./deploy.sh`
if needed. The script requires key-based SSH access to the Deck (it runs
`scp`/`ssh` non-interactively for the copy and `sudo` for the install).

## Testing the UI without a Steam Deck

See [`harness/README.md`](./harness/README.md) for a standalone Vite app
that renders the real `src/index.tsx` component with mocked backend data —
useful for verifying component logic and state transitions on any machine,
including Apple Silicon Macs where Docker-based approaches don't work.
Honest caveat: it does not reproduce Steam's actual visual styling, since
`@decky/ui` only resolves its real CSS classes inside the Steam client
itself.

## Manually verifying NetworkManager behavior on-device

Useful for confirming the plugin actually did what it claims:

```bash
# See the configured policy for a profile
nmcli connection show "<SSID>" | grep cloned

# See the MAC currently in effect on the live interface
ip link show wlan0
```

After setting a profile to `random` and reconnecting, the `ip link show`
MAC should differ from the one printed by `cat /sys/class/net/wlan0/address`
controller's permanent address (find that with `nmcli -f
GENERAL.HWADDR device show wlan0` if needed, or check the sticker/info from
`ethtool -P wlan0` where supported).

## Known limitations / things worth knowing

- Changing the mode on the **currently active** connection triggers a brief
  disconnect/reconnect (`nmcli connection down` + `up`) so the new MAC takes
  effect immediately rather than on the next connect.
- "Random" mode picks a new MAC on every connection attempt — including
  Steam Deck sleep/wake cycles that drop and re-establish Wi-Fi. If a public
  network ties your session/login to your MAC, sleep/wake could log you out.
  "Fixed custom" avoids that if it's not what you want.
- This plugin needs the `root` flag in `plugin.json` since modifying
  NetworkManager connection profiles requires elevated privileges — Decky
  grants this to the Python backend process automatically when the flag is
  set, no extra `sudo` plumbing needed in the code itself.

## License

BSD-3-Clause — see [LICENSE](./LICENSE). Includes the original Decky Plugin
Template license as required by its terms.
