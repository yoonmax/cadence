"""Original recordings: where each one's beat falls, which part is played, and the notes heard in it."""
import json
import os

import numpy as np
import soundfile as sf

import listen
from chart import FULL
from score import Note

LEAD = 0.25          # seconds of quiet before the first beat
TARGET_LUFS = -17.0
SUB = 4              # grid lines to a beat


def ncs(id, title, artist, year, path, genre, bpm, start, end, drop, palette, motif, pickup=0, busiest=0.8, steady=0.3):
    """`start` is where the grid begins in the recording, in seconds; `end` and `drop` are bars."""
    return dict(
        id=id, title=title, work=f"{genre}, {year}", composer=artist, short=artist.split(" feat.")[0], year=year,
        meter="4/4", extent="the original recording, from the opening to the end of the first drop",
        palette=palette, motif=motif, shelf="ncs",
        source=dict(url=f"https://ncs.io/{path}", site="NCS", editor="NoCopyrightSounds", license="Music provided by NoCopyrightSounds"),
        cut=dict(bpm=bpm, start=start, end=end, drop=drop, pickup=pickup, busiest=busiest, steady=steady))


# `busiest`: how strong an attack between the eighth notes must be to get a press of its own.
RECORDINGS = [
    ncs("on-and-on", "On & On", "Cartoon, Jéja feat. Daniel Levi", 2015, "onandon", "Dance pop", 174, 0.1733, 56, 40, ["#F2C9A8", "#EDB4C4"], "rays", busiest=2),
    ncs("cradles", "Cradles", "Sub Urban", 2019, "Cradles", "Bass music", 160, 0.0005, 72, 32, ["#C9B8EE", "#E6B9CF"], "moon", busiest=2),
    ncs("fearless-pt-2", "Fearless Pt. II", "Lost Sky x Chris Linton", 2017, "Fearless2", "Trap", 110, -0.002, 40, 24, ["#A9C8F2", "#B9B4EE"], "tide", steady=0.26),
    ncs("mortals", "Mortals", "Warriyo feat. Laura Brehm", 2016, "mortals", "Trap", 180, -0.0013, 65, 37, ["#E8AFA8", "#C6A4DC"], "orbit", busiest=2),
    ncs("invincible", "Invincible", "DEAF KEV", 2015, "invincible", "Melodic dubstep", 100, 0.005, 52, 28, ["#A6E0D2", "#A9C6F0"], "steps", pickup=2, busiest=0.5, steady=0.4),
    ncs("feel-good", "Feel Good", "Syn Cole", 2016, "feelgood", "Future house", 124, 0.0012, 40, 24, ["#F4DBA4", "#F0B8A6"], "rays"),
    ncs("dreams-pt-2", "Dreams Pt. II", "Lost Sky feat. Sara Skinner", 2018, "Dreams2", "Future trap", 145, 0.0259, 56, 40, ["#BCCBF5", "#D9BDEB"], "moon"),
    ncs("stronger", "Stronger", "Prismo", 2017, "Stronger", "Trap", 140, -0.0139, 68, 36, ["#F0BFA2", "#E3A9B8"], "weave"),
    ncs("everything", "Everything", "Diamond Eyes", 2018, "Everything", "Melodic dubstep", 140, 0.0027, 64, 32, ["#B5E0EA", "#BFC3F2"], "orbit"),
    ncs("firefly", "Firefly", "Jim Yosef", 2015, "jyfirefly", "Melodic house", 130, 0.0975, 49, 33, ["#D8E6A4", "#A8D9BE"], "weave"),
]


def steadied(level, bar):
    """Each bar read together with the ones that repeat it, so a loop is charted the same way every time."""
    names = ("lead", "kick", "snare")
    size = len(level["lead"]) // bar * bar
    bars = np.stack([level[n][:size].reshape(-1, bar) for n in names], 1).clip(0, 1.2)
    flat = bars.reshape(len(bars), -1)
    flat = flat - flat.mean(1, keepdims=True)
    flat /= np.linalg.norm(flat, axis=1, keepdims=True) + 1e-9
    alike = flat @ flat.T
    out = dict(level)
    share = np.where(alike > 0.72, alike, 0) + np.eye(len(bars))
    share /= share.sum(1, keepdims=True)
    mixed = np.einsum("ij,jkl->ikl", share, bars)
    for k, n in enumerate(names):
        out[n] = np.concatenate([mixed[:, k].reshape(-1), level[n][size:]])
    return out


def drive(heard, bar):
    """How hard each bar is driven by its drums, from 0 in the quietest passages to 1 in the drop."""
    beat = heard["kick_raw"] / np.percentile(heard["kick_raw"], 95) + heard["snare_raw"] / np.percentile(heard["snare_raw"], 95)
    size = len(beat) // bar * bar
    bars = np.percentile(beat[:size].reshape(-1, bar), 80, axis=1)
    bars = np.array([np.median(bars[max(0, i - 1): i + 2]) for i in range(len(bars))])
    lo, hi = np.percentile(bars, (8, 92))
    return np.repeat(np.clip((bars - lo) / max(hi - lo, 1e-6), 0, 1), bar).tolist() + [1.0] * (len(beat) - size)


def notes_heard(meta, root):
    """Every attack worth a press, as notes: the lead at its own pitch, drums below and above it."""
    cut = meta["cut"]
    beats = cut["end"] * 4 + cut["pickup"]
    heard = listen.hear(os.path.join(root, f"{meta['id']}.mp3.wav"), cut["bpm"], cut["start"], beats + 1, SUB)
    bar = 4 * SUB
    level = steadied({k: heard[k] for k in ("lead", "kick", "snare")}, bar)
    lead, kick, snare = level["lead"], level["kick"], level["snare"]
    drums = np.maximum(kick, 0.9 * snare)
    force = np.maximum(lead, drums) + 0.25 * np.minimum(lead, drums)
    push = drive(heard, bar)
    count = beats * SUB + 1
    chosen = []
    for i in range(count):
        place = (i - cut["pickup"] * SUB) % bar
        need = 0.42 if place % 4 == 0 else 0.52 if place % 2 == 0 else cut["busiest"]
        need += (0.2 if place % 4 else 0.08) * (0.6 - push[i])
        around = max(force[max(0, i - 1): i + 2])
        if i in (0, count - 1) or force[i] >= need and (place % 2 == 0 or force[i] >= 0.85 * around):
            chosen.append(i)

    step = 60 / cut["bpm"] / SUB
    line, extra = [], []
    pitch, sung = heard["pitch"], heard["sung"]
    for a, i in enumerate(chosen):
        after = chosen[a + 1] if a + 1 < len(chosen) else i + 8
        midi = int(pitch[i])
        own = sung[midi - listen.LOW]
        last = i + 1
        while last < min(after, len(own)) and own[last] > 0.55 * own[i]:
            last += 1
        tune = lead[i] >= 0.45 or lead[i] >= 0.8 * drums[i]
        if not tune:
            midi += -6 if kick[i] >= snare[i] else 5
        t = LEAD + i * step
        end = LEAD + last * step if tune and last - i >= 3 else t + step
        accent = float(min(force[i], 1.4)) * 1.6
        line.append(Note(i / SUB, (last - i if tune else 1) / SUB, midi, 0, role="melody", vel=float(np.clip(50 + 40 * force[i], 40, 105)), t=t, end=end, ring=max(end, t + 0.2), accent=accent))
        place = (i - cut["pickup"] * SUB) % bar
        # Two keys only where the tune, the kick or the snare all land together on a main beat.
        if place % 8 == 0 and lead[i] > 0.62 and drums[i] > 0.72:
            extra.append(Note(i / SUB, 0.25, midi - 12, 1, role="bass", vel=80, t=t, end=t + 0.2, ring=t + 0.2))
    pulses = [[round(LEAD + i * step, 3), 36, round(float(np.clip(38 + 62 * kick[i], 38, 104)))] for i in range(count) if kick[i] > 0.6]
    piece = dict(
        bpm=cut["bpm"], bar=4, offset=cut["pickup"], pulse=1, phrase=16, pickup=0, alternate=0.6,
        levels=dict(easy=dict(gap=0.66, glide=False), normal=dict(gap=cut["steady"]), hard=dict(FULL, gap=0.1, chord_space=0.95)))
    return piece, line, extra, pulses, beats, step * SUB


def cut_audio(meta, root):
    """The chosen part of the recording as it was released, with a short fade on its last note."""
    cut = meta["cut"]
    x, sr = sf.read(os.path.join(root, f"{meta['id']}.mp3.wav"), dtype="float32", always_2d=True)
    assert sr == listen.SR
    beat = 60 / cut["bpm"]
    close = cut["start"] + (cut["end"] * 4 + cut["pickup"]) * beat
    stop = int((close + 3.4) * sr)
    pad = int(round((LEAD - cut["start"]) * sr))
    body = x[:stop]
    fade = int(3.0 * sr)
    body[-fade:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fade)))[:, None]
    return np.concatenate([np.zeros((pad, 2), np.float32), body])


def song_file(meta, charts, line, pulses, beats, beat):
    cut = meta["cut"]
    last = LEAD + beats * beat
    info = {k: v for k, v in meta.items() if k != "cut"}
    first = cut["pickup"] % 4
    return dict(
        version=2, **info, recording=True, bpm=cut["bpm"], countPulse=round(beat * (2 if beat < 0.5 else 1), 4),
        duration=round(last + 2.6, 3), length=round(last + 3.4, 3), samples=[], ending=[],
        melody=[[round(n.t, 4), round(n.ring - n.t, 3), n.midi, round(n.vel), -1, 0] for n in line],
        charts=charts, beats=[[round(LEAD + b * beat, 3), int((b - first) % 4 == 0)] for b in range(beats + 1)],
        pulses=pulses, phrases=[round(LEAD + b * beat, 3) for b in range(first, beats, 16)])
