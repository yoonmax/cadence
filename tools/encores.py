"""Arrangements of fourteen more famous pieces, two of them reduced from the orchestral score."""
from functools import partial

from chart import FULL
from classics import hands, lifted, thin, tidy, typeset, unison, without
from score import splice
from songs import OWN, answer, finish, grid, load, low, mark, released, sing


def passages(root, name, segments):
    """The chosen passages end to end, leaving out grace notes the score writes with no length."""
    return splice([n for n in load(f"{root}/{name}.mid") if n.dur > 0.03], segments)


def leader(notes, order, bar, enough=2):
    """Follow whichever part has the tune: bar by bar, the first in `order` that is busy enough."""
    bars = {}
    for n in notes:
        bars.setdefault(int((n.beat + 0.01) // bar), {}).setdefault(n.track, []).append(n)
    lead = []
    for parts in bars.values():
        busy = {track: len({round(n.beat, 2) for n in part}) for track, part in parts.items()}
        first = next((t for t in order if busy.get(t, 0) >= enough), None)
        lead += parts[first if first is not None else max(busy, key=lambda t: (busy[t], -t))]
    return lead


def beneath(notes, lead, step, voices=3):
    """An orchestra's other parts as one left hand and a few inner notes, on the main pulses only."""
    top = {}
    for n in lead:
        top[round(n.beat, 2)] = max(top.get(round(n.beat, 2), 0), n.midi)
    at = {}
    for n in without(unison(notes), lead):
        if abs(n.beat / step - round(n.beat / step)) < 0.02:
            at.setdefault(round(n.beat, 2), []).append(n)
    kept = []
    for beat, group in at.items():
        group.sort(key=lambda n: n.midi)
        bass, rest = group[0], [n for n in group[1:] if 50 <= n.midi < top.get(beat, 84)]
        kept += [bass] + rest[-voices:]
    return kept


def beethoven_fifth(root):
    notes, total = passages(root, "beethoven-op67", [(0, 248), (918, 1010)])
    right, left = hands(notes)
    melody, inner = sing(right)
    low(left, 48)
    melody, left = answer(melody, left, 0, total - 2, wait=0.45, clear=0.2)
    finish(melody + inner + left, total, 1.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 2, 2, 0.4) + [(total - 2, True)],
        bpm=200, shape=[(0, 0.95), (1.9, 0.95), (2.2, 0.6), (3.7, 0.6), (4.2, 0.95), (6, 0.95), (6.3, 0.7), (9.6, 0.7), (10.2, 0.96), (40, 1), (44, 0.96), (45, 0.75),
                        (47.5, 0.75), (48.2, 0.98), (110, 1.02), (124, 0.96), (160, 0.98), (190, 1.02), (244, 1), (300, 1), (300.5, 0.6), (301.7, 0.6), (302.2, 0.95), (total - 4, 1), (total, 0.86)],
        breath=0.006, phrase_len=16.0,
        dynamics=[(0, 98), (9.5, 98), (10.4, 52), (34, 60), (39, 82), (42, 96), (47.5, 96), (48.4, 54), (64, 60), (80, 78), (87, 92), (110, 96), (120, 94), (124, 54), (150, 58), (180, 74),
                  (190, 90), (246, 94), (248, 88), (290, 98), (300, 98), (302, 54), (314, 56), (316, 98), (total, 100)],
        bar=2, offset=0, pulse=1, phrase=8, pickup=0, contour=0.15, triples=0.17,
        levels=dict(easy=dict(gap=0.66, glide=False), normal=dict(gap=0.2, chord=3, chord_gap=0.4), hard=FULL),
        preview=(0, 44), resolve=(36, 43, 48, 55, 60, 63, 67),
    )


def ballade(root):
    notes, total = passages(root, "chopin-op23", [(28, 106), (1216.25, 1456.25)])
    coda = 90
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 45)
    melody, left = answer(melody, left, 0, coda, wait=1.9, clear=0.4)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, coda, 3) + grid(coda, 242, 2) + [242, 258, 266, 274, 282, 290, 294, 306],
        bpm=236, shape=[(0, 0.5), (6, 0.54), (30, 0.55), (48, 0.54), (72, 0.52), (77, 0.44), (78, 0.56), (coda - 1, 0.66), (coda + 1, 0.98), (150, 1), (210, 1.02), (240, 0.98),
                        (244, 0.72), (258, 0.7), (266, 0.6), (274, 0.6), (282, 0.72), (294, 0.62), (306, 0.5), (total, 0.45)],
        breath=0.02, phrase_len=12.0, rubato=True,
        dynamics=[(0, 48), (18, 56), (40, 52), (60, 62), (76, 46), (78, 88), (coda, 94), (110, 84), (126, 90), (160, 84), (190, 96), (216, 90), (232, 98), (258, 80), (270, 62), (282, 92),
                  (294, 100), (total, 98)],
        bar=2, offset=0, pulse=1, phrase=12, pickup=0, contour=0.35,
        levels=dict(easy=dict(gap=0.76, glide=False), normal=dict(gap=0.2, chord=2, chord_gap=0.4), hard=FULL),
        preview=(74, 134), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def william_tell(root):
    notes, total = passages(root, "william-tell", [(728, 758), (762, 844), (1044, 1232)])
    pitched = [n for n in notes if n.track not in (0, 11, 12, 13, 14)]
    # Trumpets for the call, then violins, with the flutes taking the repeat an octave higher.
    call = [n for n in pitched if n.beat < 32]
    again = [n for n in pitched if 48 <= n.beat < 64 or 128 <= n.beat < 144 or 240 <= n.beat < 252]
    chosen = {id(n) for n in call + again}
    lead = leader(call, (8, 7), 2) + leader(again, (1, 15), 2) + leader([n for n in pitched if id(n) not in chosen], (15, 1, 8), 2)
    melody, inner = sing(lead)
    others = low(beneath(pitched, lead, 0.5), 50)
    under = without(inner, melody) + without(others, inner)
    melody, under = answer(melody, under, 0, total - 2, wait=0.45, clear=0.2)
    finish(melody + under, total, 1.5)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=lifted(0, total - 4, 1, 0.45) + [(total - 4, True)],
        bpm=144, shape=[(0, 0.98), (30, 1), (31, 0.94), (33, 1), (112, 1), (144, 1.01), (240, 1.02), (total - 6, 1), (total, 0.86)],
        breath=0.006, phrase_len=16.0,
        dynamics=[(0, 92), (27, 84), (30, 66), (32, 58), (48, 64), (64, 70), (80, 64), (92, 74), (108, 82), (112, 72), (128, 84), (144, 92), (240, 94), (248, 80), (258, 98), (total, 102)],
        bar=2, offset=0, pulse=1, phrase=8, pickup=0, contour=0.15, quick_chords={3: 0.18, 4: 0.18},
        levels=dict(easy=dict(gap=0.66, glide=False), normal=dict(gap=0.19, chord=3, chord_gap=0.4), hard=FULL),
        preview=(32, 70), resolve=(40, 47, 52, 56, 59, 64, 68),
    )


def can_can(root):
    notes, total = passages(root, "can-can", [(0, 346)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 4, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 1.5)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 4, 2, 0.35) + [(total - 4, True)],
        bpm=164, shape=[(0, 0.9), (16, 0.96), (28, 0.84), (32, 0.96), (100, 0.98), (174, 0.98), (176, 1), (300, 1.02), (330, 1.03), (total, 0.88)],
        breath=0.006, phrase_len=16.0,
        dynamics=[(0, 88), (16, 76), (32, 70), (64, 78), (96, 86), (112, 68), (144, 76), (174, 84), (176, 90), (208, 80), (222, 92), (280, 88), (296, 94), (total, 100)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.15,
        levels=dict(easy=dict(gap=0.66, glide=False), normal=dict(gap=0.19, chord=3, chord_gap=0.4), hard=FULL),
        preview=(176, 218), resolve=(38, 45, 50, 57, 62, 66, 69),
    )


def danse_macabre(root):
    notes, total = passages(root, "danse-macabre", [(24, 39), (48, 348), (1242, 1311)])
    finale = 315
    pitched = [n for n in notes if n.track not in (0, 11, 12, 13, 14)]
    # The fiddle that Death plays, answered by flute and violins.
    lead = leader([n for n in pitched if n.beat < finale], (17, 1, 18), 3) + leader([n for n in pitched if n.beat >= finale], (18, 1), 3)
    melody, inner = sing(lead)
    others = low(beneath(pitched, lead, 1), 48)
    under = without(inner, melody) + without(others, inner)
    melody, under = answer(melody, under, 0, total - 3, wait=0.95, clear=0.4)
    finish(melody + under, total, 2)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=lifted(0, total - 4, 3, 0.55) + [(total - 4, True)],
        bpm=204, shape=[(0, 0.9), (36, 0.94), (39, 0.9), (60, 0.94), (63, 1), (finale - 2, 1), (finale, 1.03), (total - 8, 1.03), (total, 0.86)],
        breath=0.006, phrase_len=12.0,
        dynamics=[(0, 46), (12, 48), (36, 56), (39, 88), (62, 84), (63, 62), (86, 68), (111, 82), (158, 86), (171, 72), (216, 76), (219, 90), (266, 78), (finale, 96), (total, 102)],
        bar=3, offset=0, pulse=1, phrase=12, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.68, glide=False), normal=dict(gap=0.2, chord=3, chord_gap=0.4), hard=FULL),
        preview=(63, 121), resolve=(31, 43, 50, 55, 58, 62, 67),
    )


def pathetique_finale(root):
    notes, total = passages(root, "beethoven-op13", [(1877.5, 2123), (2559, 2717.5)])
    back = 245.5
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 48)
    melody, left = answer(melody, left, 0, total - 4, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0] + lifted(1.5, total - 5, 2, 0.45) + [(total - 4, True)],
        bpm=190, shape=[(0, 0.92), (4, 1), (64, 1), (69, 0.96), (74, 1), (170, 1), (225, 1.02), (236, 0.94), (back - 1, 0.86), (back + 2, 1), (352, 1.02), (364, 0.92), (366, 0.82),
                        (394, 0.74), (397, 0.96), (total, 0.9)],
        breath=0.012, phrase_len=16.0,
        dynamics=[(0, 58), (33, 64), (49, 76), (66, 88), (69.5, 84), (86, 74), (97, 62), (130, 72), (144, 86), (169, 60), (201, 62), (225, 88), (236, 80), (back, 60), (278, 74), (305, 86),
                  (352, 98), (362, 92), (365.5, 50), (394, 44), (397.5, 98), (total, 100)],
        bar=4, offset=1.5, pulse=1, phrase=8, pickup=1.5, contour=0.3,
        levels=dict(easy=dict(gap=0.68, glide=False), normal=dict(gap=0.19, chord=3, chord_gap=0.4), hard=FULL),
        preview=(0, 50), resolve=(36, 43, 48, 55, 60, 63, 67),
    )


def heroic_polonaise(root):
    notes, total = passages(root, "chopin-op53", [(48, 87), (266.5, 335.5), (494.5, 533.5), (548.5, 585.5)])
    trio, march, last = 45, 108, 147
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 44)
    melody, left = answer(melody, left, 0, trio, wait=0.7, clear=0.2)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, trio, 1, 0.6) + grid(trio, march, 1.5) + lifted(march, total - 3, 1, 0.6) + [(total - 2, True)],
        bpm=98, shape=[(0, 0.88), (3, 0.94), (36, 0.94), (39, 0.86), (45, 0.9), (51, 1), (104, 1), (107, 0.88), (march, 0.88), (112, 0.96), (145, 0.94), (last, 0.88), (156, 0.98), (174, 0.98), (total, 0.78)],
        breath=0.012, phrase_len=12.0, rubato=True,
        dynamics=[(0, 78), (12, 82), (24, 90), (38, 96), (45, 98), (51, 56), (70, 66), (90, 86), (100, 96), (march, 92), (130, 98), (last, 98), (total, 102)],
        bar=3, offset=0, pulse=1, phrase=6, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.76, glide=False), normal=dict(gap=0.18, chord=2, chord_gap=0.36), hard=FULL),
        preview=(0, 27), resolve=(32, 44, 51, 56, 60, 63, 68),
    )


def black_keys(root):
    notes, total = passages(root, "chopin-op10-05", [(0, 170)])
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 46)
    melody, left = answer(melody, left, 0, total - 2, wait=0.6, clear=0.2)
    finish(melody + inner + left, total, 2)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, total - 2, 1, 0.6) + [(total - 2, True)],
        bpm=104, shape=[(0, 0.96), (4, 1), (13, 0.96), (16, 1), (64, 1), (96, 1), (124, 0.97), (128, 0.72), (131, 0.7), (133, 1), (162, 1), (168, 0.9), (total, 0.7)],
        breath=0.012, phrase_len=8.0,
        dynamics=[(0, 82), (4, 64), (8, 82), (12, 66), (16, 82), (32, 70), (48, 78), (64, 86), (80, 66), (96, 80), (114, 58), (128, 46), (132, 76), (150, 86), (162, 98), (total, 98)],
        bar=2, offset=0, pulse=1, phrase=4, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.74, glide=False), normal=dict(gap=0.18, chord=3), hard=FULL),
        preview=(0, 28), resolve=(30, 42, 49, 54, 58, 61, 66),
    )


def prelude_in_c_sharp_minor(root):
    notes, total = passages(root, "rach-op3-02", [(0, 16), (36, 188), (208, 246)])
    storm, peak = 34, 150
    melody, inner = sing([n for n in notes if n.track in (1, 2)])
    left = low([n for n in notes if n.track in (3, 4)], 44)
    melody, left = answer(melody, left, 0, total - 6, wait=0.95, clear=0.3)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0, 1, 2] + grid(4, storm, 2) + grid(storm, peak, 2) + grid(peak, 180, 1) + grid(180, total, 4),
        bpm=172, shape=[(0, 0.32), (2.3, 0.32), (2.8, 0.6), (4, 0.6), (4.6, 0.38), (storm - 2, 0.38), (storm + 1, 0.86), (60, 0.95), (90, 1), (138, 1), (147, 0.86), (peak, 0.44), (156, 0.4), (180, 0.4), (198, 0.36), (total, 0.26)],
        breath=0.012, phrase_len=8.0, rubato=True,
        dynamics=[(0, 100), (3.5, 96), (4.5, 46), (storm - 1, 44), (storm, 50), (66, 60), (90, 76), (118, 92), (144, 98), (peak, 102), (168, 100), (180, 88), (190, 60), (total, 42)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.74, glide=False), normal=dict(gap=0.2, chord=2, chord_gap=0.4), hard=FULL),
        preview=(storm, 90), resolve=(37, 44, 49, 56, 61, 64, 68),
    )


def toccata(root):
    notes, total = passages(root, "bach-bwv565", [(0, 118)])
    right = [n for n in notes if n.track == 1]
    melody, inner = sing(right)
    left = low([n for n in notes if n.track in (2, 3)], 45)
    melody, left = answer(melody, left, 0, total - 3, wait=0.45, clear=0.1)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=lifted(0, 12, 4, 0.7) + lifted(12, total - 6, 1, 0.5) + [(total - 5, True)],
        bpm=66, shape=[(0, 0.9), (4, 0.95), (12, 1), (44, 1), (60, 1), (100, 1.02), (108, 0.96), (total, 0.84)],
        breath=0.015, phrase_len=8.0, rubato=True,
        dynamics=[(0, 96), (11, 92), (12, 74), (40, 86), (45, 92), (48, 76), (59, 80), (60, 94), (76, 88), (88, 82), (108, 94), (total, 100)],
        bar=4, offset=0, pulse=1, phrase=4, pickup=0, contour=0.2,
        levels=dict(easy=dict(gap=0.72, glide=False), normal=dict(gap=0.18, chord=2, chord_gap=0.4), hard=FULL),
        preview=(0, 25), resolve=(38, 45, 50, 57, 62, 65, 69),
    )


def eine_kleine_nachtmusik(root):
    notes, total = passages(root, "mozart-kv525-1", [(0, 196), (488, 547)])
    lead = leader(notes, (1,), 4)
    melody, inner = sing(lead)
    others = low(thin(without(unison(notes), lead), 1), 50)
    under = without(inner, melody) + without(others, inner)
    melody, under = answer(melody, under, 0, total - 3, wait=0.95, clear=0.4)
    finish(melody + under, total, 1.5)
    return dict(
        notes=melody + under, melody=melody, total=total, pedal=lifted(0, total - 4, 2, 0.35) + [(total - 3, True)],
        bpm=138, shape=[(0, 0.98), (8, 1), (108, 1), (112, 0.97), (194, 1), (196, 0.98), (total - 4, 1), (total, 0.86)],
        breath=0.008, phrase_len=16.0,
        dynamics=[(0, 90), (15, 86), (20, 64), (36, 72), (44, 60), (72, 82), (108, 88), (112, 60), (140, 72), (158, 82), (176, 64), (194, 78), (200, 84), (220, 78), (232, 90), (total, 94)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.25,
        levels=dict(easy=dict(gap=0.7, glide=False), normal=dict(gap=0.19, chord=3, chord_gap=0.4), hard=FULL),
        preview=(0, 36), resolve=(43, 50, 55, 59, 62, 67, 71),
    )


def raindrop(root):
    notes, total = passages(root, "chopin-op28-15", [(0, 32), (108, 172), (300, 356)])
    storm, calm = 32, 96
    right, left = hands(notes, right=0, left=1)
    outer = [n for n in right if not storm <= n.beat < calm]
    melody, inner = sing(outer)
    # In the storm the tune sinks to the left hand and the raindrops ring above it.
    tune, under = sing([n for n in left if storm <= n.beat < calm])
    drops = {}
    for n in right:
        if storm <= n.beat < calm:
            drops.setdefault(round(n.beat, 2), []).append(n)
    rain = mark([max(group, key=lambda n: n.midi) for group in drops.values()], "companion")
    inner += under + mark([n for group in drops.values() for n in group if n.role != "companion"], "inner")
    rest = low([n for n in left if not storm <= n.beat < calm], 46)
    melody, rest = answer(melody + tune + rain, rest, 0, total - 4, wait=0.95, clear=0.4)
    finish(melody + inner + rest, total, 3)
    return dict(
        notes=melody + inner + rest, melody=melody, total=total, pedal=grid(0, total, 2),
        bpm=84, shape=[(0, 0.88), (4, 0.96), (28, 0.94), (31.5, 0.82), (storm + 1, 0.96), (76, 1), (92, 0.96), (calm - 0.5, 0.8), (calm + 2, 0.94), (112, 0.86), (120, 0.74), (128, 0.86), (144, 0.78), (total, 0.56)],
        breath=0.02, phrase_len=16.0,
        dynamics=[(0, 54), (8, 62), (24, 56), (31, 46), (storm, 44), (56, 58), (64, 66), (80, 94), (92, 90), (calm, 54), (112, 64), (120, 70), (132, 48), (total, 38)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.35,
        levels=dict(easy=dict(gap=0.8, glide=False), normal=dict(gap=0.26, chord=2, chord_gap=0.5), hard=FULL),
        preview=(0, 24), resolve=(37, 44, 49, 56, 61, 65, 68),
    )


def waltz_in_c_sharp_minor(root):
    notes, total = passages(root, "chopin-op64-2", [(0, 241), (481, 577)])
    quick, slow, again = 97, 193, 241
    right, left = hands(notes, right=0, left=1)
    melody, inner = sing(right)
    low(left, 50)
    melody, left = answer(melody, left, 0, total - 4, wait=0.95, clear=0.4)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=[0] + grid(1, total, 3),
        bpm=188, shape=[(0, 0.6), (4, 0.7), (45, 0.7), (92, 0.7), (95, 0.62), (quick + 2, 0.9), (112, 1), (184, 1.02), (191, 0.84), (slow, 0.52), (200, 0.56), (238, 0.52),
                        (again + 2, 0.92), (again + 16, 1), (total - 9, 1.02), (total, 0.7)],
        breath=0.02, phrase_len=12.0, rubato=True,
        dynamics=[(0, 58), (24, 66), (36, 76), (49, 60), (92, 58), (quick, 60), (144, 52), (184, 66), (slow, 56), (220, 66), (238, 54), (again, 58), (290, 50), (total - 9, 62), (total, 48)],
        bar=3, offset=1, pulse=1, phrase=12, pickup=1, contour=0.35,
        levels=dict(easy=dict(gap=0.78, glide=False), normal=dict(gap=0.2, chord=2, chord_gap=0.4), hard=FULL),
        preview=(quick, 157), resolve=(37, 44, 49, 56, 61, 64, 68),
    )


def arabesque(root):
    notes, total = passages(root, "debussy-arabesque-1", [(0, 152), (344, 423)])
    right, left = hands(notes)
    melody, inner = sing(right, overlap=0.4)
    low(left, 47)
    melody, left = answer(melody, left, 0, total - 4, wait=0.9, clear=0.3)
    finish(melody + inner + left, total, 3)
    return dict(
        notes=melody + inner + left, melody=melody, total=total, pedal=grid(0, total - 3, 2),
        bpm=128, shape=[(0, 0.84), (8, 0.92), (18, 0.84), (20, 0.94), (60, 1), (72, 1), (98, 0.88), (104, 0.96), (134, 1), (146, 0.82), (151, 0.76), (154, 0.92), (166, 1), (200, 0.98), (216, 0.9), (total, 0.6)],
        breath=0.025, phrase_len=8.0,
        dynamics=[(0, 48), (16, 54), (40, 58), (64, 66), (76, 72), (98, 54), (120, 58), (134, 66), (143, 82), (151, 52), (160, 70), (180, 66), (188, 60), (212, 48), (total, 38)],
        bar=4, offset=0, pulse=1, phrase=8, pickup=0, contour=0.35,
        levels=dict(easy=dict(gap=0.8, glide=False), normal=dict(gap=0.22, chord=2, chord_gap=0.45), hard=FULL),
        preview=(20, 60), resolve=(40, 47, 52, 59, 64, 68, 71),
    )


def engraved(*args):
    return dict(released(*args), by="typeset")


BACH, BEETHOVEN, CHOPIN = "Johann Sebastian Bach", "Ludwig van Beethoven", "Frédéric Chopin"

PIECES = [
    dict(id="beethoven-fifth", make=beethoven_fifth, title="Beethoven’s Fifth", work="Symphony No. 5, Op. 67, first movement", composer=BEETHOVEN, short="Beethoven", year=1808,
         key="C minor", meter="2/4", extent="the exposition and the ending", palette=["#EFA08E", "#A8A6E0"], motif="rays",
         source=typeset(497, "2015/01/17", "Magnus Lewis-Smith", "Symphony No. 5, piano reduction", "Augener")),
    dict(id="ballade-no-1", make=ballade, title="Ballade No. 1", work="Ballade in G minor, Op. 23", composer=CHOPIN, short="Chopin", year=1835,
         key="G minor", meter="6/4", extent="the first theme and the coda", palette=["#9DB4EA", "#D9A2C4"], motif="tide",
         source=engraved(3672196, 3797871, "Y.Murakami@TYO", "Ballade No. 1", "After Chopin's text")),
    dict(id="william-tell", make=william_tell, title="William Tell Overture", work="Finale", composer="Gioachino Rossini", short="Rossini", year=1829,
         key="E major", meter="2/4", extent="excerpt of the galop", palette=["#F4C98A", "#EE9F8F"], motif="rays",
         source=engraved(2522981, 6105546, "mike320", "William Tell Overture", "After the orchestral score")),
    dict(id="can-can", make=can_can, title="Can-Can", work="Orpheus in the Underworld", composer="Jacques Offenbach", short="Offenbach", year=1858,
         key="D major", meter="2/4", extent="complete", palette=["#F5A9B8", "#F4D791"], motif="steps",
         source=released(5262237, 8518066, "gabriel_j_young", "Can-Can", OWN)),
    dict(id="danse-macabre", make=danse_macabre, title="Danse Macabre", work="Symphonic poem, Op. 40", composer="Camille Saint-Saëns", short="Saint-Saëns", year=1874,
         key="G minor", meter="3/4", extent="the opening and the last climax", palette=["#A9C9B4", "#A99ADA"], motif="moon",
         source=engraved(5917154, 31647742, "16achatterjee1", "Danse Macabre", "After the orchestral score")),
    dict(id="pathetique-third", make=pathetique_finale, title="Pathétique, 3rd movement", work="Sonata No. 8, Op. 13, Rondo", composer=BEETHOVEN, short="Beethoven", year=1799,
         key="C minor", meter="2/2", extent="excerpt: the rondo’s opening and ending", palette=["#93BDE8", "#C6A5DE"], motif="weave",
         source=engraved(6428530, 3797871, "Y.Murakami@TYO", "Piano Sonata No. 8", "After Beethoven's text")),
    dict(id="heroic-polonaise", make=heroic_polonaise, title="Heroic Polonaise", work="Polonaise in A♭ major, Op. 53", composer=CHOPIN, short="Chopin", year=1842,
         key="A♭ major", meter="3/4", extent="the theme, part of the middle and the ending", palette=["#F2C38C", "#D9A0B8"], motif="rays",
         source=engraved(3904716, 3797871, "Y.Murakami@TYO", "Polonaise No. 6", "After Chopin's text")),
    dict(id="black-keys-etude", make=black_keys, title="Black Keys Étude", work="Étude in G♭ major, Op. 10 No. 5", composer=CHOPIN, short="Chopin", year=1833,
         key="G♭ major", meter="2/4", extent="complete", palette=["#B7C4DA", "#E6BFD6"], motif="steps",
         source=engraved(5815407, 33306646, "venson72150", "Etude Op. 10 No. 5", "After Chopin's text")),
    dict(id="rachmaninoff-c-sharp-minor", make=prelude_in_c_sharp_minor, title="Prelude in C♯ minor", work="Op. 3 No. 2", composer="Sergei Rachmaninoff", short="Rachmaninoff", year=1892,
         key="C♯ minor", meter="4/4", extent="slightly shortened", palette=["#C78E9E", "#8E9FD6"], motif="tide",
         source=typeset(2033, "2015/07/09", "Petro Kostandy", "Prelude in C# minor", "Bosworth, 1896; Universal, 1910", "CC BY-SA 4.0")),
    dict(id="toccata-in-d-minor", make=toccata, title="Toccata and Fugue in D minor", work="BWV 565", composer=BACH, short="Bach", year=1704,
         key="D minor", meter="4/4", extent="the complete toccata", palette=["#B99AD8", "#E0A98C"], motif="orbit",
         source=typeset(1780, "2011/09/11", "Anonymous", "Toccata and Fugue in D Minor", "Bach-Gesellschaft, 1867")),
    dict(id="eine-kleine-nachtmusik", make=eine_kleine_nachtmusik, title="Eine kleine Nachtmusik", work="Serenade No. 13, K. 525, first movement", composer="Wolfgang Amadeus Mozart", short="Mozart", year=1787,
         key="G major", meter="4/4", extent="excerpt of the first movement", palette=["#F1DDA0", "#A8D3E6"], motif="steps",
         source=typeset(2230, "2018/08/04", "Mike Blackstock", "Eine Kleine Nachtmusik", "Breitkopf & Härtel, 1883")),
    dict(id="raindrop-prelude", make=raindrop, title="Raindrop Prelude", work="Prelude in D♭ major, Op. 28 No. 15", composer=CHOPIN, short="Chopin", year=1839,
         key="D♭ major", meter="4/4", extent="the theme, part of the storm and the ending", palette=["#A5CFE6", "#B9BDE8"], motif="tide",
         source=engraved(886436, 2526511, "abequinn", "Raindrop Prelude", "After Chopin's text", "Public Domain")),
    dict(id="waltz-c-sharp-minor", make=waltz_in_c_sharp_minor, title="Waltz in C♯ minor", work="Op. 64 No. 2", composer=CHOPIN, short="Chopin", year=1847,
         key="C♯ minor", meter="3/4", extent="excerpt of all three themes", palette=["#C3B0EC", "#EBB9C6"], motif="orbit",
         source=engraved(5345085, 79871, "theclarkster", "Waltz Op. 64 No. 2", "After Chopin's text")),
    dict(id="arabesque-no-1", make=arabesque, title="Arabesque No. 1", work="Deux arabesques, L. 66", composer="Claude Debussy", short="Debussy", year=1890,
         key="E major", meter="4/4", extent="the first section and the ending", palette=["#B8E0D2", "#C9C5F0"], motif="weave",
         source=typeset(1777, "2011/10/25", "Keith OHara", "Première Arabesque", "Durand, 1904")),
]

for entry in PIECES:
    entry["make"] = partial(tidy, entry["make"])
