"""Turn a performed melody into four-key charts.

Every melody note belongs to exactly one chart note, so the whole tune is in the
player's hands at every difficulty: easier charts simply gather more of the line
under each press. Hard also asks for the rhythm of the other hand, whose notes sound
from the backing, so its presses can be ones that carry no melody note of their own.
"""
import bisect
from dataclasses import dataclass, field

from perform import metric


CLEAR = 0.12         # nearest the other hand may come to a melody note, in seconds
STREAM = 0.118       # notes closer than this make a stream that tires the hands
LONG_STREAM = 12
ONE_FINGER = 0.125   # quickest repeat one finger can be asked for
FEW = 4              # longest quick repeat left on one key

# Hard is the same for every piece: each onset either hand plays, as fast as it is written.
# Both hands meet on one press only where there is room around it, and not again too soon.
FULL = dict(gap=0.095, chord=2, chord_gap=0.3, bar_gap=0.26, chord_space=0.55, full=True)
CHORDAL = dict(FULL, chord_space=0.4)   # for music written in block chords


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
    under: list = field(default_factory=list)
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
        score = float(w) + lead.accent
        if first.beat - prev_end > 0.2:
            score += 1.2
        score += 0.4 * (len(ids) > 1) + min(lead.dur, 1.5) * 0.8
        if lead.dur < 0.12:
            score = 0.05
        heads.append(Head(first.beat, lead.t, ids, score, lead.midi))
    return heads


def add_other_hand(heads, others, piece):
    """Offer the accompaniment's own onsets, wherever they fall clear of the melody's."""
    groups = []
    for n in sorted(others, key=lambda n: n.beat):
        if groups and n.t - groups[-1][0].t < 0.06:
            groups[-1].append(n)
        else:
            groups.append([n])
    at = [h.t for h in heads]
    extra = []
    for group in groups:
        first = group[0]
        i = bisect.bisect_left(at, first.t)
        near = min(heads[max(0, i - 1): i + 1], key=lambda h: abs(h.t - first.t))
        away = abs(near.t - first.t)
        if away < 0.03:
            near.under += [n.midi for n in group]
        elif away >= CLEAR and first.t > at[0]:
            line = heads[i - 1].pitch
            top = max(n.midi for n in group)
            weight = 0.05 if max(n.dur for n in group) < 0.12 else 0.6 * metric(first.beat, piece["bar"], piece["offset"], piece["pulse"])
            # Kept within reach of the tune, so a distant bass does not flatten its contour.
            extra.append(Head(first.beat, first.t, [], weight, min(max(top, line - 9), line + 9)))
    return sorted(heads + extra, key=lambda h: h.t)


def let_breathe(onsets, chosen, piece):
    """In long streams too fast to sustain, every second pulse keeps only alternate notes."""
    kept, run = [], []

    def close():
        if len(run) < LONG_STREAM:
            kept.extend(run)
            return
        cell, place = None, 0
        for i in run:
            pulse = int((onsets[i].beat - piece["offset"] + 1e-3) // piece["pulse"])
            place = place + 1 if pulse == cell else 0
            cell = pulse
            if pulse % 2 == 0 or place % 2 == 0:
                kept.append(i)

    for i in chosen:
        if run and onsets[i].t - onsets[run[-1]].t >= STREAM:
            close()
            run = []
        run.append(i)
    close()
    return kept


def pick(heads, gap, seconds_per_beat=None):
    """Best-weighted subset of onsets that never asks for presses closer than `gap`."""
    at = [h.beat * seconds_per_beat if seconds_per_beat else h.t for h in heads]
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
            cost += 2.6 + (3.0 if dt < 0.25 else 0) + (6.0 if dt < 0.18 else 0)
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


def one_key(run):
    """Tap a whole run where its first chord sits, since a chord needs room for its lower key."""
    lane = next((h for h in run if h.kind == "chord"), run[0]).lane
    for h in run:
        h.lane = lane


def stay_on_key(heads):
    """A quickly repeated note is one finger tapping, even across the start of a phrase or under a chord."""
    run = heads[:1]

    for p, h in zip(heads, heads[1:]):
        if h.pitch == p.pitch and h.t - p.t < 0.2 and not p.dur and bool(p.notes) == bool(h.notes):
            run.append(h)
        else:
            one_key(run)
            run = [h]
    one_key(run)


def drum_triples(heads, quick):
    """Where three quick notes standing alone are the piece's signature, all three fall on one key."""
    at = [-9.0] + [h.t for h in heads] + [heads[-1].t + 9]
    for i in range(len(heads) - 2):
        before, a, b, c, after = at[i: i + 5]
        if b - a < quick and c - b < quick and a - before > quick * 1.25 and after - c > quick * 1.25:
            one_key(heads[i: i + 3])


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


def spare_fingers(heads):
    """Short quick repeats stay on their key; longer or faster ones trill with a neighbour."""
    run = []

    def split():
        if len(run) > FEW:
            side = 1 if run[0].lane < 2 else -1
            for h in run[1::2]:
                h.lane += side

    for h in heads:
        plain = h.kind == "tap" and not h.dur
        if not (run and plain and h.lane == run[-1].lane and h.t - run[-1].t < 0.18):
            split()
            run = []
        if plain:
            run.append(h)
    split()
    for p, h, n in zip(heads, heads[1:], heads[2:] + [None]):
        if h.lane == p.lane and h.t - p.t < ONE_FINGER:
            soon = n.lane if n and n.t - h.t < ONE_FINGER else -1
            h.lane = min((x for x in range(4) if x != p.lane), key=lambda x: (x == soon, abs(x - h.lane)))


def author(line, others, piece, level):
    """line, others: performed melody and accompaniment. Returns chart rows for one difficulty."""
    rules = piece["levels"][level]
    full = rules.get("full")
    # A piece whose tempo changes a great deal is measured in real time, not in beats.
    spb = None if piece.get("rubato") else 60 / piece["bpm"]
    onsets = onset_groups(line, piece)
    if full:
        onsets = add_other_hand(onsets, others, piece)
    chosen = pick(onsets, rules["gap"], spb)
    if chosen[0] != 0:
        since = lambda c: (onsets[c].beat - onsets[0].beat) * spb if spb else onsets[c].t - onsets[0].t
        chosen = [0] + [c for c in chosen if since(c) >= rules["gap"] * 0.97]
    if full:
        chosen = let_breathe(onsets, chosen, piece)
    heads = []
    for a, i in enumerate(chosen):
        stop = chosen[a + 1] if a + 1 < len(chosen) else len(onsets)
        h = onsets[i]
        # Melody notes too quick for a press of their own follow the last one that was pressed.
        carrier = h if h.notes else next(p for p in reversed(heads) if p.notes)
        carrier.members += [k for g in onsets[i:stop] for k in g.notes]
        h.kind, h.dur, h.partner, h.glide = "tap", 0.0, -1, 0
        heads.append(h)

    for i, h in enumerate(heads):
        nxt = heads[i + 1].t if i + 1 < len(heads) else h.t + 60
        lead = max((line[k] for k in h.notes), key=lambda n: n.dur, default=None)
        follow = len(h.members) > len(h.notes)
        end = min(lead.end, nxt - 0.2) if lead else h.t
        if not follow and end - h.t >= rules.get("hold", 0.7):
            h.dur = min(end - h.t, rules.get("hold_max", 4.0))
        gap = min(nxt - h.t, h.t - heads[i - 1].t if i else 9)
        rich = lead and len({line[k].midi for k in h.notes} | set(h.under if full else [])) > 1
        floor = metric(h.beat, piece["bar"], piece["offset"], piece["pulse"])
        room = rules.get("chord_gap", 0.4)
        if floor >= 4:
            room = rules.get("bar_gap", room)
        if rules.get("chord") and rich and gap >= room and floor >= rules["chord"]:
            h.kind = "chord"
    if rules.get("chord_space"):
        together = [h for h in heads if h.kind == "chord"]
        kept = set(pick(together, rules["chord_space"]))
        for i, h in enumerate(together):
            if i not in kept:
                h.kind = "tap"

    assign_lanes(heads, piece)
    stay_on_key(heads)
    if piece.get("triples"):
        drum_triples(heads, piece["triples"])
    if piece.get("alternate") and not full:
        share_repeats(heads, piece["alternate"])
    spare_fingers(heads)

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
            wide = tones[-1] - min(tones + (h.under if full else [])) >= 7 and h.lane >= 2
            low = h.lane - (2 if wide else 1)
            split = tones[-1]
            upper = [k for k in h.members if k not in h.notes or line[k].midi == split]
            lower = [k for k in h.members if k not in upper]
            rows.append([h.t, low, kind, h.dur, lower, chord, 0])
            rows.append([h.t, h.lane, kind, h.dur, upper, chord, 0])
        else:
            rows.append([h.t, h.lane, kind, h.dur, h.members, 0, h.glide])
    return rows


def rate(rows):
    """Stars out of ten, from how many presses a second a chart asks for, overall and at its busiest."""
    at = [r[0] for r in rows]
    busiest = max(bisect.bisect_left(at, t + 5) - i for i, t in enumerate(at)) / 5
    overall = len(at) / max(at[-1] - at[0], 1)
    return min(10, max(1, round(2.1 * ((overall + busiest) / 2) ** 0.75)))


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
