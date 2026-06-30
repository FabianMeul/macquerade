#!/usr/bin/env bash
# Exercises main.py's Plugin class without a real Steam Deck, NetworkManager,
# or root. Spins up a fake `nmcli` (and `ip`) on PATH and, for the active
# code paths that read sysfs / drive ip-link, monkeypatches the two helpers
# that touch the kernel so the reconnect+poll logic runs and converges fast.
# Runnable from any directory.

set -e
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"
MOCK_BIN="$(mktemp -d)"

cat > "$MOCK_BIN/nmcli" << 'EOF'
#!/usr/bin/env python3
import sys
args = sys.argv[1:]

if args[:5] == ["-t", "-f", "NAME,UUID,TYPE", "connection", "show"]:
    print("HomeWifi:11111111-1111-1111-1111-111111111111:802-11-wireless")
    print(r"Coffee\:Shop Free WiFi:22222222-2222-2222-2222-222222222222:802-11-wireless")
    print("WiredEthernet:33333333-3333-3333-3333-333333333333:802-3-ethernet")
    sys.exit(0)

if args[:4] == ["-t", "-f", "802-11-wireless.cloned-mac-address", "connection"] and args[4] == "show":
    uuid = args[5]
    macs = {
        "11111111-1111-1111-1111-111111111111": "random",
        "22222222-2222-2222-2222-222222222222": "AA:BB:CC:11:22:33",
    }
    print(f"802-11-wireless.cloned-mac-address:{macs.get(uuid, '')}")
    sys.exit(0)

# Active connections, device-aware form (_active_uuid_to_device): HomeWifi is
# the connected profile, on wlan0.
if args[:4] == ["-t", "-f", "UUID,DEVICE", "connection"] and "--active" in args:
    print("11111111-1111-1111-1111-111111111111:wlan0")
    sys.exit(0)

# Active connections, UUID-only form (_is_profile_active).
if args[:4] == ["-t", "-f", "UUID", "connection"] and "--active" in args:
    print("11111111-1111-1111-1111-111111111111")
    sys.exit(0)

if args[:2] == ["connection", "modify"]:
    sys.exit(0)

if args[:2] in (["connection", "down"], ["connection", "up"]):
    sys.exit(0)

sys.stderr.write(f"unhandled nmcli args: {args}\n")
sys.exit(1)
EOF
chmod +x "$MOCK_BIN/nmcli"

# Belt-and-suspenders: the python harness monkeypatches the helpers that call
# `ip`, but stub it anyway so an unexpected call doesn't blow up the test.
cat > "$MOCK_BIN/ip" << 'EOF'
#!/usr/bin/env python3
import sys
args = sys.argv[1:]
if args[:2] == ["link", "show"]:
    print(f"2: {args[2]}: <BROADCAST,MULTICAST,UP> mtu 1500")
    print("    link/ether 4e:1a:9f:00:7b:33 brd ff:ff:ff:ff:ff:ff permaddr a4:c3:f0:11:22:33")
sys.exit(0)
EOF
chmod +x "$MOCK_BIN/ip"

PATH="$MOCK_BIN:$PATH" python3 - << 'PYEOF'
import sys, asyncio, tempfile, os
sys.path.insert(0, ".")
import main

LOCAL_NIBBLES = set("2 6 A E".split())


def is_locally_administered(mac: str) -> bool:
    return mac[1].upper() in LOCAL_NIBBLES


async def run():
    plugin = main.Plugin()
    tmpdir = tempfile.mkdtemp()
    plugin._settings_path = lambda: os.path.join(tmpdir, "settings.json")

    # Simulate sysfs: _set_iface_mac records what was "applied" to a device,
    # and _device_mac reads it back, so the post-reconnect poll converges
    # immediately instead of spinning 15s against a sysfs that doesn't exist.
    applied: dict = {}

    async def fake_set_iface_mac(device, mac):
        applied[device] = mac.upper()

    async def fake_device_mac(device):
        return applied.get(device)

    plugin._set_iface_mac = fake_set_iface_mac
    plugin._device_mac = fake_device_mac

    print("== list_ssids() ==")
    ssids = await plugin.list_ssids()
    for s in ssids:
        print(" ", s)
    assert len(ssids) == 2, f"expected 2 wifi profiles, got {len(ssids)}"
    by_ssid = {s["ssid"]: s for s in ssids}
    assert "Coffee:Shop Free WiFi" in by_ssid, "escaped-colon SSID not parsed"
    assert by_ssid["HomeWifi"]["active"] is True, "HomeWifi should be active"
    assert by_ssid["Coffee:Shop Free WiFi"]["active"] is False

    print()
    print("== set_ssid_mode: random on the active profile (full reconnect) ==")
    r = await plugin.set_ssid_mode("11111111-1111-1111-1111-111111111111", "random")
    print(" ", r)
    assert r == {"ok": True}, f"reconnect path should fully succeed, got {r}"
    assert "wlan0" in applied, "random mode should drive a MAC onto the device"
    assert is_locally_administered(applied["wlan0"]), applied["wlan0"]

    print("== set_ssid_mode: custom on the active profile (full reconnect) ==")
    r = await plugin.set_ssid_mode(
        "11111111-1111-1111-1111-111111111111", "custom", mac="aa:bb:cc:dd:ee:ff"
    )
    print(" ", r)
    assert r == {"ok": True}, f"reconnect path should fully succeed, got {r}"
    assert applied["wlan0"] == "AA:BB:CC:DD:EE:FF", applied["wlan0"]

    print("== set_ssid_mode: custom on an inactive profile (no reconnect) ==")
    r = await plugin.set_ssid_mode(
        "22222222-2222-2222-2222-222222222222", "custom", mac="aa:bb:cc:dd:ee:ff"
    )
    print(" ", r)
    assert r == {"ok": True}, r

    print("== set_ssid_mode: invalid MAC rejected ==")
    r = await plugin.set_ssid_mode(
        "22222222-2222-2222-2222-222222222222", "custom", mac="not-a-mac"
    )
    print(" ", r)
    assert r == {"ok": False, "code": "invalid_mac"}, r

    print("== set_ssid_mode: invalid mode rejected ==")
    r = await plugin.set_ssid_mode(
        "22222222-2222-2222-2222-222222222222", "bogus"
    )
    print(" ", r)
    assert r == {"ok": False, "code": "invalid_mode"}, r

    print()
    print("ALL TESTS PASSED")


asyncio.run(run())
PYEOF

rm -rf "$MOCK_BIN"
