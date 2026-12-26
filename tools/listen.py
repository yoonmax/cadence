"""Hear a steady recording as notes: where its lead, its kick and its snare strike, on the grid it was made to."""
import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d, median_filter
from scipy.signal import stft

SR = 44100
HOP = 220
NEAR = 0.024      # how far from its grid line an attack may fall, in seconds
LOW, HIGH = 50, 90


def spectrum(x, size):
    """Magnitudes with a frame centred on every HOP samples."""
    return np.abs(stft(x, SR, nperseg=size, noverlap=size - HOP, boundary="zeros", padded=True)[2]).astype(np.float32)


def rise(bands, back):
    """Growth of each band over `back` frames. Looking at its neighbours too ignores vibrato and slides."""
    before = maximum_filter1d(bands, 3, axis=0)
    out = np.zeros_like(bands)
    out[:, back:] = np.maximum(bands[:, back:] - before[:, :-back], 0)
    return out


def semitones(mag, size, low=LOW, high=HIGH + 24):
    freqs = np.arange(mag.shape[0]) * SR / size
    place = 69 + 12 * np.log2(np.maximum(freqs, 1) / 440)
    bank = np.maximum(1 - np.abs(place[None] - np.arange(low, high)[:, None]), 0)
    bank /= np.maximum(bank.sum(1, keepdims=True), 1e-9)
    return bank.astype(np.float32) @ mag


def detectors(x):
    """How strongly the lead, the kick and the snare attack at each frame."""
    size = 2048
    mag = spectrum(x, size)
    freqs = np.arange(mag.shape[0]) * SR / size
    steady = median_filter(mag, (1, 31))
    struck = median_filter(mag, (31, 1))
    tonal = mag * steady ** 2 / (steady ** 2 + struck ** 2 + 1e-12)
    crisp = mag - tonal
    lead = rise(np.log1p(300 * semitones(tonal, size, 55, 103)), 5).sum(0)
    kick = rise(np.log1p(100 * mag[(freqs > 30) & (freqs < 115)]), 4).sum(0)
    snare = rise(np.log1p(300 * crisp[(freqs > 1200) & (freqs < 7000)]), 3).sum(0)
    return dict(lead=lead, kick=kick, snare=snare)


def delays():
    """How many seconds each detector peaks after the attack it answers, measured on sounds of known time."""
    rng = np.random.default_rng(1)
    n = np.arange(int(0.3 * SR))
    env = np.minimum(n / 200, 1) * np.exp(-n / 6000)
    sounds = dict(
        lead=sum(np.sin(2 * np.pi * 440 * k * n / SR) / k for k in (1, 2, 3, 4)) * env * 0.3,
        kick=np.sin(2 * np.pi * 60 * n / SR) * env, snare=rng.normal(size=len(n)) * np.exp(-n / 2500) * 0.4)
    out = {}
    for name, tone in sounds.items():
        x = rng.normal(size=SR * 3) * 1e-4
        for at in (1.0, 2.0):
            x[int(at * SR): int(at * SR) + len(tone)] += tone
        curve = detectors(x)[name]
        out[name] = float(np.mean([(np.argmax(curve[int((at - 0.1) * SR / HOP): int((at + 0.1) * SR / HOP)]) + int((at - 0.1) * SR / HOP)) * HOP / SR - at for at in (1.0, 2.0)]))
    return out


def on_grid(curve, late, times):
    """The strongest attack near each grid line, and how far from the line it fell."""
    reach = int(NEAR * SR / HOP)
    centre = np.round((times + late) * SR / HOP).astype(int)
    window = np.stack([curve[np.clip(centre + k, 0, len(curve) - 1)] for k in range(-reach, reach + 1)])
    return window.max(0), (window.argmax(0) - reach) * HOP / SR


def even_out(level, span):
    """Against the strongest attacks nearby, so quiet verses count as much as drops."""
    out = np.zeros_like(level)
    for i in range(len(level)):
        near = level[max(0, i - span): i + span]
        out[i] = level[i] / max(np.percentile(near, 92), np.percentile(level, 60) * 0.5, 1e-9)
    return out


def pitches(x, times, step):
    """The most prominent pitch in each grid step, preferring to stay near the last one."""
    size = 4096
    mag = spectrum(x, size)
    bands = semitones(mag, size, LOW, HIGH + 30)
    bands = np.maximum(np.log1p(300 * bands) - median_filter(np.log1p(300 * bands), (13, 1)), 0)
    span = HIGH - LOW
    comb = sum(w * bands[k: k + span] for k, w in ((0, 1), (12, 0.7), (19, 0.45), (24, 0.35), (28, 0.2)))
    at = lambda t: np.clip(np.round(t * SR / HOP).astype(int), 0, comb.shape[1] - 1)
    a, b = at(times + 0.02), at(times + max(step, 0.09))
    seen = np.stack([comb[:, i: max(j, i + 1)].mean(1) for i, j in zip(a, b)], 1)
    seen = seen / np.maximum(seen.max(0, keepdims=True), 1e-6)
    apart = np.abs(np.arange(span)[:, None] - np.arange(span)[None])
    cost = np.minimum(apart, 14) * 0.018 + (apart > 0) * 0.05
    total, back = seen[:, 0].copy(), []
    for i in range(1, seen.shape[1]):
        options = total[None] - cost
        back.append(options.argmax(1))
        total = options.max(1) + seen[:, i]
    path = [int(total.argmax())]
    for row in back[::-1]:
        path.append(int(row[path[-1]]))
    path = np.array(path[::-1])
    loud = np.stack([comb[:, i] for i in at(times + 0.03)], 1)
    return path + LOW, seen[path, np.arange(len(path))], loud


def hear(path, bpm, start, beats, sub=4):
    """Attack strengths and pitch for every 1/sub beat from `start` seconds into the recording."""
    lead_in = 1.0
    first = int(round((start - lead_in) * SR))
    x, sr = sf.read(path, dtype="float32", always_2d=True, start=max(first, 0), stop=int((start + beats * 60 / bpm + 3) * SR))
    assert sr == SR
    x = x.mean(1)
    if first < 0:
        x = np.concatenate([np.zeros(-first, np.float32), x])
    step = 60 / bpm / sub
    times = lead_in + np.arange(int(beats * sub)) * step
    late = delays()
    out = dict(step=step)
    for name, curve in detectors(x).items():
        level, off = on_grid(curve, late[name], times)
        out[name] = even_out(level, int(16 * sub))
        out[name + "_off"] = off
        out[name + "_raw"] = level
    out["pitch"], out["clear"], out["sung"] = pitches(x, times, step)
    return out
