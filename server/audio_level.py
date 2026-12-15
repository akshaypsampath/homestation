#!/usr/bin/env python3
"""Prints this PC's current system-audio output level, once per second, as a
single float 0.0-1.0 per line on stdout, forever, until killed.

Used by the fn+0 "audio reactive" bedroom animation (animations.js /
audio-level.js). WASAPI *loopback* capture (via PyAudioWPatch, a fork of
PyAudio with WASAPI loopback support) -- it listens to whatever is playing
out of the default output device, not a microphone.

This deliberately does NOT try to be a real-time beat detector: bulb updates
are slow (~1-2s each, and KLAP calls fail often enough that animations.js
only pushes one keyframe every ~7s anyway), so all this needs to produce is
a slow-moving "how loud is it right now" signal for animations.js to smooth
and map to brightness. A short RMS window read once a second is plenty.
"""
import sys
import time

import numpy as np
import pyaudiowpatch as pyaudio


def find_loopback_device(pa: "pyaudio.PyAudio") -> dict:
    """The default speakers' loopback-recording device, per PyAudioWPatch's own pattern."""
    wasapi_info = pa.get_host_api_info_by_type(pyaudio.paWASAPI)
    default_speakers = pa.get_device_info_by_index(wasapi_info["defaultOutputDevice"])

    if not default_speakers.get("isLoopbackDevice", False):
        for loopback in pa.get_loopback_device_info_generator():
            if default_speakers["name"] in loopback["name"]:
                return loopback
        raise RuntimeError(f"no loopback device found matching default output {default_speakers['name']!r}")
    return default_speakers


def main() -> None:
    pa = pyaudio.PyAudio()
    try:
        device = find_loopback_device(pa)
        rate = int(device["defaultSampleRate"])
        channels = max(1, int(device["maxInputChannels"]))

        stream = pa.open(
            format=pyaudio.paInt16,
            channels=channels,
            rate=rate,
            input=True,
            input_device_index=device["index"],
        )

        print(f"listening on: {device['name']}", file=sys.stderr, flush=True)

        chunk_frames = max(1, rate // 4)  # ~0.25s read
        while True:
            try:
                data = stream.read(chunk_frames, exception_on_overflow=False)
            except OSError as exc:
                print(f"read error (continuing): {exc}", file=sys.stderr, flush=True)
                time.sleep(0.25)
                continue

            samples = np.frombuffer(data, dtype=np.int16).astype(np.float32)
            if samples.size == 0:
                level = 0.0
            else:
                rms = float(np.sqrt(np.mean(samples**2)))
                # int16 full scale is 32768; typical music RMS sits well
                # under that, so scale with a soft ceiling rather than a
                # literal /32768 (which would read as near-silent for most
                # normal-volume audio).
                level = min(1.0, rms / 6000.0)

            print(f"{level:.4f}", flush=True)
            time.sleep(0.75)
    finally:
        pa.terminate()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
