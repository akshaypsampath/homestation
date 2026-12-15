"""Software screen brightness via the GDI gamma ramp -- same trick, same numbers as
the Alt+[ / Alt+] hotkeys in Code\\hotkeys\\tv-hotkeys.ps1 (the TV has no DDC/CI,
so there's no real backlight command to send).

Usage:  python screen_gamma.py get
        python screen_gamma.py step <+N|-N>
Prints the resulting brightness percent as JSON: {"percent": 75}

The current level is read back from the live gamma ramp rather than remembered
anywhere, so this and the hotkey listener can both adjust it without drifting
apart: whoever presses last just steps from what's actually on screen.
"""

import ctypes
import json
import sys

MIN_PERCENT, MAX_PERCENT = 20, 100

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
user32.GetDC.restype = ctypes.c_void_p
user32.ReleaseDC.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
gdi32.GetDeviceGammaRamp.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
gdi32.SetDeviceGammaRamp.argtypes = [ctypes.c_void_p, ctypes.c_void_p]

Ramp = ctypes.c_ushort * (3 * 256)


def read_percent(hdc):
    ramp = Ramp()
    if not gdi32.GetDeviceGammaRamp(hdc, ctypes.byref(ramp)):
        return MAX_PERCENT
    # The top entry of a linear dim ramp is 255 * 257 * percent / 100.
    return round(ramp[255] * 100 / 65535)


def write_percent(hdc, percent):
    ramp = Ramp()
    for i in range(256):
        v = min(65535, int(i * 257 * (percent / 100.0)))
        ramp[i] = ramp[256 + i] = ramp[512 + i] = v
    return bool(gdi32.SetDeviceGammaRamp(hdc, ctypes.byref(ramp)))


def main(argv):
    if len(argv) < 2 or argv[1] not in ("get", "step"):
        sys.exit("usage: screen_gamma.py get | step <delta>")
    hdc = user32.GetDC(None)
    if not hdc:
        sys.exit("GetDC failed")
    try:
        percent = read_percent(hdc)
        if argv[1] == "step":
            target = max(MIN_PERCENT, min(MAX_PERCENT, percent + int(argv[2])))
            if not write_percent(hdc, target):
                sys.exit("SetDeviceGammaRamp refused the ramp")
            percent = read_percent(hdc)
        print(json.dumps({"percent": percent}))
    finally:
        user32.ReleaseDC(None, hdc)


if __name__ == "__main__":
    main(sys.argv)
