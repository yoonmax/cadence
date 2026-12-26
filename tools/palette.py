"""Builds public/audio/palette.mp3: the sounds that answer play, cut and levelled from tools/sounds."""
import json
import subprocess

import numpy as np
from scipy.signal import butter, resample_poly, sosfiltfilt

from build import OUT, SR, encode, with_pip

HERE = __file__.rsplit("/", 1)[0] + "/sounds"
PLAY, INTERFACE = 1, 0


def load(name, start=0.0, seconds=None):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{HERE}/{name}.mp3", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)[int(start * SR):]
    return x[: int(seconds * SR)] if seconds else x


def band(x, low=None, high=None):
    if low:
        x = sosfiltfilt(butter(2, low, "high", fs=SR, output="sos"), x, axis=0)
    if high:
        x = sosfiltfilt(butter(2, high, "low", fs=SR, output="sos"), x, axis=0)
    return x


def onset(x, before=0.002, share=0.1):
    level = np.abs(x).max(axis=1)
    return x[max(0, int(np.argmax(level > level.max() * share)) - int(before * SR)):]


def shape(x, seconds, level, rise=0.002, fall=0.5):
    """Trim, fade the last `fall` of it away, and set the peak."""
    x = x[: int(seconds * SR)].copy()
    a, b = max(int(rise * SR), 2), max(int(fall * len(x)), 2)
    x[:a] *= (np.sin(np.linspace(0, np.pi / 2, a)) ** 2)[:, None]
    x[-b:] *= (np.cos(np.linspace(0, np.pi / 2, b)) ** 2)[:, None]
    return x / np.abs(x).max() * level


def retune(x, ratio):
    """Raise (or lower) pitch by playing faster (or slower)."""
    return resample_poly(x, 1000, round(1000 * ratio), axis=0)


def layer(*parts):
    out = np.zeros((max(len(x) + int(at * SR) for x, _, at in parts), 2))
    for x, gain, at in parts:
        i = int(at * SR)
        out[i:i + len(x)] += x * gain
    return out


def pitch(x):
    mono = x[int(0.05 * SR):int(1.5 * SR)].mean(axis=1)
    power = np.abs(np.fft.rfft(mono * np.hanning(len(mono)), 1 << 19))
    return np.fft.rfftfreq(1 << 19, 1 / SR)[np.argmax(power)]


def main():
    strike = onset(load("crotale"))
    # Two octaves below the disc itself: a small bell, tuned to C so any piece can ring it in its own key.
    bell = band(retune(strike, 523.25 / pitch(strike)), 200, 7000)
    drum = onset(load("generated-drum2"))
    sounds = {
        "spark": (shape(band(onset(load("generated-dust1", 0.1)), 2500, 11000), 0.4, 0.5, 0.004, 0.8), PLAY),
        "spark2": (shape(band(onset(load("generated-dust3", 0.1)), 2500, 11000), 0.4, 0.5, 0.004, 0.8), PLAY),
        "bell": (shape(bell, 3.0, 0.6, 0.003, 0.8), PLAY),
        "lift": (shape(band(load("generated-bloom1", 0.3), 900, 9000), 1.2, 0.5, 0.25, 0.6), PLAY),
        "lost": (shape(band(onset(load("generated-drum4")), 45, 420), 0.7, 0.6, 0.004, 0.8), PLAY),
        "fall": (shape(band(drum, 35, 1200), 1.8, 0.8, 0.003, 0.7), PLAY),
        "beat": (shape(band(onset(load("wooden-click")), 300, 9000), 0.08, 0.6, 0.001, 0.5), PLAY),
        "downbeat": (shape(band(retune(onset(load("wooden-hover")), 1.5), 300, 9000), 0.06, 0.7, 0.001, 0.5), PLAY),
        "silk": (shape(band(load("generated-silk3", 0.12), 180, 9000), 0.85, 0.5, 0.12, 0.45), INTERFACE),
        "notch": (shape(band(retune(onset(load("wooden-hover")), 1.9), 500, 8000), 0.045, 0.45, 0.001, 0.6), INTERFACE),
        "tap": (shape(band(onset(load("wooden-hover")), 180, 5000), 0.09, 0.5, 0.001, 0.6), INTERFACE),
        "place": (shape(band(onset(load("glassy-click")), 500, 9000), 0.2, 0.45, 0.001, 0.7), INTERFACE),
        "rise": (shape(band(load("generated-rise4"), 80, 6000), 1.6, 0.5, 0.3, 0.05), INTERFACE),
        "reveal": (shape(band(onset(load("generated-reveal2"), 0.05), 120, 8000), 3.3, 0.6, 0.06, 0.6), INTERFACE),
        "finale": (shape(band(onset(load("generated-finale2")), 400, 10000), 3.6, 0.55, 0.02, 0.6), INTERFACE),
    }
    click = shape(band(onset(load("generated-latch4", 0.9)), 300, 9000), 0.5, 0.35, 0.001, 0.8)
    sounds["unlock"] = (shape(layer((click, 1, 0), (bell[: 2 * SR], 0.3, 0.05), (retune(bell, 1.5)[: 2 * SR], 0.22, 0.17)), 2.2, 0.6, 0.001, 0.7), INTERFACE)

    chunks, spans, cursor = [], {}, 0
    for name, (x, bus) in sounds.items():
        spans[name] = [round(cursor / SR, 5), round(len(x) / SR, 5), bus]
        x = np.concatenate([x, np.zeros((int(0.05 * SR), 2))])
        chunks.append(x)
        cursor += len(x)
    encode(with_pip(np.concatenate(chunks)), f"{OUT}/palette.mp3", "4")
    with open(f"{OUT}/palette.json", "w") as f:
        json.dump(spans, f, separators=(",", ":"))
    print(f"{len(sounds)} sounds, {cursor / SR:.1f} s", spans)


if __name__ == "__main__":
    main()
