#!/usr/bin/env python3
"""Thin wrapper around python-kasa for hub-api's lights.js (plan.md section 6).

Reads TP-Link/Kasa account credentials from the KASA_USERNAME / KASA_PASSWORD
environment variables -- never from a file, never from an argument. Because
these are set as persistent *user* environment variables (`setx`), the
process invoking this script must be running in that same Windows user
session -- NOT as a LocalSystem service (see the note in plan.md's Jellyfin
section about why that distinction matters; LocalSystem's HKCU is a
different, empty hive).

All four known bulbs are KL125/KL110 on IOT.SMARTBULB, KLAP, login version 2
-- passed explicitly so python-kasa skips its ~10s discovery broadcast and
connects directly (confirmed ~0.9s vs ~10s during manual testing).

Usage:
    kasa_control.py get <host>
    kasa_control.py set <host> <json-of-changes>

Output: a single line of JSON on stdout. Errors go to stderr with a non-zero
exit code; the caller (lights.js) is expected to catch that and report
"unreachable" per plan.md rather than crash.
"""
import asyncio
import json
import os
import sys

from kasa import Device, Discover, Module

# Note: an earlier version of this script built a Device.connect(config=...)
# by hand with an explicit DeviceConnectionParameters (KLAP, login v2). That
# consistently failed the KLAP challenge even with verified-correct
# credentials, while `kasa --host ... state` (which uses Discover under the
# hood) succeeded. Discover.discover_single does whatever extra handshake
# step the manual path was missing, so use that instead -- a little slower
# (~1-2s) but actually works.


def _credential_kwargs() -> dict:
    username = os.environ.get("KASA_USERNAME")
    password = os.environ.get("KASA_PASSWORD")
    if not username or not password:
        print(
            "KASA_USERNAME / KASA_PASSWORD not set in this process's "
            "environment. If hub-api is running as a Windows service under "
            "LocalSystem, that's expected -- it can't see your per-user "
            "env vars. Run hub-api in your own logon session instead.",
            file=sys.stderr,
        )
        sys.exit(2)
    return {"username": username, "password": password}


async def _connect(host: str) -> Device:
    dev = await Discover.discover_single(
        host, discovery_timeout=5, timeout=5, **_credential_kwargs()
    )
    if dev is None:
        raise RuntimeError(f"no device found at {host}")
    return dev


def _summarize(dev: Device) -> dict:
    light = dev.modules.get(Module.Light)
    out = {
        "alias": dev.alias,
        "host": dev.host,
        "model": dev.model,
        "isOn": bool(dev.is_on),
        "rssi": dev.rssi,
    }
    if dev.has_emeter:
        try:
            emeter = dev.modules.get(Module.Energy)
            if emeter is not None:
                out["currentConsumptionW"] = emeter.current_consumption
        except Exception:
            pass
    if light is not None:
        try:
            out["brightness"] = light.brightness
        except Exception:
            pass
        try:
            out["colorTempK"] = light.color_temp
        except Exception:
            pass
        try:
            hsv = light.hsv
            out["hue"] = hsv.hue
            out["saturation"] = hsv.saturation
        except Exception:
            pass
    return out


async def do_get(host: str) -> dict:
    dev = await _connect(host)
    try:
        await dev.update()
        return _summarize(dev)
    finally:
        await dev.disconnect()


async def do_set(host: str, changes: dict) -> dict:
    dev = await _connect(host)
    try:
        await dev.update()

        # Optional: ask the bulb itself to fade smoothly over N milliseconds,
        # instead of us stepping it repeatedly from the caller. Used by the
        # bedroom animations (animations.js) so a "slow color drift" is one
        # network call per keyframe, not dozens -- important given how often
        # individual KLAP calls have failed in testing (see kasa.js).
        transition = changes.get("transitionMs")
        transition = int(transition) if transition is not None else None

        power_kwargs = {"transition": transition} if transition is not None else {}
        if "power" in changes and changes["power"] is not None:
            if changes["power"]:
                await dev.turn_on(**power_kwargs)
            else:
                await dev.turn_off(**power_kwargs)

        light = dev.modules.get(Module.Light)
        if light is not None:
            if changes.get("colorTempK") is not None:
                await light.set_color_temp(int(changes["colorTempK"]), transition=transition)
            if changes.get("hue") is not None or changes.get("saturation") is not None:
                current = light.hsv
                hue = int(changes["hue"]) if changes.get("hue") is not None else current.hue
                sat = (
                    int(changes["saturation"])
                    if changes.get("saturation") is not None
                    else current.saturation
                )
                await light.set_hsv(hue, sat, transition=transition)
            if changes.get("brightness") is not None:
                await light.set_brightness(int(changes["brightness"]), transition=transition)

        await dev.update()
        return _summarize(dev)
    finally:
        await dev.disconnect()


def main() -> None:
    if len(sys.argv) < 3:
        print("usage: kasa_control.py get <host> | set <host> <json>", file=sys.stderr)
        sys.exit(1)

    action, host = sys.argv[1], sys.argv[2]
    try:
        if action == "get":
            result = asyncio.run(do_get(host))
        elif action == "set":
            if len(sys.argv) < 4:
                print("set requires a JSON argument of changes", file=sys.stderr)
                sys.exit(1)
            changes = json.loads(sys.argv[3])
            result = asyncio.run(do_set(host, changes))
        else:
            print(f"unknown action: {action}", file=sys.stderr)
            sys.exit(1)
    except Exception as exc:  # noqa: BLE001 - deliberately broad, this is a CLI boundary
        print(f"error: {exc}", file=sys.stderr)
        sys.exit(3)

    print(json.dumps(result))


if __name__ == "__main__":
    main()
