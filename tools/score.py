"""Read score MIDI into a flat list of notes measured in quarter-note beats."""
from dataclasses import dataclass

import mido


@dataclass
class Note:
    beat: float
    dur: float
    midi: int
    track: int
    src: float = 0.0
    role: str = "inner"
    vel: float = 64.0
    t: float = 0.0
    end: float = 0.0
    ring: float = 0.0
    accent: float = 0.0


def load(path):
    mid = mido.MidiFile(path)
    tpb = mid.ticks_per_beat
    notes = []
    for index, track in enumerate(mid.tracks):
        clock, held = 0, {}
        for msg in track:
            clock += msg.time
            if msg.type == "note_on" and msg.velocity:
                held.setdefault(msg.note, []).append(clock)
            elif msg.type in ("note_on", "note_off") and held.get(msg.note):
                start = held[msg.note].pop(0)
                notes.append(Note(start / tpb, (clock - start) / tpb, msg.note, index, start / tpb))
    notes.sort(key=lambda n: (n.beat, n.midi))
    return notes


def splice(notes, segments):
    """Join passages of the score end to end, keeping each note's source beat."""
    out, cursor = [], 0.0
    for start, stop in segments:
        for n in notes:
            if start - 1e-6 <= n.beat < stop - 1e-6:
                dur = min(n.dur, stop - n.beat)
                out.append(Note(cursor + n.beat - start, dur, n.midi, n.track, n.src))
        cursor += stop - start
    out.sort(key=lambda n: (n.beat, n.midi))
    return out, cursor


def skyline(notes, reach=12, overlap=0.13):
    """Split a staff into its singing top line, notes struck with it, and the rest."""
    top, companions, rest = [], [], []
    onsets = {}
    for n in notes:
        onsets.setdefault(round(n.beat, 3), []).append(n)
    current = None
    for beat in sorted(onsets):
        group = sorted(onsets[beat], key=lambda n: -n.midi)
        lead = group[0]
        covered = current and current.midi > lead.midi and current.beat + current.dur - beat > overlap
        if covered:
            rest += group
            continue
        current = lead
        top.append(lead)
        for n in group[1:]:
            (companions if lead.midi - n.midi <= reach else rest).append(n)
    return top, companions, rest
