"""Shape a literal score into a performance: tempo, dynamics, voicing and pedal."""
import bisect
import math
import random

import numpy as np


def curve(points):
    """Interpolate (beat, value) control points with a cosine ease."""
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]

    def at(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = bisect.bisect_right(xs, x) - 1
        u = (x - xs[i]) / (xs[i + 1] - xs[i])
        return ys[i] + (ys[i + 1] - ys[i]) * (0.5 - 0.5 * math.cos(math.pi * u))

    return at


class Tempo:
    """Integrates a flexible tempo into a beat-to-seconds map."""

    def __init__(self, bpm, total, shape=((0, 1.0),), breath=0.0, phrase=8.0, offset=0.0, lead=0.25):
        step = 1 / 64
        self.beats = np.arange(-1, total + 16, step)
        flex = curve(shape)
        rate = np.empty_like(self.beats)
        for i, b in enumerate(self.beats):
            u = ((b - offset) / phrase) % 1.0
            rate[i] = bpm * flex(b) * (1 + breath * math.sin(math.pi * u) - breath * 0.6)
        secs = np.concatenate([[0], np.cumsum(60 / rate[:-1] * step)])
        self.secs = secs - np.interp(0, self.beats, secs) + lead

    def __call__(self, beat):
        return float(np.interp(beat, self.beats, self.secs))


def metric(beat, bar, offset, pulse):
    pos = (beat - offset) % bar
    near = lambda grid: min(pos % grid, grid - pos % grid) < 0.02
    if near(bar):
        return 4
    if near(pulse):
        return 3
    if near(pulse / 3 if abs(pulse - 1.5) < 0.01 else pulse / 2):
        return 2
    return 1


ROLE = {"melody": 9, "companion": -9, "inner": -13, "bass": -3}


def shape_velocity(notes, dynamics, bar, offset, pulse, seed=7, contour=0.35):
    rng = random.Random(seed)
    level = curve(dynamics)
    line = [n for n in notes if n.role == "melody"]
    beats = [n.beat for n in line]
    for n in notes:
        v = level(n.beat) + ROLE[n.role]
        v += {4: 4, 3: 2, 2: 0, 1: -2}[metric(n.beat, bar, offset, pulse)]
        if n.role == "melody":
            i = bisect.bisect_left(beats, n.beat)
            near = [m.midi for m in line[max(0, i - 6): i + 7]]
            v += contour * (n.midi - sum(near) / len(near))
            v += min(3.0, n.dur * 1.5)
        n.vel = max(16, min(118, v + rng.uniform(-1.6, 1.6)))


def apply_pedal(notes, tempo, pedal):
    """pedal: sorted beats where the pedal is re-taken; None marks a lift until the next beat."""
    marks = [p if isinstance(p, tuple) else (p, True) for p in pedal]
    marks.sort()
    xs = [m[0] for m in marks]
    for n in notes:
        n.t = tempo(n.beat)
        off = n.beat + n.dur
        n.end = tempo(off)
        ring = off
        i = bisect.bisect_right(xs, off - 0.02) - 1
        if i >= 0 and marks[i][1] and marks[i][0] <= off:
            ring = xs[i + 1] + 0.06 if i + 1 < len(xs) else off + 6
        n.ring = max(n.end, tempo(ring))
