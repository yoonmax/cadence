"""Offline piano built from the 16-velocity Salamander Grand recordings."""
import functools
import math
import os
import re
from fractions import Fraction

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

SR = 44100
LAYER_TOPS = [26, 34, 36, 43, 46, 50, 56, 64, 72, 80, 87, 94, 100, 107, 114, 127]
STEP = {"C": 0, "Ds": 3, "Fs": 6, "A": 9}
# Tuning corrections in cents, from the library's "retuned" table, lowest zone first.
CENTS = [10, 13, 11, -3, -9, -9, -11, -7, -4, 0, -6, -3, -3, -6, -3, 0, -4, -8, -8, -5,
         -7, -8, -12, -13, -12, -17, -17, -27, -38, -38]


def level_db(v):
    return 34 * math.log10(max(v, 1) / 90)


class Piano:
    def __init__(self, folder):
        self.folder = folder
        self.zones = {}
        for name in os.listdir(folder):
            m = re.fullmatch(r"(C|Ds|Fs|A)(\d)v(\d+)\.flac", name)
            if m:
                key = 12 * (int(m[2]) + 1) + STEP[m[1]]
                self.zones.setdefault(key, {})[int(m[3])] = os.path.join(folder, name)

    def layer_for(self, midi, vel):
        zone = self.zone_for(midi)
        want = next(i for i, top in enumerate(LAYER_TOPS, 1) if vel <= top)
        return min(self.zones[zone], key=lambda k: abs(k - want))

    def zone_for(self, midi):
        return min(self.zones, key=lambda z: (abs(z - midi), z))

    @functools.lru_cache(maxsize=512)
    def raw(self, zone, layer):
        data, sr = sf.read(self.zones[zone][layer], dtype="float32", always_2d=True)
        mono = np.abs(data).max(axis=1)
        peak = mono[: sr // 2].max()
        onset = int(np.argmax(mono > peak * 0.06))
        data = data[max(0, onset - int(0.0015 * sr)):]
        body = data[: int(0.45 * sr)]
        return data, sr, 10 * math.log10(float(np.mean(body ** 2)) + 1e-12)

    @functools.lru_cache(maxsize=1024)
    def tone(self, midi, layer, seconds):
        """Pitched, level-matched stereo tone at the reference velocity."""
        zone = self.zone_for(midi)
        data, sr, loud = self.raw(zone, layer)
        cents = (midi - zone) * 100 + CENTS[(zone - 21) // 3]
        ratio = 2 ** (cents / 1200)
        frac = Fraction(SR / (sr * ratio)).limit_denominator(600)
        take = data[: int((seconds + 0.6) * sr * ratio)]
        out = resample_poly(take, frac.numerator, frac.denominator, axis=0).astype(np.float32)
        ref = self.reference(zone)
        out *= 10 ** ((ref - loud) / 20)
        fade = int(0.001 * SR)
        out[:fade] *= np.linspace(0, 1, fade)[:, None]
        return out[: int(seconds * SR)]

    @functools.lru_cache(maxsize=64)
    def reference(self, zone):
        """Even keyboard balance: blend the recorded level with a gentle fixed slope."""
        layer = min(self.zones[zone], key=lambda k: abs(k - 9))
        recorded = self.raw(zone, layer)[2]
        slope = -25 - 0.05 * (zone - 60)
        return 0.35 * recorded + 0.65 * slope

    @staticmethod
    def damp_time(midi):
        return float(np.interp(midi, [30, 60, 90], [0.24, 0.16, 0.10]))

    def play(self, mix, start, midi, vel, seconds, gain=1.0):
        layer = self.layer_for(midi, vel)
        tail = self.damp_time(midi) * 3.2
        need = math.ceil((seconds + tail) * 2) / 2
        tone = self.tone(midi, layer, need)
        n = min(len(tone), int((seconds + tail) * SR))
        i = int(round(start * SR))
        n = min(n, len(mix) - i)
        if n <= 0:
            return
        env = np.ones(n, np.float32)
        rel = int(seconds * SR)
        if rel < n:
            env[rel:] = np.exp(-np.arange(n - rel) / (self.damp_time(midi) * SR * 0.55))
        env[-min(n, 256):] *= np.linspace(1, 0, min(n, 256))
        mix[i:i + n] += tone[:n] * env[:, None] * (gain * 10 ** (level_db(vel) / 20))


def room(seconds=2.6, seed=11):
    """Small-hall impulse response: diffuse early reflections into a darkening, decorrelated tail."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    bands = [(0, 180, 1.55), (180, 500, 1.75), (500, 1400, 1.6), (1400, 3500, 1.2), (3500, 8000, 0.75), (8000, 16000, 0.4)]
    for ch in range(2):
        for lo, hi, rt in bands:
            noise = np.fft.rfft(rng.standard_normal(n))
            edge = 1 / (1 + (np.maximum(freqs, 1) / hi) ** 8)
            if lo:
                edge = edge * (1 - 1 / (1 + (np.maximum(freqs, 1) / lo) ** 8))
            tilt = 1 / (1 + (freqs / 2600) ** 1.2)
            body = np.fft.irfft(noise * edge * tilt, n)
            out[:, ch] += body * 10 ** (-3 * t / rt)
        build = 1 - np.exp(-np.maximum(t - 0.014, 0) / 0.022)
        out[:, ch] *= build
        for _ in range(14):
            at = rng.uniform(0.009, 0.075)
            k = int(at * SR)
            width = int(rng.uniform(12, 40))
            tap = np.hanning(width) * rng.choice([-1, 1]) * 0.9 * math.exp(-at / 0.045)
            out[k:k + width, ch] += tap * np.abs(out).max()
    out -= out.mean(axis=0)
    out[-2048:] *= np.linspace(1, 0, 2048)[:, None]
    return (out / math.sqrt(float(np.sum(out ** 2)) / 2)).astype(np.float32)
