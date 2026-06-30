import os
import re
import random
import asyncio
import json
from typing import List, Optional

# Decky's injected helper module (available at runtime on the Deck; not importable
# in a plain dev environment, hence the try/except so the file still parses).
try:
    import decky  # type: ignore
except ImportError:  # pragma: no cover - only true outside the Decky runtime
    decky = None  # type: ignore


MAC_RE = re.compile(r"^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$")

# Locally-administered, unicast OUI prefixes (2nd hex digit in {2,6,A,E}) so
# generated MACs never collide with a real vendor-assigned address.
_LOCALLY_ADMINISTERED_NIBBLES = ["2", "6", "A", "E"]


class NmcliError(Exception):
    def __init__(self, message: str, stderr: str = ""):
        super().__init__(message)
        self.stderr = stderr


def _log_info(msg: str) -> None:
    if decky:
        decky.logger.info(msg)
    else:  # pragma: no cover
        print(f"[INFO] {msg}")


def _log_error(msg: str) -> None:
    if decky:
        decky.logger.error(msg)
    else:  # pragma: no cover
        print(f"[ERROR] {msg}")


def generate_random_mac() -> str:
    """Generate a random, locally-administered, unicast MAC address."""
    first_nibble = random.choice("0123456789ABCDEF")
    second_nibble = random.choice(_LOCALLY_ADMINISTERED_NIBBLES)
    octets = [first_nibble + second_nibble] + [
        f"{random.randint(0, 255):02X}" for _ in range(5)
    ]
    return ":".join(octets)


async def _run_cmd(*args: str) -> str:
    """Run a command and return stdout, raising NmcliError on non-zero exit."""
    proc = await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()
    stdout_s = stdout.decode("utf-8", errors="replace").strip()
    stderr_s = stderr.decode("utf-8", errors="replace").strip()

    if proc.returncode != 0:
        _log_error(f"Command failed ({' '.join(args)}): {stderr_s}")
        raise NmcliError(f"Command failed: {' '.join(args)}", stderr_s)

    return stdout_s


async def _nmcli(*args: str) -> str:
    return await _run_cmd("nmcli", *args)


class Plugin:
    # ----- settings persistence -----------------------------------------

    def _settings_path(self) -> str:
        base = decky.DECKY_PLUGIN_SETTINGS_DIR if decky else "."
        return os.path.join(base, "ssid_settings.json")

    def _load_all_settings(self) -> dict:
        path = self._settings_path()
        if not os.path.exists(path):
            return {}
        try:
            with open(path, "r") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError) as e:
            _log_error(f"Failed to read settings file, starting fresh: {e}")
            return {}

    def _save_all_settings(self, data: dict) -> None:
        path = self._settings_path()
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp_path = path + ".tmp"
        with open(tmp_path, "w") as f:
            json.dump(data, f, indent=2)
        os.replace(tmp_path, path)  # atomic on same filesystem

    # ----- nmcli helpers --------------------------------------------------

    async def _list_wifi_profiles(self) -> List[dict]:
        """Return saved Wi-Fi connection profiles as [{name, uuid}, ...]."""
        # -t = terse/machine-readable, -f = fields, escaped colons in names
        # are unescaped by nmcli using a backslash; we split carefully.
        out = await _nmcli(
            "-t", "-f", "NAME,UUID,TYPE", "connection", "show"
        )
        profiles = []
        for line in out.splitlines():
            if not line.strip():
                continue
            # Fields are colon-separated; NAME may itself contain escaped
            # colons as "\:" so split from the right on the two known fields.
            parts = line.rsplit(":", 2)
            if len(parts) != 3:
                continue
            name, uuid, conn_type = parts
            name = name.replace("\\:", ":")
            if conn_type in ("802-11-wireless", "wifi"):
                profiles.append({"name": name, "uuid": uuid})
        return profiles

    async def _get_cloned_mac(self, uuid: str) -> str:
        out = await _nmcli(
            "-t",
            "-f",
            "802-11-wireless.cloned-mac-address",
            "connection",
            "show",
            uuid,
        )
        # format is "802-11-wireless.cloned-mac-address:<value>"
        if ":" in out:
            return out.split(":", 1)[1].strip()
        return ""

    async def _is_wifi_enabled(self) -> bool:
        """Whether the Wi-Fi radio is currently on ('nmcli radio wifi')."""
        out = await _nmcli("radio", "wifi")
        return out.strip().lower() == "enabled"

    async def _active_uuid_to_device(self) -> dict:
        """Return {uuid: device_name} for all currently active connections."""
        out = await _nmcli("-t", "-f", "UUID,DEVICE", "connection", "show", "--active")
        result = {}
        for line in out.splitlines():
            if ":" in line:
                uuid, _, device = line.partition(":")
                result[uuid.strip()] = device.strip()
        return result

    async def _device_mac(self, device: str) -> Optional[str]:
        """Read the live MAC address of a network interface from sysfs."""
        try:
            with open(f"/sys/class/net/{device}/address") as f:
                return f.read().strip().upper()
        except OSError:
            return None

    async def _device_hw_mac(self, device: str) -> Optional[str]:
        """Return the permanent (hardware) MAC of an interface.

        When a MAC has been spoofed, 'ip link show' includes a 'permaddr'
        field showing the original hardware MAC. If absent, the current
        address is already the hardware MAC.
        """
        try:
            out = await _run_cmd("ip", "link", "show", device)
            m = re.search(r"permaddr\s+((?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2})", out)
            if m:
                return m.group(1).upper()
            return await self._device_mac(device)
        except Exception:
            return None

    async def _set_iface_mac(self, device: str, mac: str) -> None:
        """Set a MAC address directly on a network interface via ip-link.

        iwlwifi (Steam Deck) requires the interface to be link-down before
        accepting a MAC change, so we bring it down, change, then back up.
        The interface must be up for Wi-Fi to scan and for a subsequent
        'nmcli connection up' to reconnect.
        """
        await _run_cmd("ip", "link", "set", device, "down")
        await _run_cmd("ip", "link", "set", device, "address", mac)
        await _run_cmd("ip", "link", "set", device, "up")

    async def _is_profile_active(self, uuid: str) -> bool:
        out = await _nmcli("-t", "-f", "UUID", "connection", "show", "--active")
        active_uuids = {u.strip() for u in out.splitlines() if u.strip()}
        return uuid in active_uuids

    async def _reset_all_profiles(self) -> dict:
        """
        Revert the cloned-mac-address of every profile the plugin has touched
        back to 'preserve', clear the settings file, and bounce any active
        profile so the hardware MAC applies immediately. Shared by the reset
        button and the uninstall hook.
        """
        settings = self._load_all_settings()
        uuids = list(settings.keys())
        reverted = 0
        failed = 0
        active_to_bounce: List[str] = []

        for uuid in uuids:
            try:
                await _nmcli(
                    "connection",
                    "modify",
                    uuid,
                    "802-11-wireless.cloned-mac-address",
                    "preserve",
                )
                reverted += 1
                try:
                    if await self._is_profile_active(uuid):
                        active_to_bounce.append(uuid)
                except NmcliError:
                    pass
            except NmcliError as e:
                # Profile may have been deleted in NM already; keep going so
                # one stale UUID can't block the rest of the reset.
                _log_error(f"reset: failed to revert {uuid}: {e.stderr}")
                failed += 1

        # Forget plugin settings regardless of nmcli outcomes.
        try:
            path = self._settings_path()
            if os.path.exists(path):
                os.remove(path)
        except OSError as e:
            _log_error(f"reset: failed to remove settings file: {e}")

        # Reconnect active profiles so the reverted (hardware) MAC takes effect.
        try:
            devs = await self._active_uuid_to_device()
        except NmcliError:
            devs = {}
        for uuid in active_to_bounce:
            try:
                device = devs.get(uuid)
                await _nmcli("connection", "down", uuid)
                if device:
                    hw_mac = await self._device_hw_mac(device)
                    if hw_mac:
                        await self._set_iface_mac(device, hw_mac)
                await _nmcli("connection", "up", uuid)
            except NmcliError as e:
                _log_error(f"reset: reconnect failed for {uuid}: {e.stderr}")

        return {"reverted": reverted, "failed": failed}

    # ----- public API exposed to the frontend ------------------------------

    async def list_ssids(self) -> List[dict]:
        """
        Return every saved Wi-Fi network with its current cloned-mac-address
        policy and the plugin's per-SSID configured mode/mac.
        """
        try:
            profiles = await self._list_wifi_profiles()
        except NmcliError as e:
            _log_error(f"list_ssids: nmcli failed: {e.stderr}")
            return []

        settings = self._load_all_settings()
        try:
            active_devices = await self._active_uuid_to_device()
        except NmcliError:
            active_devices = {}

        result = []
        for p in profiles:
            uuid = p["uuid"]
            saved = settings.get(uuid, {"mode": "preserve", "mac": None})
            device = active_devices.get(uuid)
            active = device is not None
            current_mac = await self._device_mac(device) if device else None
            result.append(
                {
                    "uuid": uuid,
                    "ssid": p["name"],
                    "mode": saved.get("mode", "preserve"),
                    "mac": saved.get("mac"),
                    "active": active,
                    "current_mac": current_mac,
                }
            )
        return result

    async def get_wifi_enabled(self) -> bool:
        """Report whether the Wi-Fi radio is on. Defaults to True if nmcli
        can't be queried, so a transient error never hides the network list."""
        try:
            return await self._is_wifi_enabled()
        except NmcliError as e:
            _log_error(f"get_wifi_enabled: nmcli failed: {e.stderr}")
            return True

    async def set_ssid_mode(
        self, uuid: str, mode: str, mac: Optional[str] = None
    ) -> dict:
        """
        Apply a MAC policy to a given connection profile (by UUID).

        mode:
          - "preserve": use the hardware MAC (NM value: preserve)
          - "random":   NM regenerates a random MAC on every connect (NM value: random)
          - "custom":   a fixed MAC the plugin sets explicitly (requires `mac`)
        """
        # Human-readable strings live in the frontend's i18n catalog; the
        # backend returns stable codes the UI maps to the active language.
        if mode not in ("preserve", "random", "custom"):
            return {"ok": False, "code": "invalid_mode"}

        if mode == "custom":
            if not mac or not MAC_RE.match(mac):
                return {"ok": False, "code": "invalid_mac"}
            nm_value = mac.upper()
        else:
            nm_value = mode  # "preserve" or "random" map directly to NM keywords

        try:
            await _nmcli(
                "connection",
                "modify",
                uuid,
                "802-11-wireless.cloned-mac-address",
                nm_value,
            )
        except NmcliError as e:
            return {"ok": False, "error": e.stderr or str(e)}

        # Persist the plugin-level intent (so the UI can show "random" even
        # though NM itself doesn't expose what MAC it picked until connected).
        settings = self._load_all_settings()
        settings[uuid] = {"mode": mode, "mac": mac.upper() if mode == "custom" else None}
        self._save_all_settings(settings)

        # If this profile is currently active, bounce it so the change
        # takes effect immediately rather than on the next reconnect.
        try:
            devs = await self._active_uuid_to_device()
            device = devs.get(uuid)
            _log_info(f"set_ssid_mode: uuid={uuid} mode={mode} device={device}")
            if device:
                await _nmcli("connection", "down", uuid)
                _log_info("set_ssid_mode: connection down OK")

                # Determine the MAC to apply via ip-link (NM's cloned-mac-address
                # is unreliable on SteamOS, so we drive the change ourselves).
                if mode == "custom":
                    iface_mac: Optional[str] = nm_value
                elif mode == "random":
                    iface_mac = generate_random_mac()
                else:  # preserve — restore the hardware/permanent MAC
                    iface_mac = await self._device_hw_mac(device)

                if iface_mac:
                    await self._set_iface_mac(device, iface_mac)
                    _log_info(f"set_ssid_mode: set {device} → {iface_mac}")

                await _nmcli("connection", "up", uuid)
                _log_info("set_ssid_mode: connection up OK")

                # Poll until the connection is active in NM AND sysfs shows
                # the expected MAC, so list_ssids() called right after will
                # return active=True and the correct current_mac.
                current: Optional[str] = None
                for i in range(30):  # up to 15 s
                    await asyncio.sleep(0.5)
                    active_devs = await self._active_uuid_to_device()
                    live_device = active_devs.get(uuid)
                    if not live_device:
                        continue
                    current = await self._device_mac(live_device)
                    if iface_mac:
                        if current and current.upper() == iface_mac.upper():
                            _log_info(f"set_ssid_mode: verified after {i+1} poll(s): {current}")
                            break
                    else:
                        _log_info(f"set_ssid_mode: active after {i+1} poll(s)")
                        break
                else:
                    _log_error(f"set_ssid_mode: timeout waiting for active+MAC (last: {current}, want: {iface_mac})")
        except NmcliError as e:
            # The setting was saved even if the reconnect failed; surface a
            # soft warning rather than failing the whole call.
            _log_error(f"set_ssid_mode: reconnect failed: {e.stderr}")
            return {"ok": True, "warning_code": "reconnect_failed"}

        return {"ok": True}

    async def generate_mac(self) -> str:
        """Generate a random locally-administered MAC for the UI's text field."""
        return generate_random_mac()

    async def reset_all(self) -> dict:
        """
        Completely reset the plugin: revert every Wi-Fi profile the plugin has
        touched back to the hardware MAC ('preserve') and forget all saved
        per-SSID settings. Returns counts so the UI can report what happened.
        """
        try:
            return {"ok": True, **(await self._reset_all_profiles())}
        except Exception as e:  # pragma: no cover - defensive catch-all
            _log_error(f"reset_all failed: {e}")
            return {"ok": False, "error": str(e)}

    async def get_current_hw_mac(self, uuid: str) -> dict:
        """
        Return the cloned-mac-address policy NetworkManager has configured for
        this profile (e.g. "preserve", "random", or a literal MAC). This is the
        configured policy, not necessarily the MAC currently live on the
        interface.
        """
        try:
            cloned = await self._get_cloned_mac(uuid)
        except NmcliError as e:
            return {"ok": False, "error": e.stderr or str(e)}
        return {"ok": True, "cloned_mac_address": cloned}

    async def _apply_startup_macs(self) -> None:
        """On plugin load, reapply MAC policies for currently-active profiles.

        NM's cloned-mac-address is unreliable on SteamOS, so we drive MAC
        changes directly via ip-link on startup as well as on mode change.
        """
        settings = self._load_all_settings()
        if not settings:
            return
        try:
            devs = await self._active_uuid_to_device()
        except NmcliError:
            return
        for uuid, cfg in settings.items():
            mode = cfg.get("mode", "preserve")
            device = devs.get(uuid)
            if not device:
                continue
            try:
                if mode == "custom":
                    mac = cfg.get("mac")
                    if not mac:
                        continue
                    current = await self._device_mac(device)
                    if current and current.upper() == mac.upper():
                        continue
                    iface_mac: Optional[str] = mac
                elif mode == "random":
                    iface_mac = generate_random_mac()
                else:  # preserve
                    hw_mac = await self._device_hw_mac(device)
                    current = await self._device_mac(device)
                    if not hw_mac or (current and current.upper() == hw_mac.upper()):
                        continue
                    iface_mac = hw_mac
                await self._set_iface_mac(device, iface_mac)
                _log_info(f"startup: {mode} → {iface_mac} on {device} ({uuid})")
            except Exception as e:
                _log_error(f"startup: failed for {uuid}: {e}")

    # ----- Decky lifecycle hooks --------------------------------------------

    async def _main(self):
        _log_info("MACquerade plugin loaded")
        await self._apply_startup_macs()

    async def _unload(self):
        _log_info("MACquerade plugin unloaded")

    async def _uninstall(self):
        # Called after _unload during uninstall. The cloned-mac-address values
        # we wrote live in NetworkManager and would otherwise outlive the
        # plugin, so revert every touched profile back to the hardware MAC.
        _log_info("MACquerade uninstalling: reverting all MAC policies to hardware default")
        try:
            await self._reset_all_profiles()
        except Exception as e:  # pragma: no cover - best-effort cleanup
            _log_error(f"uninstall cleanup failed: {e}")

    async def _migration(self):
        if decky:
            decky.migrate_settings(
                os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "ssid_settings.json")
            )
