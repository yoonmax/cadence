"""Turn a performed melody into four-key charts.

Every melody note belongs to exactly one chart note, so the whole tune is in the
player's hands at every difficulty: easier charts simply gather more of the line
under each press.
"""
import bisect
from dataclasses import dataclass, field

from perform import metric


@dataclass
class Head:
    beat: float
    t: float
    notes: list
    weight: float
    pitch: int
    lane: int = 0
    kind: str = "tap"
    dur: float = 0.0
    partner: int = -1
    glide: int = 0
    members: list = field(default_factory=list)


def onset_groups(line, piece):
    groups = []
    for index, n in enumerate(line):
        if groups and n.beat - groups[-1][0].beat < 0.02:
            groups[-1][1].append(index)
        else:
            groups.append((n, [index]))
    heads = []
    for i, (first, ids) in enumerate(groups):
        w = metric(first.beat, piece["bar"], piece["offset"], piece["pulse"])
        lead = max((line[k] for k in ids), key=lambda n: (n.role == "melody", n.midi))
        prev_end = max((line[k].beat + line[k].dur for k in groups[i - 1][1]), default=-9) if i else -9
        score = float(w)
        if first.beat - prev_end > 0.2:
            score += 1.2
        score += 0.4 * (len(ids) > 1) + min(lead.dur, 1.5) * 0.8
        if lead.dur < 0.12:
            score = 0.05
        heads.append(Head(first.beat, lead.t, ids, score, lead.midi))
    return heads


def pick(heads, gap, seconds_per_beat):
    """Best-weighted subset of onsets that never asks for presses closer than `gap`."""
    at = [h.beat * seconds_per_beat for h in heads]
    best = [0.0] * (len(heads) + 1)
    take = [False] * len(heads)
    back = [0] * len(heads)
    for i, h in enumerate(heads):
        j = bisect.bisect_right(at, at[i] - gap * 0.97)
        back[i] = j
        gain = h.weight + best[j]
        take[i] = gain >= best[i]
        best[i + 1] = max(best[i], gain)
    chosen, i = [], len(heads) - 1
    while i >= 0:
        if take[i]:
            chosen.append(i)
            i = back[i] - 1
        else:
            i -= 1
    return chosen[::-1]


def lane_path(heads, before, rank):
    """Lowest-cost walk across the keys that follows the contour of the line."""
    INF = 1e9

    def step(a, b, dp, dt):
        d = b - a
        if dp == 0:
            return 0.0 if d == 0 else 3.0
        want = (1 if abs(dp) <= 4 else 2 if abs(dp) <= 9 else 3) * (1 if dp > 0 else -1)
        cost = abs(d - want)
        if d == 0:
            cost += 2.6 + (3.0 if dt < 0.25 else 0)
        elif (d > 0) != (dp > 0):
            cost = 2.7 + (0.8 if dt < 0.3 else 0) + (0.0 if abs(d) >= 2 else 0.5)
            if dt > 0.9:
                cost -= 1.2
        return cost

    table, trail = [], []
    for i, h in enumerate(heads):
        row, src = [], []
        for lane in range(4):
            place = 0.55 * abs(lane - rank(h.pitch) * 3)
            if h.kind == "chord" and lane == 0:
                place += INF
            if i == 0:
                base, frm = 0.0, 0
                if before:
                    base = 0.6 * step(before.lane, lane, h.pitch - before.pitch, h.t - before.t)
            else:
                p = heads[i - 1]
                options = [table[-1][a] + step(a, lane, h.pitch - p.pitch, h.t - p.t) for a in range(4)]
                frm = min(range(4), key=options.__getitem__)
                base = options[frm]
            row.append(base + place)
            src.append(frm)
        table.append(row)
        trail.append(src)
    lane = min(range(4), key=table[-1].__getitem__)
    lanes = [0] * len(heads)
    for i in range(len(heads) - 1, -1, -1):
        lanes[i] = lane
        lane = trail[i][lane]
    return lanes


def assign_lanes(heads, piece):
    size, offset = piece["phrase"], piece["offset"]
    groups = {}
    for h in heads:
        groups.setdefault(int((h.beat - offset + 1e-3 + piece.get("pickup", 0)) // size), []).append(h)
    memory, before = {}, None
    pitches = sorted(h.pitch for h in heads)
    for _, group in sorted(groups.items()):
        lo, hi = min(h.pitch for h in group), max(h.pitch for h in group)
        key = tuple((round(h.beat - group[0].beat, 2), h.pitch - group[0].pitch, h.kind == "chord") for h in group)
        if key in memory and len(group) > 1:
            lanes = memory[key]
        else:
            span = max(hi - lo, 5)

            def rank(p, lo=lo, hi=hi, span=span):
                local = 0.5 + (p - (lo + hi) / 2) / span
                overall = bisect.bisect_left(pitches, p) / len(pitches)
                return 0.7 * local + 0.3 * overall

            lanes = lane_path(group, before, rank)
            memory[key] = lanes
        for h, lane in zip(group, lanes):
            h.lane = lane
        before = group[-1]


def share_repeats(heads, quick):
    """Split long runs of quick presses on one key between two neighbouring keys."""
    run = []

    def split():
        if len(run) > 4:
            side = 1 if run[0].lane < 2 else -1
            for h in run[1::2]:
                h.lane += side

    for h in heads:
        joins = run and h.lane == run[-1].lane and h.t - run[-1].t < quick and h.kind == "tap" and not h.dur
        if not joins:
            split()
            run = []
        if joins or (h.kind == "tap" and not h.dur):
            run.append(h)
    split()


def author(line, piece, level):
    """line: performed melody notes in order. Returns chart rows for one difficulty."""
    rules = piece["levels"][level]
    spb = 60 / piece["bpm"]
    onsets = onset_groups(line, piece)
    chosen = pick(onsets, rules["gap"], spb)
    if chosen[0] != 0:
        chosen = [0] + [c for c in chosen if (onsets[c].beat - onsets[0].beat) * spb >= rules["gap"] * 0.97]
    heads = []
    for a, i in enumerate(chosen):
        stop = chosen[a + 1] if a + 1 < len(chosen) else len(onsets)
        h = onsets[i]
        h.members = [k for g in onsets[i:stop] for k in g.notes]
        h.kind, h.dur, h.partner, h.glide = "tap", 0.0, -1, 0
        heads.append(h)

    for i, h in enumerate(heads):
        nxt = heads[i + 1].t if i + 1 < len(heads) else h.t + 60
        lead = max((line[k] for k in h.notes), key=lambda n: n.dur)
        follow = len(h.members) > len(h.notes)
        end = min(lead.end, nxt - 0.2)
        if not follow and end - h.t >= rules.get("hold", 0.7):
            h.dur = min(end - h.t, rules.get("hold_max", 4.0))
        gap = min(nxt - h.t, h.t - heads[i - 1].t if i else 9)
        rich = len({line[k].midi for k in h.notes}) > 1
        floor = metric(h.beat, piece["bar"], piece["offset"], piece["pulse"])
        if rules.get("chord") and rich and gap >= rules.get("chord_gap", 0.4) and floor >= rules["chord"]:
            h.kind = "chord"

    assign_lanes(heads, piece)
    if piece.get("alternate"):
        share_repeats(heads, piece["alternate"])

    run, tag = [heads[0]], 0

    def close(run, tag):
        if len(run) >= 3:
            tag += 1
            for h in run:
                h.glide = tag
        return tag

    direction = 0
    for p, h in zip(heads, heads[1:]):
        d = h.lane - p.lane
        plain = h.kind == "tap" and p.kind == "tap" and not h.dur and not p.dur
        if rules.get("glide", True) and plain and abs(d) == 1 and h.t - p.t <= 0.52 and direction in (0, d):
            run.append(h)
            direction = d
        else:
            tag = close(run, tag)
            run = [h]
            direction = 0
    tag = close(run, tag)

    rows, chord = [], 0
    for h in heads:
        kind = 1 if h.dur else 0
        if h.kind == "chord":
            chord += 1
            tones = sorted({line[k].midi for k in h.notes})
            wide = tones[-1] - tones[0] >= 7 and h.lane >= 2
            low = h.lane - (2 if wide else 1)
            split = tones[-1]
            upper = [k for k in h.members if k not in h.notes or line[k].midi == split]
            lower = [k for k in h.members if k not in upper]
            rows.append([h.t, low, kind, h.dur, lower, chord, 0])
            rows.append([h.t, h.lane, kind, h.dur, upper, chord, 0])
        else:
            rows.append([h.t, h.lane, kind, h.dur, h.members, 0, h.glide])
    return rows


def check(rows, count):
    """Structural guarantees every chart must meet before it is written."""
    seen = sorted(k for r in rows for k in r[4])
    assert seen == list(range(count)), "every melody note must belong to exactly one press"
    free = [-9.0] * 4
    last = -9.0
    for t, lane, kind, dur, ids, chord, glide in rows:
        assert 0 <= lane < 4
        assert t >= last - 1e-6, "rows must be in time order"
        assert t - free[lane] >= 0.11, f"lane {lane} not free at {t:.2f}"
        free[lane] = t + dur
        last = t
