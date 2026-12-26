"""Build every playable song: performance, accompaniment, charts and preview, and the piano they share.

    python tools/build.py --scores DIR --piano DIR [--qa DIR] [song ids...]
    python tools/build.py --scores DIR --charts [song ids...]     new charts, same audio
    python tools/build.py --scores DIR --recordings DIR [song ids...]     the songs that are recordings
"""
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import tempfile
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import soundfile as sf
from scipy.signal import fftconvolve, resample_poly

import chart
import perform
import recordings
from pieces import PIECES
from piano import SR, Piano, level_db, room

PIP_AT, BODY_AT = 0.1, 0.4
WET = 0.42
TARGET_LUFS = -17.5
SONGS = recordings.RECORDINGS + PIECES
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "audio")


def with_pip(audio):
    """Prefix a marker pulse so players can cancel each codec's own start delay exactly."""
    head = np.zeros((int(BODY_AT * SR), 2), np.float32)
    k, w = int(PIP_AT * SR), 48
    head[k - w:k + w] = (0.85 * np.hanning(2 * w))[:, None]
    return np.concatenate([head, audio.astype(np.float32)])


def encode(audio, path, quality="5"):
    """Variable bitrate: long piano decays need far fewer bits than their attacks."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav = tmp.name
    sf.write(wav, audio, SR, subtype="PCM_24")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-c:a", "libmp3lame", "-q:a", quality, "-map_metadata", "-1", path], check=True)
    os.remove(wav)


def loudness(audio):
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav = tmp.name
    sf.write(wav, audio, SR, subtype="FLOAT")
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", wav, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    os.remove(wav)
    tail = log[log.rindex("Summary"):]
    pick = lambda label: float(re.search(label + r":\s+(-?[\d.]+)", tail)[1])
    return pick("I"), pick("Peak"), pick("LRA")


def wet_mix(dry, impulse):
    return dry + WET * fftconvolve(dry, impulse, axes=0)[: len(dry)].astype(np.float32)


RING_CAP = 5.0


TOUCHES = [28, 44, 58, 74, 92, 112]    # one velocity for each touch the player's notes are recorded at


def voice_for(piano, midi, vel):
    zone = piano.zone_for(midi)
    return zone, piano.layer_for(midi, TOUCHES[min(5, (piano.layer_for(midi, vel) - 1) // 3)])


def sample(piano, zone, layer):
    """One key at one touch, long enough for any note, and the level it was recorded at."""
    seconds = RING_CAP * 2 ** (1 / 12) + 0.4
    tone = piano.tone(zone, layer, seconds).copy()
    fade = int(0.12 * SR)
    tone[-fade:] *= np.linspace(1, 0, fade)[:, None]
    peak = float(np.abs(tone).max())
    return tone * (0.6 / peak), peak


def played(piano, tones, gain):
    """Which recordings a list of (midi, velocity) needs, and which of them each tone uses at what level."""
    keys = [voice_for(piano, *tone) for tone in tones]
    names = sorted(set(keys))
    peaks = {k: sample(piano, *k)[1] for k in names}
    return [f"{zone}-{layer}" for zone, layer in names], [
        (names.index(k), round(10 ** (level_db(vel) / 20) * peaks[k] / 0.6 * gain, 4)) for k, (_, vel) in zip(keys, tones)]


def write_bank(args):
    """The piano every piece shares: only the recordings some piece asks for."""
    piano = Piano(args.piano)
    folder = f"{OUT}/piano"
    os.makedirs(folder, exist_ok=True)
    wanted = set()
    for p in SONGS:
        with open(f"{OUT}/{p['id']}/song.json") as f:
            wanted.update(json.load(f)["samples"])
    for name in os.listdir(folder):
        if name[:-4] not in wanted:
            os.remove(f"{folder}/{name}")
    for name in sorted(wanted):
        if not os.path.exists(f"{folder}/{name}.mp3"):
            encode(with_pip(sample(piano, *map(int, name.split("-")))[0]), f"{folder}/{name}.mp3")
    return len(wanted)


def fingerprint(*paths):
    """Changes whenever the files do, so a returning player never hears or plays an old copy."""
    digest = hashlib.sha256()
    for path in paths:
        with open(path, "rb") as f:
            digest.update(f.read())
    return digest.hexdigest()[:8]


def count_pulse(piece):
    """Length of one count-in pulse: a whole bar of 3/8, otherwise a beat, never hurried."""
    beat = 60 / piece["bpm"] * (1.5 if piece["pulse"] == 0.5 else piece["pulse"])
    return round(beat * (2 if beat < 0.75 else 1), 4)


def performance(meta, args):
    """The piece as it is played: timed, shaped and pedalled, split into melody and the rest."""
    piece = meta["make"](args.scores)
    notes, line = piece["notes"], piece["melody"]
    tempo = perform.Tempo(piece["bpm"], piece["total"], piece["shape"], piece["breath"], piece["phrase_len"], piece["offset"])
    perform.shape_velocity(notes, piece["dynamics"], piece["bar"], piece["offset"], piece["pulse"], contour=piece.get("contour", 0.35))
    perform.apply_pedal(notes, tempo, piece["pedal"])
    line.sort(key=lambda n: (round(n.beat, 3), n.midi))
    mine = {id(n) for n in line}
    others = sorted((n for n in notes if id(n) not in mine), key=lambda n: n.t)
    return piece, tempo, notes, line, others


def write_charts(piece, line, others):
    charts = {}
    for level in piece["levels"]:
        made = chart.author(line, others, piece, level)
        chart.check(made, len(line))
        charts[level] = dict(stars=chart.rate(made), notes=[[round(r[0], 4), r[1], r[2], round(r[3], 3), r[4], r[5], r[6]] for r in made])
    return charts


def describe(charts):
    return {k: f"{len(v['notes'])}n/{len(v['notes']) / (v['notes'][-1][0] - v['notes'][0][0]):.1f}ps {v['stars']}* holds{sum(r[2] for r in v['notes'])} chords{max(r[5] for r in v['notes'])} glides{max(r[6] for r in v['notes'])}" for k, v in charts.items()}


def rechart(meta, args):
    piece, _, _, line, others = performance(meta, args)
    path = f"{OUT}/{meta['id']}/song.json"
    with open(path) as f:
        data = json.load(f)
    assert [[round(n.t, 4), n.midi] for n in line] == [[r[0], r[2]] for r in data["melody"]], f"{meta['id']}: the audio needs building again"
    data["charts"] = write_charts(piece, line, others)
    with open(path, "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    return {k: v["stars"] for k, v in data["charts"].items()}, f"{meta['id']}: {describe(data['charts'])}"


def summarize(data):
    """What the library needs to know about a song before it is opened."""
    keep = ("id", "title", "work", "composer", "short", "year", "key", "meter", "extent", "palette", "motif", "shelf", "source", "recording", "duration")
    summary = {k: data[k] for k in keep if k in data}
    summary["stars"] = {k: v["stars"] for k, v in data["charts"].items()}
    # A thinned contour of the tune, used to draw each piece's portrait in the library.
    rows = data["melody"]
    step = max(1, len(rows) // 90)
    lo, hi = min(r[2] for r in rows), max(r[2] for r in rows)
    summary["contour"] = [[round(r[0] / data["duration"], 4), round((r[2] - lo) / (hi - lo), 3)] for r in rows[::step]]
    return summary


def build(meta, args):
    piece, tempo, notes, line, others = performance(meta, args)
    piano = Piano(args.piano)

    last = max(n.t for n in notes)
    length = last + 6.5
    size = int((length + 0.5) * SR)
    rng = np.random.default_rng(3)
    backing = np.zeros((size, 2), np.float32)
    for n in others:
        when = max(0.0, n.t + float(rng.uniform(-0.004, 0.005)))
        piano.play(backing, when, n.midi, n.vel, min(n.ring - n.t, 9))
    backing[-SR * 2:] *= np.linspace(1, 0, SR * 2)[:, None]

    lead = np.zeros_like(backing)
    for n in line:
        piano.play(lead, n.t, n.midi, n.vel, min(n.ring - n.t, RING_CAP))

    impulse = room()
    full = wet_mix(backing + lead, impulse)
    lufs, peak, _ = loudness(full)
    gain = min(10 ** ((TARGET_LUFS - lufs) / 20), 10 ** ((-1.2 - peak) / 20))

    folder = os.path.join(OUT, meta["id"])
    os.makedirs(folder, exist_ok=True)
    encode(with_pip(backing * gain), f"{folder}/backing.mp3")
    a, b = (tempo(x) for x in piece["preview"])
    cut = full[int(max(0, a - 0.05) * SR): int((b + 1.2) * SR)] * gain
    fade_in, fade_out = int(0.04 * SR), int(1.8 * SR)
    cut[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    cut[-fade_out:] *= (np.linspace(1, 0, fade_out) ** 1.5)[:, None]
    encode(with_pip(cut), f"{folder}/preview.mp3")
    if args.qa:
        os.makedirs(args.qa, exist_ok=True)
        sf.write(f"{args.qa}/{meta['id']}.wav", full * gain, SR, subtype="PCM_16")

    resolve = [(m, 46 - i) for i, m in enumerate(piece["resolve"])]
    samples, tones = played(piano, [(n.midi, n.vel) for n in line] + resolve, gain)
    rows = [[round(n.t, 4), round(min(n.ring - n.t, RING_CAP), 3), n.midi, round(n.vel), k, level] for n, (k, level) in zip(line, tones)]
    ending = [[round(i * 0.075, 3), m, k, level] for i, ((m, _), (k, level)) in enumerate(zip(resolve, tones[len(line):]))]
    charts = write_charts(piece, line, others)
    beats, b = [], piece["offset"] % piece["pulse"]
    while b <= piece["total"] + 1e-6:
        beats.append([round(tempo(b), 3), 1 if abs(((b - piece["offset"]) / piece["bar"] + 0.001) % 1) < 0.01 else 0])
        b += piece["pulse"]
    pulses, seen = [], -1.0
    for n in others:
        if n.t - seen > 0.09:
            pulses.append([round(n.t, 3), n.midi, round(n.vel)])
            seen = n.t
    phrases, b = [], float(piece["offset"])
    while b < piece["total"]:
        phrases.append(round(tempo(b), 3))
        b += piece["phrase_len"]
    info = {k: v for k, v in meta.items() if k != "make"}
    data = dict(
        version=2, **info, bpm=piece["bpm"] / piece["pulse"] if piece["pulse"] == 1.5 else piece["bpm"],
countPulse=count_pulse(piece),
        duration=round(last + 2.4, 3), length=round(length, 3), samples=samples, ending=ending,
        melody=rows, charts=charts, beats=beats, pulses=pulses, phrases=phrases)
    with open(f"{folder}/song.json", "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    stats = describe(charts)
    sizes = {f: os.path.getsize(f"{folder}/{f}") // 1024 for f in ("backing.mp3", "preview.mp3", "song.json")}
    return summarize(data), f"{meta['id']}: {length:.0f}s lufs {lufs:.1f} peak {peak:.1f} gain {20 * math.log10(gain):.1f}dB recordings {len(samples)} {sizes}\n   {stats}"


def unpacked(meta, args, folder):
    """The recording as samples, decoded where the analysis can read it."""
    wav = os.path.join(folder, f"{meta['id']}.mp3.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{args.recordings}/{meta['id']}.mp3", "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le", wav], check=True)
    return folder


def record(meta, args):
    """A song that is played as it was released: the recording itself, with charts made from what is heard in it."""
    with tempfile.TemporaryDirectory() as tmp:
        root = unpacked(meta, args, tmp)
        piece, line, extra, pulses, beats, beat = recordings.notes_heard(meta, root)
        audio = None if args.charts else recordings.cut_audio(meta, root)
    folder = os.path.join(OUT, meta["id"])
    os.makedirs(folder, exist_ok=True)
    charts = write_charts(piece, line, extra)
    data = recordings.song_file(meta, charts, line, pulses, beats, beat)
    note = ""
    if audio is not None:
        lufs, peak, _ = loudness(audio)
        gain = min(10 ** ((recordings.TARGET_LUFS - lufs) / 20), 10 ** ((-1.2 - peak) / 20))
        encode(with_pip(audio * gain), f"{folder}/backing.mp3")
        bar = 4 * beat
        a = recordings.LEAD + (meta["cut"]["drop"] * 4 + meta["cut"]["pickup"]) * beat - 2 * bar
        # Heard next to the other previews, which are a little louder than a recording played in full.
        cut = audio[int(a * SR): int((a + 17) * SR)] * (gain * 10 ** ((TARGET_LUFS - recordings.TARGET_LUFS) / 20))
        fade_in, fade_out = int(0.04 * SR), int(1.8 * SR)
        cut[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
        cut[-fade_out:] *= (np.linspace(1, 0, fade_out) ** 1.5)[:, None]
        encode(with_pip(cut), f"{folder}/preview.mp3")
        note = f"lufs {lufs:.1f} gain {20 * math.log10(gain):.1f}dB " + str({f: os.path.getsize(f"{folder}/{f}") // 1024 for f in ("backing.mp3", "preview.mp3")})
    with open(f"{folder}/song.json", "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    return summarize(data), f"{meta['id']}: {data['length']:.0f}s {note}\n   {describe(charts)}"


def interface(args):
    """Room impulse and interface sounds, cut from the same piano's keys, pedals and strings."""
    piano = Piano(args.piano)
    encode(with_pip(room() * 0.5), f"{OUT}/room.mp3")

    def recording(name, seconds, start=0.0):
        data, sr = sf.read(f"{args.piano}/{name}.flac", dtype="float32", always_2d=True)
        data = data[int(start * sr):]
        level = np.abs(data).max(axis=1)
        data = data[max(0, int(np.argmax(level > level.max() * 0.12)) - 40):][: int(seconds * sr * 1.1)]
        out = resample_poly(data, 147, 160, axis=0)[: int(seconds * SR)]
        fade = int(0.4 * len(out))
        out[-fade:] *= (np.linspace(1, 0, fade) ** 2)[:, None]
        out[:32] *= np.linspace(0, 1, 32)[:, None]
        return out / np.abs(out).max()

    def tone(midis, seconds, vel=30, gap=0.0):
        out = np.zeros((int(seconds * SR), 2), np.float32)
        for i, m in enumerate(midis):
            piano.play(out, 0.002 + i * gap, m, vel, seconds * 0.5)
        out[-int(0.3 * len(out)):] *= np.linspace(1, 0, int(0.3 * len(out)))[:, None]
        return out / np.abs(out).max()

    def blend(*parts):
        size = max(len(x) for x, _ in parts)
        out = np.zeros((size, 2))
        for x, g in parts:
            out[: len(x)] += x * g
        return out / np.abs(out).max()

    def swell(seconds):
        parts = [recording(n, seconds * 1.4) for n in ("harmLA3", "harmLC4", "harmLFs4")]
        air = sum(p[: int(seconds * SR)] for p in parts)[::-1]
        t = np.linspace(0, 1, len(air))
        air = air * (np.sin(np.pi * t ** 0.7) ** 2)[:, None]
        return air / np.abs(air).max()

    sounds = {
        "contact0": recording("rel41", 0.2), "contact1": recording("rel48", 0.2),
        "contact2": recording("rel55", 0.18), "contact3": recording("rel62", 0.16),
        "tick": blend((recording("rel55", 0.14), 1.0), (recording("rel62", 0.1), 0.6)),
        "count": blend((recording("rel34", 0.24), 1.0), (recording("rel27", 0.3), 0.8), (recording("rel55", 0.14), 0.6)),
        "choose": blend((tone([69, 76], 1.6, 26, 0.055), 1.0), (recording("rel48", 0.16), 0.2)),
        "back": blend((tone([76, 69], 1.2, 22, 0.05), 1.0), (recording("rel41", 0.16), 0.2)),
        "begin": tone([57, 64, 69, 76], 3.2, 32, 0.07),
        "swell": swell(1.1),
        "pedal": recording("pedalU1", 0.5),
    }
    chunks, spans, cursor = [], {}, 0
    for name, x in sounds.items():
        spans[name] = [round(cursor / SR, 5), round(len(x) / SR, 5)]
        x = np.concatenate([x * 0.7, np.zeros((int(0.05 * SR), 2))])
        chunks.append(x)
        cursor += len(x)
    encode(with_pip(np.concatenate(chunks)), f"{OUT}/interface.mp3")
    with open(f"{OUT}/interface.json", "w") as f:
        json.dump(spans, f, separators=(",", ":"))
    return spans


def save_index(path, songs):
    for p in SONGS:
        if p["id"] in songs:
            with open(f"{OUT}/{p['id']}/song.json") as f:
                song = json.load(f)
            songs[p["id"]] |= dict(bpm=song["bpm"], counts={level: len(chart["notes"]) for level, chart in song["charts"].items()})
            songs[p["id"]]["v"] = fingerprint(*(f"{OUT}/{p['id']}/{name}" for name in ("song.json", "backing.mp3", "preview.mp3")))
    piano = f"{OUT}/piano"
    shared = fingerprint(*(f"{piano}/{name}" for name in sorted(os.listdir(piano))))
    with open(path, "w") as f:
        json.dump(dict(piano=shared, songs=[songs[p["id"]] for p in SONGS if p["id"] in songs]), f, ensure_ascii=False, separators=(",", ":"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scores", required=True)
    ap.add_argument("--piano")
    ap.add_argument("--recordings")
    ap.add_argument("--qa")
    ap.add_argument("--charts", action="store_true")
    ap.add_argument("songs", nargs="*")
    args = ap.parse_args()
    todo = [p for p in SONGS if not args.songs or p["id"] in args.songs]
    index = f"{OUT}/library.json"
    old = {s["id"]: s for s in json.load(open(index))["songs"]} if os.path.exists(index) else {}
    recorded = [p for p in todo if "cut" in p]
    todo = [p for p in todo if "cut" not in p]
    if args.recordings:
        with ProcessPoolExecutor(5) as pool:
            for p, (summary, report) in zip(recorded, pool.map(record, recorded, [args] * len(recorded))):
                old[p["id"]] = summary
                print(report)
        save_index(index, old)
        if not args.piano:
            return
    if args.charts:
        for p in todo:
            old[p["id"]]["stars"], report = rechart(p, args)
            print(report)
        save_index(index, old)
        return
    if not args.piano:
        ap.error("--piano is needed to build audio")
    if not args.songs or "interface" in args.songs:
        print("interface", interface(args))
    if args.songs == ["interface"]:
        return
    with ProcessPoolExecutor(3) as pool:
        jobs = {p["id"]: pool.submit(build, p, args) for p in todo}
        done = {k: j.result() for k, j in jobs.items()}
    for _, report in done.values():
        print(report)
    old.update({k: v[0] for k, v in done.items()})
    print("piano", write_bank(args), "recordings")
    save_index(index, old)


if __name__ == "__main__":
    main()
